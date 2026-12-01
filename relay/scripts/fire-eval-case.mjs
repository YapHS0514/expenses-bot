// Fire an eval case's pinned routine payload straight at Routine 1.
//   ROUTINE_FIRE_URL=… ROUTINE_TOKEN=… node scripts/fire-eval-case.mjs <case-dir>
// Each call starts a new routine session (and creates a real dry-run issue +
// Telegram ping), so run it deliberately.
import { readFileSync } from "node:fs";
import { join } from "node:path";

const [caseDir] = process.argv.slice(2);
const { ROUTINE_FIRE_URL: url, ROUTINE_TOKEN: token } = process.env;
if (!caseDir || !url || !token) {
  console.error("usage: ROUTINE_FIRE_URL=… ROUTINE_TOKEN=… node scripts/fire-eval-case.mjs <case-dir>");
  process.exit(2);
}

const text = readFileSync(join(caseDir, "routine-payload.json"), "utf8");
const res = await fetch(url, {
  method: "POST",
  headers: {
    authorization: `Bearer ${token}`,
    "anthropic-version": "2023-06-01",
    "anthropic-beta": "experimental-cc-routine-2026-04-01",
    "content-type": "application/json",
  },
  body: JSON.stringify({ text }),
});
const body = await res.json().catch(() => ({}));
console.log(res.status, body.claude_code_session_url ?? JSON.stringify(body));
process.exit(res.ok ? 0 : 1);
