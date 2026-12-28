/**
 * KTU GMEST103 / K.C. John Textbook Regression Test Suite (tests/solver.test.ts)
 * Covers all 4 logical upgrade pillars + all requested benchmark cases.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildIsoModel, ISO_SCALE } from '../src/math/isometric.ts';
import { buildSectionModel } from '../src/math/sections.ts';
import {
  extractBaseOrientation,
  extractDiameterMm,
  routeModule,
  sanitizePrompt,
} from '../src/parser/sanitizeAndRoute.ts';
import { parseCustomQuestion } from '../src/parser/universalParser.ts';
import { BIS_LINE_STYLES, deoverlapLabels, sortByBisPriority } from '../src/rendering/bisLineStyles.ts';
import { buildObliqueBox, buildPerspectiveBox } from '../src/solvers/obliqueAndPerspective.ts';
import { solveRestingFaceIsoscelesTriangle } from '../src/solvers/universalSectionSolver.ts';
import { renderPerspectiveSvg } from '../src/svg/moduleRenderers.ts';

test('Sanitizer & Router: normalizes LaTeX ($30\\text{ mm}$, $45^\\circ$, \\phi 50) & extracts orientation flags', () => {
  const s = sanitizePrompt('A cone of $\\phi 50\\text{ mm}$ and height $70\\text{ mm}$, cut at $45^\\circ$ to HP');
  assert.ok(!s.includes('$') && !s.includes('\\text'));
  assert.equal(extractDiameterMm(s).value, 50);
  assert.ok(s.includes('45 deg'));

  assert.equal(routeModule(sanitizePrompt('Draw the perspective projection of a cube')), 'M5_PERSPECTIVE');
  assert.equal(routeModule(sanitizePrompt('Draw the isometric view of a cone')), 'M4_ISOMETRIC');
  assert.equal(routeModule(sanitizePrompt('Draw the oblique cabinet view of a prism')), 'M4_OBLIQUE');
  assert.equal(routeModule(sanitizePrompt('Draw the development of a cylinder')), 'M3_DEVELOPMENT');
  assert.equal(routeModule(sanitizePrompt('Cut by an AIP section plane')), 'M3_SECTIONS');

  assert.equal(extractBaseOrientation(6, sanitizePrompt('two sides parallel to VP')).flag, 'edges_parallel_vp');
  assert.equal(extractBaseOrientation(6, sanitizePrompt('two sides perpendicular to VP')).flag, 'edges_perpendicular_vp');
  assert.equal(extractBaseOrientation(5, sanitizePrompt('a corner of the base on HP')).flag, 'corner_on_hp');
  assert.equal(extractBaseOrientation(5, sanitizePrompt('base edge inclined at 25 deg to VP')).flag, 'edge_angle_vp');
});

test('KTU Benchmark 1: Line AB (12 HP, 15 VP) to (50 HP, 42 VP), FVL=70 -> TL=75.03 mm, θ=30.43°, φ=21.09°', () => {
  const q = parseCustomQuestion('One end point of a line AB is 12 mm above HP and is 15 mm in-front of VP. Other end point is 50 mm above HP and is 42 mm in front of VP. Draw the projections of the line AB if its elevation measures 70 mm.');
  assert.ok(q.solvedLine);
  assert.ok(Math.abs(q.solvedLine!.trueLength - 75.03) < 0.05);
  assert.ok(Math.abs(q.solvedLine!.thetaDeg - 30.43) < 0.05);
  assert.ok(Math.abs(q.solvedLine!.phiDeg - 21.09) < 0.05);
});

test('KTU Benchmark 2: Hexagonal Pyramid (a=30, H=70, h=15, θ=45°, 2 sides ∥ VP) -> 5-sided Pentagon 44.55 × 51.96 mm', () => {
  const q = parseCustomQuestion('A hexagonal pyramid of base side $30\\text{ mm}$ and height $70\\text{ mm}$ rests on HP with two sides parallel to VP. Cut by an AIP inclined at $45^\\circ$ to HP passing $15\\text{ mm}$ above base.');
  assert.equal(q.sectionParams?.sides, 6);
  assert.equal(q.sectionParams?.baseSize, 30);
  assert.equal(q.sectionParams?.height, 70);
  assert.equal(q.baseOrientation, 'edges_parallel_vp');

  const m = buildSectionModel(q.sectionParams as Parameters<typeof buildSectionModel>[0]);
  assert.equal(m.cutPolygon3D.length, 5);
  assert.equal(m.cutPolygonName, 'Pentagon');
  assert.ok(Math.abs(m.trueShapeLength - 44.55) < 0.05, `Expected L=44.55, got ${m.trueShapeLength}`);
  assert.ok(Math.abs(m.trueShapeWidth - 51.96) < 0.05, `Expected W=51.96, got ${m.trueShapeWidth}`);
});

test('KTU Benchmark 3: Tilted Pentagonal Pyramid (a=30, H=65, face-resting) -> θ=33.7° & exact 30×45 mm isosceles triangle', () => {
  const solved = solveRestingFaceIsoscelesTriangle(5, 30, 65, 45);
  assert.ok(Math.abs(solved.bestAngleDeg - 33.7) < 0.25);
  assert.equal(solved.model.trueShapeWidth, 30);
  assert.equal(solved.model.trueShapeLength, 45);
  assert.ok(Math.abs(solved.model.baseVerts[0].z) < 1e-6);
  assert.ok(Math.abs(solved.model.apex.z) < 1e-6);
});

test('KTU Benchmark 4: Cone Development (D=50, H=70) -> 12 equal divisions, L=74.33 mm, Φ=121.1°', () => {
  const q = parseCustomQuestion('Draw the development of a cone of base diameter $50\\text{ mm}$ and height $70\\text{ mm}$.');
  assert.equal(q.sectionParams?.baseSize, 50);
  assert.equal(q.sectionParams?.height, 70);

  const m = buildSectionModel(q.sectionParams as Parameters<typeof buildSectionModel>[0]);
  assert.equal(m.devOutlineBase.length, 13, '12 equal base divisions produce 13 radial endpoints (0..12)');
  assert.ok(Math.abs((m.devSlantLength ?? 0) - 74.33) < 0.05);
  assert.ok(Math.abs((m.devSectorAngleDeg ?? 0) - 121.1) < 0.15);
});

test('Modules 3/4/5: AVP cut, freely suspended CG tilt, isometric shapes & sphere rule, oblique & perspective ray-tracer', () => {
  const avp = buildSectionModel({
    kind: 'prism', sides: 4, baseSize: 30, height: 60, baseAngleDeg: 0, cutHeight: 30, cutAngleDeg: 30, distanceY: 28, cutPlaneMode: 'AVP',
  });
  assert.equal(avp.cutPlaneMode, 'AVP');
  assert.ok(avp.cutPolygon3D.length >= 4);

  const susp = buildSectionModel({
    kind: 'pyramid', sides: 5, baseSize: 28, height: 60, baseAngleDeg: 0, cutHeight: 25, cutAngleDeg: 0, distanceY: 28, restingMode: 'freely_suspended_corner',
  });
  assert.ok(susp.apex.z > 0 && susp.baseVerts[0].z >= 0);

  const hexIso = buildIsoModel({ shape: 'prism-hexagonal', useIsoScale: true, size: 30, height: 55 });
  assert.ok(hexIso.segments.length > 10);
  const sphereIso = buildIsoModel({ shape: 'sphere', useIsoScale: true, size: 50, height: 50 });
  assert.equal(sphereIso.circles[0].r, 25);
  assert.ok(Math.abs(sphereIso.scaleFactor - ISO_SCALE) < 1e-9);

  const cab = buildObliqueBox({ kind: 'cylinder', style: 'cabinet', angleDeg: 45, size: 40, height: 40, depth: 50 });
  assert.equal(cab.scaleK, 0.5);
  assert.equal(cab.frontCircle?.r, 20);

  const persp = buildPerspectiveBox({ width: 40, depth: 30, height: 50, angleDeg: 30, ppDistance: 10, spDistance: 90, spHeight: 65, spOffsetX: 0 });
  assert.ok(persp.vanishingLeft !== null && persp.vanishingRight !== null);
  const pSvg = renderPerspectiveSvg(persp, true);
  assert.ok(pSvg.startsWith('<svg ') && !/NaN|Infinity/.test(pSvg));
});

test('BIS IS:10714 line coincidence priority & label collision avoidance', () => {
  const ordered = sortByBisPriority([
    { bisType: 'A' as const },
    { bisType: 'B' as const },
    { bisType: 'E' as const },
    { bisType: 'H' as const },
    { bisType: 'G' as const },
  ]).map((x) => x.bisType);
  assert.deepEqual(ordered, ['B', 'G', 'H', 'E', 'A']);
  assert.ok(BIS_LINE_STYLES.A.strokeWidth > BIS_LINE_STYLES.E.strokeWidth);

  const nudged = deoverlapLabels([
    { x: 10, y: 10, text: "a'" },
    { x: 10, y: 10, text: "b'" },
  ]);
  assert.ok(Math.hypot(nudged[0].x - nudged[1].x, nudged[0].y - nudged[1].y) > 2, 'Overlapping labels must separate');
});
