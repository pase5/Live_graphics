/**
 * Module I: Iterative 5-DOF Universal Straight Line Constraint Solver
 *
 * Solves ANY valid combination of 5 geometric constraints on a 3D line:
 *   - Endpoints (y1, z1, y2, z2), midpoint M(ym, zm), projector distance (dx)
 *   - True Length (TL), Front View Length (FVL), Top View Length (TVL)
 *   - True inclinations (θ with HP, φ with VP), Apparent inclinations (α, β)
 *   - Traces (VT z-coordinate on y=0, HT y-coordinate on z=0)
 *   - Multi-quadrant signs & ascending/descending/receding/approaching trends
 *
 * Includes fix over the draft spec: midpoint symmetry back-fill works even
 * when BOTH y1 and y2 (or z1 and z2) are initially null (classic N.D. Bhatt case!).
 */

import type { LineConstraints, Vec3D } from '../types/universalGraphics.ts';

export interface SolvedLine3D {
  labels: [string, string];
  p1: Vec3D;
  p2: Vec3D;
  midpoint: Vec3D;
  trueLength: number;
  fvLength: number;
  tvLength: number;
  projectorDist: number;
  thetaDeg: number;
  phiDeg: number;
  alphaDeg: number;
  betaDeg: number;
  vt: Vec3D | null;
  ht: Vec3D | null;
  steps: string[];
  warnings: string[];
  crossesVP: boolean;
  crossesHP: boolean;
  constraintCount: number;
}

export function createEmptyLineConstraints(labels: [string, string] = ['A', 'B']): LineConstraints {
  return {
    labels,
    x1: 0,
    y1: null,
    z1: null,
    x2: null,
    y2: null,
    z2: null,
    xm: null,
    ym: null,
    zm: null,
    q1_signs: { y: 1, z: 1 },
    q2_signs: { y: 1, z: 1 },
    true_length: null,
    fv_length: null,
    tv_length: null,
    projector_dist: null,
    theta_hp_deg: null,
    phi_vp_deg: null,
    alpha_fv_deg: null,
    beta_tv_deg: null,
    vt_z: null,
    ht_y: null,
    vt_projector_dist_from_1: null,
    ht_projector_dist_from_1: null,
    z_trend: 'ascending',
    y_trend: 'receding',
  };
}

