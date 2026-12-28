import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildSectionModel } from '../src/math/sections.ts';
import { parseCustomQuestion, sanitizePrompt } from '../src/parser/universalParser.ts';
import { createEmptyLineConstraints, solveUniversalLine } from '../src/solvers/universalLineSolver.ts';
import { computeGeodesicLength, solveImplicitSectionAngle, solveRestingFaceIsoscelesTriangle } from '../src/solvers/universalSectionSolver.ts';
import { resolveSolidOrientation } from '../src/solvers/universalSolidTransformer.ts';

test('N.D. Bhatt Line Midpoint Problem: M(60 HP, 50 VP), TL=90, θ=30°, φ=45°', () => {
  const c = createEmptyLineConstraints(['A', 'B']);
  c.ym = 50;
  c.zm = 60;
  c.true_length = 90;
  c.theta_hp_deg = 30;
  c.phi_vp_deg = 45;
  c.z_trend = 'ascending';
  c.y_trend = 'receding';

  const res = solveUniversalLine(c);
  assert.ok(Math.abs(res.fvLength - 63.64) < 0.1, `FVL expected ~63.64, got ${res.fvLength}`);
  assert.ok(Math.abs(res.tvLength - 77.94) < 0.1, `TVL expected ~77.94, got ${res.tvLength}`);
  assert.ok(Math.abs(res.alphaDeg - 45.0) < 0.15, `α expected ~45°, got ${res.alphaDeg}`);
  assert.ok(Math.abs(res.betaDeg - 54.74) < 0.15, `β expected ~54.74°, got ${res.betaDeg}`);
  assert.ok(Math.abs(res.midpoint.y - 50) < 1e-6);
  assert.ok(Math.abs(res.midpoint.z - 60) < 1e-6);
});

test('Multi-Quadrant Line: End R in 1st quadrant (10 HP, 15 VP), End S in 2nd quadrant', () => {
  const c = createEmptyLineConstraints(['R', 'S']);
  c.y1 = 15;
  c.z1 = 10;
  c.true_length = 90;
  c.theta_hp_deg = 30;
  c.phi_vp_deg = 45;
  c.z_trend = 'ascending';
  c.y_trend = 'approaching';

  const res = solveUniversalLine(c);
  assert.ok(res.p2.y < 0, `Expected S behind VP (y < 0), got ${res.p2.y}`);
  assert.ok(res.crossesVP, 'Expected line to cross VP');
  assert.ok(res.vt !== null, 'Expected valid VT where line pierces VP');
});

test('Module II Universal Solid Orientation: slant face, generator, freely suspended & true VP locus β', () => {
  const slant = resolveSolidOrientation('pyramid', 5, 28, 60, 'resting on HP on one of its slant faces with axis inclined at 30 deg to VP', null, 30);
  assert.equal(slant.tiltConstraint, 'slant_face_on_plane');
  assert.ok(slant.tiltFromVerticalDeg > 80);

  const suspended = resolveSolidOrientation('pyramid', 6, 25, 60, 'freely suspended from one of its base corners', null, null);
  assert.equal(suspended.tiltConstraint, 'freely_suspended_corner');
  assert.ok(suspended.baseRotationDeg === 30, `Expected 30° base rotation for hexagonal corner, got ${suspended.baseRotationDeg}`);

  const gen = resolveSolidOrientation('cone', 4, 40, 60, 'resting on HP on one of its generators', null, null);
  assert.equal(gen.tiltConstraint, 'generator_on_plane');

  // True VP angle locus formula check: tilt=60° (axis ∠HP=30°), true φ=30° -> sin β = sin(30)/sin(60) = 1/sqrt(3) -> β ≈ 35.26°
  const locus = resolveSolidOrientation('prism', 4, 30, 60, 'axis inclined at 30 deg to HP and 30 deg to VP', 30, 30);
  assert.ok(locus.apparentBetaDeg !== null && Math.abs(locus.apparentBetaDeg - 35.26) < 0.2);
});

test('Module III Implicit True Shape Solver converges via binary search & computes geodesic length', () => {
  const solved = solveImplicitSectionAngle('pyramid', 5, 30, 65, 30, 40, 0);
  assert.ok(Math.abs(solved.model.trueShapeLength - 40) < 0.5, `Expected ~40 mm true shape length, got ${solved.model.trueShapeLength}`);

  // Geodesic around cylinder D=40, H=50 -> sqrt((π*40)^2 + 50^2)
  const g = computeGeodesicLength('cylinder', 4, 40, 50, 1);
  assert.ok(Math.abs(g - Math.hypot(Math.PI * 40, 50)) < 1e-6);
});

