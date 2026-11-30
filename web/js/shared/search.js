// Client-side search engine: inverted index over data/index.json, Hebrew-aware,
// prefix matching (search-as-you-type), facet filters and counts. No server needed.
import { tokenize, variants } from './text.js';

const FIELD_W = { title: 6, main: 3, label: 2.5, tag: 2, ing: 1.5, summary: 0.6 };

export class SearchIndex {
  constructor(entries, taxonomy) {
    this.docs = entries;
    this.tax = taxonomy;
    this.post = new Map(); // term -> Map(docIdx -> weight)
    entries.forEach((d, i) => this.#indexDoc(d, i));
    this.terms = [...this.post.keys()].sort();
  }

  #add(text, i, fw) {
    for (const tok of tokenize(text)) {
      for (const { term, w } of variants(tok)) {
        let m = this.post.get(term);
        if (!m) this.post.set(term, (m = new Map()));
        m.set(i, Math.max(m.get(i) || 0, fw * w));
      }
    }
  }

  #indexDoc(d, i) {
    const both = (o) => [o?.he, o?.en].filter(Boolean).join(' ');
    this.#add(both(d.t), i, FIELD_W.title);
    this.#add(both(d.s), i, FIELD_W.summary);
    for (const l of ['he', 'en']) for (const k of d.k?.[l] || []) this.#add(k, i, FIELD_W.ing);
    const label = (dim, key) => this.tax?.[dim]?.items?.[key];
    const lab = (dim, key, w) => { const it = label(dim, key); if (it) this.#add([it.he, it.en, ...(it.syn || [])].join(' '), i, w); };
    lab('cuisine', d.c, FIELD_W.label);
    lab('course', d.co, FIELD_W.label);
    for (const m of d.m || []) lab('main', m, FIELD_W.main);
    for (const x of d.d || []) lab('diet', x, FIELD_W.tag);
  }

  /** Terms starting with prefix, via binary search on the sorted term list. */
  #prefixTerms(p, limit = 200) {
    let lo = 0, hi = this.terms.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (this.terms[mid] < p) lo = mid + 1; else hi = mid; }
    const out = [];
    for (let j = lo; j < this.terms.length && out.length < limit && this.terms[j].startsWith(p); j++) out.push(this.terms[j]);
    return out;
  }

  /** Score docs for one query token. Exact term = 1, prefix = 0.55 (shorter gap scores higher). */
  #scoreToken(tok) {
    const scores = new Map();
    for (const { term, w } of variants(tok)) {
      const minLen = term.length <= 1 ? 99 : 2;
      for (const t of term.length >= minLen ? this.#prefixTerms(term) : [term]) {
        const quality = t === term ? 1 : 0.55 * (term.length / t.length + 0.4);
        const post = this.post.get(t);
        if (!post) continue;
        for (const [doc, fw] of post) {
          const s = fw * w * quality;
          if (s > (scores.get(doc) || 0)) scores.set(doc, s);
        }
      }
    }
    return scores;
  }

  /**
   * query: free text; filters: { cuisine[], course[], main[], diet[], effortMax, maxTime, exclude[], excludeText[] }
   * sort: 'relevance' | 'score' | 'time' | 'new'
   */
  search(query = '', filters = {}, sort = 'relevance') {
    const toks = tokenize(query);
    let scored;
    if (toks.length) {
      const per = toks.map((t) => this.#scoreToken(t));
      const and = new Map();
      for (const [doc, s] of per[0]) if (per.every((m) => m.has(doc))) and.set(doc, per.reduce((a, m) => a + m.get(doc), 0));
      if (and.size) scored = and;
      else { // fall back to OR so a typo in one word doesn't zero everything
        scored = new Map();
        for (const m of per) for (const [doc, s] of m) scored.set(doc, (scored.get(doc) || 0) + s * 0.5);
      }
    } else {
      scored = new Map(this.docs.map((_, i) => [i, 1]));
    }

    const ex = buildExclusion(this, filters);
    const rows = [];
    for (const [i, s] of scored) {
      const d = this.docs[i];
      if (!matchFilters(d, filters) || ex.has(i)) continue;
      rows.push({ doc: d, rel: s * (1 + (d.sc || 0) / 10) });
    }
    const cmp = {
      relevance: (a, b) => b.rel - a.rel || (b.doc.sc || 0) - (a.doc.sc || 0),
      score: (a, b) => (b.doc.sc || 0) - (a.doc.sc || 0) || b.rel - a.rel,
      time: (a, b) => (a.doc.tm ?? 1e9) - (b.doc.tm ?? 1e9),
      new: (a, b) => (b.doc.u || '').localeCompare(a.doc.u || ''),
    }[toks.length || sort !== 'relevance' ? sort : 'score'];
    rows.sort(cmp);
    return rows.map((r) => r.doc);
  }

  /** Facet counts for the current result set (before facet filtering of that same dimension). */
  facets(query, filters) {
    const out = {};
    for (const dim of ['cuisine', 'course', 'main', 'diet']) {
      const f = { ...filters, [dim]: [] };
      const counts = {};
      for (const d of this.search(query, f)) {
        const vals = dim === 'cuisine' ? [d.c] : dim === 'course' ? [d.co] : dim === 'main' ? d.m : d.d;
        for (const v of vals || []) if (v) counts[v] = (counts[v] || 0) + 1;
      }
      out[dim] = counts;
    }
    return out;
  }
}

function matchFilters(d, f) {
  if (f.cuisine?.length && !f.cuisine.includes(d.c)) return false;
  if (f.course?.length && !f.course.includes(d.co)) return false;
  if (f.main?.length && !f.main.every((m) => d.m?.includes(m))) return false;
  if (f.diet?.length && !f.diet.every((x) => d.d?.includes(x))) return false;
  if (f.effortMax && (d.e || 2) > f.effortMax) return false;
  if (f.maxTime && (d.tm == null || d.tm > f.maxTime)) return false;
  if (f.exclude?.length && f.exclude.some((m) => d.m?.includes(m))) return false;
  return true;
}

function buildExclusion(idx, f) {
  const out = new Set();
  // excluding a main ingredient also excludes recipes that merely list it ("no cheese" drops pasta with parmesan)
  const words = [...(f.excludeText || [])];
  for (const k of f.exclude || []) { const it = idx.tax?.main?.items?.[k]; if (it) words.push(it.he, it.en, ...(it.syn || [])); }
  for (const word of words) {
    for (const tok of tokenize(word)) {
      for (const { term } of variants(tok)) {
        const post = idx.post.get(term);
        if (post) for (const [doc, w] of post) if (w >= 1) out.add(doc); // only strong (ingredient/title) hits
      }
    }
  }
  return out;
}

export const EMPTY_FILTERS = () => ({ cuisine: [], course: [], main: [], diet: [], effortMax: null, maxTime: null, exclude: [], excludeText: [] });
