import { describe, expect, it } from "vitest";
import { buildFireText, PAYLOAD_SCHEMA, type FirePayload } from "../src/payload";
import { runProbes } from "../src/probes";
import { clusterKey, opsSignals, parseEventAlert, scrub } from "../src/sentry";
import { verifySentrySignature } from "../src/signature";
import { D1Store } from "../src/store";
import type { AutofixEvent } from "../src/types";
import { fakeFetch, incidentNetwork, jsonResponse, loadIncidentEvent, sign, sqliteDb } from "./helpers";

describe("signature", () => {
  const body = '{"a":1}';
  it("accepts Sentry's HMAC-SHA256 hex of the raw body", async () => {
    expect(await verifySentrySignature("s3cret", body, sign("s3cret", body))).toBe(true);
  });
  it("rejects a wrong secret, a tampered body, and a missing header", async () => {
    expect(await verifySentrySignature("other", body, sign("s3cret", body))).toBe(false);
    expect(await verifySentrySignature("s3cret", '{"a":2}', sign("s3cret", body))).toBe(false);
    expect(await verifySentrySignature("s3cret", body, null)).toBe(false);
    expect(await verifySentrySignature("", body, sign("", body))).toBe(false);
  });
});

describe("parseEventAlert (incident #1 fixture)", () => {
  const parsed = parseEventAlert(loadIncidentEvent());
  if (!parsed.ok) throw new Error(parsed.reason);
  const ev = parsed.event;

  it("extracts the forwarded fields", () => {
    expect(ev.issue_id).toBe("6100000001");
    expect(ev.title).toBe("ConnectError: [Errno -2] Name or service not known");
    expect(ev.culprit).toBe("app.api.webhook in telegram_webhook");
    expect(ev.exceptions).toHaveLength(2);
    const raised = ev.exceptions.at(-1)!;
    expect(raised.frames.filter((f) => f.in_app).map((f) => `${f.filename}:${f.lineno}`)).toEqual([
      "app/api/webhook.py:82",
      "app/services/telegram_parser.py:105",
      "app/services/telegram_parser.py:110",
    ]);
  });

  it("forwards no PII or secrets (G6)", () => {
    const out = JSON.stringify(ev);
    for (const leak of ["812345678", "someone@example.com", "do-not-forward-me", "caifan", "breadcrumbs", "vars"]) {
      expect(out).not.toContain(leak);
    }
  });

  it("flags ops signals (G2)", () => {
    expect(opsSignals(ev)).toEqual(expect.arrayContaining(["dns_failure", "connect_error"]));
  });

  it("rejects bodies without an event or issue id", () => {
    expect(parseEventAlert({ data: {} }).ok).toBe(false);
    expect(parseEventAlert({ data: { event: { title: "x" } } }).ok).toBe(false);
  });
});

describe("scrub", () => {
  it("redacts ids, emails, tokens and JWTs", () => {
    const s = scrub(
      "chat 812345678 user a.b@c.io url https://api.telegram.org/bot123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw " +
        "auth Bearer abc.def jwt eyJhbGciOi.eyJzdWIiOi.sig-nat_ure",
    );
    expect(s).toBe("chat [num] user [email] url https://api.telegram.org/bot[token] auth Bearer [redacted] jwt [jwt]");
  });
  it("keeps short numbers and errno codes", () => {
    expect(scrub("[Errno -2] at line 82, 5.90 SGD")).toBe("[Errno -2] at line 82, 5.90 SGD");
  });
});

describe("clusterKey (G4)", () => {
  const base = (culprit: string, value: string): AutofixEvent => ({
    issue_id: "1", title: "t", culprit, level: null, platform: null, release: null, environment: null,
    web_url: null, issue_url: null, triggered_rule: null, timestamp: null,
    exceptions: [{ type: "ConnectError", value, frames: [] }],
  });
  it("collapses one outage seen from different endpoints", () => {
    expect(clusterKey(base("app.api.webhook", "[Errno -2] Name or service not known"))).toBe(
      clusterKey(base("app.api.expenses", "[Errno -2] Name or service not known")),
    );
  });
  it("separates different failures", () => {
    expect(clusterKey(base("x", "[Errno -2] Name or service not known"))).not.toBe(
      clusterKey(base("x", "[Errno 111] Connection refused")),
    );
  });
});

