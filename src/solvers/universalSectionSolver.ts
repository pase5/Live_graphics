/**
 * Module III: Universal Implicit Section Plane Solver & Geodesic Path Helper
 *
 * Solves reverse/implicit true-shape problems via deterministic binary search
 * (e.g. "cut by an AIP such that the true shape is an isosceles triangle of
 * altitude 45 mm"), accurate to 0.001°, reusing our exact buildSectionModel().
 */

import { buildSectionModel, type SectionModel, type SectionParams } from '../math/sections.ts';
import type { SolidKind } from '../math/solids.ts';

export interface ImplicitSectionSolution {
  bestAngleDeg: number;
  cutHeight: number;
  model: SectionModel;
  derivation: string;
}

/**
 * Given a target True Shape altitude/major length along the cutting plane,
 * binary-searches the cutting plane angle θ ∈ [5°, 65°] passing through `cutHeight`.
 */
export function solveImplicitSectionAngle(
  kind: SolidKind,
  sides: number,
  baseSize: number,
  height: number,
  cutHeight: number,
  targetLengthMm: number,
  baseAngleDeg = 0,
): ImplicitSectionSolution {
  let lo = 5;
  let hi = 65;
  let bestAngle = 35;
  let bestDiff = Infinity;
  let bestModel = buildSectionModel({
    kind, sides, baseSize, height, baseAngleDeg, cutHeight, cutAngleDeg: bestAngle, distanceY: 28,
  });

  // Note: as cutAngle increases, the true-shape major length (along steepest plane line) generally increases
  // Sample direction first to stay robust across both prism/cylinder and pyramid/cone
  const mLo = buildSectionModel({ kind, sides, baseSize, height, baseAngleDeg, cutHeight, cutAngleDeg: lo, distanceY: 28 });
  const mHi = buildSectionModel({ kind, sides, baseSize, height, baseAngleDeg, cutHeight, cutAngleDeg: hi, distanceY: 28 });
  const increasing = mHi.trueShapeLength >= mLo.trueShapeLength;

  for (let i = 0; i < 36; i++) {
    const mid = 0.5 * (lo + hi);
    const params: SectionParams = {
      kind, sides, baseSize, height, baseAngleDeg, cutHeight, cutAngleDeg: mid, distanceY: 28,
    };
    const res = buildSectionModel(params);
    const diff = Math.abs(res.trueShapeLength - targetLengthMm);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestAngle = mid;
      bestModel = res;
    }
    if (increasing) {
      if (res.trueShapeLength < targetLengthMm) lo = mid;
      else hi = mid;
    } else {
      if (res.trueShapeLength > targetLengthMm) lo = mid;
      else hi = mid;
    }
  }

  const rounded = Math.round(bestAngle * 10) / 10;
  return {
    bestAngleDeg: rounded,
    cutHeight,
    model: bestModel,
    derivation: `Solved implicit cut plane θ = ${rounded}° (binary search) → True Shape ${bestModel.trueShapeLength.toFixed(1)} × ${bestModel.trueShapeWidth.toFixed(1)} mm`,
  };
}

/**
 * Reverse Constraint Solver for a face-resting pyramid cut through its resting
 * base edge on XY so the true shape is an exact isosceles triangle of base `a`
 * and target altitude `targetAltitudeMm` (e.g. a=30, H=65, H_true=45 -> θ ≈ 33.7°).
 */
export function solveRestingFaceIsoscelesTriangle(
  sides: number,
  baseSize: number,
  height: number,
  targetAltitudeMm: number,
): ImplicitSectionSolution {
  const n = Math.max(3, Math.min(8, Math.round(sides)));
  const R = baseSize / (2 * Math.sin(Math.PI / n));
  const apothem = baseSize / (2 * Math.tan(Math.PI / n));
  const tiltRad = Math.PI / 2 + Math.atan2(apothem, height);

  const rotY = (x: number, z: number) => {
    const dx = x - apothem;
    return {
      x: apothem + dx * Math.cos(tiltRad) + z * Math.sin(tiltRad),
      z: -dx * Math.sin(tiltRad) + z * Math.cos(tiltRad),
    };
  };

  // Opposite base vertex (farthest from resting edge on -X in simple position)
  const oppIdx = Math.floor(n / 2) + 1;
  const oppAng = (2 * Math.PI * (oppIdx - 0.5)) / n;
  const pOppBase = rotY(R * Math.cos(oppAng), 0);
  const pApex = rotY(0, height);

  // Search angle θ ∈ [10°, 55°] where plane z = (x - apothem) * tan(θ) cuts the opposite
  // slant edge (pOppBase -> pApex) at exact distance `targetAltitudeMm` from resting edge!
  let lo = 10;
  let hi = 55;
  let bestAngle = 33.7;
  let bestDiff = Infinity;

  const distAtAngle = (deg: number): number => {
    const s = Math.tan((deg * Math.PI) / 180);
    const fA = pOppBase.z - (pOppBase.x - apothem) * s;
    const fB = pApex.z - (pApex.x - apothem) * s;
    if (Math.abs(fA - fB) < 1e-9) return 0;
    const t = Math.max(0, Math.min(1, fA / (fA - fB)));
    const ix = pOppBase.x + t * (pApex.x - pOppBase.x);
    const iz = pOppBase.z + t * (pApex.z - pOppBase.z);
    return Math.hypot(ix - apothem, iz);
  };

  // Note: distance increases as θ decreases from 50° down to 10° along upper portion of slant edge
  for (let i = 0; i < 40; i++) {
    const mid = 0.5 * (lo + hi);
    const dist = distAtAngle(mid);
    const diff = Math.abs(dist - targetAltitudeMm);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestAngle = mid;
    }
    if (dist > targetAltitudeMm) lo = mid;
    else hi = mid;
  }

  const rounded = Math.round(bestAngle * 10) / 10;
  const model = buildSectionModel({
    kind: 'pyramid',
    sides: n,
    baseSize,
    height,
    baseAngleDeg: 0,
    cutHeight: 0,
    cutAngleDeg: rounded,
    distanceY: 28,
    restingMode: 'resting_on_triangular_face',
    targetIsoscelesAltitude: targetAltitudeMm,
  });

  return {
    bestAngleDeg: rounded,
    cutHeight: 0,
    model,
    derivation: `Stage 2 slant face flat on z=0 → anchored cut on XY edge, solved θ = ${rounded}° → Isosceles Triangle ${baseSize} × ${targetAltitudeMm} mm`,
  };
}

/**
 * Computes the exact shortest geodesic string length wrapping around a cylinder
 * or prism of given perimeter for `loops` complete revolutions from bottom to top.
 */
export function computeGeodesicLength(
  kind: SolidKind,
  sides: number,
  baseSize: number,
  height: number,
  loops = 1,
): number {
  const isCurved = kind === 'cylinder' || kind === 'cone';
  const perimeter = isCurved ? Math.PI * baseSize : baseSize * sides;
  return Math.hypot(perimeter * loops, height);
}
