import type { ProbeReport } from "./probes";
import { FIRE_TEXT_LIMIT } from "./routine";
import type { AutofixEvent } from "./types";

export const PAYLOAD_SCHEMA = "sentry-autofix/v1";

export interface FirePayload {
  schema: typeof PAYLOAD_SCHEMA;
  mode: "dry_run" | "live";
  relay_received_at: string;
  cluster_key: string;
  ops_signals: string[];
  probes: ProbeReport;
  event: AutofixEvent;
}

/**
 * Serialise for the routine's `text` field, staying under the fire limit by
 * shedding the least useful data first: non-in-app frames, then the oldest
 * in-app frames. Never truncates the JSON itself (that would make it invalid).
 */
export function buildFireText(payload: FirePayload, limit = FIRE_TEXT_LIMIT - 512): string {
  let text = JSON.stringify(payload, null, 2);
  if (text.length <= limit) return text;

  const slim: FirePayload = structuredClone(payload);
  for (const exc of slim.event.exceptions) exc.frames = exc.frames.filter((f) => f.in_app);
  text = JSON.stringify(slim, null, 2);

  while (text.length > limit) {
    const longest = slim.event.exceptions.reduce((a, b) => (b.frames.length > a.frames.length ? b : a));
    if (longest.frames.length === 0) break;
    longest.frames.shift(); // drop the outermost (oldest) frame
    text = JSON.stringify(slim, null, 2);
  }
  return text.length <= limit ? text : JSON.stringify(slim); // last resort: compact
}
