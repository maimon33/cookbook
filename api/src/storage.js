// Storage drivers with one interface: get / put / del / list. Keys are relative ("recipes/x.json").
import { readFile, writeFile, mkdir, rm, readdir, stat, rename } from 'node:fs/promises';
import { join, dirname, extname, normalize, sep } from 'node:path';

export const CONTENT_TYPES = {
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.txt': 'text/plain; charset=utf-8',
};
export const typeOf = (key) => CONTENT_TYPES[extname(key).toLowerCase()] || 'application/octet-stream';

export function safeKey(key) {
  const k = normalize(String(key)).replace(/^([/\\])+/, '');
  if (!k || k.startsWith('..') || k.includes(`..${sep}`) || k.includes('\0')) throw Object.assign(new Error('Bad key'), { status: 400 });
  return k.split(sep).join('/');
}

export function fsStorage(root) {
  const p = (key) => join(root, safeKey(key));
  return {
    kind: 'fs',
    async get(key) {
      try {
        const file = p(key);
        const [body, st] = await Promise.all([readFile(file), stat(file)]);
        return { body, contentType: typeOf(key), etag: `"${st.size.toString(16)}-${st.mtimeMs.toString(16)}"` };
      } catch (e) { if (e.code === 'ENOENT' || e.code === 'EISDIR') return null; throw e; }
    },
    async put(key, body, contentType) {
      const file = p(key);
      await mkdir(dirname(file), { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      await writeFile(tmp, body);
      await rename(tmp, file); // atomic replace
    },
    async del(key) { await rm(p(key), { force: true }); },
    async list(prefix) {
      try { return (await readdir(p(prefix))).map((f) => `${safeKey(prefix).replace(/\/$/, '')}/${f}`); } catch { return []; }
    },
  };
}

export async function s3Storage({ bucket, prefix, region, endpoint, forcePathStyle }) {
  const { S3Client, GetObjectCommand, PutObjectCommand, DeleteObjectCommand, ListObjectsV2Command } = await import('@aws-sdk/client-s3');
  const client = new S3Client({ region, endpoint, forcePathStyle });
  const k = (key) => `${prefix}${safeKey(key)}`;
  const cacheControl = (key) => (key.startsWith('images/') ? 'public, max-age=31536000, immutable'
    : key === 'index.json' || key === 'collections.json' ? 'public, max-age=60, stale-while-revalidate=600'
    : 'public, max-age=300, stale-while-revalidate=86400');
  return {
    kind: 's3',
    async get(key) {
      try {
        const out = await client.send(new GetObjectCommand({ Bucket: bucket, Key: k(key) }));
        return { body: Buffer.from(await out.Body.transformToByteArray()), contentType: out.ContentType || typeOf(key), etag: out.ETag };
      } catch (e) { if (e.name === 'NoSuchKey' || e.$metadata?.httpStatusCode === 404) return null; throw e; }
    },
    async put(key, body, contentType) {
      await client.send(new PutObjectCommand({ Bucket: bucket, Key: k(key), Body: body, ContentType: contentType || typeOf(key), CacheControl: cacheControl(key) }));
    },
    async del(key) { await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: k(key) })); },
    async list(pfx) {
      const keys = [];
      let token;
      do {
        const out = await client.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: k(pfx.endsWith('/') ? pfx : `${pfx}/`), ContinuationToken: token }));
        for (const o of out.Contents || []) keys.push(o.Key.slice(prefix.length));
        token = out.IsTruncated ? out.NextContinuationToken : undefined;
      } while (token);
      return keys;
    },
  };
}

// Single container, single writer: JSON reads are served from memory and refreshed on our own writes.
// Edits made directly in the bucket show up only after a restart.
export function jsonCache(storage) {
  const mem = new Map();
  const isJson = (key) => key.endsWith('.json');
  return {
    ...storage,
    async get(key) {
      if (!isJson(key)) return storage.get(key);
      if (!mem.has(key)) mem.set(key, await storage.get(key));
      return mem.get(key);
    },
    async put(key, body, contentType) {
      await storage.put(key, body, contentType);
      mem.delete(key);
    },
    async del(key) {
      await storage.del(key);
      mem.delete(key);
    },
  };
}

export async function createStorage(config) {
  if (config.storage === 's3') {
    if (!config.s3.bucket) throw new Error('S3_BUCKET is required when STORAGE=s3');
    return jsonCache(await s3Storage(config.s3));
  }
  return fsStorage(config.dataDir);
}
