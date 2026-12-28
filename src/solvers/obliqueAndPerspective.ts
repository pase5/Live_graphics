/**
 * Modules IV & V Engine: Oblique Projection (Cavalier/Cabinet) & Exact
 * Central / 1-Point & 2-Point Angular Perspective Ray-Tracing Engine.
 *
 * Implements K.C. John Chapters 17–18:
 *   - Oblique: receding axis at α ∈ {30°, 45°, 60°}, scale k = 1.0 (Cavalier) or 0.5 (Cabinet)
 *   - Perspective: exact visual ray projection from Station Point SP = (xs, -dSP, hSP)
 *     onto Picture Plane PP (y = 0):
 *       t = dSP / (dSP + y)
 *       X_pp = xs + t * (x - xs)
 *       Z_pp = hSP + t * (z - hSP)
 *     plus Ground Plane (GP), Horizon Line (HL), Central Plane (CP), and Vanishing Points V_L / V_R!
 */

import { degToRad, type Vec2, type Vec3 } from '../math/projection.ts';

/* ─────────────────────────── OBLIQUE PROJECTION ─────────────────────────── */
export interface ObliqueParams {
  kind: 'box' | 'cylinder' | 'prism-hex';
  style: 'cavalier' | 'cabinet';
  angleDeg: 30 | 45 | 60;
  size: number;
  height: number;
  depth: number;
}

export interface ProjectedSeg2D {
  p1: Vec2;
  p2: Vec2;
  hidden?: boolean;
}

export function projectOblique(p: Vec3, angleDeg: number, scaleK: number): Vec2 {
  const r = degToRad(angleDeg);
  return {
    u: p.x + p.y * scaleK * Math.cos(r),
    v: p.z + p.y * scaleK * Math.sin(r),
  };
}

export function buildObliqueBox(params: ObliqueParams): {
  segments: ProjectedSeg2D[];
  frontCircle?: { cx: number; cy: number; r: number };
  scaleK: number;
} {
  const k = params.style === 'cabinet' ? 0.5 : 1.0;
  const hw = params.size / 2;
  const d = params.depth;
  const h = params.height;
  const corners: Vec3[] = [
    { x: -hw, y: 0, z: 0 }, { x: hw, y: 0, z: 0 }, { x: hw, y: 0, z: h }, { x: -hw, y: 0, z: h },
    { x: -hw, y: d, z: 0 }, { x: hw, y: d, z: 0 }, { x: hw, y: d, z: h }, { x: -hw, y: d, z: h },
  ];
  const proj = corners.map((c) => projectOblique(c, params.angleDeg, k));
  const vis: [number, number][] = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [1, 5], [2, 6], [3, 7], [5, 6], [6, 7],
  ];
  const hid: [number, number][] = [[0, 4], [4, 5], [4, 7]];
  const segments: ProjectedSeg2D[] = [
    ...vis.map(([a, b]) => ({ p1: proj[a], p2: proj[b], hidden: false })),
    ...hid.map(([a, b]) => ({ p1: proj[a], p2: proj[b], hidden: true })),
  ];
  return {
    segments,
    frontCircle: params.kind === 'cylinder' ? { cx: 0, cy: h / 2, r: Math.min(hw, h / 2) } : undefined,
    scaleK: k,
  };
}

/* ─────────────────────────── PERSPECTIVE RAY-TRACER ─────────────────────────── */
export interface PerspectiveParams {
  width: number;           // mm
  depth: number;           // mm
  height: number;          // mm
  angleDeg: number;        // 0 = 1-Point Parallel, >0 = 2-Point Angular (e.g. 30°)
  ppDistance: number;      // distance behind PP (y >= 0)
  spDistance: number;      // SP in front of PP (dSP)
  spHeight: number;        // Eye level above GP (hSP)
  spOffsetX: number;       // + right / - left of CP
}

export interface PerspectiveResult {
  params: PerspectiveParams;
  segments: ProjectedSeg2D[];
  vanishingLeft: Vec2 | null;
  vanishingRight: Vec2 | null;
  vanishingCenter: Vec2;
  horizonY: number;
  groundY: number;
  cpX: number;
  sp3D: Vec3;
  projectedCount: number;
}

/** Exact central ray projection of 3D point p onto PP (y = 0) from Station Point SP. */
export function projectPerspectivePoint(p: Vec3, sp: Vec3): Vec2 {
  const dSP = Math.abs(sp.y); // positive distance in front of PP
  const denom = Math.max(1e-3, dSP + p.y);
  const t = dSP / denom;
  return {
    u: sp.x + t * (p.x - sp.x),
    v: sp.z + t * (p.z - sp.z),
  };
}

export function buildPerspectiveBox(params: PerspectiveParams): PerspectiveResult {
  const sp: Vec3 = {
    x: params.spOffsetX,
    y: -Math.max(20, params.spDistance),
    z: params.spHeight,
  };
  const dSP = Math.abs(sp.y);
  const rotRad = degToRad(params.angleDeg);
  const c = Math.cos(rotRad);
  const s = Math.sin(rotRad);

  // Build box rotated by angleDeg about vertical axis, shifted behind PP by ppDistance
  const hw = params.width / 2;
  const localCorners: Vec3[] = [
    { x: -hw, y: 0, z: 0 }, { x: hw, y: 0, z: 0 }, { x: hw, y: params.depth, z: 0 }, { x: -hw, y: params.depth, z: 0 },
    { x: -hw, y: 0, z: params.height }, { x: hw, y: 0, z: params.height }, { x: hw, y: params.depth, z: params.height }, { x: -hw, y: params.depth, z: params.height },
  ];

  // Rotate around front corner (0,0) and keep closest vertex strictly at y = ppDistance behind PP
  const rotated = localCorners.map((p) => ({
    x: p.x * c - p.y * s,
    y: p.x * s + p.y * c,
    z: p.z,
  }));
  const minY = Math.min(...rotated.map((p) => p.y));
  const world = rotated.map((p) => ({ x: p.x, y: p.y - minY + params.ppDistance, z: p.z }));
  const proj = world.map((p) => projectPerspectivePoint(p, sp));

  const vis: [number, number][] = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  const segments: ProjectedSeg2D[] = vis.map(([a, b]) => ({
    p1: proj[a],
    p2: proj[b],
    hidden: a === 2 || b === 2 ? (params.angleDeg < 5) : false,
  }));

  // Exact Vanishing Points on Horizon Line (HL: v = sp.z)
  const vanishingCenter: Vec2 = { u: sp.x, v: sp.z };
  let vanishingLeft: Vec2 | null = null;
  let vanishingRight: Vec2 | null = null;
  if (Math.abs(params.angleDeg) > 1 && Math.abs(params.angleDeg) < 89) {
    // Direction of +X edge: (cos θ, sin θ, 0) -> vanishes at u = sp.x + dSP * cot(θ)
    // Direction of +Y edge: (-sin θ, cos θ, 0) -> vanishes at u = sp.x - dSP * tan(θ)
    vanishingRight = { u: sp.x + dSP / Math.max(0.05, Math.tan(rotRad)), v: sp.z };
    vanishingLeft = { u: sp.x - dSP * Math.tan(rotRad), v: sp.z };
  }

  return {
    params,
    segments,
    vanishingLeft,
    vanishingRight,
    vanishingCenter,
    horizonY: sp.z,
    groundY: 0,
    cpX: sp.x,
    sp3D: sp,
    projectedCount: proj.length,
  };
}
