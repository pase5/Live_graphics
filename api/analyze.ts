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

### CRITICAL MODULE 3 CONVERSION RULES:
1. BASE ROTATION IN HP (section.baseAngleDeg, 0-360°):
   At 0°, the polygon has a bottom/top horizontal edge parallel to XY (VP) and a rising AIP cutting plane goes left-to-right (theta > 0). Compute the exact rotation angle needed:
   - Triangle (3 sides):
     * Edge parallel to VP: 0 (edge closer to VP: 180)
     * Edge perpendicular to VP: 270 (vertical edge on left, corner pointing right)
   - Square (4 sides):
     * Two edges parallel to VP: 0
     * All edges equally inclined (45°) to VP: 45
   - Pentagon (5 sides):
     * Edge parallel to VP: 0 (edge closer to VP: 36)
     * Edge perpendicular to VP: 270 (vertical edge on left so rising AIP cuts all 5 slant edges cleanly; use 90 only if explicitly "edge on right")
   - Hexagon (6 sides):
     * Two edges/faces parallel to VP: 0
     * Two edges/faces perpendicular to VP (corners on extreme left/right): 30
   - Cylinder / Cone: 0

2. RESTING CONDITION (section.restingMode):
   - "rests on its base on HP": "base_on_hp"
   - "rests on one of its slant faces on HP" / "triangular face on HP": "resting_on_triangular_face"
   - "rests on one of its slant edges on HP": "resting_on_slant_edge"
   - "freely suspended": "freely_suspended_corner"

3. SECTION PLANE (cutPlaneMode, cutAngleDeg, cutHeight, cutPlaneOffset):
   - "inclined at X° to HP" / "perpendicular to VP" / "AIP": cutPlaneMode = "AIP", cutAngleDeg = X, cutPlaneOffset = 0.
   - "inclined at X° to VP" / "perpendicular to HP" / "AVP": cutPlaneMode = "AVP", cutAngleDeg = X.
   - For AIP: set cutHeight = height above base on axis in mm ("bisecting the axis" => height / 2), cutPlaneOffset = 0.
   - For AVP: set cutPlaneOffset = perpendicular distance from axis in mm (positive if "in front of axis", negative if "behind axis", 0 if "passing through axis"), cutHeight = height / 2.

4. TASK MODE (lessonId & isDevelopment):
   - If prompt asks for "development" or "lateral surface": lessonId = "m3-dev", isDevelopment = true.
   - Otherwise ("true shape", "sectional top view", "sectional front view"): lessonId = "m3-sections", isDevelopment = false.
   - Put ALL Module 3 fields (kind, sides, baseSize, height, baseAngleDeg, cutHeight, cutPlaneOffset, cutAngleDeg, cutPlaneMode, restingMode, isDevelopment) inside the "section" object — omit "solid".

