// Cloudflare Access mode: a fake team domain serves JWKS, we mint RS256 tokens like Access does.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { generateKeyPair, exportJWK, SignJWT } from 'jose';

const dir = mkdtempSync(join(tmpdir(), 'cookbook-access-'));
cpSync('data', dir, { recursive: true });
Object.assign(process.env, { DATA_DIR: dir, LOG_FILE: join(dir, 'events.jsonl'), NODE_ENV: 'test', ADMIN_EMAILS: 'chef@test', DEV_LOGIN: '' });
const { config } = await import('../api/src/config.js');
const { createApp } = await import('../api/src/server.js');

let idp, app, base, team, key, otherKey;
const AUD = 'aud-cookbook-api';

before(async () => {
  ({ privateKey: key } = await generateKeyPair('RS256'));
  ({ privateKey: otherKey } = await generateKeyPair('RS256'));
  const pub = await exportJWK(await importPublic(key));
  idp = createServer((req, res) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ keys: [{ ...pub, kid: 'k1', alg: 'RS256', use: 'sig' }] })); });
  await new Promise((r) => idp.listen(0, r));
  team = `http://127.0.0.1:${idp.address().port}`;
  const cfg = { ...config, dataDir: dir, devLogin: false, authMode: 'access', access: { teamDomain: team, aud: [AUD] }, admins: ['chef@test'] };
  const a = await createApp(cfg);
  app = createServer(a.handle);
  await new Promise((r) => app.listen(0, r));
  base = `http://127.0.0.1:${app.address().port}`;
});
after(() => { idp.close(); app.close(); rmSync(dir, { recursive: true, force: true }); });

async function importPublic(privateKey) {
  const { createPublicKey } = await import('node:crypto');
  return createPublicKey(privateKey);
}
const token = (email, { aud = AUD, iss = team, signer = key } = {}) =>
  new SignJWT({ email, type: 'app' }).setProtectedHeader({ alg: 'RS256', kid: 'k1' }).setIssuer(iss).setAudience(aud).setIssuedAt().setExpirationTime('1h').sign(signer);
const call = async (path, email, opts = {}) => fetch(base + path, {
  method: opts.method || 'GET',
  redirect: 'manual',
  headers: { 'x-cookbook': '1', 'content-type': 'application/json', ...(email ? { 'cf-access-jwt-assertion': await token(email, opts) } : {}), ...(opts.raw ? { 'cf-access-jwt-assertion': opts.raw } : {}) },
  body: opts.body ? JSON.stringify(opts.body) : undefined,
});

test('listed admin via Access can use AI and write', async () => {
  const me = await (await call('/api/me', 'Chef@Test')).json();
  assert.equal(me.role, 'admin');
  assert.equal((await call('/api/ai/status', 'chef@test')).status, 200);
  const r = await call('/api/ai/search', 'chef@test', { method: 'POST', body: { q: 'מרק' } });
  assert.equal(r.status, 200);
});

test('a valid Access user who is not on the admin list gets no AI and no writes', async () => {
  assert.equal((await (await call('/api/me', 'friend@test')).json()).role, 'viewer');
  for (const task of ['search', 'import', 'translate', 'steps', 'cover', 'collections']) {
    assert.equal((await call(`/api/ai/${task}`, 'friend@test', { method: 'POST', body: { q: 'x' } })).status, 403, task);
  }
  assert.equal((await call('/api/ai/status', 'friend@test')).status, 403);
  assert.equal((await call('/api/recipes/new', 'friend@test', { method: 'PUT', body: {} })).status, 403);
});

test('anonymous, forged, wrong-audience and wrong-issuer tokens are guests', async () => {
  assert.equal((await call('/api/ai/search', null, { method: 'POST', body: { q: 'x' } })).status, 401);
  assert.equal((await call('/api/ai/search', 'chef@test', { method: 'POST', body: { q: 'x' }, signer: otherKey })).status, 401);
  assert.equal((await call('/api/ai/search', 'chef@test', { method: 'POST', body: { q: 'x' }, aud: 'other-app' })).status, 401);
  assert.equal((await call('/api/ai/search', 'chef@test', { method: 'POST', body: { q: 'x' }, iss: 'https://evil.cloudflareaccess.com' })).status, 401);
  assert.equal((await call('/api/me', null, { raw: 'not.a.jwt' })).status, 200); // still answers, as guest
});

test('/api/login bounces back into the app, only to in-app hashes', async () => {
  let r = await call('/api/login?next=%23edit-hummus', 'chef@test');
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), '/#edit-hummus');
  r = await call('/api/login?next=https%3A%2F%2Fevil.example', 'chef@test');
  assert.equal(r.headers.get('location'), '/#me');
});

test('dev login is off and Google is off in Access mode', async () => {
  assert.equal((await call('/api/auth/dev', null, { method: 'POST', body: { email: 'chef@test' } })).status, 404);
  assert.equal((await call('/api/auth/google', null, { method: 'POST', body: { credential: 'x' } })).status, 404);
});
