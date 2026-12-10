// Audio (WebAudio): sound effects are synthesised on the fly; music is pre-rendered mp3 tracks (audio/music/*.mp3).
// Every method is a safe no-op when audio is unavailable (e.g. headless tests) or still locked.
import { url } from './paths.js';
const MUSIC_LEVEL = 0.34, MUSIC_DUCK = 0.12;   // background music: well under SFX (0.9) and speech
const AMBIENT_GAP = 0, HOPE_RETURN_GAP = 0;   // seconds of silence between zone-music passes / after a hope cue
const MAX_BUFFERS = 3;   // decoded music is large (about 18 MB per minute of stereo): keep only the most recent tracks in memory
export class AudioEngine {
  constructor() {
    this.ctx = null; this.enabled = false; this.muted = false; this.volume = 0.6;
    this.mood = 'none'; this.step = 0; this.ducked = false; this.current = null; this.trackToken = 0; this.buffers = {};
  }
  init() {
    if (this.ctx) { this.resume(); return; }
    try {
      const AC = (typeof window !== 'undefined') && (window.AudioContext || window.webkitAudioContext);
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain(); this.master.connect(this.ctx.destination);
      this.musicGain = this.ctx.createGain(); this.musicGain.gain.value = this.ducked ? MUSIC_DUCK : MUSIC_LEVEL; this.musicGain.connect(this.master);
      this.sfxGain = this.ctx.createGain(); this.sfxGain.gain.value = 0.9; this.sfxGain.connect(this.master);
      this.noiseBuf = this._noiseBuffer();
      this.enabled = true; this._applyVolume();
      // an app in the background (phone locked, wrapper minimised) must not keep playing music
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { try { if (document.hidden) this.ctx.suspend(); else if (!this.muted) this.ctx.resume(); } catch (e) { /* ignore */ } });
      const m = this.mood; this.mood = 'none'; this.setMood(m);
    } catch (e) { this.enabled = false; }
  }
  resume() { try { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); } catch (e) { /* ignore */ } }
  _applyVolume() { if (this.master) this.master.gain.value = this.muted ? 0 : this.volume * 0.7; }
  setVolume(v) { this.volume = Math.max(0, Math.min(1, v)); this._applyVolume(); }
  setMuted(m) { this.muted = m; this._applyVolume(); }
  toggleMute() { this.setMuted(!this.muted); return this.muted; }
  _noiseBuffer() {
    const len = this.ctx.sampleRate;
    const b = this.ctx.createBuffer(1, len, this.ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }
  tone(freq, dur, { type = 'sine', vol = 0.2, when = 0, slide = null, dest = null, attack = 0.01 } = {}) {
    if (!this.enabled) return;
    try {
      const t = this.ctx.currentTime + when, o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(dest || this.sfxGain); o.start(t); o.stop(t + dur + 0.05);
    } catch (e) { /* ignore */ }
  }
  noise(dur, { vol = 0.2, freq = 1500, to = null, when = 0, q = 1, type = 'bandpass', dest = null } = {}) {
    if (!this.enabled) return;
    try {
      const t = this.ctx.currentTime + when, s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
      s.buffer = this.noiseBuf; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, t);
      if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(f); f.connect(g); g.connect(dest || this.sfxGain); s.start(t); s.stop(t + dur + 0.05);
    } catch (e) { /* ignore */ }
  }
  sfx(name) {
    if (!this.enabled) return;
    switch (name) {
      case 'swing': this.noise(0.14, { vol: 0.22, freq: 600, to: 3200, q: 2 }); break;
      case 'hit': this.noise(0.12, { vol: 0.3, freq: 1800, to: 300 }); this.tone(140, 0.12, { type: 'square', vol: 0.15, slide: 60 }); break;
      case 'clink': this.tone(1800, 0.12, { type: 'triangle', vol: 0.2 }); this.tone(2650, 0.09, { type: 'triangle', vol: 0.12, when: 0.01 }); break;
      case 'hurt': this.tone(220, 0.3, { type: 'sawtooth', vol: 0.22, slide: 70 }); this.noise(0.2, { vol: 0.2, freq: 900, to: 150 }); break;
      case 'jump': this.tone(300, 0.14, { vol: 0.12, slide: 560 }); break;
      case 'land': this.noise(0.08, { vol: 0.12, freq: 300, type: 'lowpass' }); break;
      case 'interact': this.tone(660, 0.1, { type: 'triangle', vol: 0.14 }); this.tone(880, 0.12, { type: 'triangle', vol: 0.12, when: 0.07 }); break;
      case 'ok': this.tone(520, 0.1, { type: 'triangle', vol: 0.14 }); break;
      case 'bad': this.tone(150, 0.25, { type: 'sawtooth', vol: 0.16, slide: 90 }); break;
      case 'solved': [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.35, { type: 'triangle', vol: 0.16, when: i * 0.09 })); break;
      case 'gate': this.noise(1.8, { vol: 0.3, freq: 180, to: 60, type: 'lowpass' }); [196, 247, 294].forEach((f, i) => this.tone(f, 1.2, { type: 'triangle', vol: 0.1, when: 0.4 + i * 0.25 })); break;
      case 'checkpoint': [392, 587, 784].forEach((f, i) => this.tone(f, 0.6, { vol: 0.14, when: i * 0.12 })); break;
      case 'ability': for (let i = 0; i < 6; i++) this.tone(500 + i * 160, 0.22, { vol: 0.09, when: i * 0.05 }); break;
      case 'abilityEnd': this.tone(900, 0.3, { vol: 0.08, slide: 300 }); break;
      case 'bossRoar': this.tone(90, 1.0, { type: 'sawtooth', vol: 0.22, slide: 45 }); this.noise(0.9, { vol: 0.2, freq: 500, to: 80 }); break;
      case 'telegraph': this.tone(330, 0.5, { type: 'triangle', vol: 0.08, slide: 660 }); break;
      case 'slam': this.noise(0.4, { vol: 0.35, freq: 220, to: 60, type: 'lowpass' }); break;
      case 'orb': this.tone(700, 0.18, { type: 'square', vol: 0.05, slide: 350 }); break;
      case 'bossDefeat': this.tone(220, 2.2, { type: 'sawtooth', vol: 0.18, slide: 40 }); this.noise(2.0, { vol: 0.3, freq: 2200, to: 80 });
        [262, 330, 392, 523].forEach((f, i) => this.tone(f, 1.6, { type: 'triangle', vol: 0.12, when: 1.8 + i * 0.12 })); break;
      case 'heal': [523, 659, 784].forEach((f, i) => this.tone(f, 0.5, { vol: 0.12, when: i * 0.07 })); this.tone(1046, 0.7, { vol: 0.07, when: 0.25 }); break;
      case 'death': this.tone(260, 0.9, { type: 'triangle', vol: 0.2, slide: 55 }); break;
      case 'respawn': [330, 440, 554].forEach((f, i) => this.tone(f, 0.5, { vol: 0.12, when: i * 0.1 })); break;
      default: break;
    }
  }
  // Music is pre-rendered soft background tracks (see audio/music/*.mp3), looped and cross-faded per mood.
  // They sit well under SFX and speech, and duck further while a character is talking.
  // Entry rules: a zone track fades in when the player enters (after `delay` s), plays ONE pass, fades out, then stays silent for
  // AMBIENT_GAP s before it comes back. A boss track loops without gaps for the whole fight. 'hope' (puzzle solved) plays one pass,
  // then the zone track returns after a short quiet. Leaving a mood fades the old track out.
  setMood(mood, opts = {}) {
    if (mood === this.mood && !opts.force) return;
    this.mood = mood; this.step = 0; this.pending = null; this.nextAt = 0; this.trackToken++;
    if (mood !== 'hope') this.returnMood = null;
    if (!this.enabled) return;
    this._stopCurrent(mood && mood.startsWith('boss:') ? 1.0 : 2.5);
    if (!this._trackUrl(mood)) return;
    const delay = opts.delay || 0;
    if (delay > 0) { this.pending = mood; this.nextAt = this.ctx.currentTime + delay; } else this._playTrack(mood);
  }
  // A hopeful moment (puzzle solved): hope track once, then back to the track the player was in.
  playCue(mood) {
    if (!this.enabled || !this.mood || this.mood.startsWith('boss') || this.mood === mood) return;
    const back = this.mood; this.setMood(mood); this.returnMood = back;
  }
  setDuck(on) {
    this.ducked = !!on;
    if (!this.enabled || !this.musicGain) return;
    this.musicGain.gain.setTargetAtTime(this.ducked ? MUSIC_DUCK : MUSIC_LEVEL, this.ctx.currentTime, 0.35);
  }
  _trackUrl(mood) {
    if (!mood || mood === 'none') return null;
    const name = mood.startsWith('boss:') ? 'boss_' + mood.slice(5) : (mood === 'boss' ? 'boss_caesar' : mood);
    return url(`/static/game/audio/music/${name}.mp3`);
  }
  _stopCurrent(fade) {
    const cur = this.current; this.current = null; if (!cur) return;
    const t = this.ctx.currentTime;
    try { cur.g.gain.cancelScheduledValues(t); cur.g.gain.setValueAtTime(cur.g.gain.value, t); cur.g.gain.linearRampToValueAtTime(0, t + fade); cur.src.stop(t + fade + 0.1); } catch (e) { /* ignore */ }
  }
  async _playTrack(mood) {
    const u = this._trackUrl(mood); if (!u) return;
    const token = this.trackToken;
    try {
      let buf = this.buffers[u];
      if (buf) { delete this.buffers[u]; this.buffers[u] = buf; }   // most recently used goes last
      if (!buf) {
        const res = await fetch(u); if (!res.ok) return;
        buf = await this.ctx.decodeAudioData(await res.arrayBuffer()); this.buffers[u] = buf;
      }
      for (const k of Object.keys(this.buffers).slice(0, -MAX_BUFFERS)) delete this.buffers[k];   // drop the oldest decoded tracks
      if (token !== this.trackToken || !this.enabled) return;
      this._stopCurrent(0.5);
      const boss = mood.startsWith('boss'), src = this.ctx.createBufferSource(), g = this.ctx.createGain(), t = this.ctx.currentTime, dur = buf.duration;
      src.buffer = buf; src.loop = boss; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + (boss ? 1.5 : 3.0));
      if (!boss) { g.gain.setValueAtTime(1, t + dur - 6); g.gain.linearRampToValueAtTime(0, t + dur - 0.1); }
      src.connect(g); g.connect(this.musicGain); src.start(t);
      src.onended = () => {
        if (token !== this.trackToken || boss) return;
        if (mood === 'hope' && this.returnMood) { const back = this.returnMood; this.returnMood = null; this.mood = back; this.pending = back; this.nextAt = this.ctx.currentTime + HOPE_RETURN_GAP; }
        else { this.pending = mood; this.nextAt = this.ctx.currentTime + AMBIENT_GAP; }
      };
      this.current = { src, g };
    } catch (e) { /* music is optional */ }
  }
  update() {
    if (this.pending && this.enabled && this.ctx && this.ctx.currentTime >= this.nextAt) { const m = this.pending; this.pending = null; this._playTrack(m); }
  }
}