export function solveUniversalLine(c: LineConstraints): SolvedLine3D {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const deg = (r: number) => (r * 180) / Math.PI;
  const steps: string[] = [];
  const warnings: string[] = [];

  let y1 = c.y1;
  let z1 = c.z1;
  let y2 = c.y2;
  let z2 = c.z2;
  let dx = c.projector_dist ?? (c.x2 !== null ? Math.abs(c.x2 - c.x1) : null);
  let tl = c.true_length;
  let fv = c.fv_length;
  let tv = c.tv_length;
  let th = c.theta_hp_deg !== null ? rad(c.theta_hp_deg) : null;
  let ph = c.phi_vp_deg !== null ? rad(c.phi_vp_deg) : null;
  let al = c.alpha_fv_deg !== null ? rad(c.alpha_fv_deg) : null;
  let be = c.beta_tv_deg !== null ? rad(c.beta_tv_deg) : null;

  // Guard θ + φ ≤ 90°
  if (th !== null && ph !== null && c.theta_hp_deg! + c.phi_vp_deg! > 90) {
    const clampedPhi = Math.max(0, 90 - c.theta_hp_deg!);
    warnings.push(`θ + φ (${c.theta_hp_deg! + c.phi_vp_deg!}°) exceeds 90° — clamped φ to ${clampedPhi}°.`);
    ph = rad(clampedPhi);
  }

  // Track signed trends; if endpoint 2 is in negative quadrant relative to endpoint 1, honor it
  const zSign =
    z1 !== null && z2 !== null
      ? (z2 >= z1 ? 1 : -1)
      : c.z_trend === 'descending'
        ? -1
        : 1;
  const ySign =
    y1 !== null && y2 !== null
      ? (y2 >= y1 ? 1 : -1)
      : c.y_trend === 'approaching'
        ? -1
        : 1;

  // Expand midpoint when one endpoint is known
  if (c.ym !== null && y1 !== null && y2 === null) y2 = 2 * c.ym - y1;
  if (c.ym !== null && y2 !== null && y1 === null) y1 = 2 * c.ym - y2;
  if (c.zm !== null && z1 !== null && z2 === null) z2 = 2 * c.zm - z1;
  if (c.zm !== null && z2 !== null && z1 === null) z1 = 2 * c.zm - z2;

  let dz: number | null = z1 !== null && z2 !== null ? z2 - z1 : null;
  let dy: number | null = y1 !== null && y2 !== null ? y2 - y1 : null;

  // Count independent inputs given
  const constraintCount = [
    c.y1, c.z1, c.y2, c.z2, c.ym, c.zm,
    c.projector_dist ?? c.x2,
    c.true_length, c.fv_length, c.tv_length,
    c.theta_hp_deg, c.phi_vp_deg, c.alpha_fv_deg, c.beta_tv_deg,
    c.vt_z, c.ht_y,
  ].filter((v) => v !== null).length;

  // Iterative fixed-point propagation (converges in <= 6 passes)
  for (let iter = 0; iter < 8; iter++) {
    if (dz === null && z1 !== null && z2 !== null) dz = z2 - z1;
    if (dy === null && y1 !== null && y2 !== null) dy = y2 - y1;

    // 1. dz / dy from TL and true angles
    if (dz === null && tl !== null && th !== null) {
      dz = zSign * tl * Math.sin(th);
      steps.push(`Δz = TL·sin(θ) = ${tl.toFixed(1)}·sin(${deg(th).toFixed(1)}°) = ${dz.toFixed(2)} mm`);
    }
    if (dy === null && tl !== null && ph !== null) {
      dy = ySign * tl * Math.sin(ph);
      steps.push(`Δy = TL·sin(φ) = ${tl.toFixed(1)}·sin(${deg(ph).toFixed(1)}°) = ${dy.toFixed(2)} mm`);
    }

    // 2. FVL / TVL from TL and true angles (and inverse!)
    if (fv === null && tl !== null && ph !== null) {
      fv = tl * Math.cos(ph);
      steps.push(`FVL = TL·cos(φ) = ${fv.toFixed(2)} mm`);
    }
    if (tv === null && tl !== null && th !== null) {
      tv = tl * Math.cos(th);
      steps.push(`TVL = TL·cos(θ) = ${tv.toFixed(2)} mm`);
    }
    if (tl === null && fv !== null && ph !== null && Math.cos(ph) > 1e-6) tl = fv / Math.cos(ph);
    if (tl === null && tv !== null && th !== null && Math.cos(th) > 1e-6) tl = tv / Math.cos(th);

    // 3. Apparent angles α & β
    if (al !== null) {
      if (fv !== null && dx === null) dx = fv * Math.cos(al);
      if (fv !== null && dz === null) dz = zSign * fv * Math.sin(al);
      if (dx !== null && fv === null && Math.cos(al) > 1e-6) fv = dx / Math.cos(al);
      if (dz !== null && dx === null && Math.tan(al) > 1e-6) dx = Math.abs(dz) / Math.tan(al);
      if (dx !== null && dz === null) dz = zSign * dx * Math.tan(al);
    }
    if (be !== null) {
      if (tv !== null && dx === null) dx = tv * Math.cos(be);
      if (tv !== null && dy === null) dy = ySign * tv * Math.sin(be);
      if (dx !== null && tv === null && Math.cos(be) > 1e-6) tv = dx / Math.cos(be);
      if (dy !== null && dx === null && Math.tan(be) > 1e-6) dx = Math.abs(dy) / Math.tan(be);
      if (dx !== null && dy === null) dy = ySign * dx * Math.tan(be);
    }

    // 4. Pythagorean coupling between (dx, dy, dz, fv, tv, tl)
    if (fv !== null && dz !== null && dx === null) {
      dx = Math.sqrt(Math.max(0, fv * fv - dz * dz));
      steps.push(`Δx = √(FVL² − Δz²) = √(${fv.toFixed(1)}² − ${Math.abs(dz).toFixed(1)}²) = ${dx.toFixed(2)} mm`);
    }
    if (tv !== null && dy !== null && dx === null) {
      dx = Math.sqrt(Math.max(0, tv * tv - dy * dy));
      steps.push(`Δx = √(TVL² − Δy²) = √(${tv.toFixed(1)}² − ${Math.abs(dy).toFixed(1)}²) = ${dx.toFixed(2)} mm`);
    }
    if (dx !== null && dz !== null && fv === null) {
      fv = Math.hypot(dx, dz);
      steps.push(`FVL = √(Δx² + Δz²) = ${fv.toFixed(2)} mm`);
    }
    if (dx !== null && dy !== null && tv === null) {
      tv = Math.hypot(dx, dy);
      steps.push(`TVL = √(Δx² + Δy²) = ${tv.toFixed(2)} mm`);
    }
    if (tl !== null && dz !== null && tv === null) tv = Math.sqrt(Math.max(0, tl * tl - dz * dz));
    if (tl !== null && dy !== null && fv === null) fv = Math.sqrt(Math.max(0, tl * tl - dy * dy));
    if (tl !== null && fv !== null && dy === null) dy = ySign * Math.sqrt(Math.max(0, tl * tl - fv * fv));
    if (tl !== null && tv !== null && dz === null) dz = zSign * Math.sqrt(Math.max(0, tl * tl - tv * tv));
    if (dx !== null && dy !== null && dz !== null && tl === null) {
      tl = Math.hypot(dx, dy, dz);
      steps.push(`TL = √(Δx² + Δy² + Δz²) = ${tl.toFixed(2)} mm`);
    }

    // 5. Trace coupling (VT lies on y = 0; HT lies on z = 0)
    if (c.vt_z !== null && z1 !== null && dz !== null && dy !== null && y1 === null && Math.abs(dz) > 1e-6) {
      y1 = ((z1 - c.vt_z) / dz) * dy;
    }
    if (c.ht_y !== null && y1 !== null && dy !== null && dz !== null && z1 === null && Math.abs(dy) > 1e-6) {
      z1 = ((y1 - c.ht_y) / dy) * dz;
    }

    // 6. Midpoint symmetry back-fill (works even when BOTH endpoints are initially unknown!)
    if (c.ym !== null && dy !== null && y1 === null && y2 === null) {
      y1 = c.ym - dy / 2;
      y2 = c.ym + dy / 2;
      steps.push(`Midpoint M(y=${c.ym}): y₁ = ${y1.toFixed(1)}, y₂ = ${y2.toFixed(1)} mm`);
    }
    if (c.zm !== null && dz !== null && z1 === null && z2 === null) {
      z1 = c.zm - dz / 2;
      z2 = c.zm + dz / 2;
      steps.push(`Midpoint M(z=${c.zm}): z₁ = ${z1.toFixed(1)}, z₂ = ${z2.toFixed(1)} mm`);
    }

    // 7. Back-fill missing endpoint coordinates
    if (z1 !== null && dz !== null && z2 === null) z2 = z1 + dz;
    if (z2 !== null && dz !== null && z1 === null) z1 = z2 - dz;
    if (y1 !== null && dy !== null && y2 === null) y2 = y1 + dy;
    if (y2 !== null && dy !== null && y1 === null) y1 = y2 - dy;

    if (tl !== null && dz !== null && th === null && tl > 1e-6) th = Math.asin(Math.min(1, Math.abs(dz) / tl));
    if (tl !== null && dy !== null && ph === null && tl > 1e-6) ph = Math.asin(Math.min(1, Math.abs(dy) / tl));
  }

  // Fallback defaults for under-constrained inputs
  const fy1 = y1 ?? (c.ym !== null ? c.ym - 15 : 15);
  const fz1 = z1 ?? (c.zm !== null ? c.zm - 15 : 15);
  const fdx = dx ?? 48;
  const fy2 = y2 ?? fy1 + (dy ?? ySign * 24);
  const fz2 = z2 ?? fz1 + (dz ?? zSign * 24);

  if (y1 === null || z1 === null) {
    warnings.push(`End ${c.labels[0]} position partially defaulted — check constraints if exact placement matters.`);
  }

  const finalTL = Math.hypot(fdx, fy2 - fy1, fz2 - fz1) || 1;
  const finalFV = Math.hypot(fdx, fz2 - fz1);
  const finalTV = Math.hypot(fdx, fy2 - fy1);
  const thetaDeg = deg(Math.asin(Math.min(1, Math.abs(fz2 - fz1) / finalTL)));
  const phiDeg = deg(Math.asin(Math.min(1, Math.abs(fy2 - fy1) / finalTL)));
  const alphaDeg = deg(Math.atan2(Math.abs(fz2 - fz1), Math.max(1e-6, fdx)));
  const betaDeg = deg(Math.atan2(Math.abs(fy2 - fy1), Math.max(1e-6, fdx)));

  const vt =
    Math.abs(fy2 - fy1) > 1e-6
      ? {
          x: c.x1 + (-fy1 / (fy2 - fy1)) * fdx,
          y: 0,
          z: fz1 + (-fy1 / (fy2 - fy1)) * (fz2 - fz1),
        }
      : null;
  const ht =
    Math.abs(fz2 - fz1) > 1e-6
      ? {
          x: c.x1 + (-fz1 / (fz2 - fz1)) * fdx,
          y: fy1 + (-fz1 / (fz2 - fz1)) * (fy2 - fy1),
          z: 0,
        }
      : null;

  const crossesVP = fy1 * fy2 < 0;
  const crossesHP = fz1 * fz2 < 0;
  if (crossesVP) steps.push(`Line pierces VP between ${c.labels[0]} and ${c.labels[1]} (VT at z = ${vt?.z.toFixed(1)} mm).`);
  if (crossesHP) steps.push(`Line pierces HP between ${c.labels[0]} and ${c.labels[1]} (HT at y = ${ht?.y.toFixed(1)} mm).`);

  // Deduplicate step strings cleanly
  const uniqueSteps = Array.from(new Set(steps)).slice(0, 5);

  return {
    labels: c.labels,
    p1: { x: c.x1, y: fy1, z: fz1 },
    p2: { x: c.x1 + fdx, y: fy2, z: fz2 },
    midpoint: {
      x: c.x1 + fdx / 2,
      y: (fy1 + fy2) / 2,
      z: (fz1 + fz2) / 2,
    },
    trueLength: finalTL,
    fvLength: finalFV,
    tvLength: finalTV,
    projectorDist: fdx,
    thetaDeg,
    phiDeg,
    alphaDeg,
    betaDeg,
    vt,
    ht,
    steps: uniqueSteps,
    warnings,
    crossesVP,
    crossesHP,
    constraintCount,
  };
}
