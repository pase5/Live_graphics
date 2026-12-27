/**
 * Module 3 Engine: Sections of Solids & Development of Surfaces (GMEST103).
 *
 * Cuts a vertical-axis solid (resting with its base on HP) by a section plane
 * perpendicular to VP and inclined at `cutAngleDeg` to HP, passing through
 * the axis at height `cutHeight`.
 *
 * Outputs (from the single shared 3D geometry):
 *   - Clipped lower retained frustum vertices & cut polygon face (3D)
 *   - Upper removed portion vertices (3D, for fade/lift animation)
 *   - Exact True Shape of Section (2D polygon projected onto auxiliary plane parallel to VT)
 *   - Exact Lateral Surface Development (unrolled 2D net):
 *       * Parallel-line development for Prisms & Cylinders
 *       * Radial-line development for Pyramids & Cones
 */

import { degToRad, EPS, projectFV, projectTV, type Vec2, type Vec3 } from './projection.ts';
import type { SolidKind } from './solids.ts';

export interface SectionParams {
  kind: SolidKind;
  sides: number;       // 3..6 for prism/pyramid; overridden internally for cylinder/cone
  baseSize: number;    // edge length or diameter (mm)
  height: number;      // axis height (mm)
  baseAngleDeg: number;
  cutHeight: number;   // height where section plane meets axis (mm)
  cutAngleDeg: number; // angle of section plane with HP (0°–65°)
  distanceY: number;   // axis distance in front of VP
}

export interface DevPoint2D {
  x: number;
  y: number;
  label: string;
}

export interface SectionModel {
  params: SectionParams;
  isCurved: boolean;
  isPyramidLike: boolean;
  n: number;
  baseVerts: Vec3[];          // z = 0
  topVerts: Vec3[];           // z = height (or single apex for pyramid/cone)
  cutPoints: Vec3[];          // exact intersection on each edge/generator
  cutHeights: number[];       // z value of cut along each generator
  retainedTopVerts: Vec3[];   // min(top, cut) along each generator (used for 3D clipped solid)
  wasClipped: boolean[];      // true if generator i is actually cut below top
  // Plane equation: n · p = d, where section plane is perpendicular to VP:
  // z = cutHeight + x * tan(cutAngleDeg)
  planeSlope: number;
  vtStartFV: Vec2;
  vtEndFV: Vec2;
  // 2D orthographic projections
  baseTV: Vec2[];
  cutTV: Vec2[];
  baseFV: Vec2[];
  retainedTopFV: Vec2[];
  // Exact True Shape of Section (projected along cutting-plane normal)
  trueShape: Vec2[];
  trueShapeWidth: number;
  trueShapeLength: number;
  // Exact Lateral Surface Development
  devMethod: 'parallel' | 'radial';
  devOutlineBase: DevPoint2D[];
  devOutlineTop: DevPoint2D[];
  devCutCurve: DevPoint2D[];
  devSlantLength?: number;    // for pyramids/cones
  devSectorAngleDeg?: number; // for cones
  devTotalWidth?: number;     // for prisms/cylinders
}

const LABELS = 'ABCDEFGHIJKL';

