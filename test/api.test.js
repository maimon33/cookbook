// Spins the real server against a temp copy of ./data with dev login enabled.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';

const dir = mkdtempSync(join(tmpdir(), 'cookbook-'));
cpSync('data', dir, { recursive: true });
Object.assign(process.env, { DATA_DIR: dir, LOG_FILE: join(dir, 'events.jsonl'), DEV_LOGIN: 'true', ADMIN_EMAILS: 'chef@test', SESSION_SECRET: 'test-secret', NODE_ENV: 'test' });
const { createApp } = await import('../api/src/server.js');
let server, base, cookie = '';

before(async () => {
  const app = await createApp((await import('../api/src/config.js')).config);
  server = createServer(app.handle);
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); rmSync(dir, { recursive: true, force: true }); });

const call = (path, { method = 'GET', body, headers = {} } = {}) => fetch(base + path, {
  method, headers: { 'x-cookbook': '1', cookie, ...(body ? { 'content-type': 'application/json' } : {}), ...headers },
  body: body ? JSON.stringify(body) : undefined,
});

test('public reads work, writes need an admin', async () => {
  assert.equal((await call('/data/index.json')).status, 200);
  assert.equal((await call('/data/../package.json')).status, 404);
  assert.equal((await call('/api/recipes/new', { method: 'PUT', body: {} })).status, 401);
  assert.equal((await call('/api/collections', { method: 'PUT', body: [], headers: { 'x-cookbook': '' } })).status, 403);
});

test('viewer cannot write; admin can create, score and delete', async () => {
  let r = await call('/api/auth/dev', { method: 'POST', body: { email: 'someone@test' } });
  cookie = r.headers.get('set-cookie').split(';')[0];
  assert.equal((await r.json()).role, 'viewer');
  assert.equal((await call('/api/recipes/new', { method: 'PUT', body: {} })).status, 403);
  assert.equal((await call('/api/ai/search', { method: 'POST', body: { q: 'מרק' } })).status, 403); // AI is admins-only

  r = await call('/api/auth/dev', { method: 'POST', body: { email: 'chef@test' } });
  cookie = r.headers.get('set-cookie').split(';')[0];
  const recipe = { title: { he: 'סלט בדיקה', en: 'Test salad' }, ingredients: [{ items: ['2 עגבניות'] }], steps: ['לחתוך'] };
  r = await call('/api/recipes/new', { method: 'PUT', body: recipe });
  assert.equal(r.status, 200);
  const { recipe: saved } = await r.json();
  assert.equal(saved.id, 'test-salad');
  const idx = await (await call('/data/index.json')).json();
  assert.ok(idx.recipes.some((e) => e.id === 'test-salad'));

  r = await call('/api/recipes/test-salad/score', { method: 'PATCH', body: { score: 4.5 } });
  assert.equal((await r.json()).recipe.score, 4.5);
  assert.equal((await call('/api/recipes/test-salad', { method: 'DELETE' })).status, 200);
  assert.equal((await call('/data/recipes/test-salad.json')).status, 404);
});

test('AI search falls back to local rules without providers', async () => {
  const r = await call('/api/ai/search', { method: 'POST', body: { q: 'מרק טבעוני' } });
  const out = await r.json();
  assert.equal(out.engine, 'rules');
  assert.deepEqual(out.filters.course, ['soup']);
});

test('admin can list, rename-merge and delete tags across recipes', async () => {
  const save = (title, tags) => call('/api/recipes/new', { method: 'PUT', body: { title: { he: title, en: title }, tags: { he: tags }, ingredients: [{ items: ['1 ביצה'] }], steps: ['לבשל'] } });
  await save('tag-a', ['ישן', 'קבוע']);
  await save('tag-b', ['חדש']);
  const count = async (tag) => (await (await call('/api/admin/tags')).json()).tags.find((x) => x.lang === 'he' && x.tag === tag)?.count || 0;
  assert.equal(await count('ישן'), 1);
  let r = await call('/api/admin/tags', { method: 'POST', body: { lang: 'he', from: 'ישן', to: 'חדש' } });
  assert.deepEqual((await r.json()).changed, ['tag-a']);
  assert.equal(await count('ישן'), 0);
  assert.equal(await count('חדש'), 2);
  r = await call('/api/admin/tags', { method: 'POST', body: { lang: 'he', from: 'חדש', to: '' } });
  assert.equal((await r.json()).changed.length, 2);
  assert.deepEqual((await (await call('/data/recipes/tag-a.json')).json()).tags.he, ['קבוע']);
  const idx = await (await call('/data/index.json')).json();
  assert.ok(!idx.recipes.find((e) => e.id === 'tag-a').k.he.includes('חדש'));
  assert.equal((await call('/api/admin/tags', { method: 'POST', body: { lang: 'xx', from: 'a' } })).status, 400);
  assert.equal((await call('/api/admin/crawl', { method: 'POST', body: { url: 'http://127.0.0.1/' } })).status, 400);
});

test('admin can save site texts; they are served from /data', async () => {
  cookie = '';
  assert.equal((await call('/api/texts', { method: 'PUT', body: { he: { heroTitle: 'x' } } })).status, 401);
  cookie = (await call('/api/auth/dev', { method: 'POST', body: { email: 'chef@test' } })).headers.get('set-cookie').split(';')[0];
  const r = await call('/api/texts', { method: 'PUT', body: { he: { heroTitle: ' שלום ', tagline: '', 'bad key': 'x' }, en: { results: '{1} dishes' }, xx: { a: 'b' } } });
  assert.equal(r.status, 200);
  assert.deepEqual((await r.json()).texts, { he: { heroTitle: 'שלום' }, en: { results: '{1} dishes' } });
  assert.deepEqual(await (await call('/data/texts.json')).json(), { he: { heroTitle: 'שלום' }, en: { results: '{1} dishes' } });
});

test('admin sees stats and pushed logs; logs are never public', async () => {
  cookie = (await call('/api/auth/dev', { method: 'POST', body: { email: 'chef@test' } })).headers.get('set-cookie').split(';')[0];
  await call('/data/recipes/hummus.json');
  await call('/api/recipes/hummus/score', { method: 'PATCH', body: { score: 4 } });
  const stats = await (await call('/api/admin/stats')).json();
  assert.equal(stats.storage, 'fs');
  assert.ok(stats.requests > 0);
  const { days, events } = await (await call('/api/admin/logs?days=2')).json();
  assert.equal(days.length, 2);
  assert.ok(events.some((e) => e.type === 'view' && e.id === 'hummus'));
  assert.ok(events.some((e) => e.type === 'edit' && e.action === 'score' && e.by === 'chef@test'));
  assert.equal((await call(`/data/logs/${days[1]}.jsonl`)).status, 404);
  cookie = '';
  assert.equal((await call('/api/admin/logs')).status, 401);
});
