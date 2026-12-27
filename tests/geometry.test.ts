import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildIsoModel, ISO_SCALE } from '../src/math/isometric.ts';
import { buildLineModel, buildPointModel } from '../src/math/pointsLines.ts';
import { buildSectionModel } from '../src/math/sections.ts';
import { buildSolid } from '../src/math/solids.ts';
import { renderIsoSvg, renderLineSvg, renderPointSvg, renderSectionSvg } from '../src/svg/moduleRenderers.ts';
import { renderSolidSvg } from '../src/svg/orthoRenderer.ts';

test('Module 1: Point quadrant classification & First-Angle signs', () => {
  const q1 = buildPointModel({ label: 'A', x: 0, y: 20, z: 30 });
  assert.equal(q1.quadrant, '1st Quadrant');
  assert.ok(q1.fv.v > 0, 'Q1 FV must be above XY');
  assert.ok(q1.tv.v < 0, 'Q1 TV must be below XY');

  const q2 = buildPointModel({ label: 'B', x: 0, y: -20, z: 30 });
  assert.equal(q2.quadrant, '2nd Quadrant');
  assert.ok(q2.fv.v > 0 && q2.tv.v > 0, 'Q2 both FV & TV must be above XY');

  const q3 = buildPointModel({ label: 'C', x: 0, y: -25, z: -15 });
  assert.equal(q3.quadrant, '3rd Quadrant');
  assert.ok(q3.tv.v > 0 && q3.fv.v < 0, 'Q3 TV must be above XY and FV below XY');

  const q4 = buildPointModel({ label: 'D', x: 0, y: 25, z: -15 });
  assert.equal(q4.quadrant, '4th Quadrant');
  assert.ok(q4.fv.v < 0 && q4.tv.v < 0, 'Q4 both FV & TV must be below XY');
});

test('Module 1: Straight line inclined to both planes obeys Pythagorean true length & trace alignment', () => {
  const line = buildLineModel({ trueLength: 80, thetaDeg: 30, phiDeg: 45, hA: 15, dA: 10, startX: 0 });
  const reconTL = Math.hypot(line.deltaX, line.deltaY, line.deltaZ);
  assert.ok(Math.abs(reconTL - 80) < 1e-6, `Expected TL=80, got ${reconTL}`);
  // dz = 80 * sin(30°) = 40
  assert.ok(Math.abs(line.deltaZ - 40) < 1e-6);
  // Apparent angles must be strictly greater than true angles when both θ > 0 and φ > 0
  assert.ok(line.alphaDeg > 30, `Apparent α (${line.alphaDeg}) should exceed θ (30°)`);
  assert.ok(line.betaDeg > 45, `Apparent β (${line.betaDeg}) should exceed φ (45°)`);
  // HT lies on HP (z = 0) and VT lies on VP (y = 0)
  assert.ok(line.hasHT && Math.abs(line.htPos3D!.z) < 1e-6);
  assert.ok(line.hasVT && Math.abs(line.vtPos3D!.y) < 1e-6);
  // h and HT share same X coordinate (vertical projector!)
  assert.ok(Math.abs(line.hFv!.u - line.htTv!.u) < 1e-6);
  assert.ok(Math.abs(line.vTv!.u - line.vtFv!.u) < 1e-6);

  // Constraint θ + φ ≤ 90° clamps invalid input cleanly
  const clamped = buildLineModel({ trueLength: 60, thetaDeg: 50, phiDeg: 60, hA: 10, dA: 10, startX: 0 });
  assert.equal(clamped.sumClamped, true);
  assert.equal(clamped.effectivePhiDeg, 40);
});

