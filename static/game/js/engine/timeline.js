// Delta-time scheduler. Ticked by the game loop (never setTimeout), so it freezes while paused
// and can be cleared wholesale when a scene ends - no orphaned timers.
export class Timeline {
  constructor() { this.items = []; this.t = 0; this._id = 1; }
  after(delay, fn) {
    const id = this._id++;
    this.items.push({ id, at: this.t + delay, fn });
    return id;
  }
  cancel(id) { this.items = this.items.filter((i) => i.id !== id); }
  clear() { this.items.length = 0; }
  tick(dt) {
    this.t += dt;
    const due = this.items.filter((i) => i.at <= this.t);
    if (!due.length) return;
    this.items = this.items.filter((i) => i.at > this.t);
    due.sort((a, b) => a.at - b.at).forEach((i) => i.fn());
  }
}
