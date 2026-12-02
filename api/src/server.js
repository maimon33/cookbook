// Cookbook API + (optional) static host. Zero framework: node:http only.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, extname, normalize } from 'node:path';
import { config } from './config.js';
import { createStorage, safeKey } from './storage.js';
import { createRepo, purgeCdn, notifySlack } from './repo.js';
import { createAuth } from './auth.js';
import { createAi, cloudflareImage, rateLimiter } from './ai.js'; // rateLimiter: login attempts
import { fetchSource, crawlSite } from './importer.js';
import { getMedia } from './media.js';
import { runAiTask, AI_TASKS } from '../../web/js/shared/ai-tasks.js';

const STATIC_TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.mp4': 'video/mp4',
};

class HttpError extends Error { constructor(status, message, details) { super(message); this.status = status; this.details = details; } }

export async function createApp(cfg = config) {
  const storage = await createStorage(cfg);
  const repo = createRepo(storage, cfg);
  const auth = createAuth(cfg, repo);
  const ai = createAi(cfg);
  const loginLimit = rateLimiter(30);

  const clientIp = (req) => (cfg.trustCloudflare && req.headers['cf-connecting-ip']) || req.socket.remoteAddress || '?';

  function send(res, status, body, headers = {}) {
    const isBuf = Buffer.isBuffer(body) || typeof body === 'string';
    const payload = isBuf ? body : JSON.stringify(body);
    res.writeHead(status, { 'content-type': isBuf ? headers['content-type'] || 'text/plain; charset=utf-8' : 'application/json; charset=utf-8', ...securityHeaders(), ...headers });
    res.end(payload);
  }

  function securityHeaders() {
    return {
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'strict-origin-when-cross-origin',
      'permissions-policy': 'screen-wake-lock=(self), camera=(), microphone=(), geolocation=()',
    };
  }

  function csp() {
    const data = cfg.dataBase.startsWith('http') ? ` ${new URL(cfg.dataBase).origin}` : '';
    const g = cfg.authMode === 'google';
    return [
      "default-src 'self'",
      `script-src 'self'${g ? ' https://accounts.google.com/gsi/client' : ''}`,
      `style-src 'self' 'unsafe-inline'${g ? ' https://accounts.google.com/gsi/style' : ''}`,
      "font-src 'self'",
      `img-src 'self' data: blob: https:${data}`,
      "media-src 'self' data: blob:",
      `connect-src 'self'${g ? ' https://accounts.google.com/gsi/' : ''}${data}`,
      `frame-src ${g ? 'https://accounts.google.com/gsi/' : "'none'"}`,
      "worker-src 'self'",
      "manifest-src 'self'",
      "base-uri 'self'",
      "frame-ancestors 'none'",
    ].join('; ');
  }

  async function body(req, limit = 4 * 1024 * 1024) {
    const chunks = [];
    let size = 0;
    for await (const c of req) { size += c.length; if (size > limit) throw new HttpError(413, 'Body too large'); chunks.push(c); }
    if (!size) return {};
    try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new HttpError(400, 'Invalid JSON'); }
  }

  async function session(req) { return auth.userFrom(req); }
  async function requireAdmin(req) {
    const s = await session(req);
    if (s.role !== 'admin') throw new HttpError(s.role === 'guest' ? 401 : 403, 'Admins only');
    return s;
  }
  function csrf(req) {
    // state-changing calls must come from our own JS (custom header => browsers preflight cross-site attempts, which we never allow)
    if (req.headers['x-cookbook'] !== '1') throw new HttpError(403, 'Missing x-cookbook header');
  }

  async function aiContext() {
    return {
      taxonomy: await repo.getTaxonomy(),
      entries: (await repo.getIndex()).recipes,
      complete: ai.complete,
      fetchSource,
      noFallback: false,
    };
  }

  const changed = (keys) => purgeCdn(cfg, keys);

  // ---------------- routes ----------------
  async function api(req, res, url) {
    const { pathname } = url;
    const m = (re) => pathname.match(re);
    const method = req.method;
    if (method !== 'GET' && method !== 'HEAD') csrf(req);

    if (pathname === '/api/me' && method === 'GET') return send(res, 200, await session(req), { 'cache-control': 'no-store' });

    // Cloudflare Access sign-in: the client navigates here (a full page load, not fetch). Access intercepts the
    // request, runs the email one-time PIN, and only then lets it through to us; we bounce back into the app.
    if (pathname === '/api/login' && method === 'GET') {
      const next = url.searchParams.get('next') || '';
      const safe = /^#[\w-]*$/.test(next) ? next : '#me'; // only in-app hashes: no open redirect
      return send(res, 302, '', { location: `/${safe}`, 'cache-control': 'no-store' });
    }

    if (pathname === '/api/auth/google' && method === 'POST') {
      if (cfg.authMode !== 'google') throw new HttpError(404, 'Not found');
      if (!loginLimit(clientIp(req))) throw new HttpError(429, 'Too many attempts');
      const { credential } = await body(req);
      const user = await auth.verifyGoogle(String(credential || '')).catch((e) => { throw new HttpError(e.status || 401, e.message); });
      res.setHeader('set-cookie', auth.cookieHeader(await auth.issue(user), req));
      return send(res, 200, { user, role: await auth.roleOf(user.email) });
    }
    if (pathname === '/api/auth/dev' && method === 'POST') {
      if (!cfg.devLogin) throw new HttpError(404, 'Not found');
      const { email } = await body(req);
      const user = { email: String(email || '').toLowerCase(), name: 'Dev' };
      res.setHeader('set-cookie', auth.cookieHeader(await auth.issue(user), req));
      return send(res, 200, { user, role: await auth.roleOf(user.email) });
    }
    if (pathname === '/api/auth/logout' && method === 'POST') {
      res.setHeader('set-cookie', auth.cookieHeader('', req));
      return send(res, 200, { role: 'guest', user: null });
    }

    let mm;
    if ((mm = m(/^\/api\/recipes\/([\w-]+)$/))) {
      if (method === 'PUT') {
        const s = await requireAdmin(req);
        const input = await body(req);
        if (mm[1] !== 'new') input.id = mm[1];
        const { recipe, isNew } = await repo.saveRecipe(input, s.user);
        changed(['index.json', `recipes/${recipe.id}.json`]);
        if (isNew) notifySlack(cfg, recipe);
        return send(res, 200, { recipe });
      }
      if (method === 'DELETE') {
        await requireAdmin(req);
        await repo.deleteRecipe(mm[1]);
        changed(['index.json', `recipes/${mm[1]}.json`, 'collections.json']);
        return send(res, 200, { ok: true });
      }
    }
    if ((mm = m(/^\/api\/recipes\/([\w-]+)\/score$/)) && method === 'PATCH') {
      await requireAdmin(req);
      const { score } = await body(req);
      const recipe = await repo.setScore(mm[1], score);
      changed(['index.json', `recipes/${recipe.id}.json`]);
      return send(res, 200, { recipe });
    }
    if (pathname === '/api/collections' && method === 'PUT') {
      await requireAdmin(req);
      const collections = await repo.saveCollections(await body(req));
      changed(['collections.json']);
      return send(res, 200, { collections });
    }
    if (pathname === '/api/texts' && method === 'PUT') {
      await requireAdmin(req);
      const texts = await repo.saveTexts(await body(req));
      changed(['texts.json']);
      return send(res, 200, { texts });
    }
    if (pathname === '/api/admin/reindex' && method === 'POST') {
      await requireAdmin(req);
      const index = await repo.reindex();
      changed(['index.json']);
      return send(res, 200, { index });
    }
    if (pathname === '/api/admin/tags' && method === 'GET') {
      await requireAdmin(req);
      return send(res, 200, { tags: await repo.listTags() }, { 'cache-control': 'no-store' });
    }
    if (pathname === '/api/admin/tags' && method === 'POST') {
      await requireAdmin(req);
      const { lang, from, to } = await body(req);
      if (!['he', 'en'].includes(lang) || !from) throw new HttpError(400, 'lang and from are required');
      const ids = await repo.retag(lang, String(from), to);
      changed(['index.json', ...ids.map((id) => `recipes/${id}.json`)]);
      return send(res, 200, { changed: ids });
    }
    if (pathname === '/api/admin/crawl' && method === 'POST') {
      await requireAdmin(req);
      const { url: start } = await body(req);
      if (!/^https?:\/\//.test(String(start || ''))) throw new HttpError(400, 'A site URL is required');
      return send(res, 200, { pages: await crawlSite(String(start)) });
    }
    if (pathname === '/api/admin/media' && method === 'POST') {
      await requireAdmin(req);
      const { recipe, slot, mode, n, source, provider } = await body(req);
      if (!recipe?.id) throw new HttpError(400, 'recipe is required');
      return send(res, 200, await getMedia(cfg, repo, storage, { recipe, slot, mode, n: Math.max(0, Number(n) || 0), source, provider: provider ? String(provider) : undefined }));
    }
    if (pathname === '/api/ai/status' && method === 'GET') {
      await requireAdmin(req);
      return send(res, 200, ai.status());
    }
    if ((mm = m(/^\/api\/ai\/(\w+)$/)) && method === 'POST') {
      const task = mm[1];
      if (!AI_TASKS.includes(task)) throw new HttpError(404, 'Unknown AI task');
      await requireAdmin(req); // every model call, free or premium, is for listed admins only
      const payload = await body(req);
      if (task === 'cover' && cfg.image.provider === 'cloudflare') {
        const { buffer, ext } = await cloudflareImage(cfg, payload.recipe);
        const key = await repo.putImage(buffer, ext, payload.recipe?.id || 'cover');
        return send(res, 200, { image: key, url: `${cfg.dataBase}/${key}` });
      }
      const out = await runAiTask(task, payload, await aiContext());
      if (task === 'cover') {
        const key = await repo.putImage(Buffer.from(out.svg), 'svg', payload.recipe?.id || 'cover');
        return send(res, 200, { image: key, url: `${cfg.dataBase}/${key}` });
      }
      return send(res, 200, out);
    }
    throw new HttpError(404, 'Not found');
  }

  async function data(req, res, url) {
    const key = safeKey(decodeURIComponent(url.pathname.slice('/data/'.length)));
    if (key === 'admins.json') throw new HttpError(404, 'Not found');
    const obj = await storage.get(key);
    if (!obj) throw new HttpError(404, 'Not found');
    const cache = key.startsWith('images/') ? 'public, max-age=31536000, immutable'
      : ['index.json', 'collections.json', 'texts.json'].includes(key) ? 'public, max-age=30, stale-while-revalidate=600'
      : 'public, max-age=120, stale-while-revalidate=86400';
    if (obj.etag && req.headers['if-none-match'] === obj.etag) return send(res, 304, '', { etag: obj.etag, 'cache-control': cache });
    const headers = { 'content-type': obj.contentType, 'cache-control': cache, ...(obj.etag ? { etag: obj.etag } : {}) };
    if (key.endsWith('.svg')) headers['content-security-policy'] = "default-src 'none'; style-src 'unsafe-inline'"; // svgs opened directly can't run anything
    return send(res, 200, obj.body, headers);
  }

  function configJs() {
    const pub = {
      mode: 'live', apiBase: '/api', dataBase: cfg.dataBase, authMode: cfg.authMode, accessReady: !!(cfg.access.teamDomain && cfg.access.aud.length),
      googleClientId: cfg.authMode === 'google' ? cfg.googleClientId : '',
      devLogin: cfg.devLogin, version: cfg.version, siteName: cfg.siteName,
    };
    return `window.COOKBOOK_CONFIG=${JSON.stringify(pub).replace(/</g, '\\u003c')};`;
  }

  async function staticFile(req, res, url) {
    let rel = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
    if (rel.includes('..')) throw new HttpError(400, 'Bad path');
    if (rel === 'config.js') return send(res, 200, configJs(), { 'content-type': STATIC_TYPES['.js'], 'cache-control': 'no-cache' });
    let file = join(cfg.webDir, rel || 'index.html');
    let st = await stat(file).catch(() => null);
    if (st?.isDirectory()) { file = join(file, 'index.html'); st = await stat(file).catch(() => null); }
    if (!st) { if (extname(rel)) throw new HttpError(404, 'Not found'); file = join(cfg.webDir, 'index.html'); }
    const ext = extname(file);
    const cache = rel.startsWith('assets/') ? 'public, max-age=31536000, immutable'
      : ext === '.html' || rel === 'sw.js' || ext === '.webmanifest' ? 'no-cache' : 'public, max-age=300';
    const headers = { 'content-type': STATIC_TYPES[ext] || 'application/octet-stream', 'cache-control': cache };
    if (ext === '.html') headers['content-security-policy'] = csp();
    if (rel === 'sw.js') headers['service-worker-allowed'] = '/';
    return send(res, 200, await readFile(file), headers);
  }

  async function handle(req, res) {
    const url = new URL(req.url, 'http://local');
    try {
      if (url.pathname === '/healthz') return send(res, 200, { ok: true, storage: storage.kind, ai: ai.hasAny() });
      if (url.pathname.startsWith('/api/')) return await api(req, res, url);
      if (url.pathname.startsWith('/data/') && (req.method === 'GET' || req.method === 'HEAD')) return await data(req, res, url);
      if (cfg.serveStatic && (req.method === 'GET' || req.method === 'HEAD')) return await staticFile(req, res, url);
      throw new HttpError(404, 'Not found');
    } catch (e) {
      const status = e.status || 500;
      if (status >= 500) console.error(`[${req.method} ${url.pathname}]`, e);
      if (!res.headersSent) send(res, status, { error: status >= 500 && cfg.production ? 'Server error' : e.message, details: e.details });
    }
  }

  return { handle, repo, storage, ai };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const app = await createApp();
  createServer(app.handle).listen(config.port, config.host, () => {
    console.log(`cookbook on :${config.port} · auth=${config.authMode}${config.authMode === 'access' && !config.access.teamDomain ? ' (not configured)' : ''} · storage=${config.storage} · ai=${app.ai.hasAny() ? 'on (admins only)' : 'rules-only'} · admins=${config.admins.length}${config.devLogin ? ' · DEV_LOGIN on' : ''}`);
  });
}
