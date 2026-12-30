import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildSectionModel } from '../src/math/sections.ts';
import { analyzeCustomQuestion } from '../src/parser/geminiAnalyzer.ts';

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

test('Gemini direct mode retries fallback Gemini model on HTTP 429', async () => {
  const attempted: string[] = [];
  const retryFetch = (async (url: string | URL | Request) => {
    attempted.push(String(url));
    if (attempted.length === 1) {
      return new Response('rate-limited', { status: 429 });
    }
    return new Response(
      JSON.stringify({
        modelVersion: 'gemini-3.8-flash',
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
    fetchImpl: retryFetch,
  });
  assert.equal(res.source, 'gemini');
  assert.equal(attempted.length, 2);
  assert.ok(attempted[0].includes('gemini-3.1-flash-lite'));
  assert.ok(attempted[1].includes('gemini-flash-lite-latest'));
  assert.equal(res.pointParams?.y, -20);
  assert.equal(res.pointParams?.z, 15);
});
