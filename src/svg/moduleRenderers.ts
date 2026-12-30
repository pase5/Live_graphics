/**
 * 2D SVG Renderers for:
 *   - Module 1: Points in 4 Quadrants & Straight Lines (Rotating-line method + HT/VT Traces)
 *   - Module 3: Sections of Solids (TV with hatching, FV with VT cutting plane, True Shape, Development)
 *   - Module 4: Isometric Projection / View + Isometric Scale comparison bar
 */

import { ISO_SCALE, type IsoModel } from '../math/isometric.ts';
import type { LineModel, PointModel } from '../math/pointsLines.ts';
import { formatDeg, formatMm, type Vec2 } from '../math/projection.ts';
import type { SectionModel } from '../math/sections.ts';
import { BIS_LINE_STYLES } from '../rendering/bisLineStyles.ts';
import type { PerspectiveResult } from '../solvers/obliqueAndPerspective.ts';
import {
  createBounds,
  DRAFT_COLORS,
  escapeXml,
  includePoint,
  svgAngleArc,
  svgLinearDimension,
  svgLine,
  svgPoint,
  svgText,
  sx,
  sy,
  wrapSvg,
} from './drafting.ts';

export interface CommonSvgOpts {
  showGrid: boolean;
  showDimensions: boolean;
  showMistake: boolean;
  step?: number;
}

/* ─────────────────────────── MODULE 1: POINTS ─────────────────────────── */
export function renderPointSvg(model: PointModel, opts: CommonSvgOpts): string {
  const b = createBounds();
  const body: string[] = [];
  const xMin = -48;
  const xMax = 52;
  includePoint(b, xMin, 42);
  includePoint(b, xMax, -42);
  includePoint(b, model.fv.u, model.fv.v);
  includePoint(b, model.tv.u, model.tv.v);

  // XY reference line
  body.push(svgLine({ u: xMin, v: 0 }, { u: xMax, v: 0 }, DRAFT_COLORS.visible, 1.25));
  body.push(svgText(xMin - 4, 0, 'X', DRAFT_COLORS.visible, 6.2, '700', 'end', true));
  body.push(svgText(xMax + 4, 0, 'Y', DRAFT_COLORS.visible, 6.2, '700', 'start', true));
  body.push(svgText(xMin + 8, 9, 'Above HP (VP)', DRAFT_COLORS.vp, 4.8, '700', 'start'));
  body.push(svgText(xMin + 8, -9, 'Below HP / In front of VP', DRAFT_COLORS.hp, 4.8, '700', 'start'));

  // Vertical projector line
  const vMin = Math.min(0, model.fv.v, model.tv.v);
  const vMax = Math.max(0, model.fv.v, model.tv.v);
  body.push(svgLine({ u: model.fv.u, v: vMin }, { u: model.fv.u, v: vMax }, DRAFT_COLORS.projector, 0.85, '3 2'));

  // Front View point a'
  const lbl = model.params.label.toLowerCase();
  body.push(svgPoint(model.fv, `${lbl}' (FV)`, DRAFT_COLORS.vp, 5, -3, 2.7, 5.8));
  // Top View point a
  body.push(svgPoint(model.tv, `${lbl} (TV)`, DRAFT_COLORS.hp, 5, 6, 2.7, 5.8));

  // Dimensions
  if (opts.showDimensions) {
    if (Math.abs(model.params.z) >= 1) {
      body.push(svgLinearDimension({ u: model.fv.u, v: 0 }, model.fv, 14, `${formatMm(Math.abs(model.params.z))}`, DRAFT_COLORS.vp));
    }
    if (Math.abs(model.params.y) >= 1) {
      body.push(svgLinearDimension({ u: model.tv.u, v: 0 }, model.tv, -14, `${formatMm(Math.abs(model.params.y))}`, DRAFT_COLORS.hp));
    }
  }

  // Highlight overlap warning for 2nd / 4th quadrant
  if (model.quadrant === '2nd Quadrant' || model.quadrant === '4th Quadrant') {
    body.push(
      svgText(0, -37, `Note: In ${model.quadrant}, both FV and TV lie on the same side of XY!`, DRAFT_COLORS.dim, 4.8, '600'),
    );
  }

  if (opts.showMistake) {
    // Swapped FV/TV mistake
    body.push(svgPoint({ u: model.fv.u - 12, v: -model.fv.v }, `✗ wrong ${lbl}'`, DRAFT_COLORS.mistake, -36, 5, 2.1, 4.8));
    body.push(svgText(0, 38, '⚠ Common mistake: flipping signs for 2nd/3rd/4th quadrant after unfolding HP 90° CW', DRAFT_COLORS.mistake, 4.6, '700'));
  }

  return wrapSvg(b, body.join(''), opts.showGrid, `Projection of Point ${lbl.toUpperCase()} — ${model.quadrant}`, model.description, 18);
}

