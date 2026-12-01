import Database from "better-sqlite3";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { D1Store, type SqlDb } from "../src/store";
import type { Deps } from "../src/handler";
import type { Env } from "../src/types";

const root = fileURLToPath(new URL("../", import.meta.url));

export const INCIDENT_DIR = fileURLToPath(
  new URL("../../automation/eval/cases/2026-12-01-supabase-paused/", import.meta.url),
);

export function loadIncidentEvent(): Record<string, any> {
  return JSON.parse(readFileSync(`${INCIDENT_DIR}sentry-event-alert.json`, "utf8"));
}

/** A D1-shaped adapter over in-memory SQLite, with the real migration applied. */
export function sqliteDb(): SqlDb {
  const db = new Database(":memory:");
  db.exec(readFileSync(`${root}migrations/0001_init.sql`, "utf8"));
  // D1 uses ?1-style numbered params (reusable); better-sqlite3 only binds
  // them by name, so rewrite ?N → @pN and bind an object.
  return {
    prepare(sql: string) {
      const stmt = db.prepare(sql.replace(/\?(\d+)/g, "@p$1"));
      return {
        bind(...values: unknown[]) {
          const params = Object.fromEntries(values.map((v, i) => [`p${i + 1}`, v]));
          return {
            async first<T>() {
              return ((stmt.reader ? stmt.get(params) : (stmt.run(params), undefined)) ?? null) as T | null;
            },
            async run() {
              const info = stmt.reader ? (stmt.all(params), { changes: 0 }) : stmt.run(params);
              return { meta: { changes: info.changes } };
            },
          };
        },
      };
    },
  };
}

export function sign(secret: string, body: string): string {
  return createHmac("sha256", secret).update(body, "utf8").digest("hex");
}

export type Route = (url: string, init?: RequestInit) => Response | undefined;

/** Fake fetch: the first route that returns a Response wins; records every call. */
export function fakeFetch(routes: Route[]) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fn = async (url: string, init?: RequestInit): Promise<Response> => {
    calls.push({ url, init });
    for (const r of routes) {
      const res = r(url, init);
      if (res) return res;
    }
    throw new TypeError(`fetch failed: no fake route for ${url}`);
  };
  return { fn, calls };
}

export const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** Network as it looked during incident #1: the Supabase host is NXDOMAIN. */
export function incidentNetwork(): Route[] {
  return [
    (url) => {
      if (!url.startsWith("https://cloudflare-dns.com/dns-query")) return;
      const name = new URL(url).searchParams.get("name");
      if (name === "ref.supabase.co") return jsonResponse({ Status: 3 });
      return jsonResponse({ Status: 0, Answer: [{ data: "203.0.113.10" }] });
    },
    (url) => (url === "https://app.example.dev/health" ? jsonResponse({ status: "ok" }) : undefined),
    (url) => {
      if (url.startsWith("https://ref.supabase.co/")) throw new TypeError("fetch failed: getaddrinfo ENOTFOUND ref.supabase.co");
    },
    (url) =>
      url.includes("/api/v2/status.json")
        ? jsonResponse({ status: { indicator: "none", description: "All Systems Operational" } })
        : undefined,
    (url) => (url.startsWith("https://api.telegram.org/") ? jsonResponse({ ok: true }) : undefined),
  ];
}

export const SECRET = "test-client-secret";

export function baseEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB: undefined as unknown as D1Database,
    SENTRY_CLIENT_SECRET: SECRET,
    ROUTINE_FIRE_URL: "https://api.anthropic.com/v1/claude_code/routines/trig_test/fire",
    ROUTINE_TOKEN: "sk-ant-oat01-test",
    NOTIFY_BOT_TOKEN: "999:notify",
    NOTIFY_CHAT_ID: "42",
    DRY_RUN: "1",
    KILL_SWITCH: "0",
    DAILY_CAP: "5",
    CLUSTER_WINDOW_HOURS: "6",
    REARM_DAYS: "7",
    PROBE_DNS_HOSTS: "ref.supabase.co,api.telegram.org",
    PROBE_HTTP_URLS: "https://app.example.dev/health,https://ref.supabase.co/rest/v1/",
    PROBE_STATUS_PAGES: "https://status.supabase.com/api/v2/status.json",
    ...overrides,
  };
}

export function makeDeps(routes: Route[], nowMs = Date.parse("2026-12-01T03:14:20Z")) {
  const pending: Promise<unknown>[] = [];
  const fetch = fakeFetch(routes);
  const logs: Array<{ msg: string; data?: Record<string, unknown> }> = [];
  let clock = nowMs;
  const deps: Deps = {
    store: new D1Store(sqliteDb()),
    fetch: fetch.fn,
    now: () => clock,
    waitUntil: (p) => void pending.push(p),
    log: (msg, data) => void logs.push({ msg, data }),
  };
  return {
    deps,
    calls: fetch.calls,
    logs,
    advance: (ms: number) => void (clock += ms),
    settle: async () => {
      while (pending.length) await pending.shift();
    },
  };
}

export function sentryRequest(body: string, opts: { resource?: string; signature?: string | null } = {}): Request {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "sentry-hook-resource": opts.resource ?? "event_alert",
  };
  const sig = opts.signature === undefined ? sign(SECRET, body) : opts.signature;
  if (sig !== null) headers["sentry-hook-signature"] = sig;
  return new Request("https://relay.example.workers.dev/sentry", { method: "POST", headers, body });
}
