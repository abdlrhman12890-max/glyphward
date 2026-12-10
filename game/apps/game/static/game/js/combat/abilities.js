// Generic automatic-ability scheduler: random activation TIMING plus random MAGNITUDE.
// Driven by dt (no timers), so it can never outlive a fight or tick while paused.
// Reused later by the healing / damage-boost / freeze / halving abilities of Regions 2-4.
export class RandomAbilityScheduler {
  constructor({ rng, firstDelay, interval, duration, phases = null, magnitude = null, onStart, onEnd, onPhase }) {
    Object.assign(this, { rng, firstDelay, interval, duration: phases ? phases.reduce((t, ph) => t + ph.duration, 0) : duration, phases, magnitude, onStart, onEnd, onPhase });
    this.phaseIdx = 0;
    this.state = 'idle';        // idle | waiting | active
    this.timer = 0;
    this.current = null;        // magnitude of the active surge
    this.activations = 0;
  }
  get active() { return this.state === 'active'; }
  start() { this.state = 'waiting'; this.timer = this.rng.range(...this.firstDelay); this.current = null; }
  // Always safe to call: ends a running effect cleanly and prevents any future activation.
  stop() {
    if (this.state === 'active') { this.current = null; this.onEnd && this.onEnd(); }
    this.state = 'idle'; this.current = null;
  }
  tick(dt) {
    if (this.state === 'waiting') {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.current = this.magnitude ? this.rng.range(...this.magnitude) : 1;
        this.state = 'active'; this.activations++; this.phaseIdx = 0;
        this.timer = this.phases ? this.phases[0].duration : this.duration;
        this.onStart && this.onStart(this.current);
        if (this.phases && this.onPhase) this.onPhase(this.phases[0].name, 0);
      }
    } else if (this.state === 'active') {
      this.timer -= dt;
      if (this.timer <= 0 && this.phases && this.phaseIdx + 1 < this.phases.length) {   // next phase starts exactly when this one ends
        this.phaseIdx++; this.timer += this.phases[this.phaseIdx].duration;   // carry the overshoot: phases sum to exactly their total
        this.onPhase && this.onPhase(this.phases[this.phaseIdx].name, this.phaseIdx);
      } else if (this.timer <= 0) {
        this.current = null; this.state = 'waiting';
        this.timer = this.rng.range(...this.interval);   // gap is measured from the END: no overlap possible
        this.onEnd && this.onEnd();
      }
    }
  }
  get phaseName() { return this.phases && this.state === 'active' ? this.phases[this.phaseIdx].name : null; }
  get remainingFraction() {
    if (this.state !== 'active') return 0;
    const d = this.phases ? this.phases[this.phaseIdx].duration : this.duration;
    return Math.max(0, this.timer / d);
  }
}
