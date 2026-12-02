// "Get media": AI-generated (Gemini, Cloudflare fallback) or stock (Unsplash) images for a recipe's cover and background.
import { cloudflareImage } from './ai.js';
import { safeFetch } from './importer.js';

const RASTER = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

const ANGLES = ['overhead flat lay', 'three-quarter angle', 'close-up at eye level', 'side view on a rustic table', 'top-down with hands in frame'];

function ingredientNames(recipe) {
  return (recipe.ingredients || []).flatMap((s) => s.items || []).map((i) => i.n?.en || i.n?.he).filter(Boolean).slice(0, 8);
}

export function mediaPrompt(recipe, slot, n = 0) {
  const title = recipe.title?.en || recipe.title?.he;
  const about = [recipe.cuisine && `${recipe.cuisine} cuisine`, recipe.course, `with ${ingredientNames(recipe).join(', ')}`].filter(Boolean).join(', ');
  const style = 'natural window light, warm tones, cream and terracotta props, appetizing, photorealistic, no text, no logos';
  if (slot === 'bg') return `Soft, out-of-focus kitchen background for ${title} (${about}): raw ingredients scattered on a linen cloth at the edges, empty calm center for text, ${style}. Variation ${n + 1}.`;
  return `Editorial food photograph of the finished dish ${title} (${about}), plated and ready to serve, ${ANGLES[n % ANGLES.length]}, ${style}.`;
}

async function gemini(cfg, model, prompt, aspect, ref) {
  const parts = [{ text: ref ? `${prompt} Keep the same dish, plating and props as the reference photo.` : prompt }];
  if (ref) parts.push({ inline_data: { mime_type: ref.type, data: ref.buffer.toString('base64') } });
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    signal: AbortSignal.timeout(cfg.ai.timeoutMs),
    headers: { 'x-goog-api-key': cfg.image.geminiKey, 'content-type': 'application/json' },
    body: JSON.stringify({ contents: [{ parts }], generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: aspect } } }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${model} ${res.status}: ${(data?.error?.message || '').split('\n')[0]}`.trim());
  const img = data?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData || p.inline_data);
  const d = img?.inlineData || img?.inline_data;
  if (!d?.data) throw new Error('gemini returned no image');
  const type = d.mimeType || d.mime_type || 'image/png';
  return { buffer: Buffer.from(d.data, 'base64'), ext: /jpe?g/.test(type) ? 'jpg' : /webp/.test(type) ? 'webp' : 'png' };
}

async function unsplash(cfg, recipe, slot, n) {
  const words = [recipe.title?.en || '', slot === 'bg' ? ingredientNames(recipe).slice(0, 2).join(' ') : ''].join(' ').trim() || recipe.title?.he;
  const q = new URLSearchParams({ query: words, page: String(n + 1), per_page: '1', orientation: 'landscape', content_filter: 'high' });
  const res = await fetch(`https://api.unsplash.com/search/photos?${q}`, { headers: { authorization: `Client-ID ${cfg.image.unsplashKey}`, 'accept-version': 'v1' }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`unsplash ${res.status}`);
  const photo = (await res.json()).results?.[0];
  if (!photo) return null;
  // Unsplash asks for a "download" ping when a photo is used; we ping on preview since there's no separate save hook.
  fetch(photo.links.download_location, { headers: { authorization: `Client-ID ${cfg.image.unsplashKey}` } }).catch(() => {});
  return { url: photo.urls.regular, credit: { name: photo.user.name, url: `${photo.user.links.html}?utm_source=cookbook&utm_medium=referral` } };
}

/** Returns {image, url, credit?} or {done: true} when a search runs out of results. */
/** provider (optional) pins one engine: 'gemini:<model>' | 'cloudflare'; without it Gemini models are tried in order, then Cloudflare. */
export async function getMedia(cfg, repo, storage, { recipe, slot, mode, n = 0, source, provider }) {
  if (!['image', 'bg'].includes(slot)) throw Object.assign(new Error('bad slot'), { status: 400 });
  if (mode === 'file' || mode === 'url') {
    let buffer, type;
    if (mode === 'file') {
      const m = String(source || '').match(/^data:(image\/[a-z+.-]+);base64,(.+)$/s);
      if (!m) throw Object.assign(new Error('Expected a base64 image'), { status: 400 });
      [type, buffer] = [m[1], Buffer.from(m[2], 'base64')];
    } else {
      if (!/^https?:\/\//.test(String(source || ''))) throw Object.assign(new Error('Expected an http(s) image URL'), { status: 400 });
      ({ buffer, contentType: type } = await safeFetch(String(source), { accept: 'image/*', maxBytes: 8 * 1024 * 1024 }));
      type = type.split(';')[0].trim();
    }
    if (!RASTER[type]) throw Object.assign(new Error(`Unsupported image type ${type || '?'} (PNG, JPEG or WebP)`), { status: 415 });
    const key = await repo.putImage(buffer, RASTER[type], `${recipe.id}-${slot}`);
    return { image: key, url: `${cfg.dataBase}/${key}` };
  }
  if (mode === 'search') {
    if (!cfg.image.unsplashKey) throw Object.assign(new Error('UNSPLASH_ACCESS_KEY is not set'), { status: 400 });
    const hit = await unsplash(cfg, recipe, slot, n);
    return hit ? { image: hit.url, url: hit.url, credit: hit.credit } : { done: true };
  }
  const prompt = mediaPrompt(recipe, slot, n);
  let out;
  const errors = [];
  const hasCf = cfg.image.cfAccountId && cfg.image.cfApiToken;
  const pinned = provider?.startsWith('gemini:') ? provider.slice(7) : null;
  if (provider && !pinned && provider !== 'cloudflare') throw Object.assign(new Error(`Unknown provider ${provider}`), { status: 400 });
  if (pinned && !cfg.image.geminiModels.includes(pinned)) throw Object.assign(new Error(`Model ${pinned} is not in GEMINI_IMAGE_MODEL`), { status: 400 });
  if (cfg.image.geminiKey && provider !== 'cloudflare') {
    const refKey = slot !== 'image' && /^images\/.+\.(png|jpg|webp)$/.test(recipe.image || '') ? recipe.image : null;
    const obj = refKey ? await storage.get(refKey) : null;
    const ref = obj ? { buffer: obj.body, type: `image/${refKey.endsWith('jpg') ? 'jpeg' : refKey.split('.').pop()}` } : null;
    for (const model of pinned ? [pinned] : cfg.image.geminiModels) {
      try { out = { ...(await gemini(cfg, model, prompt, '16:9', ref)), source: `gemini:${model}` }; break; } catch (e) { errors.push(e.message); }
    }
  }
  if (!out && hasCf && !pinned) out = { ...(await cloudflareImage(cfg, recipe, prompt)), source: 'cloudflare' };
  if (!out) throw Object.assign(new Error(errors.join(' · ') || 'Set GEMINI_API_KEY (or CF_ACCOUNT_ID + CF_AI_TOKEN) for AI images'), { status: errors.length ? 502 : 400 });
  const key = await repo.putImage(out.buffer, out.ext, `${recipe.id}-${slot}`);
  return { image: key, url: `${cfg.dataBase}/${key}`, source: out.source };
}
