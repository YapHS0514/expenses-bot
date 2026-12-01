import { describe, expect, it } from "vitest";
import { handleRequest } from "../src/handler";
import { baseEnv, incidentNetwork, jsonResponse, loadIncidentEvent, makeDeps, sentryRequest, type Route } from "./helpers";

const FIRE_URL = "https://api.anthropic.com/v1/claude_code/routines/trig_test/fire";

const fireOk: Route = (url) =>
  url === FIRE_URL
    ? jsonResponse({
        type: "routine_fire",
        claude_code_session_id: "session_01TEST",
        claude_code_session_url: "https://claude.ai/code/session_01TEST",
      })
    : undefined;

const incidentBody = (issueId = "6100000001", culprit?: string) => {
  const ev = loadIncidentEvent();
  ev.data.event.issue_id = issueId;
  if (culprit) ev.data.event.culprit = culprit;
  return JSON.stringify(ev);
};

const firesOf = (calls: Array<{ url: string }>) => calls.filter((c) => c.url === FIRE_URL);
const telegramOf = (calls: Array<{ url: string; init?: RequestInit }>) =>
  calls.filter((c) => c.url.startsWith("https://api.telegram.org/")).map((c) => JSON.parse(String(c.init?.body)).text as string);

describe("relay handler", () => {
  it("incident #1 end-to-end: fires one dry-run triage carrying the NXDOMAIN evidence", async () => {
    const t = makeDeps([fireOk, ...incidentNetwork()]);
    const res = await handleRequest(sentryRequest(incidentBody()), baseEnv(), t.deps);
    expect(res.status).toBe(202);
    await t.settle();

    const fires = firesOf(t.calls);
    expect(fires).toHaveLength(1);
    const init = fires[0].init!;
    const headers = init.headers as Record<string, string>;
    expect(headers.authorization).toBe("Bearer sk-ant-oat01-test");
    expect(headers["anthropic-version"]).toBe("2023-06-01");

    const payload = JSON.parse(JSON.parse(String(init.body)).text);
    expect(payload.schema).toBe("sentry-autofix/v1");
    expect(payload.mode).toBe("dry_run");
    expect(payload.ops_signals).toEqual(expect.arrayContaining(["dns_failure", "connect_error"]));
    expect(payload.probes.failed.some((f: string) => f.startsWith("dns ref.supabase.co: nxdomain"))).toBe(true);
    expect(String(init.body)).not.toContain("812345678"); // G6

    expect(telegramOf(t.calls)).toEqual([]); // the routine notifies on success, not the relay
  });

  it("rejects unsigned and mis-signed requests before touching state", async () => {
    const t = makeDeps([fireOk]);
    expect((await handleRequest(sentryRequest(incidentBody(), { signature: null }), baseEnv(), t.deps)).status).toBe(401);
    expect((await handleRequest(sentryRequest(incidentBody(), { signature: "ab".repeat(32) }), baseEnv(), t.deps)).status).toBe(401);
    await t.settle();
    expect(t.calls).toEqual([]);
    // The issue was never claimed, so a valid delivery still goes through.
    expect((await handleRequest(sentryRequest(incidentBody()), baseEnv(), t.deps)).status).toBe(202);
  });

  it("ignores other Sentry resources", async () => {
    const t = makeDeps([fireOk]);
    const res = await handleRequest(sentryRequest(incidentBody(), { resource: "installation" }), baseEnv(), t.deps);
    expect(await res.json()).toEqual({ ignored: "resource installation" });
  });

  it("kill switch: logs and does nothing else", async () => {
    const t = makeDeps([fireOk, ...incidentNetwork()]);
    const res = await handleRequest(sentryRequest(incidentBody()), baseEnv({ KILL_SWITCH: "1" }), t.deps);
    expect(await res.json()).toEqual({ ignored: "kill switch" });
    await t.settle();
    expect(t.calls).toEqual([]);
    expect(t.logs.map((l) => l.msg)).toContain("kill switch on: event dropped");
  });

  it("dedupes repeat deliveries of the same issue (no idempotency on /fire)", async () => {
    const t = makeDeps([fireOk, ...incidentNetwork()]);
    await handleRequest(sentryRequest(incidentBody()), baseEnv(), t.deps);
    const again = await handleRequest(sentryRequest(incidentBody()), baseEnv(), t.deps);
    expect(await again.json()).toEqual({ ignored: "duplicate issue" });
    await t.settle();
    expect(firesOf(t.calls)).toHaveLength(1);
  });

  it("attaches the same outage on another endpoint to the first run (G4)", async () => {
    const t = makeDeps([fireOk, ...incidentNetwork()]);
    await handleRequest(sentryRequest(incidentBody("A")), baseEnv(), t.deps);
    const second = await handleRequest(
      sentryRequest(incidentBody("B", "app.api.expenses in list_expenses")),
      baseEnv(),
      t.deps,
    );
    expect(await second.json()).toEqual({ ignored: "attached to cluster", owner: "A" });
    await t.settle();
    expect(firesOf(t.calls)).toHaveLength(1);
  });

  it("stops at the daily cap and tells me", async () => {
    const t = makeDeps([fireOk, ...incidentNetwork()]);
    const env = baseEnv({ DAILY_CAP: "1", CLUSTER_WINDOW_HOURS: "0" });
    await handleRequest(sentryRequest(incidentBody("A")), env, t.deps);
    t.advance(1);
    const capped = await handleRequest(sentryRequest(incidentBody("B")), env, t.deps);
    expect(await capped.json()).toEqual({ ignored: "daily cap reached" });
    await t.settle();
    expect(firesOf(t.calls)).toHaveLength(1);
    expect(telegramOf(t.calls)).toEqual([expect.stringContaining("daily cap reached")]);
  });

  it("does not retry a failed fire; notifies with the probe evidence", async () => {
    const fire429: Route = (url) =>
      url === FIRE_URL ? jsonResponse({ type: "error", error: { type: "rate_limit_error", message: "slow down" } }, 429) : undefined;
    const t = makeDeps([fire429, ...incidentNetwork()]);
    await handleRequest(sentryRequest(incidentBody()), baseEnv(), t.deps);
    await t.settle();
    expect(firesOf(t.calls)).toHaveLength(1);
    const [msg] = telegramOf(t.calls);
    expect(msg).toContain("429: rate_limit_error: slow down");
    expect(msg).toContain("dns ref.supabase.co: nxdomain");
  });

  it("relay-only mode (no routine yet): sends the probe report straight to Telegram", async () => {
    const t = makeDeps(incidentNetwork());
    await handleRequest(sentryRequest(incidentBody()), baseEnv({ ROUTINE_FIRE_URL: "", ROUTINE_TOKEN: "" }), t.deps);
    await t.settle();
    const [msg] = telegramOf(t.calls);
    expect(msg).toContain("relay-only");
    expect(msg).toContain("Ops signals: dns_failure");
    expect(msg).toContain("dns ref.supabase.co: nxdomain");
  });

  it("serves /health and 404s everything else", async () => {
    const t = makeDeps([]);
    expect((await handleRequest(new Request("https://r.dev/health"), baseEnv(), t.deps)).status).toBe(200);
    expect((await handleRequest(new Request("https://r.dev/sentry"), baseEnv(), t.deps)).status).toBe(404);
  });
});
