// Event log: lines are appended to a local file and pushed to storage as daily logs/YYYY-MM-DD.jsonl
// (read + concat + put, since S3 has no append), then the local file is truncated. Reads push first,
// so storage is always the full picture. One queue serializes appends and pushes: nothing is lost mid-push.
import { appendFile, readFile, writeFile } from 'node:fs/promises';

export const logKey = (day) => `logs/${day}.jsonl`;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function createLog(storage, file) {
  let queue = Promise.resolve();
  const enqueue = (fn) => (queue = queue.then(fn, fn));

  function log(type, data = {}) {
    const line = `${JSON.stringify({ ts: new Date().toISOString(), type, ...data })}\n`;
    enqueue(() => appendFile(file, line)).catch((e) => console.warn(`[log] ${e.message}`));
  }

  const push = () => enqueue(async () => {
    const text = await readFile(file, 'utf8').catch(() => '');
    if (!text) return;
    const byDay = new Map();
    for (const line of text.split('\n').filter(Boolean)) {
      let day;
      try { day = JSON.parse(line).ts.slice(0, 10); } catch { continue; } // torn line (crash mid-append)
      byDay.set(day, (byDay.get(day) || '') + `${line}\n`);
    }
    for (const [day, lines] of byDay) {
      const old = await storage.get(logKey(day));
      await storage.put(logKey(day), Buffer.concat([old?.body || Buffer.alloc(0), Buffer.from(lines)]), 'application/x-ndjson');
    }
    await writeFile(file, '');
  });

  /** Events of the given days (YYYY-MM-DD), oldest first. */
  async function read(days) {
    await push();
    const out = [];
    for (const day of days.filter((d) => DAY.test(d))) {
      const obj = await storage.get(logKey(day));
      for (const line of obj?.body.toString('utf8').split('\n') || []) {
        try { if (line) out.push(JSON.parse(line)); } catch { /* torn line */ }
      }
    }
    return out;
  }

  return { log, push, read };
}
