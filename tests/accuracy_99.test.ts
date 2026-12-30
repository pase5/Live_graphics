import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildSectionModel } from '../src/math/sections.ts';
import { buildSolid } from '../src/math/solids.ts';
import { analyzeCustomQuestion } from '../src/parser/geminiAnalyzer.ts';
import { renderSolidSvg } from '../src/svg/orthoRenderer.ts';

test('Sign-Off 1: Cone (Ø50 × 65 mm, AVP θ=45°, d=12 mm) -> Hyperbola 43.86 × 33.80 mm (±0.15 mm)', () => {
  const m = buildSectionModel({
    kind: 'cone',
    sides: 4,
    baseSize: 50,
    height: 65,
    baseAngleDeg: 0,
    cutHeight: 32.5,
    cutPlaneOffset: 12,
    cutAngleDeg: 45,
    distanceY: 28,
    cutPlaneMode: 'AVP',
  });
  assert.equal(m.cutPolygonName, 'Hyperbola');
  assert.ok(Math.abs(m.trueShapeLength - 43.86) <= 0.15, `expected 43.86, got ${m.trueShapeLength}`);
  assert.ok(Math.abs(m.trueShapeWidth - 33.8) <= 0.15, `expected 33.80, got ${m.trueShapeWidth}`);
});

test('Sign-Off 2: Hexagonal Pyramid (a=25, H=60, rot=0°, AVP θ=30°, d=10 mm) -> Pentagon 43.30 × 36.00 mm (±0.15 mm)', () => {
  const m = buildSectionModel({
    kind: 'pyramid',
    sides: 6,
    baseSize: 25,
    height: 60,
    baseAngleDeg: 0,
    cutHeight: 30,
    cutPlaneOffset: 10,
    cutAngleDeg: 30,
    distanceY: 28,
    cutPlaneMode: 'AVP',
  });
  assert.equal(m.cutPolygonName, 'Pentagon');
  assert.equal(m.cutPolygon3D.length, 5);
  assert.ok(Math.abs(m.trueShapeLength - 43.3) <= 0.15, `expected 43.30, got ${m.trueShapeLength}`);
  assert.ok(Math.abs(m.trueShapeWidth - 36.0) <= 0.15, `expected 36.00, got ${m.trueShapeWidth}`);
});

test('Sign-Off 3: Hexagonal Prism (a=25, H=60, θ=45°, resting edge 30° VP, top closer) -> rot=0°, β=60°, turn=240°, Z∈[0, 73.05]', async () => {
  const mockFetch = (async () =>
    new Response(
      JSON.stringify({
        model: 'gemini-3.1-flash-lite',
        content: JSON.stringify({
          lessonId: 'm2-solids',
          solid: {
            kind: 'prism',
            sides: 6,
            rectangular: false,
            baseSize: 25,
            baseWidth: null,
            height: 60,
            baseAngleDeg: 30, // intentionally wrong to verify deterministic override!
            axisAngleHP: 45,
            angleVP: 30,
            restingOn: 'base_edge',
            vpAngleTarget: 'resting_edge',
            vpAngleDeg: 30,
            closerToVP: 'apex_or_top',
          },
        }),
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    )) as unknown as typeof fetch;

  const parsed = await analyzeCustomQuestion('Hexagonal prism resting edge 30° VP, top closer', {
    fetchImpl: mockFetch,
  });
  // In solids.ts frame (0° = edge ∥ XY), hexagon edge-resting on tilt hinge uses 30° so two vertices sit on z=0
  assert.equal(parsed.solidParams?.baseAngleDeg, 30);
  assert.equal(parsed.solidParams?.tiltDeg, 45);
  assert.equal(parsed.solidParams?.turnDeg, 240); // 60° + 180° (top closer to VP)
  assert.equal(parsed.solidParams?.rectangular, false);

  const solid = buildSolid(parsed.solidParams!);
  const zs = solid.vertices.filter((v) => !v.isCenter).map((v) => v.pos.z);
  const minZ = Math.min(...zs);
  const maxZ = Math.max(...zs);
  assert.ok(Math.abs(minZ) <= 0.15, `expected minZ ≈ 0, got ${minZ}`);
  assert.ok(Math.abs(maxZ - 73.05) <= 0.25, `expected maxZ ≈ 73.05, got ${maxZ}`);

  const svg = renderSolidSvg(solid, {
    showHidden: true,
    showDimensions: true,
    showProjectors: true,
    showLabels: true,
    showProfile: false,
    showGrid: true,
    showMistake: false,
    step: 0,
  });
  assert.ok(svg.includes('α='));
});

test('Sign-Off 4: Square Pyramid (a=30, H=60, θ=45°, β=30°, apex closer) -> isRectangular=false, turn=210°, raised edge 21.21 mm', async () => {
  const mockFetch = (async () =>
    new Response(
      JSON.stringify({
        model: 'gemini-3.1-flash-lite',
        content: JSON.stringify({
          lessonId: 'm2-solids',
          solid: {
            kind: 'pyramid',
            sides: 4,
            rectangular: false,
            baseSize: 30,
            baseWidth: 20, // stale width must be ignored!
            height: 60,
            baseAngleDeg: 45,
            axisAngleHP: 45,
            angleVP: 30,
            restingOn: 'base_edge',
            vpAngleTarget: 'axis_apparent',
            vpAngleDeg: 30,
            closerToVP: 'apex_or_top',
          },
        }),
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    )) as unknown as typeof fetch;

  const parsed = await analyzeCustomQuestion('Square pyramid a=30, H=60, θ=45°, β=30°, apex closer', {
    fetchImpl: mockFetch,
  });
  assert.equal(parsed.solidParams?.rectangular, false);
  assert.equal(parsed.solidParams?.baseWidth, undefined);
  assert.equal(parsed.solidParams?.baseAngleDeg, 0);
  assert.equal(parsed.solidParams?.turnDeg, 210); // 30° + 180°

  const solid = buildSolid(parsed.solidParams!);
  const maxBaseZ = Math.max(...solid.vertices.filter((v) => !v.isTop && !v.isApex && !v.isCenter).map((v) => v.pos.z));
  assert.ok(Math.abs(maxBaseZ - 21.21) <= 0.15, `expected raised edge 21.21, got ${maxBaseZ}`);
});
