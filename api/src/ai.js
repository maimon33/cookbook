// AI engine: pluggable providers, tiered access, fallback chain, simple budgets.
//   premium request -> premium provider -> free provider -> (search only) local rules
//   free request    -> free provider -> (search only) local rules
// Providers:
//   anthropic          Claude via the Messages API
//   openai             any OpenAI-compatible /chat/completions endpoint:
//                      Gemini (generativelanguage.googleapis.com/v1beta/openai), Groq, OpenRouter,
//                      Cloudflare Workers AI (/ai/v1), a local Ollama (http://ollama:11434/v1) ...

const MAX_TOKENS = { search: 600, import: 6000, translate: 6000, steps: 4000, cover: 6000, collections: 2500 };

function anthropic({ baseUrl, apiKey, model }, timeoutMs) {
  return async ({ system, user }, { task, onUsage }) => {
    const res = await fetch(`${baseUrl || 'https://api.anthropic.com'}/v1/messages`, {
      method: 'POST',
      signal: AbortSignal.timeout(timeoutMs),
      headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model, max_tokens: MAX_TOKENS[task] || 4000, system, messages: [{ role: 'user', content: user }] }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`anthropic ${res.status}: ${data?.error?.message || res.statusText}`);
    onUsage?.({ model, in: data.usage?.input_tokens || 0, out: data.usage?.output_tokens || 0 });
    return (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  };
}

function openaiCompatible({ baseUrl, apiKey, model }, timeoutMs) {
  return async ({ system, user }, { task, onUsage }) => {
    const res = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      signal: AbortSignal.timeout(timeoutMs),
      headers: { 'content-type': 'application/json', ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}) },
      body: JSON.stringify({ model, temperature: 0.3, max_tokens: MAX_TOKENS[task] || 4000, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`${new URL(baseUrl).hostname} ${res.status}: ${data?.error?.message || res.statusText}`);
    onUsage?.({ model, in: data.usage?.prompt_tokens || 0, out: data.usage?.completion_tokens || 0 });
    return data.choices?.[0]?.message?.content || '';
  };
}

function makeProvider(p, timeoutMs) {
  if (!p.provider || !p.model) return null;
  if (p.provider === 'anthropic') return p.apiKey ? anthropic(p, timeoutMs) : null;
  if (p.provider === 'openai') return p.baseUrl ? openaiCompatible(p, timeoutMs) : null;
  throw new Error(`Unknown AI provider "${p.provider}" (use anthropic | openai)`);
}

export function createAi(config) {
  const { ai } = config;
  const free = makeProvider(ai.free, ai.timeoutMs);
  const premium = makeProvider(ai.premium, ai.timeoutMs);
  let day = new Date().toDateString();
  let freeUsed = 0;

  async function complete(prompt, { tier, task, onUsage }) {
    const chain = tier === 'premium' ? [['premium', premium], ['free', free]] : [['free', free]];
    let last = null;
    for (const [name, fn] of chain) {
      if (!fn) continue;
      if (name === 'free') {
        if (new Date().toDateString() !== day) { day = new Date().toDateString(); freeUsed = 0; }
        if (freeUsed >= ai.freeDailyCap) { last = new Error('Free AI daily cap reached'); continue; }
        freeUsed++;
      }
      try { return await fn(prompt, { task, onUsage }); } catch (e) { last = e; console.warn(`[ai] ${name} ${task} failed: ${e.message}`); }
    }
    throw last || new Error('No AI provider is configured');
  }

  const describe = (p, fn) => ({ configured: !!fn, provider: p.provider || null, model: fn ? p.model : null });
  const status = () => ({ free: describe(ai.free, free), premium: describe(ai.premium, premium), public: 'rules', adminsOnly: true, freeUsedToday: freeUsed, freeDailyCap: ai.freeDailyCap, image: config.image.provider,
    media: { gemini: config.image.geminiKey ? config.image.geminiModels : [], cloudflare: !!(config.image.cfAccountId && config.image.cfApiToken), search: !!config.image.unsplashKey } });

  return { complete, status, hasAny: () => !!(free || premium) };
}

/** Optional raster covers via Cloudflare Workers AI (text-to-image). Returns {buffer, ext}. */
export async function cloudflareImage(config, recipe, customPrompt) {
  const { cfAccountId, cfApiToken, model } = config.image;
  if (!cfAccountId || !cfApiToken) throw new Error('IMAGE_PROVIDER=cloudflare needs CF_ACCOUNT_ID and CF_AI_TOKEN');
  const title = recipe.title?.en || recipe.title?.he;
  const prompt = customPrompt || `Editorial overhead food photograph of ${title}, served in a ceramic dish on a linen tablecloth, natural window light, warm tones, appetizing, no text`;
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${cfAccountId}/ai/run/${model}`, {
    method: 'POST',
    signal: AbortSignal.timeout(config.ai.timeoutMs),
    headers: { authorization: `Bearer ${cfApiToken}`, 'content-type': 'application/json' },
    body: JSON.stringify({ prompt, steps: 6 }),
  });
  const ct = res.headers.get('content-type') || '';
  if (!res.ok) throw new Error(`workers-ai ${res.status}`);
  if (ct.startsWith('image/')) return { buffer: Buffer.from(await res.arrayBuffer()), ext: ct.includes('png') ? 'png' : 'jpg' };
  const data = await res.json();
  const b64 = data?.result?.image;
  if (!b64) throw new Error('workers-ai returned no image');
  return { buffer: Buffer.from(b64, 'base64'), ext: 'jpg' };
}

/** Fixed-window limiter keyed by IP. */
export function rateLimiter(perHour) {
  const hits = new Map();
  return (key) => {
    const now = Date.now();
    const h = hits.get(key);
    if (!h || now - h.start > 3_600_000) { hits.set(key, { start: now, n: 1 }); return true; }
    if (h.n >= perHour) return false;
    h.n++;
    if (hits.size > 50_000) hits.clear();
    return true;
  };
}
