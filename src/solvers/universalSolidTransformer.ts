/**
 * Module II: Universal Solid Rigid-Body Constraint & Orientation Resolver
 *
 * Converts descriptive phrasing (N.D. Bhatt / K. Venugopal / GMEST103) into
 * exact numeric base rotation angle, Stage-2 tilt angle from vertical (tiltDeg),
 * and Stage-3 turn angle (including exact apparent locus angle β when TRUE angle
 * φ to VP is requested on an already-tilted solid!).
 */

import type { SolidKind } from '../math/solids.ts';
import type { TiltConstraintType } from '../types/universalGraphics.ts';

export interface ResolvedSolidOrientation {
  baseRotationDeg: number;
  tiltFromVerticalDeg: number;
  turnDeg: number;
  tiltConstraint: TiltConstraintType;
  apparentBetaDeg: number | null;
  derivationSteps: string[];
}

/**
 * Resolve polygon base orientation angle (degrees) where 0° means edge 0 is
 * parallel to XY / VP.
 */
export function resolveBaseRotationAngle(sides: number, text: string): { deg: number; reason: string } {
  const t = text.toLowerCase();
  const halfStep = 180 / Math.max(3, sides);

  const edgeAngle = t.match(/(?:base\s+)?(?:edge|side)\s+(?:is\s+)?(?:inclined\s+at|makes|at)\s+(\d+(?:\.\d+)?)\s*deg\s+(?:to|with)\s+(?:the\s+)?vp/);
  if (edgeAngle) {
    const a = Number(edgeAngle[1]);
    return { deg: a, reason: `Base edge inclined ${a}° to VP` };
  }

  const faceAngle = t.match(/(?:vertical|rectangular|lateral)\s+faces?\s+(?:is\s+|are\s+)?(?:inclined\s+at|makes)\s+(\d+(?:\.\d+)?)\s*deg\s+(?:to|with)\s+(?:the\s+)?vp/);
  if (faceAngle) {
    const a = Number(faceAngle[1]);
    return { deg: a, reason: `Lateral face inclined ${a}° to VP` };
  }

  if (/(?:sides?|edges?)\s+(?:of\s+(?:the\s+)?base\s+)?parallel\s+to\s+(?:the\s+)?vp/.test(t)) {
    return { deg: 0, reason: 'Base edge parallel to VP (0°)' };
  }

  if (
    /(?:side|edge)\s+(?:of\s+(?:the\s+)?base\s+)?perpendicular\s+to\s+(?:the\s+)?vp/.test(t) ||
    /(?:corner|point)\s+of\s+(?:the\s+)?base\s+(?:is\s+)?(?:on|in|rest(?:s|ing)\s+on)\s+(?:the\s+)?(?:hp|vp)/.test(t) ||
    /freely\s+suspended\s+from\s+(?:one\s+of\s+(?:the|its)\s+)?(?:base\s+)?corners?/.test(t)
  ) {
    return { deg: halfStep, reason: `Rotated ${halfStep.toFixed(0)}° (corner / edge perpendicular to VP)` };
  }

  if (/rest(?:s|ing)\s+on\s+(?:the\s+)?(?:hp|vp)\s+on\s+(?:one\s+of\s+(?:the|its)\s+)?(?:triangular\s+face|slant\s+face|base\s+edge|longer\s+edge)/.test(t)) {
    const ang = sides % 2 === 0 ? 90 : halfStep;
    return { deg: ang, reason: `Rotated ${ang.toFixed(0)}° so resting edge is ⊥ to VP` };
  }

  return { deg: 0, reason: 'Default base orientation (0°)' };
}

/**
 * Resolve exact Stage-2 tilt angle from vertical (tiltDeg) and Stage-3 turn angle
 * including exact apparent locus angle β when true axis angle φ to VP is given!
 */
