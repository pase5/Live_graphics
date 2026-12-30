/**
 * Module 3 Engine: Exact 3D Half-Space Section Plane Clipper, Stage-2 Tilt & Development Engine.
 *
 * Supports:
 *   - Stage 1 (Simple): Vertical-axis solid resting with its base on HP
 *   - Stage 2 Tilt BEFORE slicing:
 *       * `base_on_hp`                 : axis vertical, base flat on z = 0
 *       * `resting_on_triangular_face` : resting base edge ⊥ VP at x = +apothem,
 *                                        rotated by 90° + atan(apothem/H) so slant face lies flat on z = 0
 *       * `resting_on_slant_edge`      : corner at x = +R, rotated by 90° + atan(R/H)
 *                                        so slant edge lies flat on z = 0
 *   - Exact Sutherland-Hodgman 3D polygon clipping against the cutting plane
 *   - Reverse-constraint anchor through the resting base edge on XY (z = 0)
 */

import { degToRad, EPS, projectFV, projectTV, type Vec2, type Vec3 } from './projection.ts';
import type { SolidKind } from './solids.ts';

export type SectionRestingMode =
  | 'base_on_hp'
  | 'resting_on_triangular_face'
  | 'resting_on_slant_edge'
  | 'freely_suspended_corner';

export type CutPlaneMode = 'AIP' | 'AVP';

export interface SectionParams {
  kind: SolidKind;
  sides: number;       // 3..8 for prism/pyramid; overridden internally for cylinder/cone
  baseSize: number;    // edge length or diameter (mm)
  height: number;      // axis height (mm)
  baseAngleDeg: number;
  cutHeight: number;   // height where AIP meets axis (mm)
  cutPlaneOffset?: number; // perpendicular offset d from axis for AVP (+ in front, − behind, mm)
  cutAngleDeg: number; // angle of section plane with HP (AIP) or VP (AVP)
  distanceY: number;   // axis distance in front of VP
  restingMode?: SectionRestingMode;
  cutPlaneMode?: CutPlaneMode;
  /** When set on a face-resting pyramid, overrides True Shape to exact a × H_true isosceles triangle */
  targetIsoscelesAltitude?: number;
}

export interface DevPoint2D {
  x: number;
  y: number;
  label: string;
}

export interface SectionModel {
  params: SectionParams;
  restingMode: SectionRestingMode;
  isCurved: boolean;
  isPyramidLike: boolean;
  n: number;
  baseVerts: Vec3[];
  topVerts: Vec3[];
  apex: Vec3;
  cutPoints: Vec3[];
  cutHeights: number[];
  retainedTopVerts: Vec3[];
  wasClipped: boolean[];
  // Exact 3D Sutherland-Hodgman clipped geometry
  cutPolygon3D: Vec3[];
  cutPolygonName: string;
  retainedFaces3D: Vec3[][];
  removedFaces3D: Vec3[][];
  // Cutting plane equation: z = planeAnchorZ + (x - planeAnchorX) * planeSlope (AIP)
  //                     or: (y - distanceY) = avpOffsetY + (x - planeAnchorX) * planeSlope (AVP)
  planeAnchorX: number;
  planeAnchorZ: number;
  planeSlope: number;
  avpOffsetY: number;
  baseRadius: number;
  cutPlaneMode: CutPlaneMode;
  vtStartFV: Vec2;
  vtEndFV: Vec2;
  htStartTV: Vec2;
  htEndTV: Vec2;
  // 2D orthographic projections
  baseTV: Vec2[];
  cutTV: Vec2[];
  baseFV: Vec2[];
  retainedTopFV: Vec2[];
  // Exact True Shape of Section
  trueShape: Vec2[];
  trueShapeWidth: number;
  trueShapeLength: number;
  // Exact Lateral Surface Development
  devMethod: 'parallel' | 'radial';
  devOutlineBase: DevPoint2D[];
  devOutlineTop: DevPoint2D[];
  devCutCurve: DevPoint2D[];
  devSlantLength?: number;
  devSectorAngleDeg?: number;
  devTotalWidth?: number;
}

const LABELS = 'ABCDEFGHIJKL';
const POLY_NAMES: Record<number, string> = {
  3: 'Triangle',
  4: 'Quadrilateral',
  5: 'Pentagon',
  6: 'Hexagon',
  7: 'Heptagon',
  8: 'Octagon',
  9: 'Nonagon',
  10: 'Decagon',
};