test('Synonym-aware universal parser parses N.D. Bhatt midpoint, slant-face, implicit cut, geodesic & multi-quadrant prompts', () => {
  const qMid = parseCustomQuestion('A line AB 90 mm long has its midpoint M 60 mm above ground and 50 mm in front of VP. It is inclined at 30° to HP and 45° to VP.');
  assert.equal(qMid.lessonId, 'm1-lines');
  assert.ok(qMid.solvedLine);
  assert.ok(Math.abs(qMid.solvedLine!.fvLength - 63.64) < 0.2);
  assert.ok(qMid.derivationSteps.length > 0);

  const qMulti = parseCustomQuestion('Line RS 90 mm long has end R 10 mm above HP and 15 mm in front of VP, inclined at 30° to HP and 45° to VP with end S in 2nd quadrant.');
  assert.equal(qMulti.lessonId, 'm1-lines');
  assert.ok(qMulti.solvedLine?.crossesVP);
  assert.deepEqual(qMulti.solvedLine?.labels, ['R', 'S']);

  const qSlant = parseCustomQuestion('A pentagonal pyramid of base side 28 mm and altitude 60 mm rests on ground on one of its slant faces.');
  assert.equal(qSlant.lessonId, 'm2-solids');
  assert.ok((qSlant.solidParams?.tiltDeg ?? 0) > 80);

  const qImplicit = parseCustomQuestion('A pentagonal pyramid of base 30 mm and height 65 mm resting on HP is cut by an AIP such that the true shape is an isosceles triangle of altitude 42 mm.');
  assert.equal(qImplicit.lessonId, 'm3-sections');
  assert.ok(qImplicit.modeLabel.includes('Implicit'));
  assert.ok(qImplicit.derivationSteps.some((s) => s.includes('binary search')));

  const qDev = parseCustomQuestion('Draw the development of a cylinder of dia 36 mm and height 58 mm cut at 30° to HP, 32 mm above base, showing shortest string.');
  assert.equal(qDev.lessonId, 'm3-dev');
  assert.ok(qDev.derivationSteps.some((s) => s.includes('geodesic')));
});

test('Exact Benchmark: Hexagonal pyramid (a=25, H=70, h=15, θ=45°, 2 sides ∥ VP) yields 7-sided Heptagon 41.68 × 41.42 mm', () => {
  const q = parseCustomQuestion('A hexagonal pyramid of base edge 25 mm and axis height 70 mm rests on HP with two sides of the base parallel to VP. It is cut by a section plane inclined at 45° to HP passing through the axis 15 mm above the base.');
  assert.equal(q.lessonId, 'm3-sections');
  assert.equal(q.sectionParams?.baseSize, 25);
  assert.equal(q.sectionParams?.height, 70);
  assert.equal(q.sectionParams?.cutHeight, 15);
  assert.equal(q.sectionParams?.cutAngleDeg, 45);
  assert.equal(q.sectionParams?.baseAngleDeg, 0);

  const m = buildSectionModel(q.sectionParams as Parameters<typeof buildSectionModel>[0]);
  assert.equal(m.cutPolygon3D.length, 7, `Expected 7-sided heptagon, got ${m.cutPolygon3D.length}`);
  assert.equal(m.cutPolygonName, 'Heptagon');
  assert.ok(Math.abs(m.trueShapeLength - 41.68) < 0.05, `Expected L=41.68, got ${m.trueShapeLength}`);
  assert.ok(Math.abs(m.trueShapeWidth - 41.42) < 0.05, `Expected W=41.42, got ${m.trueShapeWidth}`);
});

test('Exact Benchmark: Line AB with hyphenated "in-front of VP" & elevation=70 mm solves TL=75.03, θ=30.43°, φ=21.09°', () => {
  const q = parseCustomQuestion('One end point of a line AB is 12 mm above HP and is 15 mm in-front of VP. Other end point is 50 mm above HP and is 42 mm in front of VP. Draw the projections of the line AB if its elevation measures 70 mm. Find out its true length and the true inclinations with respect to the reference plane');
  assert.equal(q.lessonId, 'm1-lines');
  assert.ok(q.solvedLine);
  assert.equal(q.solvedLine!.p1.y, 15);
  assert.equal(q.solvedLine!.p1.z, 12);
  assert.equal(q.solvedLine!.p2.y, 42);
  assert.equal(q.solvedLine!.p2.z, 50);
  assert.ok(Math.abs(q.solvedLine!.trueLength - 75.03) < 0.05);
  assert.ok(Math.abs(q.solvedLine!.tvLength - 64.69) < 0.05);
  assert.ok(Math.abs(q.solvedLine!.thetaDeg - 30.43) < 0.05);
  assert.ok(Math.abs(q.solvedLine!.phiDeg - 21.09) < 0.05);
});

