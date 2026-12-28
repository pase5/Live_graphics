/**
 * Client-side Natural-Language Engineering Graphics Question Parser.
 *
 * Zero-backend, instant, offline-friendly parser tuned for KTU GMEST103 / EST 110
 * textbook & past-paper questions across all 4 modules:
 *   - Module 1: Points (4 quadrants) & Straight Lines (TL, θ, φ, end A distances)
 *   - Module 2: Solids (prisms, pyramids, cylinders, cones; simple & inclined axes)
 *   - Module 3: Sections of Solids (cutting plane angle & height / bisecting axis)
 *               & Surface Development (parallel-line / radial-line)
 *   - Module 4: Isometric Projection (×0.8165) vs Isometric View (1:1)
 */

import type { IsoParams, IsoShapeKind } from './isometric.ts';
import type { LineParams, PointParams } from './pointsLines.ts';
import type { SectionParams } from './sections.ts';
import type { SolidKind, SolidParams } from './solids.ts';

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
  lessonId: ParsedLessonId;
  modeLabel: string;
  pointParams?: Partial<PointParams>;
  lineParams?: Partial<LineParams>;
  solidParams?: Partial<SolidParams>;
  sectionParams?: Partial<SectionParams>;
  isoParams?: Partial<IsoParams>;
  chips: ParsedChip[];
  warnings: string[];
  confidence: 'high' | 'medium' | 'low';
}

export interface SampleQuestion {
  tag: string;
  text: string;
}

export const SAMPLE_QUESTIONS: SampleQuestion[] = [
  {
    tag: 'M1 · Point',
    text: 'A point P is 25 mm below HP and 30 mm behind VP.',
  },
  {
    tag: 'M1 · Line',
    text: 'A straight line AB 70 mm long is inclined at 35° to HP and 40° to VP. End A is 15 mm above HP and 20 mm in front of VP.',
  },
  {
    tag: 'M2 · Solid',
    text: 'A hexagonal pyramid of base edge 25 mm and axis height 60 mm rests on HP with its axis inclined at 45° to HP and 30° to VP.',
  },
  {
    tag: 'M3 · Section',
    text: 'A cone of base diameter 40 mm and height 62 mm rests on HP and is cut by a section plane inclined at 40° to HP bisecting the axis.',
  },
  {
    tag: 'M3 · Dev',
    text: 'Draw the development of a cylinder of diameter 36 mm and height 58 mm cut by a plane inclined at 30° to HP, 32 mm above the base.',
  },
  {
    tag: 'M4 · Iso',
    text: 'Draw the isometric projection of a sphere resting centrally on a square prism of base 46 mm and height 58 mm.',
  },
];