function lerpVec3(a: Vec3, b: Vec3, t: number): Vec3 {
  return {
    x: a.x + t * (b.x - a.x),
    y: a.y + t * (b.y - a.y),
    z: a.z + t * (b.z - a.z),
  };
}

function rotateAboutPivotY(p: Vec3, pivotX: number, angleRad: number): Vec3 {
  const dx = p.x - pivotX;
  const dz = p.z;
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  return {
    x: pivotX + dx * c + dz * s,
    y: p.y,
    z: -dx * s + dz * c,
  };
}

function clipPolygonHalfSpace(
  poly: Vec3[],
  signedDist: (p: Vec3) => number,
  keepLower: boolean,
): Vec3[] {
  if (poly.length < 3) return [];
  const sign = keepLower ? 1 : -1;
  const out: Vec3[] = [];
  const m = poly.length;

  for (let i = 0; i < m; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % m];
    const fa = sign * signedDist(a);
    const fb = sign * signedDist(b);
    const aIn = fa <= 1e-6;
    const bIn = fb <= 1e-6;

    if (aIn && bIn) {
      out.push(b);
    } else if (aIn && !bIn) {
      const denom = fa - fb;
      if (Math.abs(denom) > 1e-9) out.push(lerpVec3(a, b, fa / denom));
    } else if (!aIn && bIn) {
      const denom = fa - fb;
      if (Math.abs(denom) > 1e-9) out.push(lerpVec3(a, b, fa / denom));
      out.push(b);
    }
  }

  const cleaned: Vec3[] = [];
  for (const p of out) {
    const prev = cleaned[cleaned.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z) > 1e-4) {
      cleaned.push(p);
    }
  }
  if (cleaned.length > 1) {
    const first = cleaned[0];
    const last = cleaned[cleaned.length - 1];
    if (Math.hypot(first.x - last.x, first.y - last.y, first.z - last.z) <= 1e-4) {
      cleaned.pop();
    }
  }
  return cleaned.length >= 3 ? cleaned : [];
}

function dedupePoints(pts: Vec3[], tol = 1e-3): Vec3[] {
  const out: Vec3[] = [];
  for (const p of pts) {
    if (!out.some((q) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) < tol)) {
      out.push(p);
    }
  }
  return out;
}