test('Module 2: Solids maintain resting base on HP, exact height, and detect hidden edges when tilted', () => {
  const hexPrism = buildSolid({
    kind: 'prism',
    sides: 6,
    baseSize: 25,
    height: 55,
    baseAngleDeg: 0,
    tiltDeg: 40,
    turnDeg: 25,
    elevationZ: 0,
    distanceY: 30,
  });
  // Lowest vertex rests strictly on HP (z = 0)
  assert.ok(Math.abs(hexPrism.bounds.min.z) < 1e-5, `Expected min.z = 0, got ${hexPrism.bounds.min.z}`);
  // Axis inclination to HP equals 90° - tiltDeg = 50°
  assert.ok(Math.abs(hexPrism.axisAngleHP - 50) < 0.05, `Expected axis ∠HP = 50°, got ${hexPrism.axisAngleHP}`);
  // Hidden edges MUST exist in tilted views
  const fvHidden = hexPrism.frontView.edges.filter((e) => e.visibility === 'hidden').length;
  const tvHidden = hexPrism.topView.edges.filter((e) => e.visibility === 'hidden').length;
  assert.ok(fvHidden > 0, 'Expected hidden edges in Front View of tilted hexagonal prism');
  assert.ok(tvHidden > 0, 'Expected hidden edges in Top View of tilted hexagonal prism');

  // Curved cone should only emit outer silhouette generators (2 slant lines), not 48 mesh lines
  const cone = buildSolid({
    kind: 'cone',
    sides: 4,
    baseSize: 36,
    height: 60,
    baseAngleDeg: 0,
    tiltDeg: 0,
    turnDeg: 0,
    elevationZ: 0,
    distanceY: 30,
  });
  const fvSilhouettes = cone.frontView.edges.filter((e) => e.visibility === 'silhouette');
  assert.ok(fvSilhouettes.length >= 2 && fvSilhouettes.length < 60);
});

test('Module 3: Section plane cuts cone/prism accurately & computes exact development length', () => {
  // Vertical square prism of side 30 mm -> parallel development width must equal 120 mm
  const prismSec = buildSectionModel({
    kind: 'prism',
    sides: 4,
    baseSize: 30,
    height: 60,
    baseAngleDeg: 0,
    cutHeight: 30,
    cutAngleDeg: 30,
    distanceY: 30,
  });
  assert.equal(prismSec.devMethod, 'parallel');
  assert.ok(Math.abs((prismSec.devTotalWidth ?? 0) - 120) < 1e-6);
  // True shape length along 30° plane should be longer than Top View horizontal span (30 / cos 30° ≈ 34.64)
  assert.ok(Math.abs(prismSec.trueShapeLength - 30 / Math.cos((30 * Math.PI) / 180)) < 0.1);

  // Cylinder of diameter 40 -> perimeter = π * 40 ≈ 125.66 mm
  const cylSec = buildSectionModel({
    kind: 'cylinder',
    sides: 4,
    baseSize: 40,
    height: 55,
    baseAngleDeg: 0,
    cutHeight: 30,
    cutAngleDeg: 25,
    distanceY: 30,
  });
  const expectedPerim = Math.PI * 40;
  // 24-gon chord sum is slightly below πD (within 0.5%)
  assert.ok(Math.abs((cylSec.devTotalWidth ?? 0) - expectedPerim) < 0.5);

  // Cone of diameter 40, height 60 -> true slant L = sqrt(20^2 + 60^2) ≈ 63.2456 mm
  const coneSec = buildSectionModel({
    kind: 'cone',
    sides: 4,
    baseSize: 40,
    height: 60,
    baseAngleDeg: 0,
    cutHeight: 28,
    cutAngleDeg: 35,
    distanceY: 30,
  });
  assert.equal(coneSec.devMethod, 'radial');
  assert.ok(Math.abs((coneSec.devSlantLength ?? 0) - Math.hypot(20, 60)) < 1e-5);
  assert.ok(Math.abs((coneSec.devSectorAngleDeg ?? 0) - (20 / Math.hypot(20, 60)) * 360) < 0.1);
});

test('Module 4: Isometric scale factor equals sqrt(2/3) ≈ 0.8165 & sphere keeps true radius', () => {
  assert.ok(Math.abs(ISO_SCALE - Math.sqrt(2 / 3)) < 1e-10);
  const proj = buildIsoModel({ shape: 'sphere', useIsoScale: true, size: 50, height: 50 });
  assert.ok(Math.abs(proj.effectiveSize - 50 * ISO_SCALE) < 1e-6);
  // Crucial KTU rule: sphere circle in Isometric Projection keeps TRUE radius R = 25!
  assert.equal(proj.circles[0].r, 25);

  const view = buildIsoModel({ shape: 'cube', useIsoScale: false, size: 50, height: 50 });
  assert.equal(view.scaleFactor, 1);
  assert.equal(view.effectiveSize, 50);
});

