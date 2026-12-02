// All configuration comes from environment variables (see .env.example).
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(join(dirname(fileURLToPath(import.meta.url)), '..', '..'));
const env = process.env;
const list = (s) => (s || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
const bool = (s, d = false) => (s == null || s === '' ? d : /^(1|true|yes|on)$/i.test(s));

const production = env.NODE_ENV === 'production';
const authMode = ['access', 'google'].includes(env.AUTH_MODE) ? env.AUTH_MODE : 'access';
if (production && authMode === 'google' && !env.SESSION_SECRET) throw new Error('SESSION_SECRET is required with AUTH_MODE=google in production');
if (production && authMode === 'access' && !(env.ACCESS_TEAM_DOMAIN && env.ACCESS_AUD)) throw new Error('ACCESS_TEAM_DOMAIN and ACCESS_AUD are required with AUTH_MODE=access in production');
const teamDomain = (env.ACCESS_TEAM_DOMAIN || '').trim().replace(/\/$/, '');
const aiKey = (provider, key) => key || (provider === 'anthropic' ? env.ANTHROPIC_API_KEY || '' : '');

export const config = {
  production,
  port: Number(env.PORT) || 8080,
  host: env.HOST || undefined,
  publicUrl: (env.PUBLIC_URL || '').replace(/\/$/, ''),
  siteName: env.SITE_NAME || '',
  version: env.APP_VERSION || 'dev',

  storage: env.STORAGE || (production ? 's3' : 'fs'), // fs | s3
  dataDir: resolve(env.DATA_DIR || join(ROOT, 'data')),
  s3: {
    bucket: env.S3_BUCKET || '',
    prefix: env.S3_PREFIX ?? 'data/',
    region: env.AWS_REGION || 'us-east-1',
    endpoint: env.S3_ENDPOINT || undefined, // MinIO / R2
    forcePathStyle: bool(env.S3_FORCE_PATH_STYLE),
  },

  serveStatic: bool(env.SERVE_STATIC, true),
  webDir: resolve(env.WEB_DIR || join(ROOT, 'web')),
  dataBase: env.DATA_BASE_URL || '/data', // set to the CDN/S3 URL when data is not served by this container
  logFile: env.LOG_FILE || join(tmpdir(), 'cookbook-events.jsonl'), // local buffer; pushed to storage logs/ on read, every 10 min and on shutdown

  authMode,
  access: {
    // https://<team>.cloudflareaccess.com  (Zero Trust > Settings > Custom pages)
    teamDomain: teamDomain && !/^https?:\/\//.test(teamDomain) ? `https://${teamDomain}` : teamDomain,
    // Application Audience (AUD) tag of the Access application that protects /api/*; comma-separate to accept several
    aud: (env.ACCESS_AUD || '').split(',').map((s) => s.trim()).filter(Boolean),
  },
  googleClientId: env.GOOGLE_CLIENT_ID || '',
  admins: list(env.ADMIN_EMAILS),
  sessionSecret: new TextEncoder().encode(env.SESSION_SECRET || randomBytes(32).toString('hex')),
  sessionDays: Number(env.SESSION_DAYS) || 30,
  devLogin: bool(env.DEV_LOGIN) && !production,
  trustCloudflare: bool(env.TRUST_CLOUDFLARE),

  ai: {
    free: { provider: env.AI_FREE_PROVIDER || '', baseUrl: env.AI_FREE_BASE_URL || '', apiKey: aiKey(env.AI_FREE_PROVIDER, env.AI_FREE_API_KEY), model: env.AI_FREE_MODEL || '' },
    premium: { provider: env.AI_PREMIUM_PROVIDER || '', baseUrl: env.AI_PREMIUM_BASE_URL || '', apiKey: aiKey(env.AI_PREMIUM_PROVIDER, env.AI_PREMIUM_API_KEY), model: env.AI_PREMIUM_MODEL || '' },
    // AI models are for admins only. Everyone else gets the client-side rules engine (no model, no cost).
    freeDailyCap: Number(env.AI_FREE_DAILY_CAP) || 1000,
    timeoutMs: Number(env.AI_TIMEOUT_MS) || 90_000,
  },
  image: {
    provider: env.IMAGE_PROVIDER || 'svg', // svg (LLM-drawn) | cloudflare (Workers AI text-to-image)
    cfAccountId: env.CF_ACCOUNT_ID || '',
    cfApiToken: env.CF_AI_TOKEN || '',
    model: env.IMAGE_MODEL || '@cf/black-forest-labs/flux-1-schnell',
    geminiKey: env.GEMINI_API_KEY || '',
    geminiModels: (env.GEMINI_IMAGE_MODEL || 'gemini-3.1-flash-image,gemini-3.1-flash-lite-image,gemini-2.5-flash-image').split(',').map((m) => m.trim()).filter(Boolean),
    unsplashKey: env.UNSPLASH_ACCESS_KEY || '',
  },
  cloudflare: { zoneId: env.CF_ZONE_ID || '', apiToken: env.CF_API_TOKEN || '' },
  slackWebhook: env.SLACK_WEBHOOK_URL || '',
};
