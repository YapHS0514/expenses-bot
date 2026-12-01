import { expect, it } from "vitest";
import { buildFireText, PAYLOAD_SCHEMA } from "../src/payload";
import { runProbes } from "../src/probes";
import { clusterKey, opsSignals, parseEventAlert } from "../src/sentry";
import { fakeFetch, incidentNetwork, INCIDENT_DIR, loadIncidentEvent } from "./helpers";

// Builds the exact routine payload the relay would have sent DURING incident #1
// (Supabase host NXDOMAIN) and pins it as a fixture. `scripts/fire-eval-case.mjs`
// fires it straight at Routine 1 — replaying through the live relay would run
// live probes, which are healthy now, and hide the outage from the agent.
it("eval case #1 routine payload is up to date", async () => {
  const parsed = parseEventAlert(loadIncidentEvent());
  if (!parsed.ok) throw new Error(parsed.reason);
  const t0 = Date.parse("2026-12-01T03:14:20Z");
  const probes = await runProbes(
    fakeFetch(incidentNetwork()).fn,
    {
      dnsHosts: ["ref.supabase.co", "api.telegram.org"],
      httpUrls: ["https://app.example.dev/health", "https://ref.supabase.co/rest/v1/"],
      statusPages: ["https://status.supabase.com/api/v2/status.json"],
    },
    () => t0,
  );
  const text = buildFireText({
    schema: PAYLOAD_SCHEMA,
    mode: "dry_run",
    relay_received_at: new Date(t0).toISOString(),
    cluster_key: clusterKey(parsed.event),
    ops_signals: opsSignals(parsed.event),
    probes,
    event: parsed.event,
  });
  await expect(text + "\n").toMatchFileSnapshot(`${INCIDENT_DIR}routine-payload.json`);
});
