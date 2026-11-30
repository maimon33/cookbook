// Fetch a recipe page safely and pull out what we can without AI (schema.org Recipe JSON-LD),
// plus readable text for the model to fill the gaps.
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { parseIngredientLine } from '../../web/js/shared/units.js';
import { isHebrew } from '../../web/js/shared/text.js';

const MAX_BYTES = 3 * 1024 * 1024;
const UA = 'CookbookImporter/1.0 (+recipe import; respects robots)';

function privateIp(ip) {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    if (v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80')) return true;
    const mapped = v.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    return mapped ? privateIp(mapped[1]) : false;
  }
  const [a, b] = ip.split('.').map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

async function assertPublic(url) {
  const u = new URL(url);
  if (!['http:', 'https:'].includes(u.protocol)) throw Object.assign(new Error('Only http(s) links'), { status: 400 });
  if (u.port && !['80', '443'].includes(u.port)) throw Object.assign(new Error('Unsupported port'), { status: 400 });
  const addrs = isIP(u.hostname) ? [{ address: u.hostname }] : await lookup(u.hostname, { all: true });
  if (!addrs.length || addrs.some((a) => privateIp(a.address))) throw Object.assign(new Error('That address is not allowed'), { status: 400 });
  return u;
}

/** GET with SSRF checks on every redirect hop, size and time limits. */
export async function safeFetch(url, { accept = 'text/html,application/xhtml+xml', maxBytes = MAX_BYTES } = {}) {
  let current = url;
  for (let hop = 0; hop < 4; hop++) {
    await assertPublic(current);
    const res = await fetch(current, { redirect: 'manual', signal: AbortSignal.timeout(15_000), headers: { 'user-agent': UA, accept, 'accept-language': 'he,en;q=0.8' } });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) { current = new URL(res.headers.get('location'), current).href; continue; }
    if (!res.ok) throw Object.assign(new Error(`Source answered ${res.status}`), { status: 502 });
    const reader = res.body.getReader();
    const chunks = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > maxBytes) { reader.cancel(); throw Object.assign(new Error('Source is too large'), { status: 413 }); }
      chunks.push(value);
    }
    return { buffer: Buffer.concat(chunks), contentType: res.headers.get('content-type') || '', url: current };
  }
  throw Object.assign(new Error('Too many redirects'), { status: 502 });
}

const decode = (s) => String(s || '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
const strip = (s) => decode(String(s || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

export function findRecipeLd(html) {
  const blocks = [...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  const isRecipe = (n) => n && (n['@type'] === 'Recipe' || (Array.isArray(n['@type']) && n['@type'].includes('Recipe')));
  const walk = (n) => {
    if (!n || typeof n !== 'object') return null;
    if (Array.isArray(n)) { for (const x of n) { const r = walk(x); if (r) return r; } return null; }
    if (isRecipe(n)) return n;
    return walk(n['@graph']) || walk(n.mainEntity) || null;
  };
  for (const b of blocks) {
    try { const r = walk(JSON.parse(b.trim())); if (r) return r; } catch { /* broken JSON-LD is common */ }
  }
  return null;
}

const isoMinutes = (d) => {
  const m = String(d || '').match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/i);
  if (!m || !m[0] || m[0] === 'P') return null;
  return (+m[1] || 0) * 1440 + (+m[2] || 0) * 60 + (+m[3] || 0) || null;
};

function steps(ins) {
  const out = [];
  const visit = (x) => {
    if (!x) return;
    if (typeof x === 'string') { strip(x).split(/\n+/).map((s) => s.trim()).filter(Boolean).forEach((s) => out.push(s)); return; }
    if (Array.isArray(x)) return x.forEach(visit);
    if (x['@type'] === 'HowToSection') return visit(x.itemListElement);
    if (x.text || x.name) out.push(strip(x.text || x.name));
  };
  visit(ins);
  return out;
}

/** schema.org Recipe -> partial recipe in our shape (single language). */
export function ldToPartial(ld) {
  const lang = isHebrew(`${ld.name || ''} ${(ld.recipeIngredient || []).join(' ')}`) ? 'he' : 'en';
  const L = (s) => (s ? { [lang]: strip(s) } : undefined);
  const img = Array.isArray(ld.image) ? ld.image[0] : ld.image;
  const imgUrl = typeof img === 'string' ? img : img?.url;
  const yieldN = parseInt(Array.isArray(ld.recipeYield) ? ld.recipeYield[0] : ld.recipeYield, 10);
  return {
    lang,
    title: L(ld.name),
    summary: L(ld.description),
    time: { prep: isoMinutes(ld.prepTime), cook: isoMinutes(ld.cookTime), total: isoMinutes(ld.totalTime) },
    servings: Number.isFinite(yieldN) ? yieldN : undefined,
    ingredients: [{ items: (ld.recipeIngredient || []).map((line) => { const p = parseIngredientLine(strip(line)); return { q: p.q, q2: p.q2, u: p.u, n: { [lang]: p.n } }; }) }],
    steps: steps(ld.recipeInstructions).map((s) => ({ text: { [lang]: s } })),
    image: /^https:\/\//.test(imgUrl || '') ? imgUrl : undefined,
    hints: { cuisine: ld.recipeCuisine, category: ld.recipeCategory, keywords: ld.keywords },
  };
}

export function readableText(html) {
  const body = html
    .replace(/<(script|style|noscript|svg|nav|footer|header|aside|form|iframe)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(br|\/p|\/li|\/h\d|\/div|\/tr)[^>]*>/gi, '\n');
  return decode(body.replace(/<[^>]+>/g, ' ')).replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim().slice(0, 24_000);
}

export async function fetchSource(url) {
  const { buffer, contentType } = await safeFetch(url);
  if (!/html|text/.test(contentType)) throw Object.assign(new Error('That link is not a web page'), { status: 415 });
  const html = buffer.toString('utf8');
  const ld = findRecipeLd(html);
  const partial = ld ? ldToPartial(ld) : null;
  // with structured data the model only needs a short context; without it, the page text
  const text = partial ? readableText(html).slice(0, 6000) : readableText(html);
  return { text, partial };
}

const RECIPE_WORDS = /מצרכים|רכיבים|אופן ההכנה|ingredients|instructions|directions|method/i;

/** Walk same-site links breadth-first and list pages that look like recipes (structured = has schema.org Recipe). */
export async function crawlSite(start, { max = 50, fetchPage = safeFetch } = {}) {
  const origin = new URL(start).origin;
  const seen = new Set([start.split('#')[0]]);
  const queue = [...seen];
  const pages = [];
  for (let n = 0; queue.length && n < max; n++) {
    const url = queue.shift();
    let html;
    try {
      const res = await fetchPage(url);
      if (!/html/.test(res.contentType)) continue;
      html = res.buffer.toString('utf8');
    } catch (e) { if (n === 0) throw e; continue; }
    const ld = findRecipeLd(html);
    const title = strip(ld?.name || html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || url);
    if (ld || RECIPE_WORDS.test(readableText(html))) pages.push({ url, title, structured: !!ld });
    for (const [, href] of html.matchAll(/<a\s[^>]*href=["']([^"'#]+)/gi)) {
      let next;
      try { next = new URL(decode(href), url); } catch { continue; }
      if (next.origin !== origin || /\.(jpe?g|png|gif|webp|svg|pdf|zip|mp4|css|js|xml)$/i.test(next.pathname)) continue;
      next.hash = '';
      if (!seen.has(next.href)) { seen.add(next.href); queue.push(next.href); }
    }
  }
  return pages;
}
