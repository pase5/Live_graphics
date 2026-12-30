/**
 * Module 2 SVG Renderer: Orthographic Projection of Solids (First-Angle Projection).
 * Supports:
 *   - Front View (above XY), Top View (below XY), optional Left Side / Profile View (right of PP)
 *   - Exact hidden-line classification (silhouette, visible, hidden, axis)
 *   - Automated BIS dimensions (base size, height, axis angles θ & φ)
 *   - Step-by-step construction walkthrough (with stage-by-stage highlight!)
 *   - Common Mistakes comparison overlay for "Check" mode
 */

import { formatDeg, formatMm, projectFV, projectTV, type Vec2 } from '../math/projection.ts';
import { getSolidTitle, type SolidModel } from '../math/solids.ts';
import { BIS_LINE_STYLES, deoverlapLabels, sortByBisPriority, type BisLineType, type LabelPlacement } from '../rendering/bisLineStyles.ts';
import {
  createBounds,
  DRAFT_COLORS,
  includePoint,
  svgAngleArc,
  svgLinearDimension,
  svgLine,
  svgText,
  wrapSvg,
} from './drafting.ts';

export interface SolidSvgOptions {
  showGrid: boolean;
  showHidden: boolean;
  showDimensions: boolean;
  showProjectors: boolean;
  showLabels: boolean;
  showProfileView: boolean;
  showMistake: boolean;
  /** 0 = show complete final drawing; 1..6 = highlight step k in Draw mode */
  step?: number;
}

