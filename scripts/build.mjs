#!/usr/bin/env node
// Production build of the static client -> dist/ (upload to S3; Cloudflare in front).
//   PUBLIC_API_BASE  default /api            (route /api/* to the API container through Cloudflare)
//   DATA_BASE_URL    default /data           (S3 path or CDN URL of the data files)
//   GOOGLE_CLIENT_ID, AI_PUBLIC (off|rules|free), APP_VERSION
//   --with-data      also copy ./data into dist/data (handy for a static preview)
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, rm, writeFile, readdir } from 'node:fs/promises';
import { join, dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const WEB = join(ROOT, 'web');
const OUT = join(ROOT, 'dist');
const env = process.env;

await rm(OUT, { recursive: true, force: true });
await mkdir(join(OUT, 'assets'), { recursive: true });

const result = await build({
  entryPoints: { app: join(WEB, 'js/boot.js'), styles: join(WEB, 'app.css') },
  bundle: true, minify: true, format: 'esm', target: ['es2020', 'safari15'], sourcemap: true,
  outdir: join(OUT, 'assets'), entryNames: '[name]-[hash]', metafile: true, write: true, logLevel: 'warning',
});
const outputs = Object.keys(result.metafile.outputs).map((p) => relative(OUT, resolve(p)).split('\\').join('/'));
const js = outputs.find((p) => /assets\/app-.*\.js$/.test(p));
const css = outputs.find((p) => /assets\/styles-.*\.css$/.test(p));

let html = await readFile(join(WEB, 'index.html'), 'utf8');
html = html.replace('href="app.css"', `href="${css}"`).replace('<script type="module" src="js/boot.js"></script>', `<script type="module" src="${js}"></script>`);
await writeFile(join(OUT, 'index.html'), html);

await cp(join(WEB, 'icons'), join(OUT, 'icons'), { recursive: true });
await cp(join(WEB, 'manifest.webmanifest'), join(OUT, 'manifest.webmanifest'));

const version = env.APP_VERSION || createHash('sha256').update(outputs.join()).digest('hex').slice(0, 8);
const cfg = {
  mode: 'live',
  apiBase: env.PUBLIC_API_BASE || '/api',
  dataBase: env.DATA_BASE_URL || '/data',
  googleClientId: env.GOOGLE_CLIENT_ID || '',
  aiPublic: env.AI_PUBLIC || 'rules',
  version,
};
await writeFile(join(OUT, 'config.js'), `window.COOKBOOK_CONFIG=${JSON.stringify(cfg)};\n`);

const icons = (await readdir(join(OUT, 'icons'))).map((f) => `icons/${f}`);
const precache = ['./', 'index.html', 'config.js', 'manifest.webmanifest', js, css, ...icons];
let sw = await readFile(join(WEB, 'sw.js'), 'utf8');
sw = sw.replace(/const VERSION = '[^']*';/, `const VERSION = '${version}';`).replace(/const PRECACHE = \[[^\]]*\];/, `const PRECACHE = ${JSON.stringify(precache)};`);
await writeFile(join(OUT, 'sw.js'), sw);

if (process.argv.includes('--with-data')) await cp(join(ROOT, 'data'), join(OUT, 'data'), { recursive: true });

const size = (p) => readFile(join(OUT, p)).then((b) => `${(b.length / 1024).toFixed(1)} KB`);
console.log(`dist/ built · v${version} · ${js} ${await size(js)} · ${css} ${await size(css)}`);
