// Live entry point. window.COOKBOOK_CONFIG comes from /config.js (served by the API container,
// or written by `npm run build` for a pure-S3 deploy).
import { start } from './main.js';
import { HttpApi } from './api.js';

const cfg = { mode: 'live', apiBase: '/api', dataBase: '/data', authMode: 'access', ...(window.COOKBOOK_CONFIG || {}) };
start(cfg, new HttpApi(cfg));
