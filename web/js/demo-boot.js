// Demo entry: same app, data embedded, edits kept in the browser, AI answered by Claude via the artifact runtime.
import { start } from './main.js';
import { DemoApi } from './demo-api.js';
import seed from 'virtual:seed';

const cfg = { mode: 'demo', apiBase: '', dataBase: '', authMode: 'demo', version: seed.version };
start(cfg, new DemoApi(seed)).then((app) => { globalThis.__cookbook = app; }); // handy for poking at the demo from devtools
