/**
 * Universal Semantic Token & Clause Parser
 * Aligned with universal_engineering_graphics_solver_specification.md (Section 3)
 *
 * Normalizes synonyms (ground↔HP, elevation↔front view, plan↔top view,
 * altitude↔height, AIP/AVP, deg/°, Ø/dia), parses arbitrary textbook & exam
 * wording across ALL modules, and delegates to the 4 universal mathematical
 * solvers to return exact solved parameters + step-by-step derivation!
 */

import type { IsoParams, IsoShapeKind } from '../math/isometric.ts';
import type { LineParams, PointParams } from '../math/pointsLines.ts';
import type { SectionParams } from '../math/sections.ts';
import type { SolidKind, SolidParams } from '../math/solids.ts';
import {
  createEmptyLineConstraints,
  solveUniversalLine,
  type SolvedLine3D,
} from '../solvers/universalLineSolver.ts';
import {
  computeGeodesicLength,
  solveImplicitSectionAngle,
  solveRestingFaceIsoscelesTriangle,
} from '../solvers/universalSectionSolver.ts';
import { resolveBaseRotationAngle, resolveSolidOrientation } from '../solvers/universalSolidTransformer.ts';

export type ParsedLessonId =
  | 'm1-points'
  | 'm1-lines'
  | 'm2-solids'
  | 'm3-sections'
  | 'm3-dev'
  | 'm4-iso';

export interface ParsedChip {
  label: string;
  value: string;
}

export interface ParsedQuestion {
  raw: string;
  normalized: string;
  lessonId: ParsedLessonId;
  modeLabel: string;
  pointParams?: Partial<PointParams>;
  lineParams?: Partial<LineParams>;
  solvedLine?: SolvedLine3D;
  solidParams?: Partial<SolidParams>;
  sectionParams?: Partial<SectionParams>;
  isoParams?: Partial<IsoParams>;
  chips: ParsedChip[];
  derivationSteps: string[];
  warnings: string[];
  confidence: 'high' | 'medium' | 'low';
}

export interface SampleQuestion {
  tag: string;
  text: string;
}

export const SAMPLE_QUESTIONS: SampleQuestion[] = [
  {
    tag: 'M1 · Point Q3',
    text: 'A point P is 25 mm below HP and 30 mm behind VP.',
  },
  {
    tag: 'M1 · Midpoint',
    text: 'A line AB 90 mm long has its midpoint M 60 mm above HP and 50 mm in front of VP. It is inclined at 30° to HP and 45° to VP.',
  },
  {
    tag: 'M1 · Multi-Quad',
    text: 'Line RS 90 mm long has end R 10 mm above HP and 15 mm in front of VP, inclined at 30° to HP and 45° to VP with end S in 2nd quadrant.',
  },
  {
    tag: 'M2 · Slant Face',
    text: 'A pentagonal pyramid of base side 28 mm and altitude 60 mm rests on HP on one of its slant faces with its axis inclined at 30° to VP.',
  },
  {
    tag: 'M2 · Suspended',
    text: 'A hexagonal pyramid of base edge 25 mm and axis height 60 mm is freely suspended from one of its base corners.',
  },
  {
    tag: 'M3 · Implicit Cut',
    text: 'A pentagonal pyramid of base 30 mm and height 65 mm resting on HP is cut by an AIP such that the true shape is an isosceles triangle of altitude 45 mm.',
  },
  {
    tag: 'M3 · Cone Sec',
    text: 'A cone of base diameter 40 mm and height 62 mm rests on ground and is cut by a section plane inclined at 40° to HP bisecting the axis.',
  },
  {
    tag: 'M3 · Dev + String',
    text: 'Draw the development of a cylinder of dia 36 mm and height 58 mm cut at 30° to HP, 32 mm above base, showing shortest string.',
  },
  {
    tag: 'M4 · Iso Combo',
    text: 'Draw the isometric projection of a sphere resting centrally on a square prism of base 46 mm and height 58 mm.',
  },
];

const SYNONYMS: [RegExp, string][] = [
  [/\bground(?:\s+plane)?\b/gi, 'HP'],
  [/\belevation\b/gi, 'front view'],
  [/\bplan\b/gi, 'top view'],
  [/\baltitude\b/gi, 'height'],
  [/\bpicture\s+plane\b/gi, 'PP'],
  [/\bstation\s+point\b/gi, 'SP'],
  [/\bhorizontal\s+trace\b/gi, 'HT'],
  [/\bvertical\s+trace\b/gi, 'VT'],
  [/\bauxiliary\s+inclined\s+plane\b/gi, 'AIP'],
  [/\bauxiliary\s+vertical\s+plane\b/gi, 'AVP'],
  [/\bin-front\b/gi, 'in front'],
  [/°|deg(?:rees?)?|º/gi, ' deg '],
  [/∅|ø|\bdia(?:meter)?\b/gi, ' diameter '],
  [/\bmm\b/gi, ' mm '],
];

