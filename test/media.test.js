// "Get media" endpoint with Gemini and Unsplash stubbed out.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';

const dir = mkdtempSync(join(tmpdir(), 'cookbook-media-'));
cpSync('data', dir, { recursive: true });
Object.assign(process.env, { DATA_DIR: dir, LOG_FILE: join(dir, 'events.jsonl'), DEV_LOGIN: 'true', ADMIN_EMAILS: 'chef@test', SESSION_SECRET: 'test-secret', NODE_ENV: 'test', GEMINI_API_KEY: 'g-test', GEMINI_IMAGE_MODEL: 'm-busy, m-good', UNSPLASH_ACCESS_KEY: 'u-test' });
const { createApp } = await import('../api/src/server.js');

const realFetch = globalThis.fetch;
const outbound = [];
const PNG = Buffer.from('89504e470d0a1a0a', 'hex');
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.startsWith('https://generativelanguage.googleapis.com/')) {
    outbound.push({ u, body: JSON.parse(opts.body), headers: opts.headers });
    if (u.includes('/m-busy:') || globalThis.geminiDown) return Response.json({ error: { message: 'quota exceeded\nmore' } }, { status: 429 });
    return Response.json({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: PNG.toString('base64') } }] } }] });
  }
  if (u.startsWith('https://api.unsplash.com/search/')) {
    outbound.push({ u, headers: opts.headers });
    const page = Number(new URL(u).searchParams.get('page'));
    if (page > 2) return Response.json({ results: [] });
    return Response.json({ results: [{ urls: { regular: `https://images.unsplash.com/photo-${page}?ixid=x` }, user: { name: `Ann ${page}`, links: { html: 'https://unsplash.com/@ann' } }, links: { download_location: 'https://api.unsplash.com/photos/x/download' } }] });
  }
  if (u.startsWith('https://api.unsplash.com/photos/')) return Response.json({});
  return realFetch(url, opts);
};

let server, base, cookie = '';
before(async () => {
  const app = await createApp((await import('../api/src/config.js')).config);
  server = createServer(app.handle);
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await call('/api/auth/dev', { method: 'POST', body: { email: 'chef@test' } });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); globalThis.fetch = realFetch; rmSync(dir, { recursive: true, force: true }); });

const call = (path, { method = 'GET', body } = {}) => realFetch(base + path, {
  method, headers: { 'x-cookbook': '1', cookie, ...(body ? { 'content-type': 'application/json' } : {}) },
  body: body ? JSON.stringify(body) : undefined,
});
const media = async (payload) => { const r = await call('/api/admin/media', { method: 'POST', body: payload }); return { status: r.status, ...(await r.json()) }; };

test('AI mode: prompt uses course and ingredients, image is stored, later slots reuse the cover as reference', async () => {
  const recipe = await (await call('/data/recipes/hummus.json')).json();
  const cover = await media({ recipe, slot: 'image', mode: 'ai', n: 0 });
  assert.equal(cover.status, 200);
  assert.match(cover.image, /^images\/hummus-image-[0-9a-f]+\.png$/);
  assert.equal((await call(`/data/${cover.image}`)).status, 200);
  const sent = outbound.at(-1);
  assert.match(outbound.at(-2).u, /\/m-busy:/, 'first model tried first');
  assert.match(sent.u, /\/m-good:/, 'falls back to the next model');
  assert.equal(sent.headers['x-goog-api-key'], 'g-test');
  assert.match(sent.body.contents[0].parts[0].text, /starter/);
  assert.match(sent.body.contents[0].parts[0].text, /chickpeas/i);
  assert.equal(sent.body.contents[0].parts.length, 1);

  await media({ recipe: { ...recipe, image: cover.image }, slot: 'bg', mode: 'ai', n: 2 });
  const parts = outbound.at(-1).body.contents[0].parts;
  assert.equal(parts.length, 2, 'cover is sent as a reference image');
  assert.match(parts[0].text, /background/);
});

test('search mode: "next" pages through results, then reports none left; saved stock photos stay hotlinked with credit', async () => {
  const recipe = await (await call('/data/recipes/hummus.json')).json();
  const first = await media({ recipe, slot: 'bg', mode: 'search', n: 0 });
  const second = await media({ recipe, slot: 'bg', mode: 'search', n: 1 });
  assert.notEqual(first.image, second.image);
  assert.equal(second.credit.name, 'Ann 2');
  assert.deepEqual(await media({ recipe, slot: 'bg', mode: 'search', n: 5 }), { status: 200, done: true });

  const r = await call('/api/recipes/hummus', { method: 'PUT', body: { ...recipe, image: first.image, bg: second.image, credits: [first.credit, second.credit] } });
  const { recipe: saved } = await r.json();
  assert.equal(saved.bg, second.image);
  assert.equal(saved.image, first.image);
  assert.equal(saved.credits.length, 2);
});

test('media endpoint is admin-only and validates the slot', async () => {
  const recipe = { id: 'x', title: { en: 'X' } };
  assert.equal((await media({ recipe, slot: 'nope', mode: 'ai' })).status, 400);
  assert.equal((await media({ recipe, slot: 'step', mode: 'ai' })).status, 400);
  const saved = cookie;
  cookie = '';
  assert.equal((await media({ recipe, slot: 'image', mode: 'ai' })).status, 401);
  cookie = saved;
});

test('AI mode: when every model fails, the error names each one', async () => {
  const recipe = await (await call('/data/recipes/hummus.json')).json();
  globalThis.geminiDown = true;
  const out = await media({ recipe, slot: 'image', mode: 'ai' });
  globalThis.geminiDown = false;
  assert.equal(out.status, 502);
  assert.match(out.error, /m-busy 429: quota exceeded · m-good 429: quota exceeded$/);
});

test('file and URL sources: raster uploads are stored, other types and bad URLs are refused', async () => {
  const recipe = await (await call('/data/recipes/hummus.json')).json();
  const up = await media({ recipe, slot: 'bg', mode: 'file', source: `data:image/jpeg;base64,${PNG.toString('base64')}` });
  assert.equal(up.status, 200);
  assert.match(up.image, /^images\/hummus-bg-[0-9a-f]+\.jpg$/);
  assert.equal((await call(`/data/${up.image}`)).status, 200);
  assert.equal((await media({ recipe, slot: 'bg', mode: 'file', source: 'data:image/svg+xml;base64,PHN2Zz4=' })).status, 415);
  assert.equal((await media({ recipe, slot: 'bg', mode: 'file', source: 'not an image' })).status, 400);
  assert.equal((await media({ recipe, slot: 'bg', mode: 'url', source: 'file:///etc/passwd' })).status, 400);
  assert.equal((await media({ recipe, slot: 'bg', mode: 'url', source: 'http://127.0.0.1/x.png' })).status >= 400, true);
});

test('a pinned provider uses only that model; unknown ones are refused', async () => {
  const recipe = await (await call('/data/recipes/hummus.json')).json();
  const before = outbound.length;
  assert.equal((await media({ recipe, slot: 'image', mode: 'ai', provider: 'gemini:m-good' })).status, 200);
  assert.deepEqual(outbound.slice(before).map((o) => o.u.match(/models\/([^:]+)/)[1]), ['m-good']);
  assert.equal((await media({ recipe, slot: 'image', mode: 'ai', provider: 'gemini:other' })).status, 400);
  assert.equal((await media({ recipe, slot: 'image', mode: 'ai', provider: 'dalle' })).status, 400);
  const busyOnly = await media({ recipe, slot: 'image', mode: 'ai', provider: 'gemini:m-busy' });
  assert.equal(busyOnly.status, 502, 'no fallback when pinned');
});
