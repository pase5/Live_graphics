import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildSectionModel } from '../src/math/sections.ts';
import { analyzeCustomQuestion } from '../src/parser/geminiAnalyzer.ts';
import { renderSectionSvg } from '../src/svg/moduleRenderers.ts';

test('Gemini analyzer uses /api/analyze proxy by default with no client API key', async () => {
  const mockFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    assert.equal(String(url), '/api/analyze');
    const headers = new Headers(init?.headers);
    assert.equal(headers.get('x-goog-api-key'), null);
    const body = JSON.parse(String(init?.body)) as { question: string; model?: string };
    assert.ok(body.question.includes('cone'));
    assert.equal(body.model, undefined);
    return new Response(
      JSON.stringify({
        model: 'gemini-3.1-flash-lite',
        content: '{"lessonId":"m3-dev","section":{"kind":"cone","sides":4,"baseSize":50,"height":70,"baseAngleDeg":0,"cutHeight":35,"cutAngleDeg":40,"cutPlaneMode":"AIP","restingMode":"base_on_hp","isDevelopment":true}}',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }) as unknown as typeof fetch;

  const res = await analyzeCustomQuestion('Unroll a cone with D=50, H=70', {
    fetchImpl: mockFetch,
  });
  assert.equal(res.source, 'gemini');
  assert.equal(res.modelUsed, 'gemini-3.1-flash-lite');
  assert.equal(res.lessonId, 'm3-dev');
  const m = buildSectionModel(res.sectionParams as Parameters<typeof buildSectionModel>[0]);
  assert.ok(Math.abs((m.devSlantLength ?? 0) - 74.33) < 0.05);
  assert.ok(Math.abs((m.devSectorAngleDeg ?? 0) - 121.1) < 0.15);
});

test('Gemini proxy rejects cleanly on server error or malformed JSON (no local fallback)', async () => {
  const failFetch = (async () =>
    new Response(JSON.stringify({ error: 'Server GEMINI_API_KEY is not configured.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    })) as unknown as typeof fetch;
  await assert.rejects(
    () =>
      analyzeCustomQuestion('A point P is 25 mm below HP and 30 mm behind VP.', {
        fetchImpl: failFetch,
      }),
    /Server GEMINI_API_KEY is not configured/,
  );

  const badJsonFetch = (async () =>
    new Response(JSON.stringify({ content: 'not json at all' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })) as unknown as typeof fetch;
  await assert.rejects(
    () =>
      analyzeCustomQuestion('A point P is 25 mm below HP and 30 mm behind VP.', {
        fetchImpl: badJsonFetch,
      }),
    /JSON object/,
  );
});

test('Gemini direct BYOK mode skips thought parts and validates ISO-8859-1 headers', async () => {
  const mockFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    assert.equal(headers.get('x-goog-api-key'), 'AIza-mock-key');
    assert.ok(String(url).includes('generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent'));
    return new Response(
      JSON.stringify({
        modelVersion: 'gemini-3.1-flash-lite',
        candidates: [
          {
            content: {
              parts: [
                { thought: true, text: 'Let me extract the point coordinates.' },
                { text: '{"lessonId":"m1-points","point":{"label":"P","y":-30,"z":-25}}' },
              ],
            },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }) as unknown as typeof fetch;

  const res = await analyzeCustomQuestion('Point P is 25 mm below HP and 30 mm behind VP.', {
    apiKey: 'AIza-mock-key',
    fetchImpl: mockFetch,
  });
  assert.equal(res.source, 'gemini');
  assert.equal(res.modelUsed, 'gemini-3.1-flash-lite');
  assert.equal(res.pointParams?.y, -30);
  assert.equal(res.pointParams?.z, -25);
});

test('Gemini direct mode retries transient 429/503 once on same model then falls back', async () => {
  const attempted: string[] = [];
  const retryFetch = (async (url: string | URL | Request) => {
    attempted.push(String(url));
    if (attempted.length === 1) {
      return new Response('overloaded', { status: 503 });
    }
    if (attempted.length === 2) {
      return new Response('rate-limited', { status: 429 });
    }
    return new Response(
      JSON.stringify({
        modelVersion: 'gemini-flash-lite-latest',
        candidates: [
          {
            content: {
              parts: [{ text: '{"lessonId":"m1-points","point":{"label":"P","y":-20,"z":15}}' }],
            },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }) as unknown as typeof fetch;

  const res = await analyzeCustomQuestion('Point P is 15 mm above HP and 20 mm behind VP', {
    apiKey: 'AIza-mock-key',
    retryDelayMs: 0,
    fetchImpl: retryFetch,
  });
  assert.equal(res.source, 'gemini');
  assert.equal(attempted.length, 3);
  assert.ok(attempted[0].includes('gemini-3.1-flash-lite'));
  assert.ok(attempted[1].includes('gemini-3.1-flash-lite')); // retried same model once
  assert.ok(attempted[2].includes('gemini-flash-lite-latest')); // then switched to fallback
  assert.equal(res.pointParams?.y, -20);
  assert.equal(res.pointParams?.z, 15);
});

test('Module 3 AVP offset, conic classifier, pentagon 270° rotation & 2D SVG X₁Y₁ projectors', async () => {
  // Cone + AVP with d = 0 -> Isosceles Triangle
  const coneTri = buildSectionModel({
    kind: 'cone',
    sides: 4,
    baseSize: 50,
    height: 70,
    baseAngleDeg: 0,
    cutHeight: 35,
    cutPlaneOffset: 0,
    cutAngleDeg: 0,
    distanceY: 28,
    cutPlaneMode: 'AVP',
  });
  assert.equal(coneTri.cutPolygonName, 'Isosceles Triangle');

  // Cone + AVP with d = 12 (0 < |d| < R=25) -> Hyperbola
  const coneHyp = buildSectionModel({
    kind: 'cone',
    sides: 4,
    baseSize: 50,
    height: 70,
    baseAngleDeg: 0,
    cutHeight: 35,
    cutPlaneOffset: 12,
    cutAngleDeg: 45,
    distanceY: 28,
    cutPlaneMode: 'AVP',
  });
  assert.equal(coneHyp.cutPolygonName, 'Hyperbola');
  assert.equal(coneHyp.avpOffsetY, 12);

  // AVP SVG conventions: TV, Sectional FV, HT (AVP), X1Y1, d=12.0
  const avpSvg = renderSectionSvg(coneHyp, {
    showGrid: true,
    showDimensions: true,
    showMistake: false,
    isDevelopment: false,
  });
  assert.ok(avpSvg.includes('Section of Solid — TV, Sectional FV &amp; True Shape'));
  assert.ok(avpSvg.includes('HT (AVP)'));
  assert.ok(avpSvg.includes('X₁'));
  assert.ok(avpSvg.includes('Y₁'));
  assert.ok(avpSvg.includes('d=12'));

  // Pentagon at baseAngleDeg = 270° places a vertical edge on the LEFT (x ≈ -apothem)
  const pent = buildSectionModel({
    kind: 'pyramid',
    sides: 5,
    baseSize: 30,
    height: 60,
    baseAngleDeg: 270,
    cutHeight: 25,
    cutAngleDeg: 45,
    distanceY: 28,
    cutPlaneMode: 'AIP',
  });
  const apothem = 30 / (2 * Math.tan(Math.PI / 5));
  const leftEdgeVerts = pent.baseVerts.filter((v) => Math.abs(v.x + apothem) < 0.05);
  assert.equal(leftEdgeVerts.length, 2);

  // Gemini analyzer extracts & commits baseAngleDeg=270 + AVP offset from prompt fallback
  const mockFetch = (async () =>
    new Response(
      JSON.stringify({
        model: 'gemini-3.1-flash-lite',
        content: '{"lessonId":"m3-sections","section":{"kind":"pyramid","sides":5,"baseSize":30,"height":60,"baseAngleDeg":270,"cutAngleDeg":45,"cutPlaneMode":"AVP","restingMode":"base_on_hp","isDevelopment":false}}',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    )) as unknown as typeof fetch;

  const parsed = await analyzeCustomQuestion(
    'A pentagonal pyramid cut by an AVP inclined at 45° to VP and passing 12 mm in front of the axis.',
    { fetchImpl: mockFetch },
  );
  assert.equal(parsed.sectionParams?.baseAngleDeg, 270);
  assert.equal(parsed.sectionParams?.cutPlaneMode, 'AVP');
  assert.equal(parsed.sectionParams?.cutPlaneOffset, 12);
});