/* ─────────────────────────── MODULE 1: LINES ─────────────────────────── */
export function renderLineSvg(model: LineModel, opts: CommonSvgOpts): string {
  const b = createBounds();
  const body: string[] = [];
  const step = opts.step ?? 0;

  const allPts: Vec2[] = [model.aFv, model.bFv, model.aTv, model.bTv, model.b1Fv, model.b1Tv, model.b2Fv, model.b2Tv];
  if (model.htTv) allPts.push(model.htTv, model.hFv!);
  if (model.vtFv) allPts.push(model.vtFv, model.vTv!);

  let minU = -45;
  let maxU = 65;
  for (const p of allPts) {
    minU = Math.min(minU, p.u);
    maxU = Math.max(maxU, p.u);
    includePoint(b, p.u, p.v);
  }
  const xyL = minU - 18;
  const xyR = maxU + 22;
  includePoint(b, xyL, 0);
  includePoint(b, xyR, 0);

  // Step 1: XY Line + End A
  body.push(svgLine({ u: xyL, v: 0 }, { u: xyR, v: 0 }, step === 1 ? DRAFT_COLORS.active : DRAFT_COLORS.visible, step === 1 ? 1.8 : 1.2));
  body.push(svgText(xyL - 4, 0, 'X', DRAFT_COLORS.visible, 6, '700', 'end', true));
  body.push(svgText(xyR + 4, 0, 'Y', DRAFT_COLORS.visible, 6, '700', 'start', true));

  // Locus lines of B in FV and TV (Step 2+)
  if (step === 0 || step >= 2) {
    const locCol = step === 2 ? DRAFT_COLORS.active : DRAFT_COLORS.vp;
    body.push(svgLine({ u: xyL + 8, v: model.bFv.v }, { u: xyR - 6, v: model.bFv.v }, locCol, 0.7, '6 2 1.2 2', step === 2 ? 1 : 0.6));
    body.push(svgText(xyR - 4, model.bFv.v + 3.5, "locus of b'", locCol, 4.4, '600', 'end'));
    body.push(svgLine({ u: xyL + 8, v: model.bTv.v }, { u: xyR - 6, v: model.bTv.v }, step === 2 ? DRAFT_COLORS.active : DRAFT_COLORS.hp, 0.7, '6 2 1.2 2', step === 2 ? 1 : 0.6));
    body.push(svgText(xyR - 4, model.bTv.v - 3.8, 'locus of b', step === 2 ? DRAFT_COLORS.active : DRAFT_COLORS.hp, 4.4, '600', 'end'));
  }

  // Rotating-line True Length construction lines (Step 2 & 3)
  if (step === 0 || step >= 2) {
    // True length line a'-b1' (angle θ)
    const tlActive = step === 2;
    body.push(svgLine(model.aFv, model.b1Fv, tlActive ? DRAFT_COLORS.active : DRAFT_COLORS.dim, tlActive ? 1.5 : 0.9, '5 2', tlActive ? 1 : 0.75));
    body.push(svgPoint(model.b1Fv, "b₁'", DRAFT_COLORS.dim, 3, -4, 1.5, 4.8));
    // True length line a-b2 (angle φ)
    body.push(svgLine(model.aTv, model.b2Tv, tlActive ? DRAFT_COLORS.active : DRAFT_COLORS.dim, tlActive ? 1.5 : 0.9, '5 2', tlActive ? 1 : 0.75));
    body.push(svgPoint(model.b2Tv, 'b₂', DRAFT_COLORS.dim, 3, 5.5, 1.5, 4.8));

    // Drop projectors to horizontal through A
    body.push(svgLine(model.b1Fv, model.b1Tv, DRAFT_COLORS.projector, 0.55, '2 2', 0.55));
    body.push(svgLine(model.b2Tv, model.b2Fv, DRAFT_COLORS.projector, 0.55, '2 2', 0.55));

    // Arcs rotating apparent length to true projection
    const rTV = Math.hypot(model.b1Tv.u - model.aTv.u, model.b1Tv.v - model.aTv.v);
    if (rTV > 2) {
      const aStart = 0;
      const aEnd = -model.betaDeg;
      body.push(
        `<path d="M ${sx(model.b1Tv.u)} ${sy(model.b1Tv.v)} A ${rTV.toFixed(1)} ${rTV.toFixed(1)} 0 0 1 ${sx(model.bTv.u)} ${sy(model.bTv.v)}" fill="none" stroke="${DRAFT_COLORS.hp}" stroke-width="0.65" stroke-dasharray="2.5 2"/>`,
      );
      void aStart;
      void aEnd;
    }
    const rFV = Math.hypot(model.b2Fv.u - model.aFv.u, model.b2Fv.v - model.aFv.v);
    if (rFV > 2) {
      body.push(
        `<path d="M ${sx(model.b2Fv.u)} ${sy(model.b2Fv.v)} A ${rFV.toFixed(1)} ${rFV.toFixed(1)} 0 0 0 ${sx(model.bFv.u)} ${sy(model.bFv.v)}" fill="none" stroke="${DRAFT_COLORS.vp}" stroke-width="0.65" stroke-dasharray="2.5 2"/>`,
      );
    }
  }

  // Final FV a'b' and TV ab (Step 0 or 3+)
  if (step === 0 || step >= 3) {
    body.push(svgLine(model.aFv, model.bFv, DRAFT_COLORS.vp, step === 3 ? 2.1 : 1.75));
    body.push(svgLine(model.aTv, model.bTv, DRAFT_COLORS.hp, step === 3 ? 2.1 : 1.75));
    body.push(svgLine(model.aFv, model.aTv, DRAFT_COLORS.projector, 0.65, '', 0.6));
    body.push(svgLine(model.bFv, model.bTv, DRAFT_COLORS.projector, 0.65, '', 0.6));
  }

  // Points A & B (dynamic labels from universal 5-DOF solver!)
  const l1 = model.labels[0].toLowerCase();
  const l2 = model.labels[1].toLowerCase();
  body.push(svgPoint(model.aFv, `${l1}'`, DRAFT_COLORS.vp, -9, -3, 2.2, 5.5));
  body.push(svgPoint(model.aTv, l1, DRAFT_COLORS.hp, -9, 6, 2.2, 5.5));
  if (step === 0 || step >= 3) {
    body.push(svgPoint(model.bFv, `${l2}'`, DRAFT_COLORS.vp, 4, -4, 2.2, 5.5));
    body.push(svgPoint(model.bTv, l2, DRAFT_COLORS.hp, 4, 6, 2.2, 5.5));
    // Midpoint marker m' / m (helpful for N.D. Bhatt midpoint problems!)
    body.push(svgPoint(model.midFv, "m'", DRAFT_COLORS.dim, 3, -4, 1.55, 4.5));
    body.push(svgPoint(model.midTv, 'm', DRAFT_COLORS.dim, 3, 5.5, 1.55, 4.5));
  }

  // Traces (HT and VT) — combine neatly when closer than 8 mm so labels never stack!
  const showHT = (step === 0 || step >= 4) && model.hasHT && model.htTv && model.hFv;
  const showVT = (step === 0 || step >= 4) && model.hasVT && model.vtFv && model.vTv;
  const tracesClose = Boolean(
    showHT && showVT && Math.hypot(model.htTv!.u - model.vtFv!.u, model.htTv!.v - model.vtFv!.v) < 8,
  );
  if (showHT) {
    body.push(svgLine(model.aFv, model.hFv!, DRAFT_COLORS.projector, 0.6, '2 2', 0.7));
    body.push(svgLine(model.aTv, model.htTv!, DRAFT_COLORS.projector, 0.6, '2 2', 0.7));
    body.push(svgLine(model.hFv!, model.htTv!, DRAFT_COLORS.section, 0.75, '2.5 1.8', 0.85));
    body.push(svgPoint(model.hFv!, tracesClose ? '' : 'h', DRAFT_COLORS.section, -6, -4, 1.8, 4.8));
    body.push(svgPoint(model.htTv!, tracesClose ? '' : 'HT', DRAFT_COLORS.section, -10, 6, 2.6, 5.2));
  }
  if (showVT) {
    body.push(svgLine(model.aTv, model.vTv!, DRAFT_COLORS.projector, 0.6, '2 2', 0.7));
    body.push(svgLine(model.aFv, model.vtFv!, DRAFT_COLORS.projector, 0.6, '2 2', 0.7));
    body.push(svgLine(model.vTv!, model.vtFv!, DRAFT_COLORS.section, 0.75, '2.5 1.8', 0.85));
    body.push(svgPoint(model.vTv!, tracesClose ? '' : 'v', DRAFT_COLORS.section, -6, 6, 1.8, 4.8));
    body.push(svgPoint(model.vtFv!, tracesClose ? '' : 'VT', DRAFT_COLORS.section, -12, -5, 2.6, 5.2));
  }
  if (tracesClose) {
    const midU = (model.htTv!.u + model.vtFv!.u) / 2;
    body.push(svgText(midU - 4, 9, "VT / v'", DRAFT_COLORS.section, 4.8, '700', 'end', true));
    body.push(svgText(midU - 4, -9, 'HT / h', DRAFT_COLORS.section, 4.8, '700', 'end', true));
  }

  // Angles & True Length labels
  if (opts.showDimensions && (step === 0 || step >= 2)) {
    const horFV: Vec2 = { u: model.aFv.u + 22, v: model.aFv.v };
    body.push(svgLine(model.aFv, horFV, DRAFT_COLORS.projector, 0.55, '2 2'));
    if (model.params.thetaDeg > 3) {
      body.push(svgAngleArc(model.aFv, 14, 0, model.params.thetaDeg, `θ=${formatDeg(model.params.thetaDeg)}`, DRAFT_COLORS.dim));
    }
    const horTV: Vec2 = { u: model.aTv.u + 22, v: model.aTv.v };
    body.push(svgLine(model.aTv, horTV, DRAFT_COLORS.projector, 0.55, '2 2'));
    if (model.effectivePhiDeg > 3) {
      body.push(svgAngleArc(model.aTv, 14, 0, -model.effectivePhiDeg, `φ=${formatDeg(model.effectivePhiDeg)}`, DRAFT_COLORS.dim));
    }
    // Offset FVL perpendicularly above a'b' and TVL perpendicularly below ab (-10 / +10 clearance)
    const fvDx = model.bFv.u - model.aFv.u;
    const fvDv = model.bFv.v - model.aFv.v;
    const fvLen = Math.hypot(fvDx, fvDv) || 1;
    const fvNx = -fvDv / fvLen;
    const fvNv = fvDx / fvLen;
    const fvSign = fvNv >= 0 ? 1 : -1;
    const fvMid: Vec2 = {
      u: (model.aFv.u + model.bFv.u) / 2 + fvNx * fvSign * 10,
      v: (model.aFv.v + model.bFv.v) / 2 + fvNv * fvSign * 10,
    };
    const tvDx = model.bTv.u - model.aTv.u;
    const tvDv = model.bTv.v - model.aTv.v;
    const tvLen = Math.hypot(tvDx, tvDv) || 1;
    const tvNx = -tvDv / tvLen;
    const tvNv = tvDx / tvLen;
    const tvSign = tvNv <= 0 ? 1 : -1;
    const tvMid: Vec2 = {
      u: (model.aTv.u + model.bTv.u) / 2 + tvNx * tvSign * 10,
      v: (model.aTv.v + model.bTv.v) / 2 + tvNv * tvSign * 10,
    };
    body.push(svgText(fvMid.u, fvMid.v, `FVL=${formatMm(model.fvl)} (α=${formatDeg(model.alphaDeg)})`, DRAFT_COLORS.vp, 4.4, '600', 'middle', true));
    body.push(svgText(tvMid.u, tvMid.v, `TVL=${formatMm(model.tvl)} (β=${formatDeg(model.betaDeg)})`, DRAFT_COLORS.hp, 4.4, '600', 'middle', true));
  }

  if (opts.showMistake) {
    body.push(
      svgText(
        (minU + maxU) / 2,
        b.maxY * -1 - 8,
        '⚠ Common mistake: setting α = θ directly (apparent angle in FV is ALWAYS > true angle θ when φ > 0)',
        DRAFT_COLORS.mistake,
        4.6,
        '700',
      ),
    );
    includePoint(b, minU, b.maxY * -1 - 14);
  }

  const title = model.isMultiQuadrant
    ? `Straight Line ${model.labels[0]}${model.labels[1]} — Multi-Quadrant & Traces`
    : `Straight Line ${model.labels[0]}${model.labels[1]} — Rotating Line Method & Traces`;
  const subtitle = `TL=${formatMm(model.params.trueLength)}mm  |  θ=${formatDeg(model.params.thetaDeg)}  φ=${formatDeg(model.effectivePhiDeg)}  |  α=${formatDeg(model.alphaDeg)}  β=${formatDeg(model.betaDeg)}`;
  return wrapSvg(b, body.join(''), opts.showGrid, title, subtitle, 20);
}

