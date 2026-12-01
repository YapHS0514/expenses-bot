import { notify } from "./notify";
import { buildFireText, PAYLOAD_SCHEMA, type FirePayload } from "./payload";
import { runProbes, splitList, type Fetcher, type ProbeReport } from "./probes";
import { fireRoutine } from "./routine";
import { clusterKey, opsSignals, parseEventAlert } from "./sentry";
import { verifySentrySignature } from "./signature";
import type { Store } from "./store";
import type { AutofixEvent, Env } from "./types";

export interface Deps {
  store: Store;
  fetch: Fetcher;
  now: () => number;
  waitUntil: (p: Promise<unknown>) => void;
  log: (msg: string, data?: Record<string, unknown>) => void;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

function num(v: string | undefined, fallback: number): number {
  const n = Number(v);
  return v !== undefined && v !== "" && Number.isFinite(n) ? n : fallback;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

export async function handleRequest(req: Request, env: Env, deps: Deps): Promise<Response> {
  const url = new URL(req.url);
  if (req.method === "GET" && url.pathname === "/health") return json({ ok: true });
  if (req.method !== "POST" || url.pathname !== "/sentry") return json({ error: "not found" }, 404);

  // 1. Authenticate — reject anything unsigned.
  const raw = await req.text();
  if (!(await verifySentrySignature(env.SENTRY_CLIENT_SECRET, raw, req.headers.get("sentry-hook-signature")))) {
    deps.log("rejected: bad signature");
    return json({ error: "invalid signature" }, 401);
  }

  // 2. Only issue-alert rule actions start a run.
  const resource = req.headers.get("sentry-hook-resource");
  if (resource !== "event_alert") return json({ ignored: `resource ${resource}` });

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: "invalid json" }, 400);
  }
  const parsed = parseEventAlert(body);
  if (!parsed.ok) {
    deps.log("ignored: unparseable event", { reason: parsed.reason });
    return json({ ignored: parsed.reason });
  }
  const event = parsed.event;

  // 3. Kill switch: log and do nothing else (no state, no probes, no fire).
  if (env.KILL_SWITCH === "1") {
    deps.log("kill switch on: event dropped", { issue_id: event.issue_id });
    return json({ ignored: "kill switch" });
  }

  // 4. Dedupe → cluster → daily cap. Synchronous so Sentry gets a fast answer
  //    and so the claim is recorded before anything can fire.
  const now = deps.now();
  const key = clusterKey(event);
  const claimed = await deps.store.claimIssue(event.issue_id, key, now, num(env.REARM_DAYS, 7) * DAY);
  if (!claimed) return json({ ignored: "duplicate issue" });

  const cluster = await deps.store.claimCluster(key, event.issue_id, now, num(env.CLUSTER_WINDOW_HOURS, 6) * HOUR);
  if (!cluster.owner) {
    await deps.store.setStatus(event.issue_id, "attached", now, `cluster owner ${cluster.ownerIssueId}`);
    deps.log("attached to existing cluster", { issue_id: event.issue_id, owner: cluster.ownerIssueId });
    return json({ ignored: "attached to cluster", owner: cluster.ownerIssueId });
  }

  const day = new Date(now).toISOString().slice(0, 10);
  const count = await deps.store.incrementDaily(day, num(env.DAILY_CAP, 5));
  if (count === null) {
    await deps.store.setStatus(event.issue_id, "capped", now);
    deps.waitUntil(
      notify(deps.fetch, env.NOTIFY_BOT_TOKEN, env.NOTIFY_CHAT_ID,
        `⏸ Sentry autofix: daily cap reached — skipped.\n${event.title}\n${event.web_url ?? ""}`),
    );
    return json({ ignored: "daily cap reached" });
  }

  // 5. Probes + fire in the background; Sentry has its answer already.
  deps.waitUntil(processClaimed(event, key, env, deps));
  return json({ accepted: event.issue_id }, 202);
}

async function processClaimed(event: AutofixEvent, key: string, env: Env, deps: Deps): Promise<void> {
  const probes = await runProbes(
    deps.fetch,
    {
      dnsHosts: splitList(env.PROBE_DNS_HOSTS),
      httpUrls: splitList(env.PROBE_HTTP_URLS),
      statusPages: splitList(env.PROBE_STATUS_PAGES),
    },
    deps.now,
  );

  const payload: FirePayload = {
    schema: PAYLOAD_SCHEMA,
    mode: env.DRY_RUN === "0" ? "live" : "dry_run",
    relay_received_at: new Date(deps.now()).toISOString(),
    cluster_key: key,
    ops_signals: opsSignals(event),
    probes,
    event,
  };
  deps.log("probes done", { issue_id: event.issue_id, failed: probes.failed, ops_signals: payload.ops_signals });

  // Relay-only mode: no routine configured yet — report the probes directly.
  if (!env.ROUTINE_FIRE_URL || !env.ROUTINE_TOKEN) {
    await deps.store.setStatus(event.issue_id, "relay_only", deps.now(), probes.failed.join("; ") || "all probes ok");
    await notify(deps.fetch, env.NOTIFY_BOT_TOKEN, env.NOTIFY_CHAT_ID, relayOnlyMessage(event, probes, payload.ops_signals));
    return;
  }

  const result = await fireRoutine(deps.fetch, env.ROUTINE_FIRE_URL, env.ROUTINE_TOKEN, buildFireText(payload));
  if (result.ok) {
    await deps.store.setStatus(event.issue_id, "fired", deps.now(), result.sessionUrl);
    deps.log("routine fired", { issue_id: event.issue_id, session: result.sessionUrl });
    return;
  }

  // No auto-retry: /fire has no idempotency key, so a retry after an
  // ambiguous failure can start a duplicate session. Tell the human instead.
  await deps.store.setStatus(event.issue_id, "fire_failed", deps.now(), `${result.status}: ${result.error}`);
  await notify(
    deps.fetch, env.NOTIFY_BOT_TOKEN, env.NOTIFY_CHAT_ID,
    `❌ Sentry autofix: could not start triage (${result.status ?? "network"}: ${result.error}).\n` +
      `${event.title}\n${event.web_url ?? ""}` +
      (probes.failed.length ? `\nProbe failures:\n• ${probes.failed.join("\n• ")}` : ""),
  );
}

function relayOnlyMessage(event: AutofixEvent, probes: ProbeReport, signals: string[]): string {
  const lines = [
    `🛰 Sentry autofix (relay-only): ${event.title}`,
    event.web_url ?? "",
    signals.length ? `Ops signals: ${signals.join(", ")}` : "",
    probes.failed.length ? `Probe failures:\n• ${probes.failed.join("\n• ")}` : "All probes healthy.",
  ];
  return lines.filter(Boolean).join("\n");
}
