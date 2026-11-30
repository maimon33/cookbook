#!/usr/bin/env node
// Rebuild data/index.json from data/recipes/*.json (local folder). The API does the same against S3.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildIndex } from '../web/js/shared/recipe.js';

export async function buildLocalIndex(dataDir) {
  const dir = join(dataDir, 'recipes');
  const files = (await readdir(dir)).filter((f) => f.endsWith('.json'));
  const recipes = await Promise.all(files.map(async (f) => JSON.parse(await readFile(join(dir, f), 'utf8'))));
  const index = buildIndex(recipes);
  await writeFile(join(dataDir, 'index.json'), JSON.stringify(index));
  return index;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dataDir = process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
  const idx = await buildLocalIndex(dataDir);
  console.log(`index: ${idx.recipes.length} recipes -> ${join(dataDir, 'index.json')}`);
}
