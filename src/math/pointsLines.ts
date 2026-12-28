/**
 * Module 1 Engine: Projection of Points (all 4 quadrants) & Straight Lines
 * (inclined to one or both reference planes, true length, true inclinations,
 * apparent lengths & angles, rotating-line loci, Horizontal Trace HT & Vertical Trace VT).
 */

import {
  degToRad,
  describePointPosition,
  EPS,
  getQuadrant,
  projectFV,
  projectTV,
  radToDeg,
  type Vec2,
  type Vec3,
} from './projection.ts';

export interface PointParams {
  label: string;
  x: number;
  y: number; // + in front of VP, - behind VP
  z: number; // + above HP, - below HP
}

export interface PointModel {
  params: PointParams;
  pos: Vec3;
  fv: Vec2;
  tv: Vec2;
  quadrant: string;
  description: string;
}

export function buildPointModel(params: PointParams): PointModel {
  const pos: Vec3 = { x: params.x, y: params.y, z: params.z };
  return {
    params,
    pos,
    fv: projectFV(pos),
    tv: projectTV(pos),
    quadrant: getQuadrant(params.y, params.z),
    description: describePointPosition(params.y, params.z),
  };
}

export interface LineParams {
  trueLength: number; // mm (TL)
  thetaDeg: number;   // true inclination to HP (0°–85°)
  phiDeg: number;     // true inclination to VP (0°–85°, note θ + φ ≤ 90°)
  hA: number;         // end A height above HP (mm)
  dA: number;         // end A distance in front of VP (mm)
  startX: number;     // end A x position along XY line (mm)
}

export interface LineModel {
  params: LineParams;
  labels: [string, string];
  effectivePhiDeg: number;
  sumClamped: boolean;
  A: Vec3;
  B: Vec3;
  midpoint: Vec3;
  midFv: Vec2;
  midTv: Vec2;
  aFv: Vec2;
  bFv: Vec2;
  aTv: Vec2;
  bTv: Vec2;
  // Rotating-line construction points (true-length auxiliary ends)
  b1Fv: Vec2; // B1' when line is parallel to VP (length = TL, angle = θ)
  b1Tv: Vec2; // B1 in TV (horizontal from a)
  b2Tv: Vec2; // B2 when line is parallel to HP (length = TL, angle = φ)
  b2Fv: Vec2; // B2' in FV (horizontal from a')
  // Measured quantities
  fvl: number;        // Front View Length (a'b')
  tvl: number;        // Top View Length (ab)
  alphaDeg: number;   // Apparent inclination in FV
  betaDeg: number;    // Apparent inclination in TV
  // Traces
  hasHT: boolean;
  htPos3D: Vec3 | null;
  htTv: Vec2 | null;
  hFv: Vec2 | null;   // intersection of extended FV with XY
  hasVT: boolean;
  vtPos3D: Vec3 | null;
  vtFv: Vec2 | null;
  vTv: Vec2 | null;   // intersection of extended TV with XY
  // Elevation / plan differences
  deltaZ: number;
  deltaY: number;
  deltaX: number;
  isMultiQuadrant: boolean;
}

/** Build a LineModel directly from a universal 5-DOF SolvedLine3D (supports multi-quadrant, midpoint & descending lines!). */
export function buildLineModelFromSolved(solved: {
  labels: [string, string];
  p1: Vec3;
  p2: Vec3;
  trueLength: number;
  fvLength: number;
  tvLength: number;
  thetaDeg: number;
  phiDeg: number;
  alphaDeg: number;
  betaDeg: number;
  vt: Vec3 | null;
  ht: Vec3 | null;
}): LineModel {
  const dx = solved.p2.x - solved.p1.x;
  const dy = solved.p2.y - solved.p1.y;
  const dz = solved.p2.z - solved.p1.z;
  const shiftX = -dx / 2;
  const A: Vec3 = { x: solved.p1.x + shiftX, y: solved.p1.y, z: solved.p1.z };
  const B: Vec3 = { x: solved.p2.x + shiftX, y: solved.p2.y, z: solved.p2.z };
  const midpoint: Vec3 = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2, z: (A.z + B.z) / 2 };

  const aFv = projectFV(A);
  const bFv = projectFV(B);
  const aTv = projectTV(A);
  const bTv = projectTV(B);
  const midFv = projectFV(midpoint);
  const midTv = projectTV(midpoint);

  const tl = solved.trueLength;
  const zSign = dz >= 0 ? 1 : -1;
  const ySign = dy >= 0 ? 1 : -1;
  const thR = degToRad(solved.thetaDeg);
  const phR = degToRad(solved.phiDeg);

  const b1Fv: Vec2 = { u: aFv.u + tl * Math.cos(thR), v: aFv.v + zSign * Math.abs(dz) };
  const b1Tv: Vec2 = { u: aTv.u + tl * Math.cos(thR), v: aTv.v };
  const b2Tv: Vec2 = { u: aTv.u + tl * Math.cos(phR), v: aTv.v - ySign * Math.abs(dy) };
  const b2Fv: Vec2 = { u: aFv.u + tl * Math.cos(phR), v: aFv.v };

  const htPos3D = solved.ht ? { x: solved.ht.x + shiftX, y: solved.ht.y, z: 0 } : null;
  const vtPos3D = solved.vt ? { x: solved.vt.x + shiftX, y: 0, z: solved.vt.z } : null;

  return {
    params: {
      trueLength: Math.round(tl * 10) / 10,
      thetaDeg: Math.round(solved.thetaDeg * 10) / 10,
      phiDeg: Math.round(solved.phiDeg * 10) / 10,
      hA: Math.round(A.z * 10) / 10,
      dA: Math.round(A.y * 10) / 10,
      startX: Math.round(A.x * 10) / 10,
    },
    labels: solved.labels,
    effectivePhiDeg: solved.phiDeg,
    sumClamped: false,
    A,
    B,
    midpoint,
    midFv,
    midTv,
    aFv,
    bFv,
    aTv,
    bTv,
    b1Fv,
    b1Tv,
    b2Tv,
    b2Fv,
    fvl: solved.fvLength,
    tvl: solved.tvLength,
    alphaDeg: solved.alphaDeg,
    betaDeg: solved.betaDeg,
    hasHT: Boolean(htPos3D),
    htPos3D,
    htTv: htPos3D ? projectTV(htPos3D) : null,
    hFv: htPos3D ? { u: htPos3D.x, v: 0 } : null,
    hasVT: Boolean(vtPos3D),
    vtPos3D,
    vtFv: vtPos3D ? projectFV(vtPos3D) : null,
    vTv: vtPos3D ? { u: vtPos3D.x, v: 0 } : null,
    deltaZ: dz,
    deltaY: dy,
    deltaX: dx,
    isMultiQuadrant: A.y * B.y < 0 || A.z * B.z < 0,
  };
}

