import { Api } from './game/api.js';
import { Game } from './game/game.js';
import { Input } from './engine/input.js';
import { AudioEngine } from './engine/audio.js';
import { Ui } from './ui/menus.js';
import { initI18n } from './i18n.js';
import { KnightSprites } from './render/knightSprite.js';
import { WardenSprites } from './render/wardenSprite.js';
import { TouchControls } from './ui/touch.js';
import { url } from './engine/paths.js';
import { view } from './engine/view.js';

async function boot() {
  initI18n();
  const canvas = document.getElementById('game');
  const api = new Api(), audio = new AudioEngine(), input = new Input();
  let config;
  try { config = await api.config(); } catch (e) { document.body.textContent = 'Could not load game configuration. Is the Django server running?'; return; }
  const ui = new Ui(config, audio);
  const createCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const io = {
    loadJson: (url) => fetch(url + (window.__BUILD ? '?v=' + window.__BUILD : ''), { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(url + ' ' + r.status); return r.json(); }),
    loadImage: (url) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('image failed: ' + url)); im.src = url + (window.__BUILD ? '?v=' + window.__BUILD : ''); }),
  };
  const sprites = new KnightSprites({ base: url(document.body.dataset.spriteBase), io, drawHeight: config.player.draw_height });
  sprites.load();                                   // start downloading while the title screen is shown
  const wardenSprites = new WardenSprites({ base: url(document.body.dataset.wardenSpriteBase), io });
  wardenSprites.load();
  const algolSprites = new WardenSprites({ base: url(document.body.dataset.algolSpriteBase), io, drawHeight: 250 });
  const game = new Game({ canvas, config, api, ui, audio, input, createCanvas, sprites, wardenSprites, algolSprites });
  input.attach(window, canvas);
  // Fill the whole screen: on wide screens the view gets wider (up to 21:9) instead of leaving black bars, and the canvas is
  // rendered at the device resolution (up to 2x) so painted art, text and HUD stay sharp.
  const stage = document.getElementById('stage');
  // Render scale ceiling: phones start at 1.5 (a 2x canvas is 4x the pixels), and the loop below lowers it further if frames run slow.
  const touchy = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || (navigator.maxTouchPoints || 0) > 0;
  const quality = { maxScale: touchy ? 1.5 : 2, slowFrames: 0, last: 0 };
  view.q = touchy ? 'medium' : 'high';
  const layout = () => {
    const vw = window.innerWidth, vh = window.innerHeight, dpr = window.devicePixelRatio || 1, ar = vw / vh;
    let w = 960, bw = vw, bh = vw * 9 / 16;
    if (ar >= 16 / 9) { w = Math.min(1260, Math.round(540 * ar)); bh = vh; bw = Math.min(vw, vh * w / 540); }
    else if (bh > vh) { bh = vh; bw = vh * 16 / 9; }
    stage.style.width = Math.floor(bw) + 'px'; stage.style.height = Math.floor(bh) + 'px';
    const s = Math.round(Math.min(quality.maxScale, Math.max(1, bh * dpr / 540)) * 4) / 4;
    try { game.applyView(w, s); }
    catch (e) { showFatal('layout: ' + e.message); try { game.applyView(w, 1); } catch (e2) { /* keep going */ } }
  };
  layout(); window.addEventListener('fullscreenchange', () => setTimeout(layout, 150)); if (window.visualViewport) window.visualViewport.addEventListener('resize', () => setTimeout(layout, 100)); window.addEventListener('resize', layout); window.addEventListener('orientationchange', () => setTimeout(layout, 200));
  window.__game = game;   // handy for debugging in the browser console

  const unlockAudio = () => { audio.init(); if (game.level) audio.setMood(game.level.fight.mode === 'fight' ? 'boss:' + game.level.rid : game.level.rid); };
  const guard = (fn) => async () => { unlockAudio(); ui.setBusy(true); try { await fn(); } catch (e) { ui.showError(e.message || 'Something went wrong.'); } finally { ui.setBusy(false); } };
  ui.bind({
    onNew: guard(() => game.newGame()),
    onContinue: guard(() => game.continueGame()),
    onAgent1: guard(() => game.newGame(1)),   // you play Zayd against the adaptive guardian
    onAgent2: guard(() => game.newGame(2)),   // the agent plays Zayd; you drive the guardian in the fight
    onResume: () => game.resume(),
    onQuit: () => game.quitToTitle(),
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden && game.mode === 'play') game.pause(); });
  window.addEventListener('keydown', unlockAudio, { once: true });
  window.addEventListener('pointerdown', unlockAudio, { once: true });   // first tap or click unlocks audio on phones
  window.addEventListener('touchend', unlockAudio, { once: true, passive: true });
  window.__touch = new TouchControls({ input, game, audioUnlock: unlockAudio }).init();

  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register(url('/sw.js')).catch(() => {});   // optional asset cache: see sw.js
  ui.showTitle(document.body.dataset.hasSave === '1');
  let failed = 0;
  const loop = (ts) => {
    try { game.frame(ts); } catch (e) { if (failed++ < 3) showFatal('frame: ' + (e && e.stack || e.message || e)); }
    // adaptive quality: ~90 consecutive slow frames (< 40 fps) while playing -> lower the render scale one step (never below 1)
    if (game.mode === 'play' && !document.hidden) {
      const gap = ts - quality.last; quality.last = ts;
      if (gap > 25 && gap < 250) quality.slowFrames++; else quality.slowFrames = Math.max(0, quality.slowFrames - 1);
      if (quality.slowFrames > 90 && quality.maxScale > 1) { quality.maxScale = Math.max(1, quality.maxScale - 0.25); quality.slowFrames = 0; layout(); }
    } else quality.last = ts;
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
function showFatal(msg) {   // on-screen error so a blank stage on a phone can be diagnosed from a screenshot
  const d = document.getElementById('fatal-error'); d.hidden = false;
  d.textContent = (d.textContent + '\n' + msg).slice(-900);
}
window.addEventListener('error', (e) => showFatal(String(e.message) + ' @' + String(e.filename || '').split('/').pop() + ':' + e.lineno));
window.addEventListener('unhandledrejection', (e) => showFatal('promise: ' + String(e.reason && (e.reason.message || e.reason))));
boot();
