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

### CRITICAL MODULE ROUTING RULE:
- Populate ONLY the ONE object matching lessonId and set the other four module objects to null:
  * "m1-points"   -> fill point (set line, solid, section, iso to null)
  * "m1-lines"    -> fill line  (set point, solid, section, iso to null). Put ALL line end coordinates (y1, z1, y2, z2), midpoint (ym, zm), lengths (true_length, fv_length, tv_length), angles (theta_hp_deg, phi_vp_deg, alpha_fv_deg, beta_tv_deg), traces (vt_z, ht_y), and trends (z_trend, y_trend) inside line — NEVER put end A inside point!
  * "m2-solids"   -> fill solid (set point, line, section, iso to null)
  * "m3-sections" or "m3-dev" -> fill section (set point, line, solid, iso to null). Put ALL Module 3 fields inside section.
  * "m4-iso"      -> fill iso   (set point, line, solid, section to null)

### CRITICAL MODULE 1 LINE RULES (line):
- End A ("above HP" => z1 > 0, "below HP" => z1 < 0, "in front of VP" => y1 > 0, "behind VP" => y1 < 0).
- End B ("above HP" => z2 > 0, "in front of VP" => y2 > 0, etc.).
- "inclined at X° to HP" => theta_hp_deg = X; "inclined at Y° to VP" => phi_vp_deg = Y.
- "elevation" / "front view" length => fv_length; "plan" / "top view" length => tv_length.
- "further above HP" / "away from HP" / "ascending" => z_trend = "ascending"; "closer to HP" / "descending" => z_trend = "descending".
- "further in front of VP" / "away from VP" / "receding" => y_trend = "receding"; "closer to VP" / "approaching" => y_trend = "approaching".
- Use null for any unknown numeric field (NEVER guess or default to 0).

### CRITICAL MODULE 2 SOLID RULES (solid):
- Set rectangular = false unless prompt explicitly mentions "rectangular" or two distinct base dimensions (e.g. "40 mm x 20 mm"). Set baseWidth = null when rectangular = false.
- restingOn:
  * "base_edge"   : rests on one of its base edges / sides on HP (default for prisms/pyramids when edge is on HP)
  * "base_corner" : rests on one of its base corners / points on HP
  * "slant_edge"  : rests on one of its slant edges / generators on HP
  * "slant_face"  : rests on one of its triangular / slant faces on HP
- thetaHP: axis inclination to HP in degrees (e.g. 45).
- vpAngleTarget:
  * "resting_edge"  : when the prompt says "the resting edge / side / base edge is inclined at X° to VP"
  * "axis_apparent" : when the prompt says "the top view of the axis / plan of axis makes X° to VP / appears inclined at X° to VP"
  * "axis_true"     : when the prompt says "the axis is inclined at X° to VP" (true angle φ)
- vpAngleDeg: the numeric VP inclination angle X° (null if unspecified).
- closerToVP:
  * "apex_or_top"  : when prompt says "apex closer to VP / nearer to VP / top base closer to VP / away from viewer"
  * "resting_base" : when prompt says "base closer to VP / nearer to VP"
  * "unspecified"  : otherwise.

### CRITICAL MODULE 3 CONVERSION RULES (section):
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
      nullable: true,
      properties: {
        label: { type: 'STRING' },
        y: { type: 'NUMBER', nullable: true },
        z: { type: 'NUMBER', nullable: true },
      },
      required: ['label', 'y', 'z'],
    },
    line: {
      type: 'OBJECT',
      nullable: true,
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
      required: [
        'labels', 'y1', 'z1', 'y2', 'z2', 'ym', 'zm',
        'true_length', 'fv_length', 'tv_length', 'projector_dist',
        'theta_hp_deg', 'phi_vp_deg', 'alpha_fv_deg', 'beta_tv_deg',
        'vt_z', 'ht_y', 'z_trend', 'y_trend',
      ],
    },
    solid: {
      type: 'OBJECT',
      nullable: true,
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
        restingOn: { type: 'STRING', enum: ['base_edge', 'base_corner', 'slant_edge', 'slant_face'] },
        vpAngleTarget: { type: 'STRING', enum: ['axis_true', 'axis_apparent', 'resting_edge'] },
        vpAngleDeg: { type: 'NUMBER', nullable: true },
        closerToVP: { type: 'STRING', enum: ['apex_or_top', 'resting_base', 'unspecified'] },
        restingHint: { type: 'STRING', nullable: true },
      },
      required: [
        'kind', 'sides', 'rectangular', 'baseSize', 'baseWidth',
        'height', 'baseAngleDeg', 'axisAngleHP', 'angleVP',
        'restingOn', 'vpAngleTarget', 'vpAngleDeg', 'closerToVP',
      ],
    },
    section: {
      type: 'OBJECT',
      nullable: true,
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
      nullable: true,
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
      required: ['shape', 'useIsoScale', 'size', 'height'],
    },
    notes: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: ['lessonId', 'point', 'line', 'solid', 'section', 'iso'],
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
          if (upstream.status === 503 || upstream.status === 429) {
            sawTransient = true;
            if (attempt === 0) {
              await new Promise((r) => setTimeout(r, 800));
              continue;
            }
          }
          break; // Switch to fallback model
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
          break;
        }

        sendJson(res, 200, { content, model: json.modelVersion || model });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          sawTransient = true;
          lastStatus = 504;
          lastError = `Gemini (${model}) timed out.`;
        } else {
          lastStatus = 502;
          lastError = err instanceof Error ? err.message : 'Gemini request failed.';
        }
        break;
      } finally {
        clearTimeout(timer);
      }
    }
  }

  sendJson(res, lastStatus, {
    error: sawTransient
      ? 'AI parser temporarily busy — please try again in a few seconds.'
      : lastError,
  });
}