export function buildSectionModel(params: SectionParams): SectionModel {
  const isCurved = params.kind === 'cylinder' || params.kind === 'cone';
  const isPyramidLike = params.kind === 'pyramid' || params.kind === 'cone';
  const n = isCurved ? 24 : Math.max(3, Math.min(8, Math.round(params.sides)));

  const baseAngleRad = degToRad(params.baseAngleDeg);
  const R = isCurved
    ? params.baseSize / 2
    : params.baseSize / (2 * Math.sin(Math.PI / n));

  const baseVerts: Vec3[] = [];
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n + baseAngleRad + (isCurved ? 0 : -Math.PI / 2 - Math.PI / n);
    baseVerts.push({
      x: R * Math.cos(a),
      y: params.distanceY + R * Math.sin(a),
      z: 0,
    });
  }

  const apex: Vec3 = { x: 0, y: params.distanceY, z: params.height };
  const topVerts: Vec3[] = isPyramidLike
    ? baseVerts.map(() => ({ ...apex }))
    : baseVerts.map((v) => ({ x: v.x, y: v.y, z: params.height }));

  // Section plane: z(x) = cutHeight + slope * x (perpendicular to VP)
  const clampedAngle = Math.max(0, Math.min(65, params.cutAngleDeg));
  const slope = Math.tan(degToRad(clampedAngle));
  const cutZAtX = (x: number) => params.cutHeight + slope * x;

  // Compute exact intersection along each generator segment base[i] -> top[i]
  const cutPoints: Vec3[] = [];
  const cutHeights: number[] = [];
  const retainedTopVerts: Vec3[] = [];
  const wasClipped: boolean[] = [];

  for (let i = 0; i < n; i++) {
    const b = baseVerts[i];
    const top = topVerts[i];
    const dx = top.x - b.x;
    const dz = top.z - b.z;
    // Solve b.z + t * dz = cutHeight + slope * (b.x + t * dx)
    const denom = dz - slope * dx;
    let t = 1;
    if (Math.abs(denom) > EPS) {
      t = (params.cutHeight + slope * b.x - b.z) / denom;
    } else {
      t = cutZAtX(b.x) < params.height ? 0 : 1;
    }
    const clampedT = Math.max(0, Math.min(1, t));
    const cp: Vec3 = {
      x: b.x + clampedT * dx,
      y: b.y + clampedT * (top.y - b.y),
      z: b.z + clampedT * dz,
    };
    cutPoints.push(cp);
    cutHeights.push(cp.z);
    retainedTopVerts.push(clampedT < 1 - 1e-4 ? cp : top);
    wasClipped.push(clampedT < 1 - 1e-4 && clampedT > 1e-4);
  }

  // VT line span in Front View
  const spanX = Math.max(R * 1.65, 28);
  const vtStartFV: Vec2 = { u: -spanX, v: cutZAtX(-spanX) };
  const vtEndFV: Vec2 = { u: spanX, v: cutZAtX(spanX) };

  // True Shape of Section:
  // Section plane basis:
  //   uHat along the steepest line in plane (in XZ plane): (cos θ, 0, sin θ)
  //   vHat along Y axis (perpendicular to VP): (0, 1, 0)
  const thR = degToRad(clampedAngle);
  const cosT = Math.cos(thR);
  const sinT = Math.sin(thR);
  const trueShapeRaw: Vec2[] = cutPoints.map((p) => ({
    u: p.x * cosT + (p.z - params.cutHeight) * sinT,
    v: -(p.y - params.distanceY),
  }));
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (const pt of trueShapeRaw) {
    if (pt.u < minU) minU = pt.u;
    if (pt.u > maxU) maxU = pt.u;
    if (pt.v < minV) minV = pt.v;
    if (pt.v > maxV) maxV = pt.v;
  }
  const midU = (minU + maxU) / 2;
  const trueShape = trueShapeRaw.map((pt) => ({ u: pt.u - midU, v: pt.v }));
  const trueShapeLength = maxU - minU;
  const trueShapeWidth = maxV - minV;

  // Lateral Surface Development
  const devOutlineBase: DevPoint2D[] = [];
  const devOutlineTop: DevPoint2D[] = [];
  const devCutCurve: DevPoint2D[] = [];

  if (!isPyramidLike) {
    // Parallel-line development (Prism / Cylinder)
    const edgeLen = isCurved ? (2 * Math.PI * R) / n : params.baseSize;
    for (let i = 0; i <= n; i++) {
      const idx = i % n;
      const x = i * edgeLen;
      const lbl = isCurved ? (i % 3 === 0 ? `${(i / 3) % 8 + 1}` : '') : (LABELS[idx] ?? `P${idx + 1}`);
      devOutlineBase.push({ x, y: 0, label: lbl });
      devOutlineTop.push({ x, y: params.height, label: lbl ? `${lbl}₁` : '' });
      devCutCurve.push({ x, y: Math.max(0, Math.min(params.height, cutHeights[idx])), label: lbl ? `p${idx + 1}` : '' });
    }
    return {
      params,
      isCurved,
      isPyramidLike,
      n,
      baseVerts,
      topVerts,
      cutPoints,
      cutHeights,
      retainedTopVerts,
      wasClipped,
      planeSlope: slope,
      vtStartFV,
      vtEndFV,
      baseTV: baseVerts.map(projectTV),
      cutTV: cutPoints.map(projectTV),
      baseFV: baseVerts.map(projectFV),
      retainedTopFV: retainedTopVerts.map(projectFV),
      trueShape,
      trueShapeWidth,
      trueShapeLength,
      devMethod: 'parallel',
      devOutlineBase,
      devOutlineTop,
      devCutCurve,
      devTotalWidth: n * edgeLen,
    };
  }

  // Radial-line development (Pyramid / Cone)
  // True slant length L = sqrt(R^2 + height^2)
  const L = Math.hypot(R, params.height);
  // Sector angle per segment:
  //   Cone: exact arc angle Δθ = (2πR / L) / n
  //   Pyramid: chord length = baseSize -> Δθ = 2 * asin((baseSize / 2) / L)
  const dAngle = isCurved
    ? (2 * Math.PI * R) / (L * n)
    : 2 * Math.asin(Math.min(0.999, params.baseSize / (2 * L)));
  const totalSectorRad = dAngle * n;
  const startAngle = -Math.PI / 2 - totalSectorRad / 2;

  for (let i = 0; i <= n; i++) {
    const idx = i % n;
    const ang = startAngle + i * dAngle;
    const lbl = isCurved ? (i % 3 === 0 ? `${(i / 3) % 8 + 1}` : '') : (LABELS[idx] ?? `P${idx + 1}`);
    const bx = L * Math.cos(ang);
    const by = L * Math.sin(ang);
    devOutlineBase.push({ x: bx, y: by, label: lbl });
    devOutlineTop.push({ x: 0, y: 0, label: i === 0 ? 'O' : '' });

    // True slant distance from apex to cut point along generator i:
    const c = cutPoints[idx];
    const distFromApex = Math.hypot(c.x - apex.x, c.y - apex.y, c.z - apex.z);
    devCutCurve.push({
      x: distFromApex * Math.cos(ang),
      y: distFromApex * Math.sin(ang),
      label: lbl ? `p${idx + 1}` : '',
    });
  }

  return {
    params,
    isCurved,
    isPyramidLike,
    n,
    baseVerts,
    topVerts,
    cutPoints,
    cutHeights,
    retainedTopVerts,
    wasClipped,
    planeSlope: slope,
    vtStartFV,
    vtEndFV,
    baseTV: baseVerts.map(projectTV),
    cutTV: cutPoints.map(projectTV),
    baseFV: baseVerts.map(projectFV),
    retainedTopFV: retainedTopVerts.map(projectFV),
    trueShape,
    trueShapeWidth,
    trueShapeLength,
    devMethod: 'radial',
    devOutlineBase,
    devOutlineTop,
    devCutCurve,
    devSlantLength: L,
    devSectorAngleDeg: totalSectorRad * (180 / Math.PI),
  };
}