export function renderSolidSvg(model: SolidModel, opts: SolidSvgOptions): string {
  const b = createBounds();
  const body: string[] = [];
  const step = opts.step ?? 0; // 0 means full final drawing

  // Compute horizontal extent for XY line
  let minU = -45;
  let maxU = 45;
  for (const e of model.frontView.edges) {
    minU = Math.min(minU, e.p1.u, e.p2.u);
    maxU = Math.max(maxU, e.p1.u, e.p2.u);
  }
  for (const e of model.topView.edges) {
    minU = Math.min(minU, e.p1.u, e.p2.u);
    maxU = Math.max(maxU, e.p1.u, e.p2.u);
  }
  if (opts.showProfileView) {
    for (const e of model.leftSideView.edges) {
      maxU = Math.max(maxU, e.p1.u, e.p2.u);
    }
  }

  const xyLeft = minU - 26;
  const xyRight = maxU + (opts.showProfileView ? 22 : 28);
  includePoint(b, xyLeft, 0);
  includePoint(b, xyRight, 0);

  // Include vertical extents
  for (const v of model.vertices) {
    const fv = projectFV(v.pos);
    const tv = projectTV(v.pos);
    includePoint(b, fv.u, fv.v);
    includePoint(b, tv.u, tv.v);
  }

  // Step 1: XY Reference Line + VP/HP labels
  const xyColor = step === 1 ? DRAFT_COLORS.active : DRAFT_COLORS.visible;
  const xyWidth = step === 1 ? 1.8 : 1.15;
  body.push(svgLine({ u: xyLeft, v: 0 }, { u: xyRight, v: 0 }, xyColor, xyWidth));
  body.push(svgText(xyLeft - 5, 0, 'X', xyColor, 6.2, '700', 'end', true));
  body.push(svgText(xyRight + 5, 0, 'Y', xyColor, 6.2, '700', 'start', true));
  body.push(svgText(xyLeft + 9, 8.5, 'VP', DRAFT_COLORS.vp, 5.5, '700', 'start'));
  body.push(svgText(xyLeft + 9, -8.5, 'HP', DRAFT_COLORS.hp, 5.5, '700', 'start'));

  // Optional profile plane divider X1-Y1
  if (opts.showProfileView && (step === 0 || step >= 4)) {
    const ppX = model.ppX;
    let maxZ = 40;
    let minY = -40;
    for (const v of model.vertices) {
      maxZ = Math.max(maxZ, v.pos.z);
      minY = Math.min(minY, -v.pos.y);
    }
    body.push(svgLine({ u: ppX, v: minY - 12 }, { u: ppX, v: maxZ + 18 }, DRAFT_COLORS.visible, 0.9));
    body.push(svgText(ppX, maxZ + 22, 'X₁', DRAFT_COLORS.visible, 5.8, '700', 'middle', true));
    body.push(svgText(ppX, minY - 16, 'Y₁', DRAFT_COLORS.visible, 5.8, '700', 'middle', true));
    body.push(svgText(ppX + 12, maxZ + 12, 'LSV (PP)', DRAFT_COLORS.active, 5, '700', 'start'));
    includePoint(b, ppX, maxZ + 24);
    includePoint(b, ppX, minY - 18);
  }

  // Faint ghost of Stage 1 (simple position) in Draw step 2 or 3 for pedagogical clarity
  if (step === 2 || step === 3) {
    const tvS1 = model.stage1Vertices.map(projectTV);
    const fvS1 = model.stage1Vertices.map(projectFV);
    const ghostOpacity = step === 2 ? 1 : 0.3;
    const ghostColor = step === 2 ? DRAFT_COLORS.active : DRAFT_COLORS.projector;
    for (const e of model.edges) {
      if (e.isGenerator) continue;
      body.push(svgLine(tvS1[e.a], tvS1[e.b], ghostColor, step === 2 ? 1.5 : 0.7, step === 2 ? '' : '3 2', ghostOpacity));
      if (step === 3) {
        body.push(svgLine(fvS1[e.a], fvS1[e.b], ghostColor, 0.7, '3 2', 0.3));
      }
    }
    if (step === 2) {
      body.push(svgText(0, Math.min(...tvS1.map((p) => p.v)) - 9, 'Stage 1: True shape in TV', DRAFT_COLORS.active, 5.4, '600'));
    }
  }

  // Projectors connecting matching vertices between TV and FV (and optionally LSV)
  if ((opts.showProjectors && step === 0) || step === 3 || step === 4) {
    const projColor = step === 3 ? DRAFT_COLORS.active : DRAFT_COLORS.projector;
    const projOpacity = step === 3 ? 0.85 : 0.45;
    for (const v of model.vertices) {
      if (model.isCurved && !v.isApex && !v.label) continue;
      const fv = projectFV(v.pos);
      const tv = projectTV(v.pos);
      body.push(svgLine(tv, fv, projColor, step === 3 ? 0.75 : 0.55, step === 3 ? '2.5 2' : '', projOpacity));
    }
    if (opts.showProfileView && step === 0) {
      // Miter lines from TV to X1Y1 via 45° line in 4th quadrant
      const ppX = model.ppX;
      const maxMiter = Math.max(...model.vertices.map((v) => v.pos.y)) + 8;
      body.push(svgLine({ u: ppX, v: 0 }, { u: ppX + maxMiter, v: -maxMiter }, DRAFT_COLORS.projector, 0.55, '3 2', 0.55));
      for (const v of model.vertices) {
        if (model.isCurved && !v.isApex && !v.label) continue;
        const tv = projectTV(v.pos);
        const lsvU = ppX + v.pos.y;
        const lsvV = v.pos.z;
        body.push(svgLine(tv, { u: ppX + v.pos.y, v: tv.v }, DRAFT_COLORS.projector, 0.45, '', 0.35));
        body.push(svgLine({ u: lsvU, v: tv.v }, { u: lsvU, v: lsvV }, DRAFT_COLORS.projector, 0.45, '', 0.35));
        body.push(svgLine(projectFV(v.pos), { u: lsvU, v: lsvV }, DRAFT_COLORS.projector, 0.45, '', 0.35));
      }
    }
  }

  // Helper to draw a projected orthographic view strictly in BIS IS:10714 coincidence priority order
  const drawView = (
    view: SolidModel['frontView'],
    suffix: string,
    isActiveStep: boolean,
    viewOpacity = 1,
    includeHiddenHere = true,
  ) => {
    const out: string[] = [];
    const drawItems: { bisType: BisLineType; render: () => string }[] = [];

    // Type G: Axis line (chain thin)
    drawItems.push({
      bisType: 'G',
      render: () => svgLine(view.axis.p1, view.axis.p2, DRAFT_COLORS.axis, BIS_LINE_STYLES.G.strokeWidth, BIS_LINE_STYLES.G.dashArray, viewOpacity),
    });

    // Type E: Hidden edges (dashed)
    if (opts.showHidden && includeHiddenHere) {
      for (const e of view.edges) {
        if (e.visibility !== 'hidden') continue;
        drawItems.push({
          bisType: 'E',
          render: () => svgLine(e.p1, e.p2, DRAFT_COLORS.hidden, BIS_LINE_STYLES.E.strokeWidth, BIS_LINE_STYLES.E.dashArray, viewOpacity * 0.95),
        });
      }
    }

    // Type A: Visible & silhouette edges (thickest continuous outline — always drawn LAST / on top!)
    for (const e of view.edges) {
      if (e.visibility !== 'visible' && e.visibility !== 'silhouette') continue;
      const isSil = e.visibility === 'silhouette';
      drawItems.push({
        bisType: 'A',
        render: () => svgLine(
          e.p1,
          e.p2,
          isActiveStep ? DRAFT_COLORS.active : DRAFT_COLORS.visible,
          isActiveStep ? 2.15 : (isSil ? BIS_LINE_STYLES.A.strokeWidth : 1.45),
          '',
          viewOpacity,
        ),
      });
    }

    for (const item of sortByBisPriority(drawItems)) {
      out.push(item.render());
    }

    // Vertex labels with collision-avoidance deoverlap pass
    if (opts.showLabels && (step === 0 || step >= 4)) {
      const seen = new Set<string>();
      const rawLabels: (LabelPlacement & { dotPos: Vec2; color: string })[] = [];
      for (const vt of view.vertices) {
        if (!vt.label) continue;
        const key = `${Math.round(vt.pos.u)}_${Math.round(vt.pos.v)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const text = vt.visible ? `${vt.label}${suffix}` : `(${vt.label}${suffix})`;
        const color = vt.visible ? DRAFT_COLORS.visible : DRAFT_COLORS.hidden;
        rawLabels.push({
          x: vt.pos.u + 3.2,
          y: vt.pos.v + (suffix === "'" ? 4.4 : -5.2),
          text,
          dotPos: vt.pos,
          color,
        });
      }
      const placed = deoverlapLabels(rawLabels);
      for (let i = 0; i < placed.length; i++) {
        const p = placed[i];
        const orig = rawLabels[i];
        out.push(`<circle cx="${orig.dotPos.u.toFixed(2)}" cy="${(-orig.dotPos.v).toFixed(2)}" r="1.25" fill="${orig.color}"/>`);
        out.push(svgText(p.x, p.y, p.text, orig.color, 5.0, '600', 'start', true));
      }
    }
    return out.join('');
  };

  // Visibility per step in Draw mode:
  // Step 1: XY only
  // Step 2: Simple TV (Stage 1)
  // Step 3: Projectors + Stage 1 FV hint
  // Step 4: Final FV (active highlight) + Final TV muted
  // Step 5: Hidden lines highlighted in both views
  // Step 6: Dimensions & Final labels
  if (step === 0) {
    body.push(drawView(model.frontView, "'", false, 1, true));
    body.push(drawView(model.topView, '', false, 1, true));
    if (opts.showProfileView) {
      body.push(drawView(model.leftSideView, "''", false, 1, true));
    }
  } else if (step === 4) {
    body.push(drawView(model.topView, '', false, 0.35, false));
    body.push(drawView(model.frontView, "'", true, 1, false));
  } else if (step === 5) {
    body.push(drawView(model.frontView, "'", false, 0.9, true));
    body.push(drawView(model.topView, '', false, 0.9, true));
    // Highlight hidden edges in bright red/blue during step 5!
    const allHidden = [...model.frontView.edges, ...model.topView.edges].filter((e) => e.visibility === 'hidden');
    for (const e of allHidden) {
      body.push(svgLine(e.p1, e.p2, DRAFT_COLORS.active, 1.6, '4.5 2.5', 1));
    }
  } else if (step >= 6) {
    body.push(drawView(model.frontView, "'", false, 1, true));
    body.push(drawView(model.topView, '', false, 1, true));
    if (opts.showProfileView) {
      body.push(drawView(model.leftSideView, "''", false, 1, true));
    }
  }

  // View captions
  if (step === 0 || step >= 4) {
    const fvMaxV = Math.max(...model.frontView.edges.map((e) => Math.max(e.p1.v, e.p2.v)), 20);
    const tvMinV = Math.min(...model.topView.edges.map((e) => Math.min(e.p1.v, e.p2.v)), -20);
    const cx = (model.bounds.min.x + model.bounds.max.x) / 2;
    body.push(svgText(cx, fvMaxV + 16, 'FRONT VIEW (VP)', DRAFT_COLORS.vp, 5.2, '700'));
    body.push(svgText(cx, tvMinV - 16, 'TOP VIEW (HP)', DRAFT_COLORS.hp, 5.2, '700'));
    includePoint(b, cx, fvMaxV + 20);
    includePoint(b, cx, tvMinV - 20);
  }

  // Automated BIS Dimensions
  if (opts.showDimensions && (step === 0 || step >= 6)) {
    const p = model.params;
    const minX = model.bounds.min.x;
    const maxX = model.bounds.max.x;
    const minZ = model.bounds.min.z;
    const maxZ = model.bounds.max.z;
    const maxY = model.bounds.max.y;

    // Height dimension on left of Front View
    const hLabel = p.tiltDeg > 0.5 ? `Axis H ${formatMm(p.height)}` : `${formatMm(p.height)}`;
    body.push(
      svgLinearDimension(
        { u: minX, v: minZ },
        { u: minX, v: maxZ },
        13,
        hLabel,
      ),
    );
    includePoint(b, minX - 24, maxZ + 8);

    // Base size / diameter dimension below Top View
    const sizeLabel = model.isCurved ? `Ø${formatMm(p.baseSize)}` : `${formatMm(p.baseSize)} sq/edge`;
    const baseTag = model.isCurved ? `Ø${formatMm(p.baseSize)}` : `${formatMm(p.baseSize)}`;
    const tvLowV = -maxY;
    body.push(
      svgLinearDimension(
        { u: minX, v: tvLowV },
        { u: maxX, v: tvLowV },
        -10,
        model.params.tiltDeg > 1 ? `Span ${formatMm(maxX - minX)}` : baseTag,
      ),
    );
    if (model.params.tiltDeg > 1) {
      body.push(svgText((minX + maxX) / 2, tvLowV - 21, `Base: ${sizeLabel} · True axis ∠HP θ = ${formatDeg(model.axisAngleHP)}`, DRAFT_COLORS.dim, 4.9, '600', 'middle', true));
    }

    // Angle arc showing APPARENT axis inclination α in Front View (reserving θ for true HP angle!)
    if (p.tiltDeg > 3) {
      const a1 = model.frontView.axis.p1;
      const a2 = model.frontView.axis.p2;
      const dx = a2.u - a1.u;
      const dy = a2.v - a1.v;
      const ang = (Math.atan2(dy, dx) * 180) / Math.PI;
      const acuteDeg = (Math.atan2(Math.abs(dy), Math.abs(dx)) * 180) / Math.PI;
      if (acuteDeg > 4 && acuteDeg < 88) {
        const dir = dx >= 0 ? 1 : -1;
        const refEnd: Vec2 = { u: a1.u + dir * 20, v: a1.v };
        body.push(svgLine(a1, refEnd, DRAFT_COLORS.dim, 0.65, '2.5 1.8'));
        const startA = dx >= 0 ? 0 : 180;
        // Draw arc cleanly, then place α label outside the solid boundary (no hidden-line collision!)
        body.push(svgAngleArc(a1, 14, startA, ang, '', DRAFT_COLORS.dim));
        const labelX = dir >= 0 ? maxX + 10 : minX - 10;
        const labelY = Math.max(a1.v + 5, (a1.v + a2.v) * 0.42);
        const anchor = dir >= 0 ? 'start' : 'end';
        const midRad = (((startA + ang) / 2) * Math.PI) / 180;
        const arcMid: Vec2 = { u: a1.u + 14 * Math.cos(midRad), v: a1.v + 14 * Math.sin(midRad) };
        body.push(svgLine(arcMid, { u: labelX - dir * 1.5, v: labelY }, DRAFT_COLORS.dim, 0.45, '1.5 1.5', 0.7));
        body.push(svgText(labelX, labelY, `α=${formatDeg(acuteDeg)}`, DRAFT_COLORS.dim, 5.1, '600', anchor, true));
        includePoint(b, labelX + dir * 22, labelY);
      }
    }
    includePoint(b, minX - 18, tvLowV - 22);
    includePoint(b, maxX + 18, maxZ + 12);
  }

  // Common Mistake Overlay (for "Check" stage)
  if (opts.showMistake) {
    // Classic exam error: drawing Front View BELOW XY (3rd-angle mistake) or forgetting hidden dashed edges
    const ghostTop = model.frontView.edges.filter((e) => e.visibility === 'silhouette');
    for (const e of ghostTop) {
      // Mirrored below XY to illustrate common 3rd-angle mistake
      const m1: Vec2 = { u: e.p1.u + 12, v: -e.p1.v - 8 };
      const m2: Vec2 = { u: e.p2.u + 12, v: -e.p2.v - 8 };
      body.push(svgLine(m1, m2, DRAFT_COLORS.mistake, 1.0, '3 2', 0.65));
    }
    const calloutV = -Math.max(...model.frontView.edges.map((e) => e.p2.v), 25) - 20;
    body.push(
      svgText(
        (model.bounds.min.x + model.bounds.max.x) / 2,
        calloutV,
        '⚠ Common mistake: placing FV below XY (3rd-angle) or drawing hidden back edges solid',
        DRAFT_COLORS.mistake,
        5.0,
        '700',
      ),
    );
    includePoint(b, model.bounds.min.x, calloutV - 8);
  }

  const title = `${getSolidTitle(model.params)} — First-Angle Orthographic`;
  const subtitle = `Axis ∠HP θ = ${formatDeg(model.axisAngleHP)}  |  Apparent ∠VP β = ${formatDeg(model.axisApparentVP)}  |  True ∠VP φ = ${formatDeg(model.axisTrueVP)}`;

  return wrapSvg(b, body.join(''), opts.showGrid, title, subtitle, 20);
}