/**
 * Strips LaTeX math wrappers (`$`, `\text{...}`, `\mathrm{...}`, `^\circ`, etc.)
 * before synonym normalization & regex parsing so inputs like `$30\text{ mm}$`
 * and `$\theta = 45^\circ$` parse accurately instead of falling back to defaults.
 */
export function sanitizePrompt(raw: string): string {
  return raw
    .replace(/\r?\n|\r/g, ' ')
    .replace(/\$\$/g, ' ')
    .replace(/\$/g, ' ')
    .replace(/\\(?:text|mathrm|mathbf|mathit|operatorname|left|right)\s*\{([^}]*)\}/g, ' $1 ')
    .replace(/\^\s*\{\s*\\circ\s*\}/g, ' deg ')
    .replace(/\^\s*\\circ/g, ' deg ')
    .replace(/\\circ/g, ' deg ')
    .replace(/\\times/g, '×')
    .replace(/\\(?:varnothing|emptyset)/g, ' diameter ')
    .replace(/\\perp/g, ' perpendicular ')
    .replace(/\\parallel/g, ' parallel ')
    .replace(/\\theta/g, ' theta ')
    .replace(/\\phi/g, ' phi ')
    .replace(/\\alpha/g, ' alpha ')
    .replace(/\\beta/g, ' beta ')
    .replace(/\\deg/g, ' deg ')
    .replace(/[{}]/g, ' ')
    .replace(/\\/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizePrompt(raw: string): string {
  let out = sanitizePrompt(raw);
  for (const [pattern, replacement] of SYNONYMS) {
    out = out.replace(pattern, replacement);
  }
  return out.replace(/\s+/g, ' ').trim();
}

function num(pattern: RegExp, text: string): number | null {
  const m = text.match(pattern);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function detectPolygon(t: string): { sides: number; rectangular: boolean; label: string } | null {
  // Prefer polygon modifier directly attached to "pyramid" or "prism" so phrases like
  // "triangular face" or "isosceles triangle" never override "pentagonal pyramid"!
  const attached = t.match(/\b(triang(?:le|ular)|rectang(?:le|ular)|cuboid|square|cube|pentag(?:on|onal)|hexag(?:on|onal)|heptag(?:on|onal)|octag(?:on|onal))\s+(?:right\s+)?(?:regular\s+)?(?:pyramid|prism)\b/);
  const src = attached ? attached[1] : t;
  if (/octag(on|onal)/.test(src)) return { sides: 8, rectangular: false, label: 'Octagonal' };
  if (/heptag(on|onal)/.test(src)) return { sides: 7, rectangular: false, label: 'Heptagonal' };
  if (/hexag(on|onal)/.test(src)) return { sides: 6, rectangular: false, label: 'Hexagonal' };
  if (/pentag(on|onal)/.test(src)) return { sides: 5, rectangular: false, label: 'Pentagonal' };
  if (/rectang(le|ular)|cuboid/.test(src)) return { sides: 4, rectangular: true, label: 'Rectangular' };
  if (/square|cube/.test(src)) return { sides: 4, rectangular: false, label: 'Square' };
  if (/triang(le|ular)/.test(src)) return { sides: 3, rectangular: false, label: 'Triangular' };
  return null;
}

function detectSolidKind(t: string): SolidKind | null {
  if (/cylinder|cylindrical/.test(t)) return 'cylinder';
  if (/cone|conical/.test(t)) return 'cone';
  if (/pyramid/.test(t)) return 'pyramid';
  if (/prism|cube|cuboid/.test(t)) return 'prism';
  return null;
}

function detectHeight(t: string): number | null {
  const patterns = [
    /(?:axis\s+height|axis\s+length|height|axis|length)\s*(?:of|is|=|:)?\s*(\d+(?:\.\d+)?)\s*(?:mm|cm)?/,
    /(\d+(?:\.\d+)?)\s*(?:mm|cm)?\s*(?:high|tall|long\s+axis)/,
  ];
  for (const p of patterns) {
    const v = num(p, t);
    if (v !== null) return v;
  }
  return null;
}

function detectBaseSize(t: string, isCurved: boolean): { size: number | null; width: number | null; fromRadius: boolean } {
  const rect = t.match(/(\d+(?:\.\d+)?)\s*(?:mm)?\s*[x×]\s*(\d+(?:\.\d+)?)\s*(?:mm)?/);
  if (rect && !isCurved) {
    const a = Number(rect[1]);
    const b = Number(rect[2]);
    if (a > 0 && b > 0) return { size: Math.max(a, b), width: Math.min(a, b), fromRadius: false };
  }
  if (isCurved) {
    const dia = num(/(?:base\s+)?diameter\s*(?:of|is|=|:)?\s*(\d+(?:\.\d+)?)\s*(?:mm|cm)?/, t);
    if (dia !== null) return { size: dia, width: null, fromRadius: false };
    const rad = num(/(?:base\s+)?radius\s*(?:of|is|=|:)?\s*(\d+(?:\.\d+)?)\s*(?:mm|cm)?/, t);
    if (rad !== null) return { size: rad * 2, width: null, fromRadius: true };
  }
  const edge = num(/(?:base\s+edge|base\s+side|base\s+size|side\s+of\s+(?:the\s+)?base|edge\s+of\s+(?:the\s+)?base|side|edge|base)\s*(?:of|is|=|:)?\s*(\d+(?:\.\d+)?)\s*(?:mm|cm)?/, t);
  if (edge !== null) return { size: edge, width: null, fromRadius: false };
  const anyDia = num(/diameter\s*(?:of|is|=|:)?\s*(\d+(?:\.\d+)?)/, t);
  if (anyDia !== null) return { size: anyDia, width: null, fromRadius: false };
  return { size: null, width: null, fromRadius: false };
}

function detectAngleTo(plane: 'hp' | 'vp', t: string): number | null {
  const pl = plane === 'hp' ? 'h\\.?p\\.?' : 'v\\.?p\\.?';
  const patterns = [
    new RegExp(`(\\d+(?:\\.\\d+)?)\\s*deg\\s*(?:to|with)\\s*(?:the\\s*)?${pl}`),
    new RegExp(`(?:inclined|angle|making)\\s*(?:at|of)?\\s*(\\d+(?:\\.\\d+)?)\\s*deg\\s*(?:to|with)?\\s*(?:the\\s*)?${pl}`),
    new RegExp(`${pl}\\s*(?:by|at|=|:)?\\s*(\\d+(?:\\.\\d+)?)\\s*deg`),
  ];
  for (const p of patterns) {
    const val = num(p, t);
    if (val !== null && val >= 0 && val <= 90) return val;
  }
  return null;
}

function parseSignedPlaneDistance(clause: string, plane: 'hp' | 'vp'): number | null {
  if (plane === 'hp') {
    const above = num(/(\d+(?:\.\d+)?)\s*(?:mm|cm)?\s*above\s*(?:the\s*)?h\.?p\.?/, clause);
    if (above !== null) return above;
    const below = num(/(\d+(?:\.\d+)?)\s*(?:mm|cm)?\s*below\s*(?:the\s*)?h\.?p\.?/, clause);
    if (below !== null) return -below;
    if (/\b(?:on|in)\s*(?:the\s*)?h\.?p\.?\b/.test(clause)) return 0;
  } else {
    const front = num(/(\d+(?:\.\d+)?)\s*(?:mm|cm)?\s*in[\s-]+front\s*of\s*(?:the\s*)?v\.?p\.?/, clause);
    if (front !== null) return front;
    const behind = num(/(\d+(?:\.\d+)?)\s*(?:mm|cm)?\s*behind\s*(?:the\s*)?v\.?p\.?/, clause);
    if (behind !== null) return -behind;
    if (/\b(?:on|in)\s*(?:the\s*)?v\.?p\.?\b/.test(clause)) return 0;
  }
  return null;
}

export function parseCustomQuestion(raw: string): ParsedQuestion {
  const cleaned = raw.trim();
  const normalized = normalizePrompt(cleaned);
  const t = normalized.toLowerCase();
  const warnings: string[] = [];
  const chips: ParsedChip[] = [];
  const derivationSteps: string[] = [];

  if (!cleaned) {
    return {
      raw: cleaned,
      normalized,
      lessonId: 'm2-solids',
      modeLabel: 'Waiting for question…',
      chips: [],
      derivationSteps: [],
      warnings: ['Type or pick a textbook/exam question to solve and visualize.'],
      confidence: 'low',
    };
  }

  if (/through[- ]?hole|penetrat/.test(t)) {
    warnings.push('Through-hole / penetration cuts are excluded from GMEST103 (2024 scheme); showing base solid.');
  }
  if (/perspective/.test(t)) {
    warnings.push('Perspective projection is outside GMEST103 ESE (2024 scheme); showing closest Isometric view.');
  }

  // ── 1. Module 4: Isometric ──
  if (/\biso(?:metric)?\b|\bsphere\b|\bhemisphere\b/.test(t) && !/cut\s+by|section\s+plane|development|\baip\b/.test(t)) {
    const useIsoScale = !/isometric\s+view/.test(t);
    const hasSphere = /\bsphere\b/.test(t);
    const hasHemisphere = /\bhemisphere\b/.test(t);
    const hasPrism = /\bprism\b|\bslab\b|\bblock\b|\bcuboid\b/.test(t);
    const hasCyl = /\bcylinder\b/.test(t);
    const hasCone = /\bcone\b/.test(t);
    const hasPyr = /\bpyramid\b/.test(t);
    const hasCube = /\bcube\b/.test(t);

    let shape: IsoShapeKind = 'prism-square';
    let shapeLabel = 'Square Prism';
    if (hasPrism && hasSphere) { shape = 'prism-sphere'; shapeLabel = 'Prism + Sphere'; }
    else if (hasPrism && hasCyl) { shape = 'prism-cylinder'; shapeLabel = 'Prism + Cylinder'; }
    else if (hasHemisphere) { shape = 'hemisphere'; shapeLabel = 'Hemisphere'; }
    else if (hasSphere) { shape = 'sphere'; shapeLabel = 'Sphere'; }
    else if (hasCube) { shape = 'cube'; shapeLabel = 'Cube'; }
    else if (hasCyl) { shape = 'cylinder'; shapeLabel = 'Cylinder'; }
    else if (hasCone) { shape = 'cone'; shapeLabel = 'Cone'; }
    else if (hasPyr) { shape = 'pyramid-square'; shapeLabel = 'Square Pyramid'; }

    const base = detectBaseSize(t, hasCyl || hasCone || hasSphere || hasHemisphere);
    const h = detectHeight(t);
    const size = clamp(base.size ?? 46, 26, 56);
    const height = clamp(h ?? (hasCube ? size : 58), 30, 74);

    if (base.size === null) warnings.push('Base size/diameter not found — using 46 mm.');
    derivationSteps.push(
      useIsoScale
        ? `Scale factor = √(2/3) ≈ 0.8165 (Isometric Projection: ${size} → ${(size * Math.sqrt(2 / 3)).toFixed(1)} mm)`
        : 'Scale factor = 1.0000 (Isometric View: true dimensions)',
    );
    if (hasSphere || hasHemisphere) {
      derivationSteps.push('Sphere rule: outer circle keeps TRUE radius R even in Isometric Projection!');
    }

    chips.push({ label: 'Shape', value: shapeLabel });
    chips.push({ label: 'Mode', value: useIsoScale ? 'Projection (×0.8165)' : 'View (1:1)' });
    chips.push({ label: 'Size', value: `${size} mm` });
    if (!hasSphere && !hasHemisphere && !hasCube) chips.push({ label: 'Height', value: `${height} mm` });

    return {
      raw: cleaned,
      normalized,
      lessonId: 'm4-iso',
      modeLabel: 'Module 4 · Isometric',
      isoParams: { shape, useIsoScale, size, height },
      chips,
      derivationSteps,
      warnings,
      confidence: base.size !== null || hasSphere || hasCyl || hasCone ? 'high' : 'medium',
    };
  }

  // ── 2. Module 1: Point ──
  const mentionsSolid = detectSolidKind(t) !== null || detectPolygon(t) !== null;
  const mentionsLine = /\bline\b|\btrue\s+length\b|\bmidpoint\b|\bprojector(?:s)?\b|\bend\s+[a-z]\b/.test(t);
  const mentionsPoint = /\bpoint\b/.test(t) && !mentionsSolid && !mentionsLine;

  if (mentionsPoint) {
    const lblMatch = cleaned.match(/\bpoint\s+([A-Za-z])\b/i);
    const label = lblMatch ? lblMatch[1].toUpperCase() : 'P';
    const zRaw = parseSignedPlaneDistance(t, 'hp');
    const yRaw = parseSignedPlaneDistance(t, 'vp');
    const z = clamp(zRaw ?? 25, -35, 35);
    const y = clamp(yRaw ?? 25, -35, 35);

    if (zRaw === null) warnings.push('HP distance not found — defaulted to 25 mm above HP.');
    if (yRaw === null) warnings.push('VP distance not found — defaulted to 25 mm in front of VP.');

    const quad = y > 0 && z > 0 ? '1st Quadrant' : y < 0 && z > 0 ? '2nd Quadrant' : y < 0 && z < 0 ? '3rd Quadrant' : y > 0 && z < 0 ? '4th Quadrant' : 'On Reference Plane';
    derivationSteps.push(`${quad}: FV ${z >= 0 ? '↑ above' : '↓ below'} XY by ${Math.abs(z)} mm; TV ${y >= 0 ? '↓ below' : '↑ above'} XY by ${Math.abs(y)} mm.`);

    chips.push({ label: 'Point', value: label });
    chips.push({ label: 'HP (z)', value: `${z >= 0 ? '+' : ''}${z} mm` });
    chips.push({ label: 'VP (y)', value: `${y >= 0 ? '+' : ''}${y} mm` });
    chips.push({ label: 'Quad', value: quad.replace(' Quadrant', '') });

    return {
      raw: cleaned,
      normalized,
      lessonId: 'm1-points',
      modeLabel: 'Module 1 · Point',
      pointParams: { label, x: 0, y, z },
      chips,
      derivationSteps,
      warnings,
      confidence: zRaw !== null && yRaw !== null ? 'high' : 'medium',
    };
  }

  // ── 3. Module 1: Universal 5-DOF Straight Line ──
  if (mentionsLine && !mentionsSolid) {
    const lblMatch = cleaned.match(/\bline\s+([A-Za-z])([A-Za-z])\b/i);
    const labels: [string, string] = lblMatch
      ? [lblMatch[1].toUpperCase(), lblMatch[2].toUpperCase()]
      : ['A', 'B'];

    const c = createEmptyLineConstraints(labels);

    // True length / FVL / TVL / projector distance
    c.true_length =
      num(/(?:true\s+length|tl)\s*(?:of|is|=|:)?\s*(\d+(?:\.\d+)?)\s*(?:mm)?/, t)
      ?? num(/line(?:\s+[a-z]{1,2})?\s+(?:of|is|=|:)?\s*(\d+(?:\.\d+)?)\s*(?:mm)?\s*(?:long)?/, t)
      ?? num(/(\d+(?:\.\d+)?)\s*(?:mm)?\s*long/, t);
    c.fv_length = num(/(?:front\s+view|fv|fvl)(?:\s+length)?\s*(?:of|is|=|:|measures)?\s*(\d+(?:\.\d+)?)\s*(?:mm)?/, t);
    c.tv_length = num(/(?:top\s+view|tv|tvl)(?:\s+length)?\s*(?:of|is|=|:|measures)?\s*(\d+(?:\.\d+)?)\s*(?:mm)?/, t);
    c.projector_dist = num(/(?:distance\s+between(?:\s+end)?\s+projectors?|projector\s+dist(?:ance)?)\s*(?:of|is|=|:)?\s*(\d+(?:\.\d+)?)\s*(?:mm)?/, t);

    // Angles
    c.theta_hp_deg = detectAngleTo('hp', t);
    c.phi_vp_deg = detectAngleTo('vp', t);
    c.alpha_fv_deg = num(/(?:front\s+view|fv|alpha|α)(?:\s+is)?\s*(?:inclined\s+(?:at|to))?\s*(\d+(?:\.\d+)?)\s*deg/, t);
    c.beta_tv_deg = num(/(?:top\s+view|tv|beta|β)(?:\s+is)?\s*(?:inclined\s+(?:at|to))?\s*(\d+(?:\.\d+)?)\s*deg/, t);

    // Clause-aware extraction for midpoint M, end A/R, end B/S
    const clauses = t.split(/[,.;]|\band\b(?=\s*(?:end|its|the\s+other|midpoint))/i);
    for (const cl of clauses) {
      const hz = parseSignedPlaneDistance(cl, 'hp');
      const vy = parseSignedPlaneDistance(cl, 'vp');
      if (/\bmid\s*-?point\b|\bmiddle\b/.test(cl)) {
        if (hz !== null) c.zm = hz;
        if (vy !== null) c.ym = vy;
      } else if (new RegExp(`\\bend\\s+${labels[1].toLowerCase()}\\b|other\\s+end|2nd\\s+quad|3rd\\s+quad|4th\\s+quad`).test(cl)) {
        if (hz !== null) c.z2 = hz;
        if (vy !== null) c.y2 = vy;
        if (/2nd\s+quad|second\s+quad/.test(cl)) {
          c.q2_signs = { y: -1, z: 1 };
          c.y_trend = 'approaching';
        } else if (/3rd\s+quad|third\s+quad/.test(cl)) {
          c.q2_signs = { y: -1, z: -1 };
          c.y_trend = 'approaching';
          c.z_trend = 'descending';
        } else if (/4th\s+quad|fourth\s+quad/.test(cl)) {
          c.q2_signs = { y: 1, z: -1 };
          c.z_trend = 'descending';
        }
      } else if (/\bend\b|\bfirst\s+end\b|\bpoint\b/.test(cl) || (hz !== null && c.z1 === null) || (vy !== null && c.y1 === null)) {
        if (hz !== null && c.z1 === null) c.z1 = hz;
        if (vy !== null && c.y1 === null) c.y1 = vy;
      }
    }

    // Check full text for 2nd/3rd/4th quadrant end-2 phrasing
    if (/2nd\s+quad|second\s+quad/.test(t)) c.y_trend = 'approaching';
    if (/3rd\s+quad|third\s+quad/.test(t)) { c.y_trend = 'approaching'; c.z_trend = 'descending'; }
    if (/4th\s+quad|fourth\s+quad/.test(t)) c.z_trend = 'descending';

    const solved = solveUniversalLine(c);

    // Clamp display scale smoothly so line fits comfortably in drafting canvas
    const displayTL = clamp(solved.trueLength, 25, 110);
    chips.push({ label: 'Line', value: `${labels[0]}${labels[1]}` });
    chips.push({ label: 'TL', value: `${solved.trueLength.toFixed(1)} mm` });
    chips.push({ label: 'FVL / TVL', value: `${solved.fvLength.toFixed(1)} / ${solved.tvLength.toFixed(1)}` });
    chips.push({ label: 'θ / φ', value: `${solved.thetaDeg.toFixed(1)}° / ${solved.phiDeg.toFixed(1)}°` });
    chips.push({ label: 'α / β', value: `${solved.alphaDeg.toFixed(1)}° / ${solved.betaDeg.toFixed(1)}°` });
    if (solved.crossesVP) chips.push({ label: 'VP Cross', value: 'Yes (VT between)' });
    if (solved.crossesHP) chips.push({ label: 'HP Cross', value: 'Yes (HT between)' });

    return {
      raw: cleaned,
      normalized,
      lessonId: 'm1-lines',
      modeLabel: `Module 1 · 5-DOF Line Solver (${solved.constraintCount} constraints)`,
      solvedLine: solved,
      lineParams: {
        trueLength: Math.round(displayTL * 100) / 100,
        thetaDeg: Math.round(clamp(solved.thetaDeg, 0, 80) * 100) / 100,
        phiDeg: Math.round(clamp(solved.phiDeg, 0, 85) * 100) / 100,
        hA: Math.round(clamp(solved.p1.z, -35, 60) * 100) / 100,
        dA: Math.round(clamp(solved.p1.y, -35, 60) * 100) / 100,
        startX: -Math.round(solved.projectorDist / 2),
      },
      chips,
      derivationSteps: solved.steps,
      warnings: [...warnings, ...solved.warnings],
      confidence: solved.constraintCount >= 4 ? 'high' : 'medium',
    };
  }

  // ── 4. Module 3: Section & Development (including Implicit True Shape!) ──
  const isDev = /\bdevelop(?:ment)?\b|\bunroll(?:ed)?\b|\blateral\s+surface\b|\bstring\b|\bgeodesic\b/.test(t);
  const isSection = /\bsection(?:ed|al)?\b|\bcut(?:ting)?\b|\btrue\s+shape\b|\bfrustum\b|\btruncated\b|\bbisect|\baip\b|\bavp\b/.test(t);
  const detectedKind = detectSolidKind(t) ?? 'pyramid';
  const isCurved = detectedKind === 'cylinder' || detectedKind === 'cone';
  const poly = detectPolygon(t);
  const sides = isCurved ? 4 : (poly?.sides ?? 5);
  const base = detectBaseSize(t, isCurved);
  const heightRaw = detectHeight(t);

  if (isDev || isSection) {
    const baseSize = clamp(base.size ?? (isCurved ? 36 : 28), 20, 44);
    const height = clamp(heightRaw ?? 60, 40, 76);

    // Cutting plane anchor height
    let cutHeight: number;
    let heightDesc: string;
    if (/bisect|mid\s*-?point|middle|half\s*height/.test(t)) {
      cutHeight = Math.round(height / 2);
      heightDesc = `${cutHeight} mm (bisects axis)`;
    } else if (/one[- ]third|1\/3/.test(t)) {
      cutHeight = Math.round(height / 3);
      heightDesc = `${cutHeight} mm (1/3 H)`;
    } else if (/two[- ]thirds|2\/3/.test(t)) {
      cutHeight = Math.round((height * 2) / 3);
      heightDesc = `${cutHeight} mm (2/3 H)`;
    } else {
      const fromApex = num(/(\d+(?:\.\d+)?)\s*(?:mm)?\s*(?:below|from)\s*(?:the\s*)?apex/, t);
      const explicitCutH =
        fromApex !== null
          ? height - fromApex
          : num(/(\d+(?:\.\d+)?)\s*(?:mm)?\s*(?:above|from)\s*(?:the\s*)?(?:base|hp)/, t)
            ?? num(/(?:passing\s+through|meets\s+(?:the\s+)?axis\s+at)\s*(\d+(?:\.\d+)?)\s*(?:mm)?/, t);
      cutHeight = clamp(explicitCutH ?? Math.round(height / 2), 12, Math.max(20, height - 8));
      heightDesc = `${cutHeight} mm`;
      if (explicitCutH === null && !/true\s+shape/.test(t)) {
        warnings.push(`Cut height not found — defaulted to mid-height (${cutHeight} mm).`);
      }
    }

    // Detect Stage 2 resting mode (base_on_hp / resting_on_triangular_face / resting_on_slant_edge)
    let restingMode: SectionParams['restingMode'] = 'base_on_hp';
    if (/rest(?:s|ing)?\s+on\s+(?:the\s+)?(?:hp|h\.?p\.?)?\s*(?:on\s+)?(?:one\s+of\s+(?:the|its)\s+|a\s+|an\s+|its\s+)?(?:triangular|slant)\s+faces?|face[- ]resting/.test(t) && detectedKind === 'pyramid') {
      restingMode = 'resting_on_triangular_face';
    } else if (/rest(?:s|ing)?\s+on\s+(?:the\s+)?(?:hp|h\.?p\.?)?\s*(?:on\s+)?(?:one\s+of\s+(?:the|its)\s+|a\s+|an\s+|its\s+)?slant\s+edge|edge[- ]resting/.test(t) && detectedKind === 'pyramid') {
      restingMode = 'resting_on_slant_edge';
    }

    // Resolve base polygon orientation (e.g. "two sides parallel to VP" = 0°, "perpendicular to VP" = 180°/n)
    const baseRot = resolveBaseRotationAngle(sides, normalized);
    derivationSteps.push(
      restingMode === 'resting_on_triangular_face'
        ? 'Stage 2 Tilt: slant face rotated flat onto z = 0 (XY line)'
        : restingMode === 'resting_on_slant_edge'
          ? 'Stage 2 Tilt: slant edge rotated flat onto z = 0 (XY line)'
          : baseRot.reason,
    );

    // Check for IMPLICIT true-shape target altitude (e.g. "isosceles triangle of altitude 45 mm")
    const targetAlt = num(/(?:true\s+shape|isosceles|triangle|section).{0,55}?(?:height|altitude|length)\s*(?:of|is|=|:)?\s*(\d+(?:\.\d+)?)\s*(?:mm)?/, t);
    const hasExplicitAngle = detectAngleTo('hp', t) !== null || /(?:section|cutting|cut)?\s*plane.{0,24}?(\d+(?:\.\d+)?)\s*deg/.test(t);
    const wantsIsosceles = /isosceles|triangle/.test(t);
    let cutAngleDeg: number;
    let targetIsoscelesAltitude: number | undefined;

    if (restingMode === 'resting_on_triangular_face' && targetAlt !== null && wantsIsosceles && !hasExplicitAngle) {
      const solvedIso = solveRestingFaceIsoscelesTriangle(sides, baseSize, height, targetAlt);
      cutAngleDeg = solvedIso.bestAngleDeg;
      cutHeight = 0;
      heightDesc = '0 mm (resting edge on XY)';
      targetIsoscelesAltitude = targetAlt;
      derivationSteps.push(solvedIso.derivation);
    } else if (targetAlt !== null && !hasExplicitAngle) {
      const solvedSec = solveImplicitSectionAngle(detectedKind, sides, baseSize, height, cutHeight, targetAlt, baseRot.deg);
      cutAngleDeg = solvedSec.bestAngleDeg;
      derivationSteps.push(solvedSec.derivation);
    } else {
      const cutAng =
        num(/(?:section|cutting|cut)?\s*plane.{0,24}?(\d+(?:\.\d+)?)\s*deg/, t)
        ?? num(/\baip\b.{0,24}?(\d+(?:\.\d+)?)\s*deg/, t)
        ?? detectAngleTo('hp', t)
        ?? 35;
      cutAngleDeg = clamp(cutAng, 0, 75);
      derivationSteps.push(`Explicit section plane θ = ${cutAngleDeg}° at height h = ${cutHeight} mm`);
    }

    if (/string|geodesic|shortest\s+path/.test(t)) {
      const geoLen = computeGeodesicLength(detectedKind, sides, baseSize, height, 1);
      derivationSteps.push(`Shortest geodesic string (1 revolution) = √(P² + H²) = ${geoLen.toFixed(1)} mm`);
    }

    const kindLabel = isCurved
      ? detectedKind[0].toUpperCase() + detectedKind.slice(1)
      : `${poly?.label ?? 'Pentagonal'} ${detectedKind[0].toUpperCase() + detectedKind.slice(1)}`;

    chips.push({ label: 'Solid', value: kindLabel });
    chips.push({ label: isCurved ? 'Ø' : 'Base', value: `${baseSize} mm` });
    chips.push({ label: 'Height', value: `${height} mm` });
    chips.push({ label: 'Cut θ', value: `${cutAngleDeg}°` });
    chips.push({ label: 'Cut h', value: heightDesc });
    if (restingMode !== 'base_on_hp') chips.push({ label: 'Resting', value: restingMode === 'resting_on_triangular_face' ? 'Slant Face' : 'Slant Edge' });
    else if (baseRot.deg > 0) chips.push({ label: 'Base Rot', value: `${baseRot.deg}°` });

    return {
      raw: cleaned,
      normalized,
      lessonId: isDev ? 'm3-dev' : 'm3-sections',
      modeLabel: targetIsoscelesAltitude !== undefined
        ? 'Module 3 · Face-Resting Isosceles Solver'
        : targetAlt !== null && !hasExplicitAngle
          ? 'Module 3 · Implicit True Shape Solver'
          : isDev
            ? 'Module 3 · Development'
            : 'Module 3 · Section',
      sectionParams: {
        kind: detectedKind,
        sides,
        baseSize,
        height,
        baseAngleDeg: baseRot.deg,
        cutHeight,
        cutAngleDeg,
        distanceY: 28,
        restingMode,
        targetIsoscelesAltitude,
      },
      chips,
      derivationSteps,
      warnings,
      confidence: base.size !== null || heightRaw !== null ? 'high' : 'medium',
    };
  }

  // ── 5. Module 2: Universal Rigid-Body Solid Orientation ──
  const baseSize = clamp(base.size ?? (isCurved ? 34 : 28), 18, 44);
  const height = clamp(heightRaw ?? 56, 28, 76);
  const explicitAxisHP = detectAngleTo('hp', t);
  const explicitVP = detectAngleTo('vp', t);

  const orient = resolveSolidOrientation(
    detectedKind,
    sides,
    baseSize,
    height,
    normalized,
    explicitAxisHP,
    explicitVP,
  );

  const hasSolidSignal = detectSolidKind(t) !== null || poly !== null;
  if (!hasSolidSignal) warnings.push('Could not detect exact solid type — try naming prism, pyramid, cylinder, cone, line, or point.');
  if (base.size === null) warnings.push(`Base size not specified — using ${baseSize} mm.`);
  if (heightRaw === null) warnings.push(`Height not specified — using ${height} mm.`);

  const kindLabel = isCurved
    ? detectedKind[0].toUpperCase() + detectedKind.slice(1)
    : `${poly?.label ?? 'Pentagonal'} ${detectedKind[0].toUpperCase() + detectedKind.slice(1)}`;

  chips.push({ label: 'Solid', value: kindLabel });
  chips.push({
    label: isCurved ? 'Ø' : 'Base',
    value: base.width !== null ? `${baseSize}×${base.width} mm` : `${baseSize} mm`,
  });
  chips.push({ label: 'Height', value: `${height} mm` });
  chips.push({ label: 'Tilt', value: `${orient.tiltFromVerticalDeg}°` });
  if (orient.baseRotationDeg > 0) chips.push({ label: 'Base Rot', value: `${orient.baseRotationDeg}°` });
  if (orient.turnDeg > 0) chips.push({ label: 'Turn β', value: `${orient.turnDeg}°` });

  return {
    raw: cleaned,
    normalized,
    lessonId: 'm2-solids',
    modeLabel: `Module 2 · Solid (${orient.tiltConstraint.replace(/_/g, ' ')})`,
    solidParams: {
      kind: detectedKind,
      sides,
      rectangular: Boolean(poly?.rectangular),
      baseSize,
      baseWidth: base.width ?? undefined,
      height,
      baseAngleDeg: orient.baseRotationDeg,
      tiltDeg: orient.tiltFromVerticalDeg,
      turnDeg: orient.turnDeg,
      elevationZ: 0,
      distanceY: 28,
    },
    chips,
    derivationSteps: orient.derivationSteps,
    warnings,
    confidence: hasSolidSignal ? 'high' : 'low',
  };
}
