#!/usr/bin/env node
// Single-file live demo (for sharing/review): app + data + CSS inlined into dist-demo/index.html.
// No service worker or manifest (sandboxed hosts block them); everything else is the real app.
import { build } from 'esbuild';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = join(ROOT, 'data');
const OUT = join(ROOT, 'dist-demo');

const readJson = async (p) => JSON.parse(await readFile(p, 'utf8'));
const recipeFiles = (await readdir(join(DATA, 'recipes'))).filter((f) => f.endsWith('.json')).sort();
const seed = {
  version: `demo-${new Date().toISOString().slice(0, 10)}`,
  taxonomy: await readJson(join(DATA, 'taxonomy.json')),
  collections: await readJson(join(DATA, 'collections.json')),
  recipes: await Promise.all(recipeFiles.map((f) => readJson(join(DATA, 'recipes', f)))),
};

const seedPlugin = {
  name: 'seed',
  setup(b) {
    b.onResolve({ filter: /^virtual:seed$/ }, () => ({ path: 'seed', namespace: 'seed' }));
    b.onLoad({ filter: /.*/, namespace: 'seed' }, () => ({ contents: JSON.stringify(seed), loader: 'json' }));
  },
};

const [jsOut, cssOut] = await Promise.all([
  build({ entryPoints: [join(ROOT, 'web/js/demo-boot.js')], bundle: true, minify: true, format: 'esm', target: ['es2020', 'safari15'], write: false, plugins: [seedPlugin], logLevel: 'warning' }),
  build({ entryPoints: [join(ROOT, 'web/app.css')], bundle: true, minify: true, write: false, logLevel: 'warning' }),
]);
const safe = (s) => s.replace(/<\/(script|style)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
const js = safe(jsOut.outputFiles[0].text);
const css = cssOut.outputFiles[0].text.replace(/<\/style/gi, '<\\/style');
const icon = `data:image/svg+xml,${encodeURIComponent(await readFile(join(ROOT, 'web/icons/icon.svg'), 'utf8'))}`;

const html = `<!DOCTYPE html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>ספר המתכונים · דמו</title>
<meta name="theme-color" content="#faf5ec">
<link rel="icon" href="${icon}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Assistant:wght@400;600;700&family=Karantina:wght@400;700&display=swap">
<style>${css}</style>
</head>
<body>
<div id="banner" class="banner" hidden></div>
<header class="topbar"><a href="#" class="brand" id="brand"></a><nav id="nav" class="nav"></nav></header>
<main id="view"></main>
<div id="timers" class="timers" hidden aria-live="polite"></div>
<div id="toast" class="toast" role="status" popover="manual"></div>
<script type="module">${js}</script>
</body>
</html>
`;
await mkdir(OUT, { recursive: true });
await writeFile(join(OUT, 'index.html'), html);
console.log(`dist-demo/index.html · ${(html.length / 1024).toFixed(0)} KB · ${seed.recipes.length} recipes`);
