// One place that decides where assets and the API live, so the game works both on its own site and inside an APK wrapper.
// Default: same origin (BASE = ''), exactly as before. A wrapper that serves the pages from somewhere else can set
// window.__GW_BASE = 'https://glyphward.pythonanywhere.com' (or <meta name="gw-base" content="...">) before main.js loads.
const meta = typeof document !== 'undefined' && document.querySelector ? document.querySelector('meta[name="gw-base"]') : null;
export const BASE = String((typeof window !== 'undefined' && window.__GW_BASE) || (meta && meta.content) || '').replace(/\/+$/, '');
export const url = (p) => (/^(https?:|data:|blob:)/.test(p) ? p : BASE + p);
