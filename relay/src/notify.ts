import type { Fetcher } from "./probes";

/**
 * Send a plain-text message via the dedicated notification bot. Plain text (no
 * parse_mode) on purpose: titles come from Sentry and are untrusted, so they
 * must not be able to inject markup or links that render as something else.
 * Returns false instead of throwing — a notification failure must never break
 * the relay's own bookkeeping.
 */
export async function notify(
  fetcher: Fetcher,
  botToken: string | undefined,
  chatId: string | undefined,
  text: string,
): Promise<boolean> {
  if (!botToken || !chatId) return false;
  try {
    const res = await fetcher(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: text.slice(0, 4000), disable_web_page_preview: true }),
      signal: AbortSignal.timeout(10_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
