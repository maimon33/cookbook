// Local fallback. In Docker the API serves a generated /config.js; `npm run build` writes one into dist/.
window.COOKBOOK_CONFIG = window.COOKBOOK_CONFIG || { apiBase: '/api', dataBase: '/data', googleClientId: '', aiPublic: 'rules', version: 'dev' };
