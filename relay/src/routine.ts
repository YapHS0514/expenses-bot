import type { Fetcher } from "./probes";

// POST https://api.anthropic.com/v1/claude_code/routines/{trig_…}/fire
// Body: { text } (≤ 65,536 chars). The platform wraps `text` in an untrusted
// <routine-fire-payload> block for the session. There is NO idempotency key:
// every 200 is a new session, so callers must dedupe BEFORE firing and must not
// blindly retry.
export const FIRE_TEXT_LIMIT = 65_536;

export type FireResult =
  | { ok: true; sessionId: string; sessionUrl: string }
  | { ok: false; status: number | null; error: string };

export async function fireRoutine(
  fetcher: Fetcher,
  fireUrl: string,
  token: string,
  text: string,
): Promise<FireResult> {
  if (text.length > FIRE_TEXT_LIMIT) {
    return { ok: false, status: null, error: `payload ${text.length} chars exceeds ${FIRE_TEXT_LIMIT}` };
  }
  try {
    const res = await fetcher(fireUrl, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "anthropic-version": "2023-06-01",
        "anthropic-beta": "experimental-cc-routine-2026-04-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await res.json().catch(() => ({}))) as {
      claude_code_session_id?: string;
      claude_code_session_url?: string;
      error?: { type?: string; message?: string };
    };
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: `${body.error?.type ?? "http_error"}: ${body.error?.message ?? res.statusText}`,
      };
    }
    return {
      ok: true,
      sessionId: body.claude_code_session_id ?? "",
      sessionUrl: body.claude_code_session_url ?? "",
    };
  } catch (err) {
    return { ok: false, status: null, error: err instanceof Error ? `${err.name}: ${err.message}` : String(err) };
  }
}
