import assert from 'node:assert/strict';
import { test } from 'node:test';
import { askMew, getMewQuickPrompts } from '../src/parser/mewChat.ts';

test('askMew sends message, history, and live context to /api/chat without client API key', async () => {
  const mockFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    assert.equal(String(url), '/api/chat');
    const headers = new Headers(init?.headers);
    assert.equal(headers.get('x-goog-api-key'), null);
    const body = JSON.parse(String(init?.body)) as {
      message: string;
      history: { role: string; text: string }[];
      context: { lessonId: string };
    };
    assert.equal(body.message, 'Why is it a heptagon?');
    assert.equal(body.history.length, 1);
    assert.equal(body.context.lessonId, 'm3-sections');
    return new Response(
      JSON.stringify({
        reply: 'The AIP cuts all 5 slant edges plus 2 base edges, giving 7 vertices.',
        model: 'gemini-3.1-flash-lite',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }) as unknown as typeof fetch;

  const res = await askMew(
    'Why is it a heptagon?',
    [{ role: 'user', text: 'Hi Mew' }],
    {
      lessonId: 'm3-sections',
      lessonTitle: 'Sections of Solids',
      module: 'Module 3',
      stage: 'explore',
      parameters: { kind: 'pyramid', sides: 6 },
    },
    { fetchImpl: mockFetch },
  );

  assert.equal(res.model, 'gemini-3.1-flash-lite');
  assert.ok(res.reply.includes('7 vertices'));
});

test('askMew surfaces server errors cleanly and provides contextual quick prompts', async () => {
  const failFetch = (async () =>
    new Response(JSON.stringify({ error: 'Server GEMINI_API_KEY is not configured.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    })) as unknown as typeof fetch;

  await assert.rejects(
    () =>
      askMew('Hello', [], {
        lessonId: 'm2-solids',
        lessonTitle: 'Solids',
        module: 'Module 2',
        stage: 'explore',
        parameters: {},
      }, { fetchImpl: failFetch }),
    /GEMINI_API_KEY/,
  );

  const prompts = getMewQuickPrompts('m3-sections');
  assert.equal(prompts.length, 3);
  assert.ok(prompts.some((p) => p.includes('AIP')));
});
