// Language selector. English is the base; every shown string is looked up in the Arabic dictionary (i18n_ar.js).
// Missing entries stay English. Entries with {} are patterns for strings that carry numbers or names.
import { AR } from './i18n_ar.js';

const KEY = 'glyphward_lang';
let lang = 'en';
try { lang = localStorage.getItem(KEY) === 'ar' ? 'ar' : 'en'; } catch (e) { /* private mode */ }
const exact = new Map(Object.entries(AR).filter(([k]) => !k.includes('{}')));
const patterns = Object.entries(AR).filter(([k]) => k.includes('{}')).map(([k, v]) => {
  const re = new RegExp('^' + k.split('{}').map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.*?)') + '$');
  return [re, v, k.split('{}').join('').length];
});
// most specific pattern first: a key with more literal text (e.g. '{}SEAL {} m{}') beats a generic one ('{} m \u25b6')
patterns.sort((a, b) => b[2] - a[2]);
const listeners = new Set();

export const getLang = () => lang;
export const isAr = () => lang === 'ar';
const memo = new Map();   // canvas text calls T() for every string every frame: remember the answers (cleared on language change)
export function T(s) {
  if (lang !== 'ar' || typeof s !== 'string' || !s) return s;
  const hit = memo.get(s); if (hit !== undefined) return hit;
  const r = translate(s);
  if (memo.size > 3000) memo.clear();
  memo.set(s, r); return r;
}
function translate(s) {
  const lead = s.match(/^\s*/)[0], trail = s.match(/\s*$/)[0], core = s.trim();
  if (!core) return s;
  let out = exact.get(core);
  if (out === undefined) {
    for (const [re, v] of patterns) {
      const m = core.match(re);
      if (m) { let i = 1; out = v.replace(/\{\}/g, () => T(m[i++] || '')); break; }
    }
  }
  return out === undefined ? s : lead + out + trail;
}
export function setLang(l) {
  lang = l === 'ar' ? 'ar' : 'en'; memo.clear();
  try { localStorage.setItem(KEY, lang); } catch (e) { /* ignore */ }
  apply(); listeners.forEach((f) => f(lang));
}
export const onLang = (f) => { listeners.add(f); return () => listeners.delete(f); };

// ---- DOM: translate text nodes and a few attributes, remembering the English original so the choice can flip back
const orig = new WeakMap();
function tNode(n) {
  if (n.nodeType === 3) {
    const o = orig.has(n) && orig.get(n).t === n.nodeValue ? orig.get(n).en : n.nodeValue;
    const v = T(o);
    if (lang === 'ar' && v !== o) { orig.set(n, { en: o, t: v }); if (n.nodeValue !== v) n.nodeValue = v; } else if (lang === 'en' && orig.has(n) && orig.get(n).t === n.nodeValue) { n.nodeValue = orig.get(n).en; orig.delete(n); }
  } else if (n.nodeType === 1) {
    if (n.tagName === 'SCRIPT' || n.tagName === 'STYLE') return;
    for (const a of ['placeholder', 'title', 'aria-label']) if (n.hasAttribute && n.hasAttribute(a)) {
      const k = '_en_' + a; if (!n[k]) n[k] = n.getAttribute(a);
      const nv = lang === 'ar' ? T(n[k]) : n[k]; if (n.getAttribute(a) !== nv) n.setAttribute(a, nv);
    }
    for (const c of n.childNodes) tNode(c);
  }
}
let busy = false;
function apply() {
  if (!document.body) return;
  document.documentElement.lang = lang; document.documentElement.classList.toggle('ar', lang === 'ar');
  busy = true; tNode(document.body); busy = false;
  const t = document.getElementById('lang-toggle'); if (t && t.textContent !== (lang === 'ar' ? 'English' : 'العربية')) t.textContent = lang === 'ar' ? 'English' : 'العربية';
}
export function initI18n() {
  const mo = new MutationObserver((muts) => {
    if (busy) return; busy = true;
    for (const m of muts) { if (m.type === 'characterData') tNode(m.target); else for (const n of m.addedNodes) tNode(n); }
    busy = false;
  });
  mo.observe(document.body, { childList: true, subtree: true, characterData: true });
  // canvas text (HUD, toasts, prompts, dialogue subtitles) goes through the same dictionary
  const proto = CanvasRenderingContext2D.prototype, ft = proto.fillText, mt = proto.measureText;
  proto.fillText = function (s, ...r) {
    if (lang !== 'ar') return ft.call(this, s, ...r);
    const str = String(s), v = T(str);
    if (v === str) return ft.call(this, s, ...r);
    const d = this.direction; this.direction = 'rtl'; ft.call(this, v, ...r); this.direction = d;
  };
  proto.measureText = function (s) { return mt.call(this, lang === 'ar' ? T(String(s)) : s); };
  const lt = document.getElementById('lang-toggle'); if (lt) lt.addEventListener('click', () => setLang(lang === 'ar' ? 'en' : 'ar'));
  document.querySelectorAll('[data-lang]').forEach((b) => b.addEventListener('click', () => setLang(b.dataset.lang)));
  apply();
}
