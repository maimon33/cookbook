import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jsonCache } from '../api/src/storage.js';

test('jsonCache reads JSON once and refreshes on write/delete', async () => {
  const store = new Map([['index.json', 'a']]);
  const gets = [];
  const cache = jsonCache({
    get: async (k) => { gets.push(k); return store.has(k) ? { body: store.get(k) } : null; },
    put: async (k, b) => { store.set(k, b); },
    del: async (k) => { store.delete(k); },
    list: async () => [...store.keys()],
  });
  assert.equal((await cache.get('index.json')).body, 'a');
  assert.equal((await cache.get('index.json')).body, 'a');
  assert.equal(await cache.get('recipes/x.json'), null);
  assert.equal(await cache.get('recipes/x.json'), null);
  assert.deepEqual(gets, ['index.json', 'recipes/x.json']);
  await cache.put('recipes/x.json', 'x');
  assert.equal((await cache.get('recipes/x.json')).body, 'x');
  await cache.del('index.json');
  assert.equal(await cache.get('index.json'), null);
  await cache.get('images/a.png');
  await cache.get('images/a.png');
  assert.equal(gets.filter((k) => k === 'images/a.png').length, 2);
  assert.deepEqual(await cache.list(), ['recipes/x.json']);
});