/* ──────────────────── MODULE 3: SECTIONS & DEVELOPMENT ──────────────────── */
export function renderSectionSvg(
  model: SectionModel,
  opts: CommonSvgOpts,
  mode: 'section' | 'development' = 'section',
): string {
  const b = createBounds();
  const body: string[] = [];

  if (mode === 'development') {
    const basePts = model.devOutlineBase;
    const topPts = model.devOutlineTop;
    const cutPts = model.devCutCurve;

    for (const p of [...basePts, ...topPts, ...cutPts]) includePoint(b, p.x, p.y);

    if (model.devMethod === 'parallel') {
      const totalW = model.devTotalWidth ?? 100;
      const H = model.params.height;

      // Full original outline (thin dashed construction)
      body.push(
        `<rect x="0" y="${sy(H)}" width="${totalW.toFixed(1)}" height="${H.toFixed(1)}" fill="none" stroke="${DRAFT_COLORS.projector}" stroke-width="0.7" stroke-dasharray="3 2"/>`,
      );

      // Retained lower developed area (shaded light teal)
      const polyPts = [
        ...basePts.map((p) => `${sx(p.x)},${sy(p.y)}`),
        ...[...cutPts].reverse().map((p) => `${sx(p.x)},${sy(p.y)}`),
      ].join(' ');
      body.push(`<polygon points="${polyPts}" fill="#e6eee8" fill-opacity="0.65" stroke="${DRAFT_COLORS.visible}" stroke-width="1.6"/>`);

      // Vertical fold lines / all 12 equal generator divisions
      for (let i = 0; i < basePts.length; i++) {
        body.push(
          svgLine(
            { u: basePts[i].x, v: 0 },
            { u: cutPts[i].x, v: cutPts[i].y },
            DRAFT_COLORS.visible,
            model.isCurved ? 0.6 : 0.9,
          ),
        );
        if (basePts[i].label) {
          body.push(svgText(basePts[i].x, -6, basePts[i].label, DRAFT_COLORS.visible, 5.2, '600', 'middle', true));
        }
      }

      // Highlighted cut curve
      const cutPath = cutPts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${sx(p.x)} ${sy(p.y)}`).join(' ');
      body.push(`<path d="${cutPath}" fill="none" stroke="${DRAFT_COLORS.section}" stroke-width="2.0"/>`);

      if (opts.showDimensions) {
        body.push(svgLinearDimension({ u: 0, v: 0 }, { u: totalW, v: 0 }, -13, `L = ${formatMm(totalW)} mm`));
        body.push(svgLinearDimension({ u: 0, v: 0 }, { u: 0, v: H }, 12, `H = ${formatMm(H)}`));
        includePoint(b, -18, -20);
        includePoint(b, totalW + 10, H + 8);
      }

      return wrapSvg(
        b,
        body.join(''),
        opts.showGrid,
        'Lateral Surface Development — Parallel-Line Method',
        `Perimeter = ${formatMm(totalW)}mm  |  Height = ${formatMm(H)}mm  |  Cut θ = ${formatDeg(model.params.cutAngleDeg)}`,
        22,
      );
    }

    // Radial-line development (Pyramid / Cone)
    // Shift so apex sits nicely at top
    const polyPts = [
      ...basePts.map((p) => `${sx(p.x)},${sy(p.y)}`),
      ...[...cutPts].reverse().map((p) => `${sx(p.x)},${sy(p.y)}`),
    ].join(' ');
    body.push(`<polygon points="${polyPts}" fill="#f3ede2" fill-opacity="0.7" stroke="${DRAFT_COLORS.visible}" stroke-width="1.5"/>`);

    // Construction radial lines from apex O to all 12 equal base divisions
    for (let i = 0; i < basePts.length; i++) {
      body.push(
        svgLine({ u: 0, v: 0 }, { u: basePts[i].x, v: basePts[i].y }, DRAFT_COLORS.projector, 0.55, '2.5 2'),
      );
      body.push(
        svgLine({ u: cutPts[i].x, v: cutPts[i].y }, { u: basePts[i].x, v: basePts[i].y }, DRAFT_COLORS.visible, model.isCurved ? 0.6 : 0.95),
      );
      if (basePts[i].label) {
        body.push(svgText(basePts[i].x * 1.1, basePts[i].y * 1.1, basePts[i].label, DRAFT_COLORS.visible, 5.2, '600', 'middle', true));
      }
    }
    const cutPath = cutPts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${sx(p.x)} ${sy(p.y)}`).join(' ');
    body.push(`<path d="${cutPath}" fill="none" stroke="${DRAFT_COLORS.section}" stroke-width="2.0"/>`);
    body.push(svgPoint({ u: 0, v: 0 }, 'O (Apex)', DRAFT_COLORS.visible, 5, -4, 2.2, 5.4));

    const slant = model.devSlantLength ?? 0;
    const secAng = model.devSectorAngleDeg ?? 0;
    includePoint(b, -slant * 0.6, 8);
    includePoint(b, slant * 0.6, -slant - 12);
    return wrapSvg(
      b,
      body.join(''),
      opts.showGrid,
      'Lateral Surface Development — Radial-Line Method',
      `True Slant L = ${formatMm(slant)}mm  |  Sector Angle = ${formatDeg(secAng)}`,
      22,
    );
  }

  /* ── Orthographic Section + True Shape ── */
  const xyL = -46;
  const xyR = 46;
  includePoint(b, xyL, 0);
  includePoint(b, xyR, 0);
  for (const p of [...model.baseFV, ...model.retainedTopFV, ...model.baseTV, ...model.cutTV]) {
    includePoint(b, p.u, p.v);
  }

  // XY line
  body.push(svgLine({ u: xyL, v: 0 }, { u: xyR, v: 0 }, DRAFT_COLORS.visible, 1.15));
  body.push(svgText(xyL - 3, 0, 'X', DRAFT_COLORS.visible, 5.8, '700', 'end', true));
  body.push(svgText(xyR + 3, 0, 'Y', DRAFT_COLORS.visible, 5.8, '700', 'start', true));

  // Front View: original solid outline (thin dashed construction)
  for (let i = 0; i < model.n; i++) {
    const next = (i + 1) % model.n;
    const topA = { u: model.topVerts[i].x, v: model.topVerts[i].z };
    const topB = { u: model.topVerts[next].x, v: model.topVerts[next].z };
    body.push(svgLine(topA, topB, DRAFT_COLORS.projector, 0.55, '2.5 2', 0.55));
    if (!model.isCurved || i % 6 === 0) {
      body.push(svgLine(model.baseFV[i], topA, DRAFT_COLORS.projector, 0.55, '2.5 2', 0.55));
    }
  }
  // Exact retained clipped solid faces in Front View!
  if (!model.isCurved) {
    for (const face of model.retainedFaces3D) {
      for (let i = 0; i < face.length; i++) {
        const a = { u: face[i].x, v: face[i].z };
        const bPt = { u: face[(i + 1) % face.length].x, v: face[(i + 1) % face.length].z };
        body.push(svgLine(a, bPt, DRAFT_COLORS.visible, 1.45));
      }
    }
  } else {
    for (let i = 0; i < model.n; i++) {
      const next = (i + 1) % model.n;
      body.push(svgLine(model.baseFV[i], model.baseFV[next], DRAFT_COLORS.visible, 1.45));
      body.push(svgLine(model.retainedTopFV[i], model.retainedTopFV[next], DRAFT_COLORS.section, 1.55));
      if (i % 9 === 0) {
        body.push(svgLine(model.baseFV[i], model.retainedTopFV[i], DRAFT_COLORS.visible, 1.1));
      }
    }
  }
  // Axis line in FV
  body.push(svgLine({ u: 0, v: -2 }, { u: 0, v: model.params.height + 5 }, DRAFT_COLORS.axis, 0.75, '8 2 1.5 2'));

  // Cutting Plane Line: BIS Type H (chain thin with thick end-ticks!) — VT for AIP, HT for AVP
  const isAVP = model.cutPlaneMode === 'AVP';
  if (isAVP) {
    body.push(svgLine(model.htStartTV, model.htEndTV, DRAFT_COLORS.section, BIS_LINE_STYLES.H.strokeWidth, BIS_LINE_STYLES.H.dashArray));
    const dxH = model.htEndTV.u - model.htStartTV.u;
    const dyH = model.htEndTV.v - model.htStartTV.v;
    const lH = Math.hypot(dxH, dyH) || 1;
    const uxH = (dxH / lH) * 5;
    const uyH = (dyH / lH) * 5;
    body.push(svgLine(model.htStartTV, { u: model.htStartTV.u + uxH, v: model.htStartTV.v + uyH }, DRAFT_COLORS.section, 2.5));
    body.push(svgLine({ u: model.htEndTV.u - uxH, v: model.htEndTV.v - uyH }, model.htEndTV, DRAFT_COLORS.section, 2.5));
    body.push(svgText(model.htEndTV.u + 2, model.htEndTV.v, 'HT (AVP)', DRAFT_COLORS.section, 5.2, '700', 'start', true));
    includePoint(b, model.htStartTV.u - 6, model.htStartTV.v);
    includePoint(b, model.htEndTV.u + 26, model.htEndTV.v);
  } else {
    body.push(svgLine(model.vtStartFV, model.vtEndFV, DRAFT_COLORS.section, BIS_LINE_STYLES.H.strokeWidth, BIS_LINE_STYLES.H.dashArray));
    // Thick Type-H end-ticks per BIS IS:10714
    const dxV = model.vtEndFV.u - model.vtStartFV.u;
    const dyV = model.vtEndFV.v - model.vtStartFV.v;
    const lV = Math.hypot(dxV, dyV) || 1;
    const ux = (dxV / lV) * 5;
    const uy = (dyV / lV) * 5;
    body.push(svgLine(model.vtStartFV, { u: model.vtStartFV.u + ux, v: model.vtStartFV.v + uy }, DRAFT_COLORS.section, 2.5));
    body.push(svgLine({ u: model.vtEndFV.u - ux, v: model.vtEndFV.v - uy }, model.vtEndFV, DRAFT_COLORS.section, 2.5));
    body.push(svgText(model.vtEndFV.u + 2, model.vtEndFV.v + 3, 'VT', DRAFT_COLORS.section, 5.5, '700', 'start', true));
    includePoint(b, model.vtStartFV.u - 6, model.vtStartFV.v + 8);
    includePoint(b, model.vtEndFV.u + 16, model.vtEndFV.v + 12);
  }

  // Top View base outline
  const baseTvPoly = model.baseTV.map((p) => `${sx(p.u)},${sy(p.v)}`).join(' ');
  body.push(`<polygon points="${baseTvPoly}" fill="none" stroke="${DRAFT_COLORS.visible}" stroke-width="1.35"/>`);

  if (isAVP) {
    // AVP: Hatch Sectional FRONT VIEW (not Top View!) and mark cut points along HT in TV
    const cutFV = model.cutPolygon3D.map((p) => ({ u: p.x, v: p.z }));
    const cutFvPoly = cutFV.map((p) => `${sx(p.u)},${sy(p.v)}`).join(' ');
    body.push(`<polygon points="${cutFvPoly}" fill="url(#section-hatch)" stroke="${DRAFT_COLORS.section}" stroke-width="1.6"/>`);
    // Center axis mark in TV + offset circle of radius |d|
    const axisTV: Vec2 = { u: model.planeAnchorX, v: -model.params.distanceY };
    body.push(svgPoint(axisTV, 'o', DRAFT_COLORS.axis, 2.2, -3.5, 1.5, 4.4));
    if (Math.abs(model.avpOffsetY) > 0.3) {
      const rOff = Math.abs(model.avpOffsetY);
      body.push(`<circle cx="${sx(axisTV.u)}" cy="${sy(axisTV.v)}" r="${rOff.toFixed(2)}" fill="none" stroke="${DRAFT_COLORS.dim}" stroke-width="0.65" stroke-dasharray="2.5 2"/>`);
    }
    for (let i = 0; i < model.cutPolygon3D.length; i++) {
      if (model.isCurved && i % 4 !== 0) continue;
      body.push(svgLine(model.cutTV[i], cutFV[i], DRAFT_COLORS.projector, 0.42, '', 0.48));
      if (!model.isCurved) {
        body.push(svgPoint(cutFV[i], `${i + 1}'`, DRAFT_COLORS.section, 2.2, -3.2, 1.15, 4.0));
      }
    }
  } else {
    // AIP: Hatch Sectional TOP VIEW (exact cut polygon, e.g. 7-sided Heptagon!)
    const cutTvPoly = model.cutTV.map((p) => `${sx(p.u)},${sy(p.v)}`).join(' ');
    body.push(`<polygon points="${cutTvPoly}" fill="url(#section-hatch)" stroke="${DRAFT_COLORS.section}" stroke-width="1.55"/>`);
    for (let i = 0; i < model.cutPolygon3D.length; i++) {
      if (model.isCurved && i % 4 !== 0) continue;
      const p3 = model.cutPolygon3D[i];
      body.push(svgLine(model.cutTV[i], { u: p3.x, v: p3.z }, DRAFT_COLORS.projector, 0.42, '', 0.48));
      if (!model.isCurved) {
        body.push(svgPoint(model.cutTV[i], `${i + 1}`, DRAFT_COLORS.section, 2.2, 4.2, 1.15, 4.2));
      }
    }
  }

  // True Shape of Section panel with thin perpendicular projectors & parallel X1Y1 reference line!
  const maxSolidX = Math.max(...model.baseVerts.map((p) => p.x), ...model.topVerts.map((p) => p.x), 24);
  const tsOffsetX = Math.max(72, maxSolidX + 30 + model.trueShapeLength * 0.55);
  const tsOffsetY = Math.max(24, model.params.height * 0.48);

  // Parallel X1Y1 auxiliary reference line positioned cleanly between trace and True Shape
  const x1y1X = tsOffsetX - Math.max(18, model.trueShapeLength * 0.5 + 10);
  const x1y1Top = tsOffsetY + model.trueShapeWidth / 2 + 6;
  const x1y1Bot = tsOffsetY - model.trueShapeWidth / 2 - 6;
  body.push(svgLine({ u: x1y1X, v: x1y1Bot }, { u: x1y1X, v: x1y1Top }, DRAFT_COLORS.active, 0.85));
  body.push(svgText(x1y1X, x1y1Top + 4, 'X₁', DRAFT_COLORS.active, 4.6, '700', 'middle', true));
  body.push(svgText(x1y1X, x1y1Bot - 4, 'Y₁', DRAFT_COLORS.active, 4.6, '700', 'middle', true));

  // Thin continuous projectors perpendicular to VT (AIP) or HT (AVP) linking cut plane to True Shape
  const traceProjPts = isAVP ? model.cutTV : model.cutPolygon3D.map((p) => ({ u: p.x, v: p.z }));
  const sampleStep = model.isCurved ? Math.max(1, Math.floor(traceProjPts.length / 8)) : 1;
  for (let i = 0; i < traceProjPts.length; i += sampleStep) {
    const srcPt = traceProjPts[i];
    const tsPt = model.trueShape[i];
    if (!srcPt || !tsPt) continue;
    body.push(
      svgLine(srcPt, { u: x1y1X, v: tsPt.v + tsOffsetY }, DRAFT_COLORS.projector, 0.36, '2 1.8', 0.45),
    );
    body.push(
      svgLine({ u: x1y1X, v: tsPt.v + tsOffsetY }, { u: tsPt.u + tsOffsetX, v: tsPt.v + tsOffsetY }, DRAFT_COLORS.projector, 0.36, '', 0.42),
    );
  }

  const tsPoly = model.trueShape.map((p) => `${sx(p.u + tsOffsetX)},${sy(p.v + tsOffsetY)}`).join(' ');
  body.push(`<polygon points="${tsPoly}" fill="url(#section-hatch)" stroke="${DRAFT_COLORS.active}" stroke-width="1.65"/>`);
  const shapeTag = model.isCurved || model.cutPolygonName === 'Isosceles Triangle'
    ? model.cutPolygonName.toUpperCase()
    : `${model.cutPolygonName.toUpperCase()} (${model.cutPolygon3D.length} sides)`;
  const tsMaxV = model.trueShape.length > 0 ? Math.max(...model.trueShape.map((p) => p.v + tsOffsetY)) : tsOffsetY + model.trueShapeWidth / 2;
  const tsMinV = model.trueShape.length > 0 ? Math.min(...model.trueShape.map((p) => p.v + tsOffsetY)) : tsOffsetY - model.trueShapeWidth / 2;
  body.push(svgText(tsOffsetX, tsMaxV + 10, `TRUE SHAPE · ${shapeTag}`, DRAFT_COLORS.active, 4.9, '700'));
  body.push(svgText(tsOffsetX, tsMinV - 9, `${model.trueShapeLength.toFixed(2)} × ${model.trueShapeWidth.toFixed(2)} mm`, DRAFT_COLORS.active, 4.8, '600', 'middle', true));
  includePoint(b, tsOffsetX - model.trueShapeLength / 2 - 16, tsMaxV + 18);
  includePoint(b, tsOffsetX + model.trueShapeLength / 2 + 18, tsMinV - 14);

  if (opts.showDimensions) {
    if (isAVP) {
      // Dimension θ and exact perpendicular offset d on HT in Top View (per KTU AVP rubric!)
      const cutRad = (model.params.cutAngleDeg * Math.PI) / 180;
      const axisTV: Vec2 = { u: model.planeAnchorX, v: -model.params.distanceY };
      const htAnchor: Vec2 = {
        u: model.planeAnchorX - model.avpOffsetY * Math.sin(cutRad),
        v: -(model.params.distanceY + model.avpOffsetY * Math.cos(cutRad)),
      };
      body.push(svgLine(htAnchor, { u: htAnchor.u + 24, v: htAnchor.v }, DRAFT_COLORS.projector, 0.5, '2 2'));
      if (model.params.cutAngleDeg > 3) {
        body.push(svgAngleArc(htAnchor, 13, -model.params.cutAngleDeg, 0, '', DRAFT_COLORS.section));
        // Offset θ label perpendicular away from the red HT (AVP) line so trace never crosses glyph
        const midAng = (-model.params.cutAngleDeg / 2) * (Math.PI / 180);
        const lblU = htAnchor.u + 20 * Math.cos(midAng) + 14 * Math.sin(cutRad);
        const lblV = htAnchor.v + 20 * Math.sin(midAng) + 14 * Math.cos(cutRad) * 0.25;
        body.push(svgText(lblU, lblV, `θ=${formatDeg(model.params.cutAngleDeg)}`, DRAFT_COLORS.section, 5.1, '600', 'start', true));
      }
      if (Math.abs(model.avpOffsetY) > 0.3) {
        body.push(svgLinearDimension(axisTV, htAnchor, 10, `d=${formatMm(model.avpOffsetY)}`));
      }
    } else {
      if (model.restingMode === 'base_on_hp') {
        body.push(svgLinearDimension({ u: -20, v: 0 }, { u: -20, v: model.params.cutHeight }, 14, `h=${formatMm(model.params.cutHeight)}`));
      }
      const angOrigin: Vec2 = { u: model.planeAnchorX, v: model.planeAnchorZ };
      body.push(svgLine(angOrigin, { u: angOrigin.u + 22, v: angOrigin.v }, DRAFT_COLORS.projector, 0.5, '2 2'));
      if (model.params.cutAngleDeg > 3) {
        body.push(svgAngleArc(angOrigin, 14, 0, model.params.cutAngleDeg, `θ=${formatDeg(model.params.cutAngleDeg)}`, DRAFT_COLORS.section));
      }
    }
  }

  if (opts.showMistake) {
    const viewName = isAVP ? 'FV' : 'TV';
    body.push(
      svgText(10, -Math.max(...model.baseTV.map((p) => -p.v)) - 14, `⚠ Common mistake: treating hatched ${viewName} area as True Shape (${viewName} is foreshortened by cos θ!)`, DRAFT_COLORS.mistake, 4.6, '700'),
    );
  }

  const sheetTitle = isAVP
    ? 'Section of Solid — TV, Sectional FV & True Shape'
    : 'Section of Solid — FV, Sectional TV & True Shape';
  const sheetSub = isAVP
    ? `Offset d = ${formatMm(model.avpOffsetY)}mm  |  Cutting Plane θ = ${formatDeg(model.params.cutAngleDeg)}`
    : `Cut Height = ${formatMm(model.params.cutHeight)}mm  |  Cutting Plane θ = ${formatDeg(model.params.cutAngleDeg)}`;

  return wrapSvg(
    b,
    body.join(''),
    opts.showGrid,
    sheetTitle,
    sheetSub,
    22,
  );
}

