/**
 * Global Prompt Sanitizer, Module Router & Base Orientation Extractor
 * Aligned with logical_upgrade_specification_k_c_john_textbook_architecture.md (Section 6)
 *
 * Mandatory FIRST step for ALL modules (Modules 1–5) so pasted LaTeX strings
 * like `$30\text{ mm}$`, `$45^\circ$`, `\phi 50`, and textbook synonyms normalize
 * cleanly before regex extraction.
 */

export type RoutedModule =
  | 'M5_PERSPECTIVE'
  | 'M4_ISOMETRIC'
  | 'M4_OBLIQUE'
  | 'M4_INTERSECTION'
  | 'M3_DEVELOPMENT'
  | 'M3_SECTIONS'
  | 'M0_CURVES_SCALES'
  | 'M2_PLANES'
  | 'M2_SOLIDS'
  | 'M1_LINES'
  | 'M1_POINTS';

export type BaseOrientationFlag =
  | 'edges_parallel_vp'
  | 'edges_perpendicular_vp'
  | 'edge_angle_vp'
  | 'corner_on_hp';

export interface BaseOrientationInfo {
  flag: BaseOrientationFlag;
  angleDeg: number;
  label: string;
}

/**
 * Strips LaTeX wrappers, normalizes diameter/degree symbols & K.C. John textbook
 * synonyms into clean, deterministic plain text for every module parser.
 */
export function sanitizePrompt(raw: string): string {
  return raw
    .replace(/\r?\n|\r/g, ' ')
    .replace(/\$\$/g, ' ')
    .replace(/\\(?:text|mathrm|mathbf|mathit|operatorname|left|right)\s*\{([^}]*)\}/g, ' $1 ')
    .replace(/\\(?:phi|varnothing|emptyset)\b/gi, ' diameter ')
    .replace(/∅|ø|Ø/g, ' diameter ')
    .replace(/\^\s*\{\s*\\circ\s*\}/g, ' deg ')
    .replace(/\^\s*\\circ/g, ' deg ')
    .replace(/\\(?:circ|degree)/gi, ' deg ')
    .replace(/°|º/g, ' deg ')
    .replace(/\\times/g, '×')
    .replace(/\\perp/g, ' perpendicular ')
    .replace(/\\parallel/g, ' parallel ')
    .replace(/\\theta/g, ' theta ')
    .replace(/\\alpha/g, ' alpha ')
    .replace(/\\beta/g, ' beta ')
    .replace(/\\deg/g, ' deg ')
    .replace(/\$/g, '')
    .replace(/[{}]/g, ' ')
    .replace(/\\/g, ' ')
    .replace(/\bin-front\b/gi, 'in front')
    .replace(/\bground(?:\s+plane)?\b/gi, 'HP')
    .replace(/\belevation\b/gi, 'front view')
    .replace(/\bplan\b/gi, 'top view')
    .replace(/\baltitude\b/gi, 'height')
    .replace(/\bpicture\s+plane\b/gi, 'PP')
    .replace(/\bstation\s+point\b/gi, 'SP')
    .replace(/\bhorizontal\s+trace\b/gi, 'HT')
    .replace(/\bvertical\s+trace\b/gi, 'VT')
    .replace(/\bauxiliary\s+inclined\s+plane\b/gi, 'AIP')
    .replace(/\bauxiliary\s+vertical\s+plane\b/gi, 'AVP')
    .replace(/\bdia(?:meter)?\b/gi, 'diameter')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Strict deterministic module routing priority (Section 6 of logical_upgrade.md).
 */
export function routeModule(sanitized: string): RoutedModule {
  const t = sanitized.toLowerCase();
  if (/perspective|\bpp\b|\bsp\b|vanishing\s+point/.test(t) && !/\baip\b|\bavp\b/.test(t)) {
    return 'M5_PERSPECTIVE';
  }
  if (/\biso(?:metric)?\b|\bsphere\b|\bhemisphere\b/.test(t) && !/cut\s+by|section\s+plane|development|\baip\b|\bavp\b/.test(t)) {
    return 'M4_ISOMETRIC';
  }
  if (/\boblique\b|\bcavalier\b|\bcabinet\b/.test(t)) {
    return 'M4_OBLIQUE';
  }
  if (/intersection\s+of|penetrates|penetrating/.test(t)) {
    return 'M4_INTERSECTION';
  }
  if (/development|unroll|shortest\s+path|shortest\s+string|insect|geodesic|transition\s+piece/.test(t)) {
    return 'M3_DEVELOPMENT';
  }
  if (/section\s+plane|cut\s+by|truncated|true\s+shape|\baip\b|\bavp\b|bisect/.test(t)) {
    return 'M3_SECTIONS';
  }
  if (/cycloid|trochoid|involute|spiral|helix|ellipse|parabola|hyperbola|vernier/.test(t)) {
    return 'M0_CURVES_SCALES';
  }
  if (/\blamina\b|\bthin\s+plate\b/.test(t)) {
    return 'M2_PLANES';
  }
  if (/\bprism\b|\bpyramid\b|\bcone\b|\bcylinder\b|\btetrahedron\b|\bcube\b|\bcuboid\b/.test(t)) {
    return 'M2_SOLIDS';
  }
  if (/\bline\b|\bprojector|\btrace|\btrue\s+length|\bmidpoint\b/.test(t)) {
    return 'M1_LINES';
  }
  if (/\bpoint\b/.test(t)) {
    return 'M1_POINTS';
  }
  return 'M2_SOLIDS';
}