test('SVG renderers emit valid finite viewBoxes with zero NaN/undefined/Infinity across all modules', () => {
  const cases: [string, string][] = [
    ['M1 Point Q1', renderPointSvg(buildPointModel({ label: 'P', x: 0, y: 24, z: 32 }), { showGrid: true, showDimensions: true, showMistake: true })],
    ['M1 Point Q3', renderPointSvg(buildPointModel({ label: 'P', x: 0, y: -30, z: -20 }), { showGrid: true, showDimensions: true, showMistake: false })],
    ['M1 Line', renderLineSvg(buildLineModel({ trueLength: 65, thetaDeg: 30, phiDeg: 40, hA: 12, dA: 15, startX: -25 }), { showGrid: true, showDimensions: true, showMistake: true })],
    ['M2 Pyramid', renderSolidSvg(buildSolid({ kind: 'pyramid', sides: 5, baseSize: 28, height: 56, baseAngleDeg: 0, tiltDeg: 35, turnDeg: 25, elevationZ: 0, distanceY: 28 }), { showGrid: true, showHidden: true, showDimensions: true, showProjectors: true, showLabels: true, showProfileView: true, showMistake: true, step: 0 })],
    ['M2 Cylinder', renderSolidSvg(buildSolid({ kind: 'cylinder', sides: 4, baseSize: 32, height: 55, baseAngleDeg: 0, tiltDeg: 40, turnDeg: 20, elevationZ: 0, distanceY: 28 }), { showGrid: true, showHidden: true, showDimensions: true, showProjectors: true, showLabels: true, showProfileView: false, showMistake: false, step: 0 })],
    ['M2 Cone Step 4', renderSolidSvg(buildSolid({ kind: 'cone', sides: 4, baseSize: 34, height: 58, baseAngleDeg: 0, tiltDeg: 30, turnDeg: 20, elevationZ: 0, distanceY: 28 }), { showGrid: true, showHidden: true, showDimensions: true, showProjectors: true, showLabels: true, showProfileView: false, showMistake: false, step: 4 })],
    ['M2 Hex Step 2', renderSolidSvg(buildSolid({ kind: 'prism', sides: 6, baseSize: 24, height: 52, baseAngleDeg: 15, tiltDeg: 45, turnDeg: 20, elevationZ: 0, distanceY: 28 }), { showGrid: true, showHidden: true, showDimensions: true, showProjectors: true, showLabels: true, showProfileView: false, showMistake: false, step: 2 })],
    ['M3 Section', renderSectionSvg(buildSectionModel({ kind: 'pyramid', sides: 6, baseSize: 28, height: 62, baseAngleDeg: 0, cutHeight: 30, cutAngleDeg: 35, distanceY: 28 }), { showGrid: true, showDimensions: true, showMistake: true }, 'section')],
    ['M3 Dev Cylinder', renderSectionSvg(buildSectionModel({ kind: 'cylinder', sides: 4, baseSize: 34, height: 58, baseAngleDeg: 0, cutHeight: 32, cutAngleDeg: 30, distanceY: 28 }), { showGrid: true, showDimensions: true, showMistake: false }, 'development')],
    ['M3 Dev Cone', renderSectionSvg(buildSectionModel({ kind: 'cone', sides: 4, baseSize: 36, height: 60, baseAngleDeg: 0, cutHeight: 28, cutAngleDeg: 35, distanceY: 28 }), { showGrid: true, showDimensions: true, showMistake: false }, 'development')],
    ['M4 Iso Prism+Sphere', renderIsoSvg(buildIsoModel({ shape: 'prism-sphere', useIsoScale: true, size: 46, height: 58 }), { showGrid: true, showDimensions: true, showMistake: true })],
    ['M4 Iso Hemisphere', renderIsoSvg(buildIsoModel({ shape: 'hemisphere', useIsoScale: true, size: 46, height: 46 }), { showGrid: true, showDimensions: true, showMistake: false })],
  ];

  for (const [name, svg] of cases) {
    assert.ok(svg.startsWith('<svg '), `${name}: must start with <svg`);
    assert.ok(svg.endsWith('</svg>'), `${name}: must end with </svg>`);
    assert.ok(!/NaN|undefined|Infinity/.test(svg), `${name}: contains invalid numeric/undefined output`);
    const match = svg.match(/viewBox="([^"]+)"/);
    assert.ok(match, `${name}: missing viewBox`);
    const nums = match[1].split(' ').map(Number);
    assert.equal(nums.length, 4, `${name}: viewBox must have 4 values`);
    assert.ok(nums.every((n) => Number.isFinite(n)) && nums[2] > 0 && nums[3] > 0, `${name}: invalid viewBox ${match[1]}`);
  }
});