/* ──────────────────── MODULE 4: ISOMETRIC PROJECTION ──────────────────── */
export function renderIsoSvg(model: IsoModel, opts: CommonSvgOpts): string {
  const b = createBounds();
  const body: string[] = [];

  for (const s of model.segments) {
    includePoint(b, s.p1.u, s.p1.v);
    includePoint(b, s.p2.u, s.p2.v);
  }
  for (const c of model.circles) {
    includePoint(b, c.cx - c.r, c.cy - c.r);
    includePoint(b, c.cx + c.r, c.cy + c.r);
  }
  includePoint(b, -42, -8);
  includePoint(b, 42, model.params.height + 10);

  // Subtle 30° isometric base reference axes at origin
  const axLen = 36;
  const c30 = Math.sqrt(3) / 2;
  body.push(svgLine({ u: 0, v: 0 }, { u: axLen * c30, v: axLen * 0.5 }, DRAFT_COLORS.projector, 0.55, '2.5 2', 0.55));
  body.push(svgLine({ u: 0, v: 0 }, { u: -axLen * c30, v: axLen * 0.5 }, DRAFT_COLORS.projector, 0.55, '2.5 2', 0.55));
  body.push(svgLine({ u: 0, v: 0 }, { u: 0, v: -8 }, DRAFT_COLORS.projector, 0.55, '2.5 2', 0.55));
  body.push(svgLine({ u: -36, v: 0 }, { u: 36, v: 0 }, DRAFT_COLORS.projector, 0.55, '', 0.45));

  // Hidden & construction lines first
  for (const s of model.segments) {
    if (s.style === 'construction') {
      body.push(svgLine(s.p1, s.p2, DRAFT_COLORS.projector, 0.6, '2.5 2', 0.65));
    } else if (s.style === 'hidden') {
      body.push(svgLine(s.p1, s.p2, DRAFT_COLORS.hidden, 0.9, '4 2.5', 0.85));
    }
  }
  // Axis lines
  for (const s of model.segments) {
    if (s.style === 'axis') {
      body.push(svgLine(s.p1, s.p2, DRAFT_COLORS.axis, 0.8, '8 2 1.5 2'));
    }
  }
  // Visible outlines
  for (const s of model.segments) {
    if (s.style === 'visible') {
      body.push(svgLine(s.p1, s.p2, DRAFT_COLORS.visible, 1.65));
    }
  }
  // Sphere true-radius circles
  for (const c of model.circles) {
    body.push(`<circle cx="${sx(c.cx)}" cy="${sy(c.cy)}" r="${c.r.toFixed(2)}" fill="#e3ebe5" fill-opacity="0.35" stroke="${DRAFT_COLORS.visible}" stroke-width="1.75"/>`);
  }
  // Hemisphere curved bowls
  for (const a of model.arcs) {
    body.push(`<path d="${a.d}" fill="none" stroke="${DRAFT_COLORS.visible}" stroke-width="1.75"/>`);
  }

  // Isometric Scale strip at the bottom (comparing True Length 1.0x vs Isometric Length 0.8165x)
  if (opts.showDimensions) {
    const stripY = -20;
    const trueLen = 40;
    const isoLen = trueLen * ISO_SCALE;
    body.push(svgText(-38, stripY + 4, 'ISOMETRIC SCALE', DRAFT_COLORS.dim, 4.6, '700', 'start'));
    body.push(svgLine({ u: -38, v: stripY - 2 }, { u: -38 + trueLen, v: stripY - 2 }, DRAFT_COLORS.projector, 1.1));
    body.push(svgText(-38 + trueLen + 3, stripY - 2, `True: ${trueLen}mm (45°)`, DRAFT_COLORS.projector, 4.2, '600', 'start', true));
    body.push(svgLine({ u: -38, v: stripY - 8 }, { u: -38 + isoLen, v: stripY - 8 }, DRAFT_COLORS.active, 1.5));
    body.push(svgText(-38 + isoLen + 3, stripY - 8, `Iso: ${formatMm(isoLen)}mm (30° · ×0.8165)`, DRAFT_COLORS.active, 4.2, '600', 'start', true));
    includePoint(b, -42, stripY - 12);
    includePoint(b, 42, stripY + 8);
  }

  if (opts.showMistake) {
    body.push(
      svgText(
        0,
        model.params.height + 10,
        '⚠ Common mistake: scaling sphere radius by 0.8165 (spheres ALWAYS keep true radius R in Isometric Projection!)',
        DRAFT_COLORS.mistake,
        4.3,
        '700',
      ),
    );
  }

  const modeLabel = model.params.useIsoScale ? 'Isometric Projection (×0.8165)' : 'Isometric View (True 1:1)';
  return wrapSvg(
    b,
    body.join(''),
    opts.showGrid,
    modeLabel,
    `Base ${formatMm(model.params.size)}mm → ${formatMm(model.effectiveSize)}mm  |  Scale = ${escapeXml(model.scaleFactor.toFixed(4))}`,
    20,
  );
}

