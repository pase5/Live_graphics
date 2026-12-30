/**
 * Client helper for Mew's live Gemini AI chat (via secure server-side /api/chat proxy).
 * Keeps GEMINI_API_KEY strictly on the server — zero secrets in the browser.
 */

export interface MewMessage {
  role: 'user' | 'model';
  text: string;
}

export interface MewContext {
  lessonId: string;
  lessonTitle: string;
  module: string;
  stage: string;
  parameters: Record<string, unknown>;
  activeCustomQuestion?: string | null;
}

export interface MewReply {
  reply: string;
  model: string;
}

export interface AskMewOptions {
  chatUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export async function askMew(
  message: string,
  history: MewMessage[],
  context: MewContext,
  opts: AskMewOptions = {},
): Promise<MewReply> {
  const trimmed = message.trim();
  if (!trimmed) {
    throw new Error('Please type a question for Mew.');
  }

  const chatUrl = opts.chatUrl ?? '/api/chat';
  const timeoutMs = opts.timeoutMs ?? 25_000;
  const fetchFn = opts.fetchImpl ?? globalThis.fetch;

  if (typeof fetchFn !== 'function') {
    throw new Error('Fetch API is unavailable in this environment.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetchFn(chatUrl, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: trimmed,
        history: history.slice(-10),
        context,
      }),
    });

    if (!res.ok) {
      let msg = `Mew proxy HTTP ${res.status}`;
      try {
        const errJson = (await res.json()) as { error?: string };
        if (errJson?.error) msg = errJson.error;
      } catch {
        // Ignore parse error
      }
      throw new Error(msg);
    }

    const json = (await res.json()) as { reply?: string; model?: string };
    if (!json.reply || typeof json.reply !== 'string') {
      throw new Error('Mew returned an empty reply.');
    }

    return {
      reply: json.reply.trim(),
      model: json.model || 'gemini-3.1-flash-lite',
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Mew took too long to reply. Please try again.');
    }
    throw err instanceof Error ? err : new Error('Could not reach Mew right now.');
  } finally {
    clearTimeout(timer);
  }
}

/** Module-specific quick-ask suggestion chips for one-tap chat. */
export function getMewQuickPrompts(lessonId: string): string[] {
  switch (lessonId) {
    case 'm1-points':
      return ['Explain this quadrant', 'FV vs TV rule', 'Exam shortcut'];
    case 'm1-lines':
      return ['How to find TL?', 'Traces HT & VT', 'α vs θ explained'];
    case 'm2-solids':
      return ['Explain this tilt', 'Hidden edge rule', '3-stage method'];
    case 'm3-sections':
      return ['Why true shape ≠ TV?', 'AIP vs AVP rule', 'Explain this cut'];
    case 'm3-dev':
      return ['Parallel vs Radial?', 'Formula for sector Φ', '12 divisions why?'];
    case 'm4-iso':
      return ['Why ×0.8165?', 'Sphere rule?', 'Iso view vs proj'];
    default:
      return ['Explain this view', 'Key formulas', 'Common mistakes'];
  }
}