test('sanitizePrompt() strips LaTeX $ and \\text{} wrappers cleanly before parsing', () => {
  const cleaned = sanitizePrompt('A pentagonal pyramid of base $30\\text{ mm}$ and height $H = 65\\text{ mm}$, cut at $\\theta = 45^\\circ$');
  assert.ok(!cleaned.includes('$'));
  assert.ok(!cleaned.includes('\\text'));
  assert.ok(cleaned.includes('30 mm'));
  assert.ok(cleaned.includes('65 mm'));
  assert.ok(cleaned.includes('45 deg'));

  const q = parseCustomQuestion('A hexagonal pyramid of base edge $25\\text{ mm}$ and axis height $70\\text{ mm}$ rests on HP with two sides parallel to VP, cut at $45^\\circ$ to HP passing $15\\text{ mm}$ above base.');
  assert.equal(q.sectionParams?.baseSize, 25);
  assert.equal(q.sectionParams?.height, 70);
  assert.equal(q.sectionParams?.cutHeight, 15);
  assert.equal(q.sectionParams?.cutAngleDeg, 45);
});

test('Module 3 Stage-2 Tilt (resting_on_triangular_face & resting_on_slant_edge) puts face/edge flat on z=0', () => {
  const faceM = buildSectionModel({
    kind: 'pyramid',
    sides: 5,
    baseSize: 30,
    height: 65,
    baseAngleDeg: 0,
    cutHeight: 0,
    cutAngleDeg: 33.7,
    distanceY: 28,
    restingMode: 'resting_on_triangular_face',
  });
  // Resting base edge vertices 0, 1 AND apex must all lie flat on z = 0 (XY line)!
  assert.ok(Math.abs(faceM.baseVerts[0].z) < 1e-6, `Expected baseVerts[0].z = 0, got ${faceM.baseVerts[0].z}`);
  assert.ok(Math.abs(faceM.baseVerts[1].z) < 1e-6, `Expected baseVerts[1].z = 0, got ${faceM.baseVerts[1].z}`);
  assert.ok(Math.abs(faceM.apex.z) < 1e-6, `Expected apex.z = 0, got ${faceM.apex.z}`);
  assert.equal(faceM.planeAnchorZ, 0);

  const edgeM = buildSectionModel({
    kind: 'pyramid',
    sides: 5,
    baseSize: 30,
    height: 65,
    baseAngleDeg: 0,
    cutHeight: 0,
    cutAngleDeg: 35,
    distanceY: 28,
    restingMode: 'resting_on_slant_edge',
  });
  assert.ok(Math.abs(edgeM.baseVerts[0].z) < 1e-6);
  assert.ok(Math.abs(edgeM.apex.z) < 1e-6);
});

test('Module 3 Reverse Solver: Face-resting pentagonal pyramid (a=30, H=65, H_true=45) solves θ≈33.7° & exact 30×45 mm isosceles triangle', () => {
  const solved = solveRestingFaceIsoscelesTriangle(5, 30, 65, 45);
  assert.ok(Math.abs(solved.bestAngleDeg - 33.7) < 0.25, `Expected θ ≈ 33.7°, got ${solved.bestAngleDeg}`);
  assert.equal(solved.model.cutPolygonName, 'Isosceles Triangle');
  assert.equal(solved.model.trueShape.length, 3);
  assert.equal(solved.model.trueShapeWidth, 30);
  assert.equal(solved.model.trueShapeLength, 45);
  assert.equal(solved.model.planeAnchorZ, 0);

  // Also verify full LaTeX prompt routes straight into Face-Resting Isosceles Solver!
  const q = parseCustomQuestion('A pentagonal pyramid of base $30\\text{ mm}$ and height $65\\text{ mm}$ resting on HP on a triangular face is cut so the true shape is an isosceles triangle of altitude $45\\text{ mm}$.');
  assert.equal(q.lessonId, 'm3-sections');
  assert.equal(q.sectionParams?.restingMode, 'resting_on_triangular_face');
  assert.equal(q.sectionParams?.targetIsoscelesAltitude, 45);
  assert.ok(Math.abs((q.sectionParams?.cutAngleDeg ?? 0) - 33.7) < 0.25);
});

test('Exact Benchmark: Cone development with Ø=50 mm, H=70 mm does NOT clamp to 44 mm -> L=74.3 mm, Sector=121.1°', () => {
  const q = parseCustomQuestion('Draw the development of a cone of base diameter 50 mm and height 70 mm resting on HP, cut by a plane inclined at 45° to HP bisecting the axis.');
  assert.equal(q.lessonId, 'm3-dev');
  assert.equal(q.sectionParams?.baseSize, 50);
  assert.equal(q.sectionParams?.height, 70);

  const m = buildSectionModel(q.sectionParams as Parameters<typeof buildSectionModel>[0]);
  assert.ok(Math.abs((m.devSlantLength ?? 0) - 74.33) < 0.1, `Expected L=74.33 mm, got ${m.devSlantLength}`);
  assert.ok(Math.abs((m.devSectorAngleDeg ?? 0) - 121.08) < 0.15, `Expected sector=121.08°, got ${m.devSectorAngleDeg}`);
});