/* ──────────────────── MODULE 5: PERSPECTIVE PROJECTION ──────────────────── */
export function renderPerspectiveSvg(res: PerspectiveResult, showGrid: boolean): string {
  const b = createBounds();
  const body: string[] = [];
  for (const s of res.segments) {
    includePoint(b, s.p1.u, s.p1.v);
    includePoint(b, s.p2.u, s.p2.v);
  }
  const hlLeft = Math.min(b.minX - 24, res.vanishingLeft ? res.vanishingLeft.u - 10 : -40);
  const hlRight = Math.max(b.maxX + 24, res.vanishingRight ? res.vanishingRight.u + 10 : 40);
  includePoint(b, hlLeft, res.horizonY);
  includePoint(b, hlRight, res.groundY - 6);

  // Ground Line (GL) and Horizon Line (HL)
  body.push(svgLine({ u: hlLeft, v: res.groundY }, { u: hlRight, v: res.groundY }, DRAFT_COLORS.projector, BIS_LINE_STYLES.G.strokeWidth, BIS_LINE_STYLES.G.dashArray));
  body.push(svgText(hlLeft + 3, res.groundY + 4, 'GL', DRAFT_COLORS.projector, 4.8, '700', 'start', true));
  body.push(svgLine({ u: hlLeft, v: res.horizonY }, { u: hlRight, v: res.horizonY }, DRAFT_COLORS.vp, BIS_LINE_STYLES.G.strokeWidth, BIS_LINE_STYLES.G.dashArray));
  body.push(svgText(hlLeft + 3, res.horizonY + 4, 'HL', DRAFT_COLORS.vp, 4.8, '700', 'start', true));

  // Central Plane vertical line (CP)
  body.push(svgLine({ u: res.cpX, v: res.groundY - 6 }, { u: res.cpX, v: res.horizonY + 12 }, DRAFT_COLORS.axis, BIS_LINE_STYLES.B.strokeWidth, '2 2', 0.55));
  body.push(svgPoint(res.vanishingCenter, 'CV / VP', DRAFT_COLORS.vp, 3, -5, 1.8, 4.5));
  if (res.vanishingLeft) body.push(svgPoint(res.vanishingLeft, 'VL', DRAFT_COLORS.section, 0, -6, 2, 4.6));
  if (res.vanishingRight) body.push(svgPoint(res.vanishingRight, 'VR', DRAFT_COLORS.section, 0, -6, 2, 4.6));

  // Perspective edges (BIS priority: hidden first, visible Type A on top)
  for (const s of res.segments) {
    if (!s.hidden) continue;
    body.push(svgLine(s.p1, s.p2, DRAFT_COLORS.hidden, BIS_LINE_STYLES.E.strokeWidth, BIS_LINE_STYLES.E.dashArray));
  }
  for (const s of res.segments) {
    if (s.hidden) continue;
    body.push(svgLine(s.p1, s.p2, DRAFT_COLORS.visible, BIS_LINE_STYLES.A.strokeWidth));
  }

  return wrapSvg(
    b,
    body.join(''),
    showGrid,
    res.params.angleDeg > 1 ? '2-Point Angular Perspective (PP/GP/SP)' : '1-Point Parallel Perspective (PP/GP/SP)',
    `dSP=${res.params.spDistance}mm  |  Eye hSP=${res.params.spHeight}mm  |  Angle=${res.params.angleDeg}°`,
    22,
  );
}
