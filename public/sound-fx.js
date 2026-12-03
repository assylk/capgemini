// Web Audio synth adapted from Destroy Any Website's Sound module (zero external audio files)
export class SoundFX {
  constructor() {
    this.ac = null;
    this.master = null;
    this.noise = null;
    this.muted = false;
    this.lastPlayed = new Map();
  }

  init() {
    if (this.ac) {
      if (this.ac.state === 'suspended') {
        this.ac.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ac = new AudioCtx();
      this.master = this.ac.createGain();
      this.master.gain.value = this.muted ? 0 : 0.28;
      this.master.connect(this.ac.destination);

      this.noise = this.ac.createBuffer(1, this.ac.sampleRate, this.ac.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    } catch {
      this.ac = null;
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.master && this.ac) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.28, this.ac.currentTime, 0.01);
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  _tone(dur, f0, f1, vol, type = 'square', delay = 0) {
    if (!this.ac || this.muted) return;
    const t = this.ac.currentTime + delay;
    const osc = this.ac.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);

    const gain = this.ac.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t);
    osc.stop(t + dur);
  }

  _burst(dur, freq, q, vol, filterType = 'bandpass', slideFreq = null) {
    if (!this.ac || !this.noise || this.muted) return;
    const t = this.ac.currentTime;
    const src = this.ac.createBufferSource();
    src.buffer = this.noise;

    const filter = this.ac.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, t);
    filter.Q.value = q;
    if (slideFreq) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, slideFreq), t + dur);
    }

    const gain = this.ac.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(t, Math.random() * 0.4);
    src.stop(t + dur);
  }

  play(name, combo = 1) {
    if (this.muted || !this.ac) return;
    const now = performance.now();
    const minGap = { hit: 28, break: 35, wall: 35, paddle: 40 }[name] || 0;
    const prev = this.lastPlayed.get(name) || 0;
    if (now - prev < minGap) return;
    this.lastPlayed.set(name, now);

    const pitchBoost = Math.min(1.6, 1 + (combo - 1) * 0.06);

    switch (name) {
      case 'launch':
        this._tone(0.14, 280, 680, 0.18, 'triangle');
        break;
      case 'paddle':
        this._tone(0.08, 320, 480, 0.16, 'triangle');
        break;
      case 'wall':
        this._tone(0.05, 220, 170, 0.1, 'sine');
        break;
      case 'hit':
        this._tone(0.07, 420 * pitchBoost, 240, 0.15, 'square');
        this._burst(0.04, 3400, 2.5, 0.12);
        break;
      case 'armorCrack':
        this._tone(0.09, 190, 110, 0.22, 'sawtooth');
        this._burst(0.06, 2200, 1.5, 0.24);
        break;
      case 'break':
        this._burst(0.1, 1800 + Math.random() * 1200, 1.8, 0.28);
        this._tone(0.11, 520 * pitchBoost, 860 * pitchBoost, 0.16, 'triangle');
        break;
      case 'bonus':
        this._tone(0.1, 523, 659, 0.18, 'triangle', 0);
        this._tone(0.12, 659, 1046, 0.2, 'triangle', 0.07);
        break;
      case 'hazard':
        this._burst(0.24, 700, 0.9, 0.35, 'lowpass', 90);
        this._tone(0.22, 220, 75, 0.22, 'sawtooth');
        break;
      case 'loseLife':
        this._tone(0.32, 340, 95, 0.22, 'sawtooth');
        break;
      case 'victory':
        this._tone(0.12, 523, 523, 0.2, 'triangle', 0);
        this._tone(0.12, 659, 659, 0.2, 'triangle', 0.11);
        this._tone(0.14, 784, 784, 0.2, 'triangle', 0.22);
        this._tone(0.3, 1046, 1046, 0.24, 'triangle', 0.34);
        break;
      case 'reset':
        this._tone(0.14, 300, 620, 0.14, 'sine');
        break;
    }
  }
}
