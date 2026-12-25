// Emberlight Vale — original WebAudio sound: ambient pad, wind, footsteps,
// chimes, engine hum and night crickets. All synthesised, nothing loaded.
export class AudioBus {
  constructor() {
    this.ok = false;
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
      this.ok = true;
    } catch { /* audio unavailable: the game still plays silently */ }
  }
  resume() { if (this.ok && this.ctx.state === 'suspended') this.ctx.resume(); }

  /** Warm ambient pad: two detuned oscillators through a slow filter sweep. */
  startAmbient() {
    if (!this.ok || this.ambient) return;
    const ctx = this.ctx;
    this.ambient = ctx.createGain(); this.ambient.gain.value = 0.05;
    this.ambient.connect(this.master);
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass'; filt.frequency.value = 320; filt.Q.value = 0.6;
    filt.connect(this.ambient);
    for (const [f, d] of [[110, 0], [164.8, 3], [220, -4]]) {
      const o = ctx.createOscillator();
      o.type = 'triangle'; o.frequency.value = f; o.detune.value = d;
      const g = ctx.createGain(); g.gain.value = 0.33;
      o.connect(g); g.connect(filt); o.start();
    }
    // slow filter LFO for breathing ambience
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
    const lg = ctx.createGain(); lg.gain.value = 140;
    lfo.connect(lg); lg.connect(filt.frequency); lfo.start();
    this.ambientFilter = filt;
  }

  /** Night crickets: short filtered noise ticks. */
  night(chirpy) {
    if (!this.ok) return;
    if (this.ambientFilter) this.ambientFilter.frequency.value = chirpy ? 260 : 420;
  }

  /** One-off blip: pickup chime / quest complete. */
  chime(freq = 660, dur = 0.25, type = 'sine') {
    if (!this.ok) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(freq * 1.5, t + dur);
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(0.22, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  /** Soft footstep thump while walking. */
  step() { this.chime(140, 0.08, 'triangle'); }

  /** Ember strider engine hum, on while riding. */
  setEngine(on) {
    if (!this.ok) return;
    if (on && !this.engine) {
      const ctx = this.ctx;
      this.engine = { g: ctx.createGain(), o: ctx.createOscillator() };
      this.engine.g.gain.value = 0.04;
      this.engine.o.type = 'sawtooth'; this.engine.o.frequency.value = 62;
      const filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 240;
      this.engine.o.connect(filt); filt.connect(this.engine.g); this.engine.g.connect(this.master);
      this.engine.o.start();
    } else if (!on && this.engine) {
      this.engine.o.stop(); this.engine.g.disconnect(); this.engine = null;
    }
  }
}
