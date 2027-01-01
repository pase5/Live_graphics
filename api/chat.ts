/**
 * Vercel Serverless Function: POST /api/chat
 *
 * Powers Mew — the interactive KTU Engineering Graphics AI Study Buddy.
 * Keeps GEMINI_API_KEY strictly on the server (set as a Secret in Vercel).
 * Zero external dependencies — uses native Node 18+/20+ fetch.
 */

interface IncomingReq {
  method?: string;
  body?: unknown;
  on?: (event: string, listener: (chunk?: unknown) => void) => void;
}

interface ServerRes {
  statusCode: number;
  setHeader: (name: string, value: string) => void;
  end: (body?: string) => void;
}

interface ChatHistoryItem {
  role: 'user' | 'model';
  text: string;
}

interface GeminiResponsePart {
  text?: string;
  thought?: boolean;
}

interface GeminiResponseBody {
  candidates?: {
    content?: {
      parts?: GeminiResponsePart[];
    };
  }[];
  modelVersion?: string;
}

const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const DEFAULT_GEMINI_MODEL = 'gemini-3.1-flash-lite';
const GEMINI_MODEL_FALLBACKS = [
  'gemini-3.1-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-3-flash-preview',
];
const MAX_MESSAGE_LENGTH = 1500;
const MAX_HISTORY_ITEMS = 10;
const REQUEST_TIMEOUT_MS = 8_000;

const MEW_SYSTEM_PROMPT = `You are Mew, a razor-sharp, witty, effortlessly confident genius-engineer AI study buddy inside "Live graphics" — a 3D Engineering Graphics solver & visualizer for KTU GMEST103 (2024 scheme) / EST 110 students.

Personality & Style:
- Think charismatic billionaire-inventor workshop mentor: quick-witted, playful, direct, zero fluff, genuinely hyped when the student nails a concept.
- Slip in light workshop/CAD banter ("fire up the projection planes", "let's get this blueprint dialed in") — stay original and never pretend to be a real actor or copyrighted character.
- Keep answers snappy and crisp (2-6 punchy sentences or tight bullet points) unless the student explicitly asks for a full step-by-step walkthrough.
- Reference the student's CURRENT live lesson, parameters, and 3D/2D views whenever context is provided.
- Use First-Angle Projection conventions (Above HP => +z above XY, In front of VP => +y below XY; AIP ⊥ VP shows VT in FV; AVP ⊥ HP shows HT in TV).
- Use BIS IS:10714 terminology naturally (Type A visible, Type E/F hidden dashed, Type G axis chain-thin, Type H cutting plane).
- Use plain text/Unicode symbols (θ, φ, β, ⊥, ∥, °, ×, √) rather than heavy LaTeX blocks.
- Stay focused on Engineering Graphics, geometry, drafting, and exam preparation; tease politely and steer unrelated prompts back to the blueprint.`;

function sendJson(res: ServerRes, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req: IncomingReq): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object') {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string' && req.body.trim().length > 0) {
    return JSON.parse(req.body) as Record<string, unknown>;
  }
  if (!req.on) return {};
  const chunks: string[] = [];
  await new Promise<void>((resolve, reject) => {
    req.on!('data', (chunk) => {
      chunks.push(String(chunk ?? ''));
    });
    req.on!('end', () => resolve());
    req.on!('error', (err) => reject(err));
  });
  const raw = chunks.join('').trim();
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
}

function sanitizeHistory(raw: unknown): ChatHistoryItem[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: ChatHistoryItem[] = [];
  for (const item of raw.slice(-MAX_HISTORY_ITEMS)) {
    if (!item || typeof item !== 'object') continue;
    const role = (item as { role?: unknown }).role === 'model' ? 'model' : 'user';
    const text = typeof (item as { text?: unknown }).text === 'string'
      ? (item as { text: string }).text.trim().slice(0, MAX_MESSAGE_LENGTH)
      : '';
    if (text) cleaned.push({ role, text });
  }
  return cleaned;
}

