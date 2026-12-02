import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLog, logKey } from '../api/src/logs.js';

test('events go to a local file, are appended to the daily storage file on read, then truncated', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cookbook-log-'));
  const file = join(dir, 'events.jsonl');
  const store = new Map();
  const storage = { get: async (k) => (store.has(k) ? { body: store.get(k) } : null), put: async (k, b) => { store.set(k, b); } };
  const log = createLog(storage, file);
  const day = new Date().toISOString().slice(0, 10);
  log.log('edit', { id: 'a' });
  log.log('view', { id: 'b' });
  assert.deepEqual((await log.read([day])).map((e) => e.id), ['a', 'b']);
  assert.equal(readFileSync(file, 'utf8'), '');
  log.log('view', { id: 'c' });
  assert.deepEqual((await log.read([day, '../x'])).map((e) => e.id), ['a', 'b', 'c']);
  assert.equal(store.get(logKey(day)).toString().split('\n').filter(Boolean).length, 3);
  rmSync(dir, { recursive: true, force: true });
});
