import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLog, logKey } from '../api/src/logs.js';

test('events go to a local file, are appended to the daily storage file on read, then truncated', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cookbook-log-'));
  const file = join(dir, 'events.jsonl');
  const store = new Map();
  const storage = { get: async (k) => (store.has(k) ? { body: store.get(k) } : null), put: async (k, b) => { store.set(k, b); } };
  const log = createLog(storage, file);
  const day = new Date().toISOString().slice(0, 10);
  log.log('edit', { id: 'a' });
  log.log('view', { id: 'b' });
  assert.deepEqual((await log.read([day])).map((e) => e.id), ['a', 'b']);
  assert.equal(readFileSync(file, 'utf8'), '');
  log.log('view', { id: 'c' });
  assert.deepEqual((await log.read([day, '../x'])).map((e) => e.id), ['a', 'b', 'c']);
  assert.equal(store.get(logKey(day)).toString().split('\n').filter(Boolean).length, 3);
  rmSync(dir, { recursive: true, force: true });
});

test('AI providers report the model and token usage; cost follows the price table', async () => {
  const { createAi } = await import('../api/src/ai.js');
  const { tokenCost } = await import('../web/js/shared/prices.js');
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => new Response(JSON.stringify(String(url).includes('anthropic')
    ? { content: [{ type: 'text', text: 'hi' }], usage: { input_tokens: 1000, output_tokens: 200 } }
    : { choices: [{ message: { content: 'hi' } }], usage: { prompt_tokens: 50, completion_tokens: 5 } }), { status: 200 });
  try {
    const ai = createAi({ image: {}, ai: { timeoutMs: 1000, freeDailyCap: 10,
      free: { provider: 'openai', baseUrl: 'http://stub/v1', model: 'local-model' },
      premium: { provider: 'anthropic', apiKey: 'k', model: 'claude-sonnet-5-5' } } });
    const seen = [];
    assert.equal(await ai.complete({ system: '', user: '' }, { tier: 'premium', task: 'steps', onUsage: (u) => seen.push(u) }), 'hi');
    await ai.complete({ system: '', user: '' }, { tier: 'free', task: 'steps', onUsage: (u) => seen.push(u) });
    assert.deepEqual(seen, [{ model: 'claude-sonnet-5-5', in: 1000, out: 200 }, { model: 'local-model', in: 50, out: 5 }]);
    assert.equal(tokenCost('claude-sonnet-5-5', 1000, 200), (2 * 1000 + 10 * 200) / 1e6);
    assert.equal(tokenCost('local-model', 50, 5), undefined);
  } finally { globalThis.fetch = real; }
});
