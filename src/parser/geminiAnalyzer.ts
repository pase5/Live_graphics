/**
 * Google Gemini AI Custom Question Analyzer (API-only mode).
 *
 * Design principle:
 *   Gemini is used exclusively to extract structured geometric values from
 *   arbitrary natural-language phrasing (including messy scans, OCR typos, or tricky
 *   multi-clause questions). ALL mathematics, 3D transforms, clipping, traces, and
 *   BIS drawings continue to run through our exact deterministic solvers.
 *
 * No local regex fallback is used. If no API key is configured, the user is offline,
 * the request times out, or Gemini returns an error / invalid JSON, this analyzer
 * throws a descriptive Error so the UI surfaces it explicitly.
 */

import type { IsoShapeKind } from '../math/isometric.ts';
import type { SectionParams, SectionRestingMode } from '../math/sections.ts';
import type { SolidKind } from '../math/solids.ts';
import { createEmptyLineConstraints, solveUniversalLine } from '../solvers/universalLineSolver.ts';
import {
  computeGeodesicLength,
  solveImplicitSectionAngle,
  solveRestingFaceIsoscelesTriangle,
} from '../solvers/universalSectionSolver.ts';
import { resolveSolidOrientation } from '../solvers/universalSolidTransformer.ts';
import { extractBaseOrientation, routeModule, sanitizePrompt } from './sanitizeAndRoute.ts';
import type {
  ParsedChip,
  ParsedLessonId,
  ParsedQuestion,
} from './universalParser.ts';

export const GEMINI_STORAGE_KEY = 'lg_gemini_api_key';
export const GEMINI_MODEL_STORAGE_KEY = 'lg_gemini_model';
export const DEFAULT_GEMINI_MODEL = 'gemini-3.1-flash-lite';
const GEMINI_MODEL_FALLBACKS = [
  'gemini-3.1-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-3-flash-preview',
];
const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';