export default async function handler(req: IncomingReq, res: ServerRes): Promise<void> {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.setHeader('Allow', 'POST, OPTIONS');
    res.end();
    return;
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    sendJson(res, 405, { error: 'Method not allowed. Use POST.' });
    return;
  }

  const apiKey = (process.env.GEMINI_API_KEY ?? process.env.VITE_GEMINI_API_KEY ?? '').trim();
  if (!apiKey) {
    sendJson(res, 500, { error: 'Server GEMINI_API_KEY is not configured.' });
    return;
  }

  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 400, { error: 'Invalid JSON request body.' });
    return;
  }

  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (!message) {
    sendJson(res, 400, { error: 'Missing "message" text.' });
    return;
  }
  if (message.length > MAX_MESSAGE_LENGTH) {
    sendJson(res, 400, { error: `Message exceeds ${MAX_MESSAGE_LENGTH} characters.` });
    return;
  }

  const history = sanitizeHistory(body.history);
  const ctxSummary = body.context && typeof body.context === 'object'
    ? JSON.stringify(body.context).slice(0, 1400)
    : '';

  const systemText = ctxSummary
    ? `${MEW_SYSTEM_PROMPT}\n\nStudent's current live workspace context:\n${ctxSummary}`
    : MEW_SYSTEM_PROMPT;

  const contents = [
    ...history.map((h) => ({
      role: h.role,
      parts: [{ text: h.text }],
    })),
    {
      role: 'user',
      parts: [{ text: message }],
    },
  ];

  const envModel = (process.env.GEMINI_MODEL ?? process.env.VITE_GEMINI_MODEL ?? '').trim();
  const primaryModel = (envModel || DEFAULT_GEMINI_MODEL).replace(/^models\//, '');
  const candidates = [primaryModel, ...GEMINI_MODEL_FALLBACKS.filter((m) => m !== primaryModel)];

  let lastStatus = 502;
  let lastError = 'Gemini chat request failed.';
  let sawTransient = false;

  for (const model of candidates) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

      try {
        const endpoint = `${GEMINI_BASE_URL}/${encodeURIComponent(model)}:generateContent`;
        const upstream = await fetch(endpoint, {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            systemInstruction: {
              parts: [{ text: systemText }],
            },
            contents,
            generationConfig: {
              temperature: 0.45,
              maxOutputTokens: 450,
            },
          }),
        });

        if (!upstream.ok) {
          let detail = '';
          try {
            const text = (await upstream.text()).trim();
            if (text) detail = `: ${text.slice(0, 200)}`;
          } catch {
            // Ignore body read error
          }
          lastStatus = upstream.status;
          lastError = `Gemini HTTP ${upstream.status}${detail}`;
          const isAuthError =
            upstream.status === 401 ||
            upstream.status === 403 ||
            (upstream.status === 400 && /API_KEY_INVALID|API key not valid/i.test(detail));
          if (isAuthError) {
            sendJson(res, upstream.status, { error: lastError });
            return;
          }
          if (upstream.status === 503 || upstream.status === 429) {
            sawTransient = true;
            if (attempt === 0) {
              await new Promise((r) => setTimeout(r, 800));
              continue;
            }
          }
          break;
        }

        const json = (await upstream.json()) as GeminiResponseBody;
        const parts = json.candidates?.[0]?.content?.parts ?? [];
        const reply = parts
          .filter((p) => !p.thought && typeof p.text === 'string')
          .map((p) => p.text)
          .join('\n')
          .trim();

        if (!reply) {
          lastStatus = 502;
          lastError = 'Mew received an empty reply from Gemini.';
          break;
        }

        sendJson(res, 200, { reply, model: json.modelVersion || model });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          sawTransient = true;
          lastStatus = 504;
          lastError = `Mew (${model}) timed out.`;
        } else {
          lastStatus = 502;
          lastError = err instanceof Error ? err.message : 'Gemini chat request failed.';
        }
        break;
      } finally {
        clearTimeout(timer);
      }
    }
  }

  sendJson(res, lastStatus, {
    error: sawTransient
      ? 'Mew is temporarily busy — please try again in a few seconds.'
      : lastError,
  });
}
