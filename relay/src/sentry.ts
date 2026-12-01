import type { AutofixEvent, ExceptionInfo, Frame } from "./types";

const MAX_FRAMES_PER_EXCEPTION = 40;
const MAX_VALUE_CHARS = 1000;

// ── PII scrubbing (G6) ─────────────────────────────────────────────────────
// Only allowlisted fields leave the relay (no request, user, breadcrumbs,
// contexts, extra, tags or frame locals). The strings that do leave are
// scrubbed: exception messages routinely embed IDs and user text.
const SCRUBBERS: Array<[RegExp, string]> = [
  [/\bbot\d{6,}:[A-Za-z0-9_-]{20,}/g, "bot[token]"], // Telegram bot token in a URL
  [/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[jwt]"],
  [/\bsk-[A-Za-z0-9_-]{16,}/g, "[api-key]"],
  [/\b(Bearer)\s+[A-Za-z0-9._~+/=-]+/gi, "$1 [redacted]"],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[email]"],
  [/(?<![\w-])\d{6,}(?![\w-])/g, "[num]"], // Telegram user/chat IDs, phone numbers
];

export function scrub(text: string): string {
  let out = text;
  for (const [re, replacement] of SCRUBBERS) out = out.replace(re, replacement);
  return out;
}

function str(v: unknown): string | null {
  return typeof v === "string" && v.length > 0 ? v : null;
}

function scrubbed(v: unknown, max = MAX_VALUE_CHARS): string | null {
  const s = str(v);
  return s === null ? null : scrub(s).slice(0, max);
}

function parseFrame(raw: Record<string, unknown>): Frame {
  return {
    filename: str(raw.filename) ?? str(raw.abs_path) ?? str(raw.module),
    function: str(raw.function),
    lineno: typeof raw.lineno === "number" ? raw.lineno : null,
    in_app: raw.in_app === true,
    context_line: scrubbed(raw.context_line, 300),
  };
}

function parseException(raw: Record<string, unknown>): ExceptionInfo {
  const stack = (raw.stacktrace ?? {}) as { frames?: unknown };
  const frames = Array.isArray(stack.frames) ? stack.frames : [];
  return {
    type: str(raw.type) ?? "UnknownError",
    value: scrubbed(raw.value) ?? "",
    // Keep the innermost frames (the end of the list) — that's where it raised.
    frames: frames
      .slice(-MAX_FRAMES_PER_EXCEPTION)
      .map((f) => parseFrame((f ?? {}) as Record<string, unknown>)),
  };
}

export type ParseResult =
  | { ok: true; event: AutofixEvent }
  | { ok: false; reason: string };

/** Parse a Sentry `event_alert` webhook body into the forwarded subset. */
export function parseEventAlert(body: unknown): ParseResult {
  if (!body || typeof body !== "object") return { ok: false, reason: "body is not an object" };
  const data = (body as Record<string, unknown>).data as Record<string, unknown> | undefined;
  const ev = data?.event as Record<string, unknown> | undefined;
  if (!ev) return { ok: false, reason: "missing data.event" };

  const issueId = ev.issue_id ?? ev.group_id;
  if (typeof issueId !== "string" && typeof issueId !== "number") {
    return { ok: false, reason: "missing issue_id" };
  }

  const excContainer = (ev.exception ?? {}) as { values?: unknown };
  const excValues = Array.isArray(excContainer.values) ? excContainer.values : [];

  return {
    ok: true,
    event: {
      issue_id: String(issueId),
      title: scrubbed(ev.title, 500) ?? "(untitled)",
      culprit: scrubbed(ev.culprit, 300),
      level: str(ev.level),
      platform: str(ev.platform),
      release: str(ev.release),
      environment: str(ev.environment),
      web_url: str(ev.web_url),
      issue_url: str(ev.issue_url),
      triggered_rule: scrubbed(data?.triggered_rule, 200),
      timestamp: str(ev.datetime) ?? (typeof ev.timestamp === "number" ? new Date(ev.timestamp * 1000).toISOString() : null),
      exceptions: excValues.map((e) => parseException((e ?? {}) as Record<string, unknown>)),
    },
  };
}

// ── Root-cause clustering (G4) ─────────────────────────────────────────────
// One outage surfaces as a separate Sentry issue per endpoint (different
// culprit, same exception). Cluster on exception type + normalised message so
// those collapse into one run. Code bugs with identical type+message in
// different places also collapse for the window — acceptable: the attached
// issue is recorded and re-arms after the window.
export function clusterKey(event: AutofixEvent): string {
  const raised = event.exceptions.at(-1);
  if (!raised) return `title:${normalise(event.title)}`;
  return `${raised.type}:${normalise(raised.value)}`;
}

function normalise(s: string): string {
  return s
    .toLowerCase()
    .replace(/\b[0-9a-f]{8,}\b/g, "#") // hex ids
    .replace(/\d+/g, "#")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
}

// ── Ops signals (G2) ───────────────────────────────────────────────────────
// A hint, not a verdict: the probes decide. These bias triage towards ops.
const OPS_PATTERNS: Array<[string, RegExp]> = [
  ["dns_failure", /name or service not known|getaddrinfo|ENOTFOUND|temporary failure in name resolution|nodename nor servname/i],
  ["connection_refused", /connection refused|ECONNREFUSED/i],
  ["connection_reset", /connection reset|ECONNRESET|broken pipe/i],
  ["timeout", /ConnectTimeout|ReadTimeout|PoolTimeout|WriteTimeout|timed out|ETIMEDOUT/i],
  ["tls", /SSL|certificate verify failed|TLSV1/i],
  ["upstream_5xx", /\b(502|503|504|540)\b|bad gateway|service unavailable|gateway timeout/i],
  ["connect_error", /^(ConnectError|ConnectionError|NetworkError)$/],
];

export function opsSignals(event: AutofixEvent): string[] {
  const hay = [event.title, ...event.exceptions.flatMap((e) => [e.type, e.value])];
  return OPS_PATTERNS.filter(([, re]) => hay.some((h) => re.test(h))).map(([name]) => name);
}
