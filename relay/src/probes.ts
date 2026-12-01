// Deterministic, read-only ops probes (G2). Run by the relay so the agents
// never need broad network access, and so the evidence for an "ops/infra"
// verdict is measured, not guessed.

export type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;

const TIMEOUT_MS = 5000;
const DOH_ENDPOINT = "https://cloudflare-dns.com/dns-query";

export interface DnsProbe {
  host: string;
  result: "resolves" | "no_records" | "nxdomain" | "servfail" | "error";
  answers: string[];
  detail?: string;
}

export interface HttpProbe {
  url: string;
  reachable: boolean;
  status?: number;
  error?: string;
  ms: number;
}

export interface StatusPageProbe {
  url: string;
  indicator?: string; // none | minor | major | critical
  description?: string;
  error?: string;
}

export interface ProbeReport {
  ran_at: string;
  dns: DnsProbe[];
  http: HttpProbe[];
  status_pages: StatusPageProbe[];
  /** Human-readable list of every probe that failed; empty = all healthy. */
  failed: string[];
}

export function splitList(v: string | undefined): string[] {
  return (v ?? "").split(",").map((s) => s.trim()).filter(Boolean);
}

const DNS_RCODES: Record<number, DnsProbe["result"]> = { 2: "servfail", 3: "nxdomain" };

export async function probeDns(fetcher: Fetcher, host: string): Promise<DnsProbe> {
  try {
    const res = await fetcher(`${DOH_ENDPOINT}?name=${encodeURIComponent(host)}&type=A`, {
      headers: { accept: "application/dns-json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return { host, result: "error", answers: [], detail: `DoH HTTP ${res.status}` };
    const body = (await res.json()) as { Status?: number; Answer?: Array<{ data?: string }> };
    const answers = (body.Answer ?? []).map((a) => a.data ?? "").filter(Boolean);
    if (body.Status === 0) return { host, result: answers.length ? "resolves" : "no_records", answers };
    return {
      host,
      result: DNS_RCODES[body.Status ?? -1] ?? "error",
      answers,
      detail: `rcode ${body.Status}`,
    };
  } catch (err) {
    return { host, result: "error", answers: [], detail: errMessage(err) };
  }
}

export async function probeHttp(fetcher: Fetcher, url: string, now: () => number): Promise<HttpProbe> {
  const started = now();
  try {
    const res = await fetcher(url, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) });
    // Any response below 500 proves the host is up (a 401 from Supabase REST is fine).
    return { url, reachable: res.status < 500, status: res.status, ms: now() - started };
  } catch (err) {
    return { url, reachable: false, error: errMessage(err), ms: now() - started };
  }
}

export async function probeStatusPage(fetcher: Fetcher, url: string): Promise<StatusPageProbe> {
  try {
    const res = await fetcher(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return { url, error: `HTTP ${res.status}` };
    const body = (await res.json()) as { status?: { indicator?: string; description?: string } };
    return { url, indicator: body.status?.indicator, description: body.status?.description };
  } catch (err) {
    return { url, error: errMessage(err) };
  }
}

export async function runProbes(
  fetcher: Fetcher,
  cfg: { dnsHosts: string[]; httpUrls: string[]; statusPages: string[] },
  now: () => number,
): Promise<ProbeReport> {
  const [dns, http, status_pages] = await Promise.all([
    Promise.all(cfg.dnsHosts.map((h) => probeDns(fetcher, h))),
    Promise.all(cfg.httpUrls.map((u) => probeHttp(fetcher, u, now))),
    Promise.all(cfg.statusPages.map((u) => probeStatusPage(fetcher, u))),
  ]);

  const failed: string[] = [];
  for (const d of dns) {
    if (d.result !== "resolves") failed.push(`dns ${d.host}: ${d.result}${d.detail ? ` (${d.detail})` : ""}`);
  }
  for (const h of http) {
    if (!h.reachable) failed.push(`http ${h.url}: ${h.status ?? h.error}`);
  }
  for (const s of status_pages) {
    // A failed status-page fetch is not evidence the dependency is down.
    if (s.indicator && s.indicator !== "none") failed.push(`status ${s.url}: ${s.indicator} — ${s.description ?? ""}`.trim());
  }

  return { ran_at: new Date(now()).toISOString(), dns, http, status_pages, failed };
}

function errMessage(err: unknown): string {
  return err instanceof Error ? `${err.name}: ${err.message}` : String(err);
}