describe("runProbes (G2)", () => {
  it("reports the incident: Supabase NXDOMAIN + unreachable, rest healthy", async () => {
    const { fn } = fakeFetch(incidentNetwork());
    const report = await runProbes(
      fn,
      {
        dnsHosts: ["ref.supabase.co", "api.telegram.org"],
        httpUrls: ["https://app.example.dev/health", "https://ref.supabase.co/rest/v1/"],
        statusPages: ["https://status.supabase.com/api/v2/status.json"],
      },
      () => 0,
    );
    expect(report.dns.map((d) => [d.host, d.result])).toEqual([
      ["ref.supabase.co", "nxdomain"],
      ["api.telegram.org", "resolves"],
    ]);
    expect(report.failed).toHaveLength(2);
    expect(report.failed[0]).toMatch(/^dns ref\.supabase\.co: nxdomain/);
    expect(report.failed[1]).toMatch(/^http https:\/\/ref\.supabase\.co\/rest\/v1\/: TypeError: .*ENOTFOUND/);
  });

  it("counts a 401 as reachable, a 503 as down, and ignores an unreachable status page", async () => {
    const { fn } = fakeFetch([
      (u) => (u === "https://a.dev/" ? jsonResponse({}, 401) : undefined),
      (u) => (u === "https://b.dev/" ? jsonResponse({}, 503) : undefined),
      (u) => (u === "https://status.x/api/v2/status.json" ? jsonResponse({}, 500) : undefined),
    ]);
    const report = await runProbes(
      fn,
      { dnsHosts: [], httpUrls: ["https://a.dev/", "https://b.dev/"], statusPages: ["https://status.x/api/v2/status.json"] },
      () => 0,
    );
    expect(report.failed).toEqual(["http https://b.dev/: 503"]);
  });
});

describe("D1Store (real SQLite)", () => {
  const H = 3_600_000;
  it("claims an issue once, then re-arms after the window", async () => {
    const s = new D1Store(sqliteDb());
    expect(await s.claimIssue("i1", "k", 0, 7 * 24 * H)).toBe(true);
    expect(await s.claimIssue("i1", "k", 1 * H, 7 * 24 * H)).toBe(false);
    expect(await s.claimIssue("i1", "k", 8 * 24 * H, 7 * 24 * H)).toBe(true);
  });

  it("gives a cluster to the first issue until the window expires", async () => {
    const s = new D1Store(sqliteDb());
    expect(await s.claimCluster("k", "i1", 0, 6 * H)).toEqual({ owner: true });
    expect(await s.claimCluster("k", "i2", 1 * H, 6 * H)).toEqual({ owner: false, ownerIssueId: "i1" });
    expect(await s.claimCluster("k", "i3", 7 * H, 6 * H)).toEqual({ owner: true });
    expect(await s.claimCluster("k", "i4", 8 * H, 6 * H)).toEqual({ owner: false, ownerIssueId: "i3" });
  });

  it("enforces the daily cap per day", async () => {
    const s = new D1Store(sqliteDb());
    expect(await s.incrementDaily("2026-12-01", 2)).toBe(1);
    expect(await s.incrementDaily("2026-12-01", 2)).toBe(2);
    expect(await s.incrementDaily("2026-12-01", 2)).toBeNull();
    expect(await s.incrementDaily("2026-12-02", 2)).toBe(1);
    expect(await s.incrementDaily("2026-12-03", 0)).toBeNull();
  });
});

describe("buildFireText", () => {
  const frame = (i: number, in_app: boolean) => ({
    filename: `f${i}.py`, function: "fn", lineno: i, in_app, context_line: "x".repeat(200),
  });
  const payload = (frames: number): FirePayload => ({
    schema: PAYLOAD_SCHEMA, mode: "dry_run", relay_received_at: "", cluster_key: "k", ops_signals: [],
    probes: { ran_at: "", dns: [], http: [], status_pages: [], failed: [] },
    event: {
      issue_id: "1", title: "t", culprit: null, level: null, platform: null, release: null, environment: null,
      web_url: null, issue_url: null, triggered_rule: null, timestamp: null,
      exceptions: [{ type: "E", value: "v", frames: Array.from({ length: frames }, (_, i) => frame(i, i % 2 === 0)) }],
    },
  });

  it("passes small payloads through untouched", () => {
    expect(JSON.parse(buildFireText(payload(4))).event.exceptions[0].frames).toHaveLength(4);
  });

  it("sheds library frames, then the oldest app frames, and stays valid JSON", () => {
    const text = buildFireText(payload(400), 20_000);
    expect(text.length).toBeLessThanOrEqual(20_000);
    const frames = JSON.parse(text).event.exceptions[0].frames;
    expect(frames.every((f: { in_app: boolean }) => f.in_app)).toBe(true);
    expect(frames.at(-1).lineno).toBe(398); // innermost app frame kept
  });
});
