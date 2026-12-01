/** Worker bindings. Secrets are set with `wrangler secret put`; vars live in wrangler.toml. */
export interface Env {
  DB: D1Database;

  // ── secrets ──────────────────────────────────────────────────────────────
  /** Client Secret of the Sentry internal integration (signs every webhook). */
  SENTRY_CLIENT_SECRET: string;
  /** Full /fire URL from the routine's API trigger. Unset = relay-only mode. */
  ROUTINE_FIRE_URL?: string;
  /** Per-routine bearer token (sk-ant-oat01-…). */
  ROUTINE_TOKEN?: string;
  /** Dedicated notification bot — NOT the expenses bot. */
  NOTIFY_BOT_TOKEN?: string;
  NOTIFY_CHAT_ID?: string;

  // ── vars ─────────────────────────────────────────────────────────────────
  /** "1" (default) = Routine 1 triages only and posts a GitHub issue. */
  DRY_RUN?: string;
  /** "1" = log the event and do nothing else. */
  KILL_SWITCH?: string;
  DAILY_CAP?: string;
  CLUSTER_WINDOW_HOURS?: string;
  /** An issue already seen can run again after this many days (regressions). */
  REARM_DAYS?: string;
  /** Comma-separated hostnames resolved over DNS-over-HTTPS. */
  PROBE_DNS_HOSTS?: string;
  /** Comma-separated URLs; any HTTP response < 500 counts as reachable. */
  PROBE_HTTP_URLS?: string;
  /** Comma-separated Statuspage `/api/v2/status.json` URLs. */
  PROBE_STATUS_PAGES?: string;
}

export interface Frame {
  filename: string | null;
  function: string | null;
  lineno: number | null;
  in_app: boolean;
  context_line: string | null;
}

export interface ExceptionInfo {
  type: string;
  value: string;
  frames: Frame[];
}

/** The scrubbed, allowlisted subset of a Sentry event that leaves the relay. */
export interface AutofixEvent {
  issue_id: string;
  title: string;
  culprit: string | null;
  level: string | null;
  platform: string | null;
  release: string | null;
  environment: string | null;
  web_url: string | null;
  issue_url: string | null;
  triggered_rule: string | null;
  timestamp: string | null;
  /** Oldest → newest; the last entry is the exception that was raised. */
  exceptions: ExceptionInfo[];
}
