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
  effectivePhiDeg: number;
  sumClamped: boolean;
  A: Vec3;
  B: Vec3;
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

  const aFv = projectFV(A);
  const bFv = projectFV(B);
  const aTv = projectTV(A);
  const bTv = projectTV(B);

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
  // P(t) = A + t * (B - A)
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
    effectivePhiDeg: phi,
    sumClamped,
    A,
    B,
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
  };
}