export function resolveSolidOrientation(
  kind: SolidKind,
  sides: number,
  baseSize: number,
  height: number,
  normalizedText: string,
  explicitAxisHP: number | null,
  explicitVP: number | null,
): ResolvedSolidOrientation {
  const t = normalizedText.toLowerCase();
  const isCurved = kind === 'cylinder' || kind === 'cone';
  const R = isCurved
    ? baseSize / 2
    : baseSize / (2 * Math.sin(Math.PI / Math.max(3, sides)));
  const apothem = isCurved ? R : baseSize / (2 * Math.tan(Math.PI / Math.max(3, sides)));
  const deg = (r: number) => (r * 180) / Math.PI;
  const rad = (d: number) => (d * Math.PI) / 180;

  const baseRot = resolveBaseRotationAngle(sides, t);
  const steps: string[] = [baseRot.reason];

  let tiltConstraint: TiltConstraintType = 'axis_true_angle';
  let tiltFromVertical = 0;

  // Special physical resting orientations from standard textbooks (N.D. Bhatt / Venugopal)
  if (/rest(?:s|ing)\s+on\s+(?:the\s+)?hp\s+on\s+(?:one\s+of\s+(?:the|its)\s+)?(?:triangular|slant)\s+faces?/.test(t) && kind === 'pyramid') {
    tiltConstraint = 'slant_face_on_plane';
    const slantSlopeDeg = deg(Math.atan2(apothem, height));
    tiltFromVertical = Math.min(115, 90 + slantSlopeDeg);
    steps.push(`Slant face on HP: tilt = 90° + atan(r/H) = 90° + ${slantSlopeDeg.toFixed(1)}° = ${tiltFromVertical.toFixed(1)}°`);
  } else if (/(?:triangular|slant)\s+faces?\s+(?:is\s+)?vertical/.test(t) && kind === 'pyramid') {
    tiltConstraint = 'slant_face_vertical';
    tiltFromVertical = deg(Math.atan2(apothem, height));
    steps.push(`Slant face vertical: tilt = atan(r/H) = ${tiltFromVertical.toFixed(1)}°`);
  } else if (/rest(?:s|ing)\s+on\s+(?:the\s+)?hp\s+on\s+(?:one\s+of\s+(?:the|its)\s+)?generators?/.test(t) && kind === 'cone') {
    tiltConstraint = 'generator_on_plane';
    const genAng = deg(Math.atan2(R, height));
    tiltFromVertical = Math.min(115, 90 + genAng);
    steps.push(`Generator on HP: tilt = 90° + atan(R/H) = 90° + ${genAng.toFixed(1)}° = ${tiltFromVertical.toFixed(1)}°`);
  } else if (/freely\s+suspended\s+from\s+(?:one\s+of\s+(?:the|its)\s+)?(?:base\s+)?corners?/.test(t)) {
    tiltConstraint = 'freely_suspended_corner';
    const gFactor = kind === 'pyramid' || kind === 'cone' ? 0.25 : 0.5;
    const gHeight = height * gFactor;
    const tiltFromDown = deg(Math.atan2(R, gHeight));
    tiltFromVertical = Math.min(90, tiltFromDown);
    steps.push(`Freely suspended from corner: CG at H·${gFactor} = ${gHeight.toFixed(1)} mm → axis tilts ${tiltFromVertical.toFixed(1)}°`);
  } else if (/base\s+(?:is\s+)?inclined\s+(?:at\s+)?(\d+(?:\.\d+)?)\s*deg\s+(?:to|with)\s+(?:the\s+)?hp/.test(t)) {
    tiltConstraint = 'base_true_angle';
    const baseMatch = t.match(/base\s+(?:is\s+)?inclined\s+(?:at\s+)?(\d+(?:\.\d+)?)\s*deg\s+(?:to|with)\s+(?:the\s+)?hp/);
    const baseAng = baseMatch ? Number(baseMatch[1]) : 45;
    tiltFromVertical = Math.max(0, Math.min(90, baseAng));
    steps.push(`Base inclined ${baseAng}° to HP → axis tilt from vertical = ${tiltFromVertical.toFixed(1)}°`);
  } else if (explicitAxisHP !== null) {
    tiltConstraint = 'axis_true_angle';
    tiltFromVertical = Math.max(0, Math.min(90, 90 - explicitAxisHP));
    steps.push(`Axis ∠HP θ = ${explicitAxisHP}° → tilt = 90° − ${explicitAxisHP}° = ${tiltFromVertical.toFixed(1)}°`);
  } else if (/axis\s+(?:is\s+)?parallel\s+to\s+(?:the\s+)?hp/.test(t)) {
    tiltConstraint = 'axis_true_angle';
    tiltFromVertical = 90;
    steps.push('Axis parallel to HP → tilt = 90°');
  }

  // Stage 3: Apparent vs True angle to VP
  let turnDeg = 0;
  let apparentBetaDeg: number | null = null;
  if (explicitVP !== null) {
    const isApparent = /top\s+view\s+of\s+(?:the\s+)?axis|apparent|appears\s+to\s+be/.test(t);
    if (isApparent || tiltFromVertical < 2) {
      turnDeg = Math.max(0, Math.min(80, explicitVP));
      apparentBetaDeg = turnDeg;
      steps.push(`Top-view axis angle β = ${turnDeg.toFixed(1)}°`);
    } else {
      // Exact locus formula: sin(β) = (L_true * sin(φ)) / L_proj
      // where L_proj = L_true * sin(tiltFromVertical)
      const projFactor = Math.sin(rad(Math.min(89.9, tiltFromVertical)));
      const ratio = Math.sin(rad(explicitVP)) / Math.max(0.15, projFactor);
      if (ratio <= 1) {
        apparentBetaDeg = deg(Math.asin(ratio));
        turnDeg = Math.max(0, Math.min(80, Math.round(apparentBetaDeg * 10) / 10));
        steps.push(`True ∠VP φ=${explicitVP}° → locus apparent β = asin(sin φ / sin tilt) = ${apparentBetaDeg.toFixed(1)}°`);
      } else {
        turnDeg = 80;
        steps.push(`True ∠VP φ=${explicitVP}° exceeds geometric limit for tilt ${tiltFromVertical.toFixed(1)}° — clamped turn to 80°.`);
      }
    }
  }

  return {
    baseRotationDeg: Math.round(baseRot.deg * 10) / 10,
    tiltFromVerticalDeg: Math.round(Math.min(90, tiltFromVertical) * 10) / 10,
    turnDeg: Math.round(turnDeg * 10) / 10,
    tiltConstraint,
    apparentBetaDeg,
    derivationSteps: steps,
  };
}