export interface GeminiConfig {
  apiKey?: string;
  model?: string;
  proxyUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export interface AnalyzedQuestionResult extends ParsedQuestion {
  source: 'gemini';
  modelUsed: string;
}

interface RawExtractedPayload {
  lessonId?: ParsedLessonId;
  point?: { label?: string; y?: number | null; z?: number | null };
  line?: {
    labels?: [string, string];
    y1?: number | null;
    z1?: number | null;
    y2?: number | null;
    z2?: number | null;
    ym?: number | null;
    zm?: number | null;
    true_length?: number | null;
    fv_length?: number | null;
    tv_length?: number | null;
    projector_dist?: number | null;
    theta_hp_deg?: number | null;
    phi_vp_deg?: number | null;
    alpha_fv_deg?: number | null;
    beta_tv_deg?: number | null;
    vt_z?: number | null;
    ht_y?: number | null;
    z_trend?: 'ascending' | 'descending' | 'any';
    y_trend?: 'receding' | 'approaching' | 'any';
  };
  solid?: {
    kind?: SolidKind;
    sides?: number;
    rectangular?: boolean;
    baseSize?: number | null;
    baseWidth?: number | null;
    height?: number | null;
    baseAngleDeg?: number | null;
    axisAngleHP?: number | null;
    angleVP?: number | null;
    restingHint?: string | null;
  };
  section?: {
    kind?: SolidKind;
    sides?: number;
    baseSize?: number | null;
    height?: number | null;
    baseAngleDeg?: number | null;
    cutHeight?: number | null;
    cutPlaneOffset?: number | null;
    cutAngleDeg?: number | null;
    cutPlaneMode?: 'AIP' | 'AVP';
    restingMode?: SectionRestingMode;
    targetIsoscelesAltitude?: number | null;
    isDevelopment?: boolean;
    hasGeodesicString?: boolean;
  };
  iso?: {
    shape?: IsoShapeKind;
    useIsoScale?: boolean;
    size?: number | null;
    height?: number | null;
  };
  notes?: string[];
}

const VALID_SOLIDS: SolidKind[] = ['prism', 'pyramid', 'cylinder', 'cone'];
const VALID_ISO_SHAPES: IsoShapeKind[] = [
  'cube', 'prism-square', 'prism-pentagonal', 'prism-hexagonal', 'prism-horizontal',
  'pyramid-square', 'pyramid-pentagonal', 'pyramid-hexagonal', 'frustum-cone',
  'frustum-pyramid', 'cylinder', 'cylinder-horizontal', 'cone', 'sphere',
  'hemisphere', 'hemisphere-down', 'prism-sphere', 'prism-cylinder',
];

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

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function asNum(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

export function getStoredGeminiConfig(): { apiKey: string; model: string } {
  let storedKey = '';
  let storedModel = '';
  try {
    storedKey = globalThis.localStorage?.getItem(GEMINI_STORAGE_KEY)?.trim() ?? '';
    storedModel = globalThis.localStorage?.getItem(GEMINI_MODEL_STORAGE_KEY)?.trim() ?? '';
  } catch {
    // Ignore storage errors (SSR / restricted privacy mode)
  }
  return {
    apiKey: storedKey,
    model: storedModel || DEFAULT_GEMINI_MODEL,
  };
}

export function saveGeminiSettings(apiKey: string, model: string): void {
  try {
    if (apiKey.trim()) globalThis.localStorage?.setItem(GEMINI_STORAGE_KEY, apiKey.trim());
    else globalThis.localStorage?.removeItem(GEMINI_STORAGE_KEY);
    if (model.trim()) globalThis.localStorage?.setItem(GEMINI_MODEL_STORAGE_KEY, model.trim());
    else globalThis.localStorage?.removeItem(GEMINI_MODEL_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function extractJsonObject(text: string): RawExtractedPayload {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace <= firstBrace) {
    throw new Error('Gemini response did not contain a JSON object.');
  }
  return JSON.parse(candidate.slice(firstBrace, lastBrace + 1)) as RawExtractedPayload;
}

function buildResultFromAI(
  raw: string,
  payload: RawExtractedPayload,
  modelUsed: string,
): AnalyzedQuestionResult {
  const normalized = sanitizePrompt(raw);
  const chips: ParsedChip[] = [];
  const derivationSteps: string[] = [];
  const warnings: string[] = (payload.notes ?? []).filter((s) => typeof s === 'string' && s.trim().length > 0);
  const lid = payload.lessonId;

  if (lid === 'm1-points' && payload.point) {
    const label = (payload.point.label || 'P').slice(0, 1).toUpperCase();
    const y = clamp(asNum(payload.point.y) ?? 25, -35, 35);
    const z = clamp(asNum(payload.point.z) ?? 25, -35, 35);
    const quad = y > 0 && z > 0 ? '1st Quadrant' : y < 0 && z > 0 ? '2nd Quadrant' : y < 0 && z < 0 ? '3rd Quadrant' : y > 0 && z < 0 ? '4th Quadrant' : 'On Plane';
    chips.push({ label: 'Point', value: label }, { label: 'HP (z)', value: `${z} mm` }, { label: 'VP (y)', value: `${y} mm` }, { label: 'Quad', value: quad.replace(' Quadrant', '') });
    derivationSteps.push(`${quad}: FV ${z >= 0 ? '↑ above' : '↓ below'} XY; TV ${y >= 0 ? '↓ below' : '↑ above'} XY.`);
    return {
      raw, normalized, routedModule: 'M1_POINTS', lessonId: 'm1-points',
      modeLabel: 'Module 1 · Point (AI)',
      pointParams: { label, x: 0, y, z },
      chips, derivationSteps, warnings, confidence: 'high',
      source: 'gemini', modelUsed,
    };
  }

  if (lid === 'm1-lines' && payload.line) {
    const l = payload.line;
    const labels: [string, string] = Array.isArray(l.labels) && l.labels.length >= 2
      ? [String(l.labels[0]).slice(0, 1).toUpperCase(), String(l.labels[1]).slice(0, 1).toUpperCase()]
      : ['A', 'B'];
    const c = createEmptyLineConstraints(labels);
    c.y1 = asNum(l.y1);
    c.z1 = asNum(l.z1);
    c.y2 = asNum(l.y2);
    c.z2 = asNum(l.z2);
    c.ym = asNum(l.ym);
    c.zm = asNum(l.zm);
    c.true_length = asNum(l.true_length);
    c.fv_length = asNum(l.fv_length);
    c.tv_length = asNum(l.tv_length);
    c.projector_dist = asNum(l.projector_dist);
    c.theta_hp_deg = asNum(l.theta_hp_deg);
    c.phi_vp_deg = asNum(l.phi_vp_deg);
    c.alpha_fv_deg = asNum(l.alpha_fv_deg);
    c.beta_tv_deg = asNum(l.beta_tv_deg);
    c.vt_z = asNum(l.vt_z);
    c.ht_y = asNum(l.ht_y);
    if (l.z_trend) c.z_trend = l.z_trend;
    if (l.y_trend) c.y_trend = l.y_trend;

    const solved = solveUniversalLine(c);
    chips.push(
      { label: 'Line', value: `${labels[0]}${labels[1]}` },
      { label: 'TL', value: `${solved.trueLength.toFixed(1)} mm` },
      { label: 'FVL / TVL', value: `${solved.fvLength.toFixed(1)} / ${solved.tvLength.toFixed(1)}` },
      { label: 'θ / φ', value: `${solved.thetaDeg.toFixed(1)}° / ${solved.phiDeg.toFixed(1)}°` },
    );
    return {
      raw, normalized, routedModule: 'M1_LINES', lessonId: 'm1-lines',
      modeLabel: 'Module 1 · 5-DOF Line (AI)',
      solvedLine: solved,
      lineParams: {
        trueLength: Math.round(clamp(solved.trueLength, 25, 110) * 100) / 100,
        thetaDeg: Math.round(clamp(solved.thetaDeg, 0, 80) * 100) / 100,
        phiDeg: Math.round(clamp(solved.phiDeg, 0, 85) * 100) / 100,
        hA: Math.round(clamp(solved.p1.z, -35, 60) * 100) / 100,
        dA: Math.round(clamp(solved.p1.y, -35, 60) * 100) / 100,
        startX: -Math.round(solved.projectorDist / 2),
      },
      chips, derivationSteps: solved.steps, warnings: [...warnings, ...solved.warnings], confidence: 'high',
      source: 'gemini', modelUsed,
    };
  }

  if ((lid === 'm3-sections' || lid === 'm3-dev') && payload.section) {
    const s = payload.section;
    const kind: SolidKind = VALID_SOLIDS.includes(s.kind as SolidKind) ? (s.kind as SolidKind) : 'pyramid';
    const isCurved = kind === 'cylinder' || kind === 'cone';
    const sides = isCurved ? 4 : clamp(Math.round(asNum(s.sides) ?? 5), 3, 8);
    const baseSize = clamp(asNum(s.baseSize) ?? (isCurved ? 36 : 28), 18, 80);
    const height = clamp(asNum(s.height) ?? 60, 28, 100);
    const restingMode: SectionRestingMode =
      s.restingMode && ['base_on_hp', 'resting_on_triangular_face', 'resting_on_slant_edge', 'freely_suspended_corner'].includes(s.restingMode)
        ? s.restingMode
        : 'base_on_hp';
    const cutPlaneMode: 'AIP' | 'AVP' = s.cutPlaneMode === 'AVP' ? 'AVP' : 'AIP';
    const orientInfo = extractBaseOrientation(sides, normalized);
    const rawBaseAngle = asNum(s.baseAngleDeg);
    const baseAngleDeg = rawBaseAngle !== null ? ((rawBaseAngle % 360) + 360) % 360 : orientInfo.angleDeg;
    const targetAlt = asNum(s.targetIsoscelesAltitude);
    let cutHeight = clamp(asNum(s.cutHeight) ?? Math.round(height / 2), 0, Math.max(20, height - 4));
    let cutAngleDeg = clamp(asNum(s.cutAngleDeg) ?? 35, 0, 75);
    const baseRadius = isCurved ? baseSize / 2 : baseSize / (2 * Math.sin(Math.PI / sides));
    let cutPlaneOffset = 0;
    if (cutPlaneMode === 'AVP') {
      const aiOffset = asNum(s.cutPlaneOffset);
      if (aiOffset !== null) {
        cutPlaneOffset = clamp(aiOffset, -baseRadius * 0.99, baseRadius * 0.99);
      } else {
        const frontM = normalized.match(/(\d+(?:\.\d+)?)\s*mm\s+in[\s-]+front\s+of\s+(?:the\s+)?axis/i);
        const behindM = normalized.match(/(\d+(?:\.\d+)?)\s*mm\s+behind\s+(?:the\s+)?axis/i);
        if (frontM) cutPlaneOffset = clamp(Number(frontM[1]), -baseRadius * 0.99, baseRadius * 0.99);
        else if (behindM) cutPlaneOffset = clamp(-Number(behindM[1]), -baseRadius * 0.99, baseRadius * 0.99);
      }
    }
    let targetIsoscelesAltitude: number | undefined;

    if (restingMode === 'resting_on_triangular_face' && targetAlt !== null && targetAlt > 0) {
      const iso = solveRestingFaceIsoscelesTriangle(sides, baseSize, height, targetAlt);
      cutAngleDeg = iso.bestAngleDeg;
      cutHeight = 0;
      targetIsoscelesAltitude = targetAlt;
      derivationSteps.push(iso.derivation);
    } else if (targetAlt !== null && targetAlt > 0 && asNum(s.cutAngleDeg) === null) {
      const imp = solveImplicitSectionAngle(kind, sides, baseSize, height, cutHeight, targetAlt, baseAngleDeg);
      cutAngleDeg = imp.bestAngleDeg;
      derivationSteps.push(imp.derivation);
    } else {
      const cutDesc = cutPlaneMode === 'AVP' ? `d=${cutPlaneOffset.toFixed(1)} mm` : `h=${cutHeight} mm`;
      derivationSteps.push(`AI extracted ${kind} (${isCurved ? `Ø${baseSize}` : `${sides}-gon a=${baseSize}`}, H=${height} mm), rot=${baseAngleDeg}°, ${cutPlaneMode} θ=${cutAngleDeg}°, ${cutDesc}.`);
    }

    if (s.hasGeodesicString) {
      derivationSteps.push(`Shortest geodesic string = ${computeGeodesicLength(kind, sides, baseSize, height, 1).toFixed(1)} mm`);
    }

    const isDev = lid === 'm3-dev' || Boolean(s.isDevelopment);
    const secParams: SectionParams = {
      kind, sides, baseSize, height, baseAngleDeg, cutHeight, cutPlaneOffset, cutAngleDeg, distanceY: 28,
      restingMode, cutPlaneMode, targetIsoscelesAltitude,
    };
    chips.push(
      { label: 'Solid', value: kind[0].toUpperCase() + kind.slice(1) },
      { label: isCurved ? 'Ø' : 'Base', value: `${baseSize} mm` },
      { label: 'Height', value: `${height} mm` },
      { label: 'Rot', value: `${baseAngleDeg}°` },
      { label: 'Cut θ', value: `${cutAngleDeg}°` },
      { label: 'Plane', value: cutPlaneMode === 'AVP' ? `AVP d=${cutPlaneOffset}` : 'AIP' },
    );
    return {
      raw, normalized, routedModule: isDev ? 'M3_DEVELOPMENT' : 'M3_SECTIONS',
      baseOrientation: orientInfo.flag,
      lessonId: isDev ? 'm3-dev' : 'm3-sections',
      modeLabel: isDev ? 'Module 3 · Development (AI)' : `Module 3 · Section ${cutPlaneMode} (AI)`,
      sectionParams: secParams,
      chips, derivationSteps, warnings, confidence: 'high',
      source: 'gemini', modelUsed,
    };
  }

  if (lid === 'm4-iso' && payload.iso) {
    const iso = payload.iso;
    const shape: IsoShapeKind = VALID_ISO_SHAPES.includes(iso.shape as IsoShapeKind) ? (iso.shape as IsoShapeKind) : 'prism-square';
    const useIsoScale = iso.useIsoScale !== false;
    const size = clamp(asNum(iso.size) ?? 46, 20, 80);
    const height = clamp(asNum(iso.height) ?? 58, 25, 100);
    chips.push(
      { label: 'Shape', value: shape },
      { label: 'Mode', value: useIsoScale ? 'Projection (×0.8165)' : 'View (1:1)' },
      { label: 'Size', value: `${size} mm` },
    );
    derivationSteps.push(useIsoScale ? 'Scale = √(2/3) ≈ 0.8165 (spheres keep true radius R).' : 'Scale = 1.0000 (true view).');
    return {
      raw, normalized, routedModule: 'M4_ISOMETRIC', lessonId: 'm4-iso',
      modeLabel: 'Module 4 · Isometric (AI)',
      isoParams: { shape, useIsoScale, size, height },
      chips, derivationSteps, warnings, confidence: 'high',
      source: 'gemini', modelUsed,
    };
  }

  if (lid === 'm2-solids' && payload.solid) {
    const s = payload.solid;
    const kind: SolidKind = VALID_SOLIDS.includes(s.kind as SolidKind) ? (s.kind as SolidKind) : 'pyramid';
    const isCurved = kind === 'cylinder' || kind === 'cone';
    const sides = isCurved ? 4 : clamp(Math.round(asNum(s.sides) ?? 5), 3, 8);
    const baseSize = clamp(asNum(s.baseSize) ?? (isCurved ? 34 : 28), 16, 80);
    const height = clamp(asNum(s.height) ?? 56, 24, 100);
    const orient = resolveSolidOrientation(
      kind, sides, baseSize, height, `${normalized} ${s.restingHint ?? ''}`,
      asNum(s.axisAngleHP), asNum(s.angleVP),
    );
    const orientFlag = extractBaseOrientation(sides, normalized).flag;
    chips.push(
      { label: 'Solid', value: kind[0].toUpperCase() + kind.slice(1) },
      { label: isCurved ? 'Ø' : 'Base', value: `${baseSize} mm` },
      { label: 'Height', value: `${height} mm` },
      { label: 'Tilt', value: `${orient.tiltFromVerticalDeg}°` },
    );
    return {
      raw, normalized, routedModule: routeModule(normalized), baseOrientation: orientFlag,
      lessonId: 'm2-solids',
      modeLabel: 'Module 2 · Solid (AI)',
      solidParams: {
        kind, sides, rectangular: Boolean(s.rectangular),
        baseSize, baseWidth: asNum(s.baseWidth) ?? undefined, height,
        baseAngleDeg: asNum(s.baseAngleDeg) ?? orient.baseRotationDeg,
        tiltDeg: orient.tiltFromVerticalDeg, turnDeg: orient.turnDeg,
        elevationZ: 0, distanceY: 28,
      },
      chips, derivationSteps: orient.derivationSteps, warnings, confidence: 'high',
      source: 'gemini', modelUsed,
    };
  }

  throw new Error('Gemini JSON did not match any supported Engineering Graphics module.');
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

/**
 * Main entry point for Custom Question analysis (Gemini API only):
 *   1. If the user provided a personal API key (config.apiKey or localStorage),
 *      calls Google Gemini generateContent directly.
 *   2. Otherwise, calls the server proxy (`POST /api/analyze`), where GEMINI_API_KEY
 *      is stored safely as a server Secret (never exposed to the browser).
 *   3. Feeds extracted JSON through our exact deterministic mathematical solvers.
 *   4. Throws a descriptive Error on failure (no local regex fallback).
 */
export async function analyzeCustomQuestion(
  raw: string,
  config: GeminiConfig = {},
): Promise<AnalyzedQuestionResult> {
  const stored = getStoredGeminiConfig();
  const apiKey = (config.apiKey ?? stored.apiKey).trim();
  const primaryModel = (config.model ?? stored.model).trim().replace(/^models\//, '') || DEFAULT_GEMINI_MODEL;
  const proxyUrl = config.proxyUrl ?? '/api/analyze';
  const timeoutMs = config.timeoutMs ?? 30_000;
  const fetchFn = config.fetchImpl ?? globalThis.fetch;

  if (typeof fetchFn !== 'function') {
    throw new Error('Fetch API is unavailable in this environment.');
  }

  // Preferred path: secure server-side proxy (GEMINI_API_KEY stays private on server)
  if (!apiKey) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const proxyBody: { question: string; model?: string } = { question: raw.trim() };
      if (config.model?.trim()) {
        proxyBody.model = config.model.trim().replace(/^models\//, '');
      }
      const res = await fetchFn(proxyUrl, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(proxyBody),
      });

      if (!res.ok) {
        let message = `Proxy HTTP ${res.status}`;
        try {
          const errJson = (await res.json()) as { error?: string };
          if (errJson?.error) message = errJson.error;
        } catch {
          try {
            const text = (await res.text()).trim();
            if (text) message = `Proxy HTTP ${res.status}: ${text.slice(0, 220)}`;
          } catch {
            // Ignore body read error
          }
        }
        throw new Error(message);
      }

      const json = (await res.json()) as { content?: string; model?: string };
      if (!json.content || typeof json.content !== 'string') {
        throw new Error('Gemini proxy returned an empty response.');
      }

      const payload = extractJsonObject(json.content);
      return buildResultFromAI(raw, payload, json.model || primaryModel);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error(`Gemini proxy timed out after ${Math.round(timeoutMs / 1000)}s.`);
      }
      throw err instanceof Error ? err : new Error('Gemini proxy request failed.');
    } finally {
      clearTimeout(timer);
    }
  }

  // Optional BYOK path: call Google Gemini directly with user-supplied API key
  const candidates = [primaryModel, ...GEMINI_MODEL_FALLBACKS.filter((m) => m !== primaryModel)];
  let lastError: Error = new Error('Gemini request failed.');

  for (const model of candidates) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const endpoint = `${GEMINI_BASE_URL}/${encodeURIComponent(model)}:generateContent`;
      const res = await fetchFn(endpoint, {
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
              parts: [{ text: raw.trim() }],
            },
          ],
          generationConfig: {
            temperature: 0,
            responseMimeType: 'application/json',
          },
        }),
      });

      if (!res.ok) {
        let detail = '';
        try {
          const bodyText = (await res.text()).trim();
          if (bodyText) detail = `: ${bodyText.slice(0, 220)}`;
        } catch {
          // Ignore body read error
        }
        const err = new Error(`Gemini HTTP ${res.status}${detail}`);
        const isAuthError =
          res.status === 401 ||
          res.status === 403 ||
          (res.status === 400 && /API_KEY_INVALID|API key not valid/i.test(detail));
        if (isAuthError) {
          throw Object.assign(err, { fatal: true });
        }
        lastError = err;
        continue;
      }

      const json = (await res.json()) as GeminiResponseBody;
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
        lastError = new Error('Gemini returned an empty response.');
        continue;
      }

      const payload = extractJsonObject(content);
      return buildResultFromAI(raw, payload, json.modelVersion || model);
    } catch (err) {
      if (err instanceof Error && (err as { fatal?: boolean }).fatal) {
        throw err;
      }
      if (err instanceof Error && err.name === 'AbortError') {
        lastError = new Error(`Gemini (${model}) timed out after ${Math.round(timeoutMs / 1000)}s.`);
        continue;
      }
      lastError = err instanceof Error ? err : new Error('Gemini request failed.');
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError;
}
