import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PYQ_BANK } from '../src/data/pyqBank.ts';
import { buildIsoModel } from '../src/math/isometric.ts';
import { buildLineModel } from '../src/math/pointsLines.ts';
import { buildSectionModel } from '../src/math/sections.ts';
import { buildSolid } from '../src/math/solids.ts';

test('PYQ bank covers all 4 KTU modules with 3 progressive hints and valid geometry', () => {
  const mods = new Set(PYQ_BANK.map((q) => q.module));
  assert.deepEqual([...mods].sort(), ['M1', 'M2', 'M3', 'M4']);
  assert.ok(PYQ_BANK.length >= 12);

  for (const q of PYQ_BANK) {
    assert.equal(q.hints.length, 3, `${q.id} should have exactly 3 hints`);
    assert.ok(q.question.length > 20);
    assert.ok(q.expectedSummary.length > 5);
    if (q.lineParams) {
      const m = buildLineModel(q.lineParams);
      assert.ok(Number.isFinite(m.fvl) && Number.isFinite(m.tvl));
    }
    if (q.solidParams) {
      const m = buildSolid(q.solidParams);
      assert.ok(m.vertices.length >= 4);
    }
    if (q.sectionParams) {
      const m = buildSectionModel(q.sectionParams);
      assert.ok(Number.isFinite(m.trueShapeLength) && Number.isFinite(m.trueShapeWidth));
    }
    if (q.isoParams) {
      const m = buildIsoModel(q.isoParams);
      assert.ok(Math.abs(m.scaleFactor - Math.SQRT2 / Math.sqrt(3)) < 0.001);
    }
  }
});

test('PYQ benchmark items reproduce exact KTU numerical answers', () => {
  const hept = PYQ_BANK.find((q) => q.id === 'pyq-m3-hex-heptagon')!;
  const hm = buildSectionModel(hept.sectionParams!);
  assert.equal(hm.cutPolygon3D.length, 7);
  assert.ok(Math.abs(hm.trueShapeLength - 41.68) < 0.15);

  const avp = PYQ_BANK.find((q) => q.id === 'pyq-m3-cone-avp')!;
  const am = buildSectionModel(avp.sectionParams!);
  assert.equal(am.cutPolygonName, 'Hyperbola');
  assert.ok(Math.abs(am.trueShapeLength - 43.86) < 0.15);
  assert.ok(Math.abs(am.trueShapeWidth - 33.8) < 0.15);

  const dev = PYQ_BANK.find((q) => q.id === 'pyq-m3-cone-dev')!;
  const dm = buildSectionModel(dev.sectionParams!);
  assert.ok(Math.abs((dm.devSlantLength ?? 0) - 74.33) < 0.05);
  assert.ok(Math.abs((dm.devSectorAngleDeg ?? 0) - 121.1) < 0.15);
});
