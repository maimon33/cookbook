// Live backend adapter. Reads go straight to static JSON (S3 behind Cloudflare);
// only writes and AI calls touch the API. The demo swaps this for demo-api.js.

export class HttpApi {
  constructor(cfg) {
    this.cfg = cfg;
    this.api = cfg.apiBase || '/api';
    this.data = cfg.dataBase || '/data';
  }

  async #json(url, opts = {}) {
    const res = await fetch(url, {
      credentials: 'same-origin',
      redirect: 'manual', // Cloudflare Access answers an expired session with a redirect to its login page
      ...opts,
      quiet: undefined,
      headers: { ...(opts.body ? { 'content-type': 'application/json' } : {}), 'x-cookbook': '1', ...opts.headers },
      body: opts.body && typeof opts.body !== 'string' ? JSON.stringify(opts.body) : opts.body,
    });
    if (res.type === 'opaqueredirect' || res.status === 401) {
      const err = new Error('auth');
      err.status = 401;
      if (!opts.quiet) this.onAuthLost?.(err);
      throw err;
    }
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { /* non-JSON */ }
    if (!res.ok) {
      const err = new Error(data?.error || `${res.status} ${res.statusText}`);
      err.status = res.status;
      err.details = data?.details;
      throw err;
    }
    return data;
  }

  async boot() {
    const [index, taxonomy, collections, texts, me] = await Promise.all([
      this.#json(`${this.data}/index.json`, { cache: 'no-cache' }),
      this.#json(`${this.data}/taxonomy.json`),
      this.#json(`${this.data}/collections.json`).catch(() => []),
      this.#json(`${this.data}/texts.json`, { cache: 'no-cache' }).catch(() => ({})),
      this.#maybeMe(),
    ]);
    return { index, taxonomy, collections, texts, me };
  }

  /** Anonymous visitors never touch the API: only ask who we are if this browser signed in before (or just now). */
  #maybeMe() {
    let known = this.cfg.authMode !== 'access';
    try { known ||= localStorage.getItem('cb.signedIn') === '1' || sessionStorage.getItem('cb.signingIn') === '1'; sessionStorage.removeItem('cb.signingIn'); } catch { known = true; }
    return known ? this.#json(`${this.api}/me`, { quiet: true }).catch(() => ({ role: 'guest' })) : Promise.resolve({ role: 'guest' });
  }

  getRecipe(id) { return this.#json(`${this.data}/recipes/${encodeURIComponent(id)}.json`, { signal: AbortSignal.timeout(15000) }); }
  me() { return this.#json(`${this.api}/me`); }
  /** Cloudflare Access: a full-page visit to the protected /api/login runs the email PIN, then returns to `next`. */
  loginUrl(next = '#me') { return `${this.api}/login?next=${encodeURIComponent(next)}`; }
  logoutUrl() { return this.cfg.authMode === 'access' ? '/cdn-cgi/access/logout' : null; }
  signInGoogle(credential) { return this.#json(`${this.api}/auth/google`, { method: 'POST', body: { credential } }); }
  signInDev(email) { return this.#json(`${this.api}/auth/dev`, { method: 'POST', body: { email } }); }
  signOut() { return this.#json(`${this.api}/auth/logout`, { method: 'POST', body: {} }); }
  saveRecipe(recipe) { return this.#json(`${this.api}/recipes/${encodeURIComponent(recipe.id || 'new')}`, { method: 'PUT', body: recipe }); }
  deleteRecipe(id) { return this.#json(`${this.api}/recipes/${encodeURIComponent(id)}`, { method: 'DELETE' }); }
  setScore(id, score) { return this.#json(`${this.api}/recipes/${encodeURIComponent(id)}/score`, { method: 'PATCH', body: { score } }); }
  saveTexts(texts) { return this.#json(`${this.api}/texts`, { method: 'PUT', body: texts }); }
  saveCollections(list) { return this.#json(`${this.api}/collections`, { method: 'PUT', body: list }); }
  reindex() { return this.#json(`${this.api}/admin/reindex`, { method: 'POST', body: {} }); }
  tags() { return this.#json(`${this.api}/admin/tags`); }
  retag(lang, from, to) { return this.#json(`${this.api}/admin/tags`, { method: 'POST', body: { lang, from, to } }); }
  crawl(url) { return this.#json(`${this.api}/admin/crawl`, { method: 'POST', body: { url } }); }
  /** slot: image | bg | step; mode: ai | search; n: 0-based candidate index ("next" = n + 1) */
  media(payload) { return this.#json(`${this.api}/admin/media`, { method: 'POST', body: payload }); }
  aiStatus() { return this.#json(`${this.api}/ai/status`); }
  stats() { return this.#json(`${this.api}/admin/stats`); }
  logs(days) { return this.#json(`${this.api}/admin/logs?days=${days}`); }
  /** task: search | import | enrich | translate | steps | cover | collections */
  ai(task, payload) { return this.#json(`${this.api}/ai/${task}`, { method: 'POST', body: payload }); }
}