function extractFirstNumber(pattern: RegExp, text: string): number | null {
  const m = text.match(pattern);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function detectPolygon(t: string): { sides: number; rectangular: boolean; label: string } | null {
  if (/triang(le|ular)/.test(t)) return { sides: 3, rectangular: false, label: 'Triangular' };
  if (/rectang(le|ular)/.test(t)) return { sides: 4, rectangular: true, label: 'Rectangular' };
  if (/square|cube/.test(t)) return { sides: 4, rectangular: false, label: 'Square' };
  if (/pentag(on|onal)/.test(t)) return { sides: 5, rectangular: false, label: 'Pentagonal' };
  if (/hexag(on|onal)/.test(t)) return { sides: 6, rectangular: false, label: 'Hexagonal' };
  return null;
}

function detectSolidKind(t: string): SolidKind | null {
  if (/cylinder|cylindrical/.test(t)) return 'cylinder';
  if (/cone|conical/.test(t)) return 'cone';
  if (/pyramid/.test(t)) return 'pyramid';
  if (/prism|cube/.test(t)) return 'prism';
  return null;
}

function detectHeight(t: string): number | null {
  // Prefer explicit axis/height/length phrases
  const patterns = [
    /(?:axis\s+height|axis\s+length|height|altitude|long|axis)\s*(?:of|is|=|:)?\s*(\d+(?:\.\d+)?)\s*(?:mm|cm)?/,
    /(\d+(?:\.\d+)?)\s*(?:mm|cm)?\s*(?:high|tall|long\s+axis)/,
  ];
  for (const p of patterns) {
    const val = extractFirstNumber(p, t);
    if (val !== null) return val;
  }
  return null;
}

function detectBaseSize(t: string, isCurved: boolean): { size: number | null; width: number | null; fromRadius: boolean } {
  // Rectangular "30 mm x 20 mm" or "30x20"
  const rect = t.match(/(\d+(?:\.\d+)?)\s*(?:mm)?\s*[x×by]{1,2}\s*(\d+(?:\.\d+)?)\s*(?:mm)?/);
  if (rect && !isCurved) {
    const a = Number(rect[1]);
    const b = Number(rect[2]);
    if (a > 0 && b > 0) return { size: Math.max(a, b), width: Math.min(a, b), fromRadius: false };
  }

  if (isCurved) {
    const dia = extractFirstNumber(/(?:base\s+)?(?:diameter|dia|ø|Ø)\s*(?:of|is|=|:)?\s*(\d+(?:\.\d+)?)\s*(?:mm|cm)?/, t);
    if (dia !== null) return { size: dia, width: null, fromRadius: false };
    const rad = extractFirstNumber(/(?:base\s+)?radius\s*(?:of|is|=|:)?\s*(\d+(?:\.\d+)?)\s*(?:mm|cm)?/, t);
    if (rad !== null) return { size: rad * 2, width: null, fromRadius: true };
  }

  const edge = extractFirstNumber(/(?:base\s+edge|base\s+side|base\s+size|side\s+of\s+base|edge\s+of\s+base|side|edge|base)\s*(?:of|is|=|:)?\s*(\d+(?:\.\d+)?)\s*(?:mm|cm)?/, t);
  if (edge !== null) return { size: edge, width: null, fromRadius: false };

  // Fallback for "diameter 40" even if kind not detected
  const anyDia = extractFirstNumber(/(?:diameter|dia)\s*(?:of|is|=|:)?\s*(\d+(?:\.\d+)?)/, t);
  if (anyDia !== null) return { size: anyDia, width: null, fromRadius: false };

  return { size: null, width: null, fromRadius: false };
}

function detectAngleTo(plane: 'hp' | 'vp', t: string): number | null {
  const pl = plane === 'hp' ? 'h\\.?p\\.?' : 'v\\.?p\\.?';
  const patterns = [
    new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(?:°|deg(?:rees?)?)?\\s*(?:to|with)\\s*(?:the\\s*)?${pl}`),
    new RegExp(`(?:inclined|angle|making)\\s*(?:at|of)?\\s*(\\d+(?:\\.\\d+)?)\\s*(?:°|deg(?:rees?)?)?\\s*(?:to|with)?\\s*(?:the\\s*)?${pl}`),
    new RegExp(`${pl}\\s*(?:by|at|=|:)?\\s*(\\d+(?:\\.\\d+)?)\\s*(?:°|deg(?:rees?)?)`),
  ];
  for (const p of patterns) {
    const val = extractFirstNumber(p, t);
    if (val !== null && val >= 0 && val <= 90) return val;
  }
  return null;
}

export function parseCustomQuestion(raw: string): ParsedQuestion {
  const cleaned = raw.trim();
  const t = cleaned.toLowerCase().replace(/degrees?/g, '°').replace(/deg\b/g, '°');
  const warnings: string[] = [];
  const chips: ParsedChip[] = [];

  if (!cleaned) {
    return {
      raw: cleaned,
      lessonId: 'm2-solids',
      modeLabel: 'Waiting for question…',
      chips: [],
      warnings: ['Type or pick a sample GMEST103 question to visualize.'],
      confidence: 'low',
    };
  }

  // Flag unsupported topics gently (per GMEST103 2024 scheme notes)
  if (/through[- ]?hole|penetrat/.test(t)) {
    warnings.push('Through-hole / penetration cuts are excluded from GMEST103 (2024 scheme); showing base solid.');
  }
  if (/perspective/.test(t)) {
    warnings.push('Perspective projection was dropped from GMEST103 ESE; displaying closest Isometric view.');
  }

  // ── 1. Detect Isometric (Module 4) ──
  if (/\biso(?:metric)?\b|\bsphere\b|\bhemisphere\b/.test(t) && !/cut\s+by|section\s+plane|development/.test(t)) {
    const useIsoScale = !/isometric\s+view/.test(t);
    const hasSphere = /\bsphere\b/.test(t);
    const hasHemisphere = /\bhemisphere\b/.test(t);
    const hasPrism = /\bprism\b|\bslab\b|\bblock\b/.test(t);
    const hasCyl = /\bcylinder\b/.test(t);
    const hasCone = /\bcone\b/.test(t);
    const hasPyr = /\bpyramid\b/.test(t);
    const hasCube = /\bcube\b/.test(t);

    let shape: IsoShapeKind = 'prism-square';
    let shapeLabel = 'Square Prism';
    if (hasPrism && hasSphere) {
      shape = 'prism-sphere';
      shapeLabel = 'Prism + Sphere';
    } else if (hasPrism && hasCyl) {
      shape = 'prism-cylinder';
      shapeLabel = 'Prism + Cylinder';
    } else if (hasHemisphere) {
      shape = 'hemisphere';
      shapeLabel = 'Hemisphere';
    } else if (hasSphere) {
      shape = 'sphere';
      shapeLabel = 'Sphere';
    } else if (hasCube) {
      shape = 'cube';
      shapeLabel = 'Cube';
    } else if (hasCyl) {
      shape = 'cylinder';
      shapeLabel = 'Cylinder';
    } else if (hasCone) {
      shape = 'cone';
      shapeLabel = 'Cone';
    } else if (hasPyr) {
      shape = 'pyramid-square';
      shapeLabel = 'Square Pyramid';
    }

    const base = detectBaseSize(t, hasCyl || hasCone || hasSphere || hasHemisphere);
    const h = detectHeight(t);
    const size = clamp(base.size ?? 46, 26, 56);
    const height = clamp(h ?? (hasCube ? size : 58), 30, 74);

    if (base.size === null) warnings.push('Base size/diameter not specified — using 46 mm.');
    chips.push({ label: 'Shape', value: shapeLabel });
    chips.push({ label: 'Mode', value: useIsoScale ? 'Projection (×0.8165)' : 'View (1:1)' });
    chips.push({ label: 'Size', value: `${size} mm` });
    if (!hasSphere && !hasHemisphere && !hasCube) chips.push({ label: 'Height', value: `${height} mm` });

    return {
      raw: cleaned,
      lessonId: 'm4-iso',
      modeLabel: 'Module 4 · Isometric',
      isoParams: { shape, useIsoScale, size, height },
      chips,
      warnings,
      confidence: base.size !== null || hasSphere || hasCyl || hasCone ? 'high' : 'medium',
    };
  }

  // ── 2. Detect Module 1 Point ──
  const mentionsSolid = detectSolidKind(t) !== null || detectPolygon(t) !== null;
  const mentionsLine = /\bline\b/.test(t) || /\btrue\s+length\b|\bend\s+[a-z]\b/.test(t);
  const mentionsPoint = /\bpoint\b/.test(t) && !mentionsSolid && !mentionsLine;

  if (mentionsPoint) {
    const lblMatch = cleaned.match(/\bpoint\s+([A-Za-z])\b/i);
    const label = lblMatch ? lblMatch[1].toUpperCase() : 'P';

    let z = 25;
    let foundZ = false;
    const aboveHp = extractFirstNumber(/(\d+(?:\.\d+)?)\s*(?:mm|cm)?\s*above\s*(?:the\s*)?h\.?p\.?/, t);
    const belowHp = extractFirstNumber(/(\d+(?:\.\d+)?)\s*(?:mm|cm)?\s*below\s*(?:the\s*)?h\.?p\.?/, t);
    if (aboveHp !== null) { z = aboveHp; foundZ = true; }
    else if (belowHp !== null) { z = -belowHp; foundZ = true; }
    else if (/on\s*(?:the\s*)?h\.?p\.?|in\s*(?:the\s*)?h\.?p\.?/.test(t)) { z = 0; foundZ = true; }

    let y = 25;
    let foundY = false;
    const inFrontVp = extractFirstNumber(/(\d+(?:\.\d+)?)\s*(?:mm|cm)?\s*in\s*front\s*of\s*(?:the\s*)?v\.?p\.?/, t);
    const behindVp = extractFirstNumber(/(\d+(?:\.\d+)?)\s*(?:mm|cm)?\s*behind\s*(?:the\s*)?v\.?p\.?/, t);
    if (inFrontVp !== null) { y = inFrontVp; foundY = true; }
    else if (behindVp !== null) { y = -behindVp; foundY = true; }
    else if (/on\s*(?:the\s*)?v\.?p\.?|in\s*(?:the\s*)?v\.?p\.?/.test(t)) { y = 0; foundY = true; }

    z = clamp(z, -35, 35);
    y = clamp(y, -35, 35);
    if (!foundZ) warnings.push('HP distance not found — defaulted to 25 mm above HP.');
    if (!foundY) warnings.push('VP distance not found — defaulted to 25 mm in front of VP.');

    chips.push({ label: 'Point', value: label });
    chips.push({ label: 'HP (z)', value: `${z >= 0 ? '+' : ''}${z} mm` });
    chips.push({ label: 'VP (y)', value: `${y >= 0 ? '+' : ''}${y} mm` });

    return {
      raw: cleaned,
      lessonId: 'm1-points',
      modeLabel: 'Module 1 · Point',
      pointParams: { label, x: 0, y, z },
      chips,
      warnings,
      confidence: foundY && foundZ ? 'high' : 'medium',
    };
  }

  // ── 3. Detect Module 1 Straight Line ──
  if (mentionsLine && !mentionsSolid) {
    const tl = extractFirstNumber(/(?:true\s+length|length|line(?:\s+[a-z]{1,2})?)\s*(?:of|is|=|:)?\s*(\d+(?:\.\d+)?)\s*(?:mm|cm)?/, t)
      ?? extractFirstNumber(/(\d+(?:\.\d+)?)\s*(?:mm|cm)?\s*long/, t)
      ?? 65;
    let theta = detectAngleTo('hp', t) ?? 30;
    let phi = detectAngleTo('vp', t) ?? 40;
    if (theta + phi > 90) {
      warnings.push(`θ + φ (${theta + phi}°) exceeds 90° — clamped φ to ${90 - theta}°.`);
      phi = Math.max(0, 90 - theta);
    }
    const hA = extractFirstNumber(/(\d+(?:\.\d+)?)\s*(?:mm|cm)?\s*above\s*(?:the\s*)?h\.?p\.?/, t) ?? 12;
    const dA = extractFirstNumber(/(\d+(?:\.\d+)?)\s*(?:mm|cm)?\s*in\s*front\s*of\s*(?:the\s*)?v\.?p\.?/, t) ?? 15;

    chips.push({ label: 'TL', value: `${clamp(tl, 30, 80)} mm` });
    chips.push({ label: '∠HP (θ)', value: `${clamp(theta, 0, 75)}°` });
    chips.push({ label: '∠VP (φ)', value: `${clamp(phi, 0, 85)}°` });
    chips.push({ label: 'End A', value: `${clamp(hA, 0, 32)}↑ / ${clamp(dA, 0, 32)} front` });

    return {
      raw: cleaned,
      lessonId: 'm1-lines',
      modeLabel: 'Module 1 · Line',
      lineParams: {
        trueLength: clamp(tl, 30, 80),
        thetaDeg: clamp(theta, 0, 75),
        phiDeg: clamp(phi, 0, 85),
        hA: clamp(hA, 0, 32),
        dA: clamp(dA, 0, 32),
        startX: -25,
      },
      chips,
      warnings,
      confidence: detectAngleTo('hp', t) !== null || /\blong\b/.test(t) ? 'high' : 'medium',
    };
  }

  // ── 4. Detect Module 3 (Section / Development) ──
  const isDev = /\bdevelop(?:ment)?\b|\bunroll(?:ed)?\b|\blateral\s+surface\b/.test(t);
  const isSection = /\bsection(?:ed|al)?\b|\bcut(?:ting)?\b|\btrue\s+shape\b|\bfrustum\b|\btruncated\b|\bbisect/.test(t);
  const detectedKind = detectSolidKind(t) ?? 'pyramid';
  const isCurved = detectedKind === 'cylinder' || detectedKind === 'cone';
  const poly = detectPolygon(t);
  const sides = isCurved ? 4 : (poly?.sides ?? 5);
  const base = detectBaseSize(t, isCurved);
  const heightRaw = detectHeight(t);

  if (isDev || isSection) {
    const baseSize = clamp(base.size ?? (isCurved ? 36 : 28), 20, 44);
    const height = clamp(heightRaw ?? 60, 40, 76);

    // Cutting plane angle
    const cutAng = extractFirstNumber(/(?:section|cutting|cut)?\s*plane\s*(?:is\s*)?(?:inclined\s*(?:at|to)?\s*)?(\d+(?:\.\d+)?)\s*(?:°|deg)?/, t)
      ?? detectAngleTo('hp', t)
      ?? 35;
    const cutAngleDeg = clamp(cutAng, 0, 60);

    // Cutting plane height
    let cutHeight: number;
    let heightDesc: string;
    if (/bisect|mid\s*-?point|middle|half\s*height/.test(t)) {
      cutHeight = Math.round(height / 2);
      heightDesc = `${cutHeight} mm (bisects axis)`;
    } else if (/one[- ]third|1\/3/.test(t)) {
      cutHeight = Math.round(height / 3);
      heightDesc = `${cutHeight} mm (1/3 height)`;
    } else if (/two[- ]thirds|2\/3/.test(t)) {
      cutHeight = Math.round((height * 2) / 3);
      heightDesc = `${cutHeight} mm (2/3 height)`;
    } else {
      const explicitCutH = extractFirstNumber(/(\d+(?:\.\d+)?)\s*(?:mm|cm)?\s*(?:above|from)\s*(?:the\s*)?(?:base|hp|h\.?p\.?)/, t)
        ?? extractFirstNumber(/(?:passing\s+through|meets\s+(?:the\s+)?axis\s+at)\s*(\d+(?:\.\d+)?)\s*(?:mm)?/, t);
      cutHeight = clamp(explicitCutH ?? Math.round(height / 2), 12, Math.max(20, height - 8));
      heightDesc = `${cutHeight} mm`;
      if (explicitCutH === null) warnings.push(`Cut height not found — defaulted to mid-height (${cutHeight} mm).`);
    }

    const kindLabel = isCurved ? detectedKind[0].toUpperCase() + detectedKind.slice(1) : `${poly?.label ?? 'Pentagonal'} ${detectedKind[0].toUpperCase() + detectedKind.slice(1)}`;
    chips.push({ label: 'Solid', value: kindLabel });
    chips.push({ label: isCurved ? 'Ø' : 'Base', value: `${baseSize} mm` });
    chips.push({ label: 'Height', value: `${height} mm` });
    chips.push({ label: 'Cut θ', value: `${cutAngleDeg}°` });
    chips.push({ label: 'Cut h', value: heightDesc });

    return {
      raw: cleaned,
      lessonId: isDev ? 'm3-dev' : 'm3-sections',
      modeLabel: isDev ? 'Module 3 · Development' : 'Module 3 · Section',
      sectionParams: {
        kind: detectedKind,
        sides,
        baseSize,
        height,
        baseAngleDeg: 0,
        cutHeight,
        cutAngleDeg,
        distanceY: 28,
      },
      chips,
      warnings,
      confidence: base.size !== null || heightRaw !== null ? 'high' : 'medium',
    };
  }

  // ── 5. Default: Module 2 Solid Projection ──
  const baseSize = clamp(base.size ?? (isCurved ? 34 : 28), 18, 44);
  const height = clamp(heightRaw ?? 56, 28, 76);
  const axisAngleHP = detectAngleTo('hp', t);
  const angleVP = detectAngleTo('vp', t);
  // Remember: in our SolidModel, tiltDeg = tilt FROM vertical = 90° - axisAngleHP!
  const tiltDeg = axisAngleHP !== null ? clamp(90 - axisAngleHP, 0, 90) : 0;
  const turnDeg = angleVP !== null ? clamp(angleVP, 0, 80) : 0;

  const hasSolidSignal = detectSolidKind(t) !== null || poly !== null;
  if (!hasSolidSignal) warnings.push('Could not detect exact solid type — showing default solid. Try mentioning prism, pyramid, cylinder, cone, line, or point.');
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
  chips.push({ label: 'Axis ∠HP', value: `${90 - tiltDeg}°` });
  if (turnDeg > 0) chips.push({ label: '∠VP', value: `${turnDeg}°` });

  return {
    raw: cleaned,
    lessonId: 'm2-solids',
    modeLabel: 'Module 2 · Solid',
    solidParams: {
      kind: detectedKind,
      sides,
      rectangular: Boolean(poly?.rectangular),
      baseSize,
      baseWidth: base.width ?? undefined,
      height,
      baseAngleDeg: 0,
      tiltDeg,
      turnDeg,
      elevationZ: 0,
      distanceY: 28,
    },
    chips,
    warnings,
    confidence: hasSolidSignal ? 'high' : 'low',
  };
}