/**
 * Extracts explicit base orientation flag and rotation angle (degrees) for any
 * regular polygon (n sides). `0°` places edge 0 strictly parallel to XY / VP.
 */
export function extractBaseOrientation(sides: number, sanitized: string): BaseOrientationInfo {
  const t = sanitized.toLowerCase();
  const n = Math.max(3, Math.round(sides));
  const halfStep = 180 / n; // 60° tri, 45° sq, 36° pent, 30° hex

  const edgeAngleMatch = t.match(
    /(?:base\s+)?(?:edge|side)\s+(?:is\s+)?(?:inclined\s+at|makes|at)\s+(\d+(?:\.\d+)?)\s*deg\s+(?:to|with)\s+(?:the\s+)?vp/,
  );
  if (edgeAngleMatch) {
    const a = Number(edgeAngleMatch[1]);
    return {
      flag: 'edge_angle_vp',
      angleDeg: a,
      label: `Base edge inclined ${a}° to VP`,
    };
  }

  const faceAngleMatch = t.match(
    /(?:vertical|rectangular|lateral)\s+faces?\s+(?:is\s+|are\s+)?(?:inclined\s+at|makes)\s+(\d+(?:\.\d+)?)\s*deg\s+(?:to|with)\s+(?:the\s+)?vp/,
  );
  if (faceAngleMatch) {
    const a = Number(faceAngleMatch[1]);
    return {
      flag: 'edge_angle_vp',
      angleDeg: a,
      label: `Lateral face inclined ${a}° to VP`,
    };
  }

  if (
    /(?:corner|point)\s+of\s+(?:the\s+)?base\s+(?:is\s+)?(?:on|in|rest(?:s|ing)?\s+on)\s+(?:the\s+)?(?:hp|vp)/.test(t) ||
    /freely\s+suspended\s+from\s+(?:one\s+of\s+(?:the|its)\s+|a\s+)?(?:base\s+)?corners?/.test(t)
  ) {
    return {
      flag: 'corner_on_hp',
      angleDeg: halfStep,
      label: `Corner on HP / rotated ${halfStep.toFixed(0)}°`,
    };
  }

  if (/(?:sides?|edges?)\s+(?:of\s+(?:the\s+)?base\s+)?(?:are\s+|is\s+)?perpendicular\s+to\s+(?:the\s+)?vp/.test(t)) {
    return {
      flag: 'edges_perpendicular_vp',
      angleDeg: halfStep,
      label: `Base edges ⊥ VP (${halfStep.toFixed(0)}°)`,
    };
  }

  if (/rest(?:s|ing)?\s+on\s+(?:the\s+)?(?:hp|vp)\s+on\s+(?:one\s+of\s+(?:the|its)\s+|a\s+|an\s+|its\s+)?(?:triangular|slant)\s+faces?/.test(t)) {
    return {
      flag: 'edges_perpendicular_vp',
      angleDeg: n % 2 === 0 ? 90 : halfStep,
      label: `Resting edge ⊥ VP (${(n % 2 === 0 ? 90 : halfStep).toFixed(0)}°)`,
    };
  }

  return {
    flag: 'edges_parallel_vp',
    angleDeg: 0,
    label: 'Base edges ∥ VP (0°)',
  };
}

/**
 * Extracts explicit diameter (supports `diameter 50 mm`, `base diameter of 50 mm`,
 * `\phi 50`, `Ø = 50 mm`, and `radius 25 mm` × 2) BEFORE any fallback default.
 */
export function extractDiameterMm(sanitized: string): { value: number | null; fromRadius: boolean } {
  const mDia = sanitized.match(
    /(?:base\s+)?diameter\s*(?:of|=|:|is)?\s*(\d+(?:\.\d+)?)\s*(?:mm|cm)?/i,
  );
  if (mDia) return { value: Number(mDia[1]), fromRadius: false };

  const mRad = sanitized.match(
    /(?:base\s+)?radius\s*(?:of|=|:|is)?\s*(\d+(?:\.\d+)?)\s*(?:mm|cm)?/i,
  );
  if (mRad) return { value: Number(mRad[1]) * 2, fromRadius: true };

  return { value: null, fromRadius: false };
}

/**
 * Extracts explicit base side/edge length (returns both dimensions if rectangular `a × b`).
 */
export function extractBaseEdgeMm(sanitized: string): { size: number | null; width: number | null } {
  const rect = sanitized.match(/(\d+(?:\.\d+)?)\s*(?:mm)?\s*[x×]\s*(\d+(?:\.\d+)?)\s*(?:mm)?/i);
  if (rect) {
    const a = Number(rect[1]);
    const b = Number(rect[2]);
    if (a > 0 && b > 0) return { size: Math.max(a, b), width: Math.min(a, b) };
  }
  const mEdge = sanitized.match(
    /(?:base\s+(?:side|edge)|side\s+of\s+(?:the\s+)?base|edge\s+of\s+(?:the\s+)?base|side|edge|base)\s*(?:of|=|:|is)?\s*(\d+(?:\.\d+)?)\s*(?:mm|cm)?/i,
  );
  if (mEdge) return { size: Number(mEdge[1]), width: null };
  return { size: null, width: null };
}
