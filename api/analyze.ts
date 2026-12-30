/**
 * Vercel Serverless Function: POST /api/analyze
 *
 * Keeps GEMINI_API_KEY strictly on the server (set as a Secret in Vercel).
 * Accepts { question: string, model?: string } and returns { content: string, model: string }.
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
const MAX_QUESTION_LENGTH = 4000;
const REQUEST_TIMEOUT_MS = 8_000;

const SYSTEM_PROMPT = `You are a strict JSON extractor for KTU Engineering Graphics (GMEST103 / EST 110 / N.D. Bhatt / K.C. John) problems.
Extract ONLY the numeric values and geometric enums present in the question. Return ONLY a single valid JSON object (no prose, no markdown fences).

Schema (include only the matching module object):
{
  "lessonId": "m1-points" | "m1-lines" | "m2-solids" | "m3-sections" | "m3-dev" | "m4-iso",
  "point": { "label": "P", "y": number|null, "z": number|null },
  "line": {
    "labels": ["A","B"],
    "y1": number|null, "z1": number|null, "y2": number|null, "z2": number|null,
    "ym": number|null, "zm": number|null,
    "true_length": number|null, "fv_length": number|null, "tv_length": number|null,
    "projector_dist": number|null,
    "theta_hp_deg": number|null, "phi_vp_deg": number|null,
    "alpha_fv_deg": number|null, "beta_tv_deg": number|null,
    "vt_z": number|null, "ht_y": number|null,
    "z_trend": "ascending"|"descending"|"any",
    "y_trend": "receding"|"approaching"|"any"
  },
  "solid": {
    "kind": "prism"|"pyramid"|"cylinder"|"cone",
    "sides": number, "rectangular": boolean,
    "baseSize": number|null, "baseWidth": number|null, "height": number|null,
    "baseAngleDeg": number|null, "axisAngleHP": number|null, "angleVP": number|null,
    "restingHint": string|null
  },
  "section": {
    "kind": "prism"|"pyramid"|"cylinder"|"cone",
    "sides": number, "baseSize": number|null, "height": number|null,
    "baseAngleDeg": number|null, "cutHeight": number|null, "cutAngleDeg": number|null,
    "cutPlaneMode": "AIP"|"AVP",
    "restingMode": "base_on_hp"|"resting_on_triangular_face"|"resting_on_slant_edge"|"freely_suspended_corner",
    "targetIsoscelesAltitude": number|null,
    "isDevelopment": boolean,
    "hasGeodesicString": boolean
  },
  "iso": {
    "shape": "cube"|"prism-square"|"prism-pentagonal"|"prism-hexagonal"|"prism-horizontal"|"pyramid-square"|"pyramid-pentagonal"|"pyramid-hexagonal"|"frustum-cone"|"frustum-pyramid"|"cylinder"|"cylinder-horizontal"|"cone"|"sphere"|"hemisphere"|"hemisphere-down"|"prism-sphere"|"prism-cylinder",
    "useIsoScale": boolean, "size": number|null, "height": number|null
  },
  "notes": string[]
}

Sign conventions (First-Angle Projection):
- Above HP => z > 0, Below HP => z < 0, On HP => z = 0
- In front of VP => y > 0, Behind VP => y < 0, On VP => y = 0
- "elevation" = front view (fv_length), "plan" = top view (tv_length), "ground" = HP, "altitude" = height
- "radius R" => baseSize/diameter = 2*R
- "bisecting the axis" => cutHeight = height/2
- "two sides parallel to VP" => baseAngleDeg = 0; "two sides perpendicular to VP" => baseAngleDeg = 180/sides
- "isometric projection" => useIsoScale = true; "isometric view" => useIsoScale = false`;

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

  const question = typeof body.question === 'string' ? body.question.trim() : '';
  if (!question) {
    sendJson(res, 400, { error: 'Missing "question" text.' });
    return;
  }
  if (question.length > MAX_QUESTION_LENGTH) {
    sendJson(res, 400, { error: `Question exceeds ${MAX_QUESTION_LENGTH} characters.` });
    return;
  }

  const envModel = (process.env.GEMINI_MODEL ?? process.env.VITE_GEMINI_MODEL ?? '').trim();
  const reqModel = typeof body.model === 'string' ? body.model.trim().replace(/^models\//, '') : '';
  const safeReqModel = reqModel && /^[a-zA-Z0-9._-]+$/.test(reqModel) ? reqModel : '';
  const primaryModel = (safeReqModel || envModel || DEFAULT_GEMINI_MODEL).replace(/^models\//, '');
  const candidates = [primaryModel, ...GEMINI_MODEL_FALLBACKS.filter((m) => m !== primaryModel)];

  let lastStatus = 502;
  let lastError = 'Gemini request failed.';

  for (const model of candidates) {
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
            parts: [{ text: SYSTEM_PROMPT }],
          },
          contents: [
            {
              role: 'user',
              parts: [{ text: question }],
            },
          ],
          generationConfig: {
            temperature: 0,
            responseMimeType: 'application/json',
          },
        }),
      });

      if (!upstream.ok) {
        let detail = '';
        try {
          const text = (await upstream.text()).trim();
          if (text) detail = `: ${text.slice(0, 220)}`;
        } catch {
          // Ignore body read failure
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
        continue;
      }

      const json = (await upstream.json()) as GeminiResponseBody;
      const parts = json.candidates?.[0]?.content?.parts ?? [];
      const nonThoughtText = parts
        .filter((p) => !p.thought && typeof p.text === 'string')
        .map((p) => p.text)
        .join('\n')
        .trim();
      const content =
        nonThoughtText ||
        parts
          .filter((p) => typeof p.text === 'string')
          .map((p) => p.text)
          .join('\n')
          .trim();

      if (!content) {
        lastStatus = 502;
        lastError = 'Gemini returned an empty response.';
        continue;
      }

      sendJson(res, 200, { content, model: json.modelVersion || model });
      return;
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        lastStatus = 504;
        lastError = `Gemini (${model}) timed out.`;
      } else {
        lastStatus = 502;
        lastError = err instanceof Error ? err.message : 'Gemini request failed.';
      }
    } finally {
      clearTimeout(timer);
    }
  }

  sendJson(res, lastStatus, { error: lastError });
}
