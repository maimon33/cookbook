// Minimal LCS diff for reviewing AI edits: line-level for lists (steps, ingredients), word-level for single strings.
import { formatItem, pick } from './units.js';

/** Returns [{t: '=' | '-' | '+', v}] turning a into b. */
export function diffSeq(a, b) {
  const n = a.length, m = b.length;
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { out.push({ t: '=', v: a[i] }); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) out.push({ t: '-', v: a[i++] });
    else out.push({ t: '+', v: b[j++] });
  }
  while (i < n) out.push({ t: '-', v: a[i++] });
  while (j < m) out.push({ t: '+', v: b[j++] });
  return out;
}

export const diffWords = (a = '', b = '') => diffSeq(String(a).split(/(\s+)/), String(b).split(/(\s+)/));

const ingLines = (r, lang) => (r.ingredients || []).flatMap((s) => [
  ...(s.title ? [`— ${pick(s.title, lang)}`] : []),
  ...s.items.map((it) => { const f = formatItem(it, lang); return [f.qty, f.unit, f.name].filter(Boolean).join(' '); }),
]);
const stepLines = (r, lang) => (r.steps || []).map((s) => `${s.text?.[lang] || ''}${s.timer ? ` ⏱ ${Math.round(s.timer / 60) || 1}'` : ''}`);
const detailLines = (r) => [
  `time: ${r.time?.prep ?? '-'} / ${r.time?.cook ?? '-'} / ${r.time?.total ?? '-'}`, `servings: ${r.servings ?? '-'}`, `effort: ${r.effort ?? '-'}`,
  `cuisine: ${r.cuisine || '-'}`, `course: ${r.course || '-'}`, `diet: ${(r.diet || []).join(', ') || '-'}`, `main: ${(r.main || []).join(', ') || '-'}`,
  `tags he: ${(r.tags?.he || []).join(', ') || '-'}`, `tags en: ${(r.tags?.en || []).join(', ') || '-'}`,
];

/** Changed parts only: [{key, lang?, kind: 'words' | 'lines', ops}] */
export function recipeDiff(a, b, langs = ['he', 'en']) {
  const out = [];
  const add = (key, lang, kind, ops) => { if (ops.some((o) => o.t !== '=')) out.push({ key, lang, kind, ops }); };
  for (const lang of langs) {
    add('title', lang, 'words', diffWords(a.title?.[lang], b.title?.[lang]));
    add('summary', lang, 'words', diffWords(a.summary?.[lang], b.summary?.[lang]));
  }
  for (const lang of langs) add('ingredients', lang, 'lines', diffSeq(ingLines(a, lang), ingLines(b, lang)));
  for (const lang of langs) add('steps', lang, 'lines', diffSeq(stepLines(a, lang), stepLines(b, lang)));
  add('details', null, 'lines', diffSeq(detailLines(a), detailLines(b)));
  return out;
}