Sign conventions (First-Angle Projection):
- Above HP => z > 0, Below HP => z < 0, On HP => z = 0
- In front of VP => y > 0, Behind VP => y < 0, On VP => y = 0
- "elevation" = front view (fv_length), "plan" = top view (tv_length), "ground" = HP, "altitude" = height
- "radius R" => baseSize/diameter = 2*R
- "isometric projection" => useIsoScale = true; "isometric view" => useIsoScale = false`;

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    lessonId: {
      type: 'STRING',
      enum: ['m1-points', 'm1-lines', 'm2-solids', 'm3-sections', 'm3-dev', 'm4-iso'],
    },
    point: {
      type: 'OBJECT',
      properties: {
        label: { type: 'STRING' },
        y: { type: 'NUMBER', nullable: true },
        z: { type: 'NUMBER', nullable: true },
      },
    },
    line: {
      type: 'OBJECT',
      properties: {
        labels: { type: 'ARRAY', items: { type: 'STRING' } },
        y1: { type: 'NUMBER', nullable: true },
        z1: { type: 'NUMBER', nullable: true },
        y2: { type: 'NUMBER', nullable: true },
        z2: { type: 'NUMBER', nullable: true },
        ym: { type: 'NUMBER', nullable: true },
        zm: { type: 'NUMBER', nullable: true },
        true_length: { type: 'NUMBER', nullable: true },
        fv_length: { type: 'NUMBER', nullable: true },
        tv_length: { type: 'NUMBER', nullable: true },
        projector_dist: { type: 'NUMBER', nullable: true },
        theta_hp_deg: { type: 'NUMBER', nullable: true },
        phi_vp_deg: { type: 'NUMBER', nullable: true },
        alpha_fv_deg: { type: 'NUMBER', nullable: true },
        beta_tv_deg: { type: 'NUMBER', nullable: true },
        vt_z: { type: 'NUMBER', nullable: true },
        ht_y: { type: 'NUMBER', nullable: true },
        z_trend: { type: 'STRING', enum: ['ascending', 'descending', 'any'] },
        y_trend: { type: 'STRING', enum: ['receding', 'approaching', 'any'] },
      },
    },
    solid: {
      type: 'OBJECT',
      properties: {
        kind: { type: 'STRING', enum: ['prism', 'pyramid', 'cylinder', 'cone'] },
        sides: { type: 'INTEGER' },
        rectangular: { type: 'BOOLEAN' },
        baseSize: { type: 'NUMBER', nullable: true },
        baseWidth: { type: 'NUMBER', nullable: true },
        height: { type: 'NUMBER', nullable: true },
        baseAngleDeg: { type: 'NUMBER', nullable: true },
        axisAngleHP: { type: 'NUMBER', nullable: true },
        angleVP: { type: 'NUMBER', nullable: true },
        restingHint: { type: 'STRING', nullable: true },
      },
    },
    section: {
      type: 'OBJECT',
      properties: {
        kind: { type: 'STRING', enum: ['prism', 'pyramid', 'cylinder', 'cone'] },
        sides: { type: 'INTEGER' },
        baseSize: { type: 'NUMBER', nullable: true },
        height: { type: 'NUMBER', nullable: true },
        baseAngleDeg: { type: 'NUMBER', nullable: true },
        cutHeight: { type: 'NUMBER', nullable: true },
        cutPlaneOffset: { type: 'NUMBER', nullable: true },
        cutAngleDeg: { type: 'NUMBER', nullable: true },
        cutPlaneMode: { type: 'STRING', enum: ['AIP', 'AVP'] },
        restingMode: {
          type: 'STRING',
          enum: ['base_on_hp', 'resting_on_triangular_face', 'resting_on_slant_edge', 'freely_suspended_corner'],
        },
        targetIsoscelesAltitude: { type: 'NUMBER', nullable: true },
        isDevelopment: { type: 'BOOLEAN' },
        hasGeodesicString: { type: 'BOOLEAN' },
      },
      required: [
        'kind', 'sides', 'baseSize', 'height', 'baseAngleDeg',
        'cutHeight', 'cutPlaneOffset', 'cutAngleDeg', 'cutPlaneMode',
        'restingMode', 'isDevelopment',
      ],
    },
    iso: {
      type: 'OBJECT',
      properties: {
        shape: {
          type: 'STRING',
          enum: [
            'cube', 'prism-square', 'prism-pentagonal', 'prism-hexagonal', 'prism-horizontal',
            'pyramid-square', 'pyramid-pentagonal', 'pyramid-hexagonal', 'frustum-cone',
            'frustum-pyramid', 'cylinder', 'cylinder-horizontal', 'cone', 'sphere',
            'hemisphere', 'hemisphere-down', 'prism-sphere', 'prism-cylinder',
          ],
        },
        useIsoScale: { type: 'BOOLEAN' },
        size: { type: 'NUMBER', nullable: true },
        height: { type: 'NUMBER', nullable: true },
      },
    },
    notes: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: ['lessonId'],
};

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
            responseSchema: RESPONSE_SCHEMA,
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
