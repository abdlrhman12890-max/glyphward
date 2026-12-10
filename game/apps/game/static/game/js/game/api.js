// Thin client for the Django JSON API. Only things that need server validation go through here;
// movement and combat never do.
import { BASE, url } from '../engine/paths.js';
export class ApiError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

function readCookie(name) {
  if (typeof document === 'undefined') return '';
  const m = document.cookie.split('; ').find((c) => c.startsWith(name + '='));
  return m ? decodeURIComponent(m.split('=')[1]) : '';
}

export class Api {
  constructor(fetchImpl = (...a) => fetch(...a), getCsrf = () => readCookie('csrftoken')) {
    this.fetch = fetchImpl; this.getCsrf = getCsrf;
  }
  async call(path, method = 'GET', body) {
    let res;
    try {
      res = await this.fetch(url(path), {
        method, credentials: BASE ? 'include' : 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-CSRFToken': this.getCsrf() },
        body: method === 'GET' ? undefined : JSON.stringify(body || {}),
      });
    } catch (e) { throw new ApiError(0, 'network', 'Could not reach the game server.'); }
    let data = {};
    try { data = await res.json(); } catch (e) { /* non-JSON error page */ }
    if (!res.ok) throw new ApiError(res.status, data.error || 'error', data.message || `Server error (${res.status}).`);
    return data;
  }
  config() { return this.call('/api/config/'); }
  state() { return this.call('/api/state/'); }
  newGame() { return this.call('/api/new/', 'POST'); }
  openPuzzle(id) { return this.call(`/api/puzzle/${id}/open/`, 'POST'); }
  ringMove(id, seq, moves) { return this.call(`/api/puzzle/${id}/move/`, 'POST', { seq, moves }); }
  ringReset(id, seq) { return this.call(`/api/puzzle/${id}/reset/`, 'POST', { seq }); }
  ringConfirm(id, seq) { return this.call(`/api/puzzle/${id}/confirm/`, 'POST', { seq }); }
  answer(id, answer) { return this.call(`/api/puzzle/${id}/answer/`, 'POST', { answer }); }
  checkpoint(id) { return this.call('/api/checkpoint/', 'POST', { id }); }
  bossStart(boss) { return this.call(`/api/boss/${boss}/start/`, 'POST'); }
  bossAbort(boss, token) { return this.call(`/api/boss/${boss}/abort/`, 'POST', { token }); }
  finalStart() { return this.call('/api/final/start/', 'POST'); }
  finalDeath(token) { return this.call('/api/final/death/', 'POST', { token }); }
  finalVictory(token, stats) { return this.call('/api/final/victory/', 'POST', { token, stats }); }
  bossVictory(boss, token, stats) { return this.call(`/api/boss/${boss}/victory/`, 'POST', { token, stats }); }
}