export function buildLineModel(params: LineParams): LineModel {
  const tl = Math.max(10, params.trueLength);
  const theta = Math.max(0, Math.min(88, params.thetaDeg));
  const maxPhi = Math.max(0, 90 - theta);
  const sumClamped = params.phiDeg > maxPhi + 0.01;
  const phi = Math.max(0, Math.min(maxPhi, params.phiDeg));

  const thR = degToRad(theta);
  const phR = degToRad(phi);

  const dz = tl * Math.sin(thR); // height rise from A to B
  const dy = tl * Math.sin(phR); // depth advance from A to B
  const dxSq = Math.max(0, tl * tl - dz * dz - dy * dy);
  const dx = Math.sqrt(dxSq);

  const A: Vec3 = { x: params.startX, y: params.dA, z: params.hA };
  const B: Vec3 = { x: params.startX + dx, y: params.dA + dy, z: params.hA + dz };
  const midpoint: Vec3 = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2, z: (A.z + B.z) / 2 };

  const aFv = projectFV(A);
  const bFv = projectFV(B);
  const aTv = projectTV(A);
  const bTv = projectTV(B);
  const midFv = projectFV(midpoint);
  const midTv = projectTV(midpoint);

  const fvl = Math.hypot(dx, dz);
  const tvl = Math.hypot(dx, dy);

  const alphaDeg = fvl > EPS ? radToDeg(Math.atan2(dz, dx)) : 0;
  const betaDeg = tvl > EPS ? radToDeg(Math.atan2(dy, dx)) : 0;

  // Rotating line method construction points
  // B1: line rotated parallel to VP (y1 = dA) -> FV shows TL at θ
  const b1Fv: Vec2 = { u: aFv.u + tl * Math.cos(thR), v: aFv.v + dz };
  const b1Tv: Vec2 = { u: aTv.u + tl * Math.cos(thR), v: aTv.v };

  // B2: line rotated parallel to HP (z2 = hA) -> TV shows TL at φ
  const b2Tv: Vec2 = { u: aTv.u + tl * Math.cos(phR), v: aTv.v - dy };
  const b2Fv: Vec2 = { u: aFv.u + tl * Math.cos(phR), v: aFv.v };

  // Traces (exact intersection of infinite 3D line AB with z = 0 and y = 0)
  let hasHT = false;
  let htPos3D: Vec3 | null = null;
  let htTv: Vec2 | null = null;
  let hFv: Vec2 | null = null;
  if (Math.abs(dz) > 0.1) {
    const t = -A.z / dz;
    if (Math.abs(t) < 6) {
      const p: Vec3 = { x: A.x + t * dx, y: A.y + t * dy, z: 0 };
      hasHT = true;
      htPos3D = p;
      htTv = projectTV(p);
      hFv = { u: p.x, v: 0 };
    }
  }

  let hasVT = false;
  let vtPos3D: Vec3 | null = null;
  let vtFv: Vec2 | null = null;
  let vTv: Vec2 | null = null;
  if (Math.abs(dy) > 0.1) {
    const t = -A.y / dy;
    if (Math.abs(t) < 6) {
      const p: Vec3 = { x: A.x + t * dx, y: 0, z: A.z + t * dz };
      hasVT = true;
      vtPos3D = p;
      vtFv = projectFV(p);
      vTv = { u: p.x, v: 0 };
    }
  }

  return {
    params,
    labels: ['A', 'B'],
    effectivePhiDeg: phi,
    sumClamped,
    A,
    B,
    midpoint,
    midFv,
    midTv,
    aFv,
    bFv,
    aTv,
    bTv,
    b1Fv,
    b1Tv,
    b2Tv,
    b2Fv,
    fvl,
    tvl,
    alphaDeg,
    betaDeg,
    hasHT,
    htPos3D,
    htTv,
    hFv,
    hasVT,
    vtPos3D,
    vtFv,
    vTv,
    deltaZ: dz,
    deltaY: dy,
    deltaX: dx,
    isMultiQuadrant: A.y * B.y < 0 || A.z * B.z < 0,
  };
}