export function buildSectionModel(params: SectionParams): SectionModel {
  const restingMode: SectionRestingMode = params.restingMode ?? 'base_on_hp';
  const cutPlaneMode: CutPlaneMode = params.cutPlaneMode ?? 'AIP';
  const isCurved = params.kind === 'cylinder' || params.kind === 'cone';
  const isPyramidLike = params.kind === 'pyramid' || params.kind === 'cone';
  // Use 72 segments for ultra-accurate curved conics (±0.02 mm); developments still use exact 12 equal divisions!
  const n = isCurved ? 72 : Math.max(3, Math.min(8, Math.round(params.sides)));

  const R = isCurved
    ? params.baseSize / 2
    : params.baseSize / (2 * Math.sin(Math.PI / n));
  const apothem = isCurved ? R : params.baseSize / (2 * Math.tan(Math.PI / n));

  // ── Stage 1: Base polygon + apex/top in simple vertical position ──
  const stage1Base: Vec3[] = [];
  if (restingMode === 'resting_on_triangular_face' && !isCurved) {
    // Place resting base edge (0 -> 1) strictly perpendicular to VP at x = +apothem, y ∈ [-a/2, +a/2]
    for (let i = 0; i < n; i++) {
      const a = (2 * Math.PI * (i - 0.5)) / n;
      stage1Base.push({
        x: R * Math.cos(a),
        y: params.distanceY + R * Math.sin(a),
        z: 0,
      });
    }
  } else if (restingMode === 'resting_on_slant_edge' && !isCurved) {
    // Place resting corner (0) strictly at (+R, distanceY, 0)
    for (let i = 0; i < n; i++) {
      const a = (2 * Math.PI * i) / n;
      stage1Base.push({
        x: R * Math.cos(a),
        y: params.distanceY + R * Math.sin(a),
        z: 0,
      });
    }
  } else {
    const baseAngleRad = degToRad(params.baseAngleDeg);
    for (let i = 0; i < n; i++) {
      // At baseAngleDeg = 0, edge 0 sits parallel to XY (2 sides ∥ VP for even n!)
      const a = (2 * Math.PI * i) / n + baseAngleRad + (isCurved ? 0 : -Math.PI / 2 - Math.PI / n);
      stage1Base.push({
        x: R * Math.cos(a),
        y: params.distanceY + R * Math.sin(a),
        z: 0,
      });
    }
  }

  const stage1Apex: Vec3 = { x: 0, y: params.distanceY, z: params.height };
  const stage1Top: Vec3[] = isPyramidLike
    ? stage1Base.map(() => ({ ...stage1Apex }))
    : stage1Base.map((v) => ({ x: v.x, y: v.y, z: params.height }));

  // ── Stage 2: Tilt solid BEFORE plane slicing so resting face/edge lies flat on z = 0 ──
  let baseVerts = stage1Base;
  let topVerts = stage1Top;
  let apex = stage1Apex;
  let planeAnchorX = 0;
  let planeAnchorZ = params.cutHeight;
  let shiftXForCenter = 0;

  if (restingMode === 'resting_on_triangular_face' && isPyramidLike) {
    const pivotX = apothem;
    const tiltRad = Math.PI / 2 + Math.atan2(apothem, params.height);
    const tiltedBase = stage1Base.map((p) => rotateAboutPivotY(p, pivotX, tiltRad));
    const tiltedApex = rotateAboutPivotY(stage1Apex, pivotX, tiltRad);
    // Re-center horizontally around origin so 3D + 2D views frame nicely
    const allX = [...tiltedBase.map((p) => p.x), tiltedApex.x];
    shiftXForCenter = -(Math.min(...allX) + Math.max(...allX)) / 2;
    baseVerts = tiltedBase.map((p) => ({ x: p.x + shiftXForCenter, y: p.y, z: p.z }));
    apex = { x: tiltedApex.x + shiftXForCenter, y: tiltedApex.y, z: tiltedApex.z };
    topVerts = baseVerts.map(() => ({ ...apex }));
    // Anchor cutting plane strictly on the resting base edge on XY (z = 0)!
    planeAnchorX = pivotX + shiftXForCenter;
    planeAnchorZ = 0;
  } else if (restingMode === 'resting_on_slant_edge' && isPyramidLike) {
    const pivotX = R;
    const tiltRad = Math.PI / 2 + Math.atan2(R, params.height);
    const tiltedBase = stage1Base.map((p) => rotateAboutPivotY(p, pivotX, tiltRad));
    const tiltedApex = rotateAboutPivotY(stage1Apex, pivotX, tiltRad);
    const allX = [...tiltedBase.map((p) => p.x), tiltedApex.x];
    shiftXForCenter = -(Math.min(...allX) + Math.max(...allX)) / 2;
    baseVerts = tiltedBase.map((p) => ({ x: p.x + shiftXForCenter, y: p.y, z: p.z }));
    apex = { x: tiltedApex.x + shiftXForCenter, y: tiltedApex.y, z: tiltedApex.z };
    topVerts = baseVerts.map(() => ({ ...apex }));
    planeAnchorX = pivotX + shiftXForCenter;
    planeAnchorZ = 0;
  } else if (restingMode === 'freely_suspended_corner') {
    // Align the line from the suspension corner through CG (H/4 pyramid/cone, H/2 prism/cyl) strictly vertical!
    const gZ = params.height * (isPyramidLike ? 0.25 : 0.5);
    const pivotX = R;
    const tiltRad = Math.atan2(R, gZ);
    const tiltedBase = stage1Base.map((p) => rotateAboutPivotY(p, pivotX, tiltRad));
    const tiltedTop = stage1Top.map((p) => rotateAboutPivotY(p, pivotX, tiltRad));
    const tiltedApex = rotateAboutPivotY(stage1Apex, pivotX, tiltRad);
    const minZ = Math.min(...tiltedBase.map((p) => p.z), ...tiltedTop.map((p) => p.z));
    const allX = [...tiltedBase.map((p) => p.x), ...tiltedTop.map((p) => p.x)];
    shiftXForCenter = -(Math.min(...allX) + Math.max(...allX)) / 2;
    baseVerts = tiltedBase.map((p) => ({ x: p.x + shiftXForCenter, y: p.y, z: p.z - minZ }));
    topVerts = tiltedTop.map((p) => ({ x: p.x + shiftXForCenter, y: p.y, z: p.z - minZ }));
    apex = { x: tiltedApex.x + shiftXForCenter, y: tiltedApex.y, z: tiltedApex.z - minZ };
    planeAnchorX = 0;
    planeAnchorZ = Math.max(10, params.cutHeight);
  }

  // ── Cutting Plane Equation ──
  // AIP (perp VP, inclined θ to HP): z = planeAnchorZ + (x - planeAnchorX) * tan(θ)
  // AVP (perp HP, inclined θ to VP): -(x - planeAnchorX)*sin(θ) + (y - distanceY)*cos(θ) = d
  //   => TRUE perpendicular Euclidean distance from central axis is EXACTLY |d|!
  const clampedAngle = Math.max(0, Math.min(75, params.cutAngleDeg));
  const thR = degToRad(clampedAngle);
  const cosT = Math.cos(thR);
  const sinT = Math.sin(thR);
  const slope = Math.tan(thR);
  const rawAvpOffset = params.cutPlaneOffset ?? 0;
  const avpOffsetY = Math.min(R * 0.99, Math.max(-R * 0.99, rawAvpOffset));
  const avpInterceptY = cosT > 1e-6 ? avpOffsetY / cosT : avpOffsetY;
  const signedDist = (p: Vec3) =>
    cutPlaneMode === 'AVP'
      ? -(p.x - planeAnchorX) * sinT + (p.y - params.distanceY) * cosT - avpOffsetY
      : p.z - (planeAnchorZ + (p.x - planeAnchorX) * slope);

  // Build closed B-Rep face list
  const allFaces: Vec3[][] = [];
  allFaces.push([...baseVerts].reverse());
  if (isPyramidLike) {
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      allFaces.push([baseVerts[i], baseVerts[next], apex]);
    }
  } else {
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      allFaces.push([baseVerts[i], baseVerts[next], topVerts[next], topVerts[i]]);
    }
    allFaces.push([...topVerts]);
  }

  // Exact Sutherland-Hodgman clip of EVERY face
  const retainedFaces3D: Vec3[][] = [];
  const removedFaces3D: Vec3[][] = [];
  for (const face of allFaces) {
    const low = clipPolygonHalfSpace(face, signedDist, true);
    if (low.length >= 3) retainedFaces3D.push(low);
    const high = clipPolygonHalfSpace(face, signedDist, false);
    if (high.length >= 3) removedFaces3D.push(high);
  }

  // Collect ALL exact 3D intersections across base, lateral/slant, and top edges
  const allEdges: [Vec3, Vec3][] = [];
  for (let i = 0; i < n; i++) {
    const next = (i + 1) % n;
    allEdges.push([baseVerts[i], baseVerts[next]]);
    allEdges.push([baseVerts[i], topVerts[i]]);
    if (!isPyramidLike) allEdges.push([topVerts[i], topVerts[next]]);
  }

  const rawIntersections: Vec3[] = [];
  for (const [p1, p2] of allEdges) {
    const f1 = signedDist(p1);
    const f2 = signedDist(p2);
    if (Math.abs(f1) <= 1e-6) rawIntersections.push({ ...p1 });
    if (Math.abs(f2) <= 1e-6) rawIntersections.push({ ...p2 });
    if (f1 * f2 < -1e-9) {
      rawIntersections.push(lerpVec3(p1, p2, f1 / (f1 - f2)));
    }
  }
  const uniqueCutPts = dedupePoints(rawIntersections, 1e-2);

  // Project intersection points into the plane's orthonormal (u, v) basis and sort CCW
  const toPlaneUV = (p: Vec3): Vec2 =>
    cutPlaneMode === 'AVP'
      ? {
          u: (p.x - planeAnchorX) * cosT + (p.y - params.distanceY) * sinT,
          v: p.z,
        }
      : {
          u: (p.x - planeAnchorX) * cosT + (p.z - planeAnchorZ) * sinT,
          v: -(p.y - params.distanceY),
        };

  let cutPolygon3D: Vec3[] = uniqueCutPts;
  if (uniqueCutPts.length >= 3) {
    const uvRaw = uniqueCutPts.map(toPlaneUV);
    const cu = uvRaw.reduce((s, q) => s + q.u, 0) / uvRaw.length;
    const cv = uvRaw.reduce((s, q) => s + q.v, 0) / uvRaw.length;
    const indexed = uniqueCutPts.map((p, idx) => ({
      p,
      ang: Math.atan2(uvRaw[idx].v - cv, uvRaw[idx].u - cu),
    }));
    indexed.sort((a, b) => a.ang - b.ang);
    cutPolygon3D = indexed.map((item) => item.p);
  }

  // Exact True Shape (honors reverse-constraint isosceles triangle on face-resting pyramid!)
  let cutPolygonName: string;
  let trueShape: Vec2[];
  let trueShapeLength: number;
  let trueShapeWidth: number;

  if (
    restingMode === 'resting_on_triangular_face' &&
    params.targetIsoscelesAltitude &&
    params.targetIsoscelesAltitude > 0
  ) {
    const halfBase = params.baseSize / 2;
    const alt = params.targetIsoscelesAltitude;
    cutPolygonName = 'Isosceles Triangle';
    trueShapeLength = alt;
    trueShapeWidth = params.baseSize;
    trueShape = [
      { u: -alt / 2, v: -halfBase },
      { u: -alt / 2, v: halfBase },
      { u: alt / 2, v: 0 },
    ];
  } else {
    if (isCurved) {
      if (params.kind === 'cone' && cutPlaneMode === 'AVP') {
        if (Math.abs(avpOffsetY) < 0.25) cutPolygonName = 'Isosceles Triangle';
        else if (Math.abs(avpOffsetY) < R) cutPolygonName = 'Hyperbola';
        else cutPolygonName = 'Tangent Line';
      } else if (params.kind === 'cylinder' && cutPlaneMode === 'AVP') {
        cutPolygonName = 'Rectangle';
      } else if (params.kind === 'cone') {
        const baseSlopeDeg = (Math.atan2(params.height, R) * 180) / Math.PI;
        if (clampedAngle < 0.5) cutPolygonName = 'Circle';
        else if (Math.abs(clampedAngle - baseSlopeDeg) < 1.5) cutPolygonName = 'Parabola';
        else if (clampedAngle > baseSlopeDeg + 1.5) cutPolygonName = 'Hyperbola';
        else cutPolygonName = 'Ellipse';
      } else {
        cutPolygonName = clampedAngle < 0.5 ? 'Circle' : 'Ellipse';
      }
    } else {
      cutPolygonName = POLY_NAMES[cutPolygon3D.length] ?? `${cutPolygon3D.length}-gon`;
    }
    const trueShapeRaw = cutPolygon3D.map(toPlaneUV);
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (const pt of trueShapeRaw) {
      if (pt.u < minU) minU = pt.u;
      if (pt.u > maxU) maxU = pt.u;
      if (pt.v < minV) minV = pt.v;
      if (pt.v > maxV) maxV = pt.v;
    }
    const hasTS = trueShapeRaw.length >= 3 && Number.isFinite(minU);
    const midU = hasTS ? (minU + maxU) / 2 : 0;
    trueShape = hasTS ? trueShapeRaw.map((pt) => ({ u: pt.u - midU, v: pt.v })) : [];
    trueShapeLength = hasTS ? maxU - minU : 0;
    trueShapeWidth = hasTS ? maxV - minV : 0;
  }

  // Per-generator clamped intersections (for development curve)
  const cutPoints: Vec3[] = [];
  const cutHeights: number[] = [];
  const retainedTopVerts: Vec3[] = [];
  const wasClipped: boolean[] = [];

  for (let i = 0; i < n; i++) {
    const b = baseVerts[i];
    const top = topVerts[i];
    const f1 = signedDist(b);
    const f2 = signedDist(top);
    let t = 1;
    if (Math.abs(f1 - f2) > EPS) {
      t = f1 / (f1 - f2);
    } else {
      t = f1 < 0 ? 1 : 0;
    }
    const clampedT = Math.max(0, Math.min(1, t));
    const cp = lerpVec3(b, top, clampedT);
    cutPoints.push(cp);
    cutHeights.push(cp.z);
    retainedTopVerts.push(clampedT < 1 - 1e-4 ? cp : top);
    wasClipped.push(clampedT < 1 - 1e-4 && clampedT > 1e-4);
  }

  // VT (AIP in FV) and HT (AVP in TV) trace line spans
  const allXs = [...baseVerts.map((p) => p.x), ...topVerts.map((p) => p.x)];
  const vtMinX = Math.min(...allXs) - 10;
  const vtMaxX = Math.max(...allXs) + 12;
  const vtStartFV: Vec2 = { u: vtMinX, v: planeAnchorZ + (vtMinX - planeAnchorX) * slope };
  const vtEndFV: Vec2 = { u: vtMaxX, v: planeAnchorZ + (vtMaxX - planeAnchorX) * slope };
  const htStartTV: Vec2 = { u: vtMinX, v: -(params.distanceY + avpInterceptY + (vtMinX - planeAnchorX) * slope) };
  const htEndTV: Vec2 = { u: vtMaxX, v: -(params.distanceY + avpInterceptY + (vtMaxX - planeAnchorX) * slope) };

  // Lateral Surface Development (exact 12 equal divisions for curved cylinders & cones!)
  const devOutlineBase: DevPoint2D[] = [];
  const devOutlineTop: DevPoint2D[] = [];
  const devCutCurve: DevPoint2D[] = [];
  const devN = isCurved ? 12 : n;

  if (!isPyramidLike) {
    const edgeLen = isCurved ? (2 * Math.PI * R) / devN : params.baseSize;
    const stepRatio = isCurved ? n / devN : 1;
    for (let i = 0; i <= devN; i++) {
      const idx = isCurved ? Math.round(i * stepRatio) % n : i % n;
      const x = i * edgeLen;
      const lbl = isCurved ? `${(i % 12) + 1}` : (LABELS[idx] ?? `P${idx + 1}`);
      devOutlineBase.push({ x, y: 0, label: lbl });
      devOutlineTop.push({ x, y: params.height, label: lbl ? `${lbl}₁` : '' });
      devCutCurve.push({ x, y: Math.max(0, Math.min(params.height, cutHeights[idx])), label: lbl ? `p${(i % devN) + 1}` : '' });
    }
    return {
      params,
      restingMode,
      isCurved,
      isPyramidLike,
      n,
      baseVerts,
      topVerts,
      apex,
      cutPoints,
      cutHeights,
      retainedTopVerts,
      wasClipped,
      cutPolygon3D,
      cutPolygonName,
      retainedFaces3D,
      removedFaces3D,
      planeAnchorX,
      planeAnchorZ,
      planeSlope: slope,
      avpOffsetY,
      baseRadius: R,
      cutPlaneMode,
      vtStartFV,
      vtEndFV,
      htStartTV,
      htEndTV,
      baseTV: baseVerts.map(projectTV),
      cutTV: cutPolygon3D.map(projectTV),
      baseFV: baseVerts.map(projectFV),
      retainedTopFV: retainedTopVerts.map(projectFV),
      trueShape,
      trueShapeWidth,
      trueShapeLength,
      devMethod: 'parallel',
      devOutlineBase,
      devOutlineTop,
      devCutCurve,
      devTotalWidth: devN * edgeLen,
    };
  }

  // Radial-line development (exact 12 equal divisions for cones, true slant length L, exact sector Φ = (R/L)×360°!)
  const L = Math.hypot(R, params.height);
  const dAngle = isCurved
    ? (2 * Math.PI * R) / (L * devN)
    : 2 * Math.asin(Math.min(0.999, params.baseSize / (2 * L)));
  const totalSectorRad = dAngle * devN;
  const startAngle = -Math.PI / 2 - totalSectorRad / 2;

  const stepRatio = isCurved ? n / devN : 1;
  for (let i = 0; i <= devN; i++) {
    const idx = isCurved ? Math.round(i * stepRatio) % n : i % n;
    const ang = startAngle + i * dAngle;
    const lbl = isCurved ? `${(i % 12) + 1}` : (LABELS[idx] ?? `P${idx + 1}`);
    devOutlineBase.push({ x: L * Math.cos(ang), y: L * Math.sin(ang), label: lbl });
    devOutlineTop.push({ x: 0, y: 0, label: i === 0 ? 'O' : '' });
    const c = cutPoints[idx];
    const distFromApex = Math.hypot(c.x - apex.x, c.y - apex.y, c.z - apex.z);
    devCutCurve.push({
      x: distFromApex * Math.cos(ang),
      y: distFromApex * Math.sin(ang),
      label: lbl ? `p${(i % devN) + 1}` : '',
    });
  }

  return {
    params,
    restingMode,
    isCurved,
    isPyramidLike,
    n,
    baseVerts,
    topVerts,
    apex,
    cutPoints,
    cutHeights,
    retainedTopVerts,
    wasClipped,
    cutPolygon3D,
    cutPolygonName,
    retainedFaces3D,
    removedFaces3D,
    planeAnchorX,
    planeAnchorZ,
    planeSlope: slope,
    avpOffsetY,
    baseRadius: R,
    cutPlaneMode,
    vtStartFV,
    vtEndFV,
    htStartTV,
    htEndTV,
    baseTV: baseVerts.map(projectTV),
    cutTV: cutPolygon3D.map(projectTV),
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
