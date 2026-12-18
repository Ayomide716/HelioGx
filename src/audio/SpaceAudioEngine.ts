/**
 * 100% procedural Web Audio API soundscape for HeliosXR (zero external audio files).
 * Synthesizes a subtle deep-space harmonic drone, telemetry selection chimes,
 * Hohmann mission ignition cues, and dynamic atmospheric wind during Dive Mode.
 */
export class SpaceAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private diveGain: GainNode | null = null;
  private diveFilter: BiquadFilterNode | null = null;
  private enabled = false;

  isEnabled(): boolean {
    return this.enabled;
  }

  toggle(): boolean {
    this.setEnabled(!this.enabled);
    return this.enabled;
  }

  setEnabled(next: boolean) {
    this.enabled = next;
    if (next) {
      this.ensureInitialized();
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume();
      }
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(0.24, this.ctx.currentTime, 0.25);
      }
    } else if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(0.0, this.ctx.currentTime, 0.15);
    }
  }

  private ensureInitialized() {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);

    // Deep cosmic harmonic pad (C2 + G2 + D3 detuned sine/triangle)
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 260;
    padFilter.Q.value = 1.4;

    const padGain = ctx.createGain();
    padGain.gain.value = 0.28;
    padFilter.connect(padGain);
    padGain.connect(master);

    const freqs = [65.41, 98.0, 146.83, 65.72];
    for (let i = 0; i < freqs.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.value = freqs[i];
      const oscGain = ctx.createGain();
      oscGain.gain.value = i === 2 ? 0.12 : 0.28;
      osc.connect(oscGain);
      oscGain.connect(padFilter);
      osc.start();
    }

    // Filtered pink-ish noise buffer for atmospheric wind rush during Dive Mode
    const bufLen = ctx.sampleRate * 2;
    const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < bufLen; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2) * 0.65;
    }

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;
    noiseSrc.loop = true;

    const diveFilter = ctx.createBiquadFilter();
    diveFilter.type = 'bandpass';
    diveFilter.frequency.value = 340;
    diveFilter.Q.value = 1.8;

    const diveGain = ctx.createGain();
    diveGain.gain.value = 0.0;

    noiseSrc.connect(diveFilter);
    diveFilter.connect(diveGain);
    diveGain.connect(master);
    noiseSrc.start();

    this.ctx = ctx;
    this.masterGain = master;
    this.diveFilter = diveFilter;
    this.diveGain = diveGain;
  }

  setDiveIntensity(intensity: number) {
    if (!this.ctx || !this.diveGain || !this.diveFilter || !this.enabled) return;
    const clamped = Math.max(0, Math.min(1, intensity));
    const now = this.ctx.currentTime;
    this.diveGain.gain.setTargetAtTime(clamped * 0.42, now, 0.3);
    this.diveFilter.frequency.setTargetAtTime(240 + clamped * 540, now, 0.3);
  }

  playSelectChime(visualRadius = 0.8) {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const baseFreq = Math.max(260, Math.min(880, 620 - visualRadius * 110));

    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.25, now + 0.14);

    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(0.18, now + 0.02);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.42);

    osc.connect(env);
    env.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.45);
  }

  playLaunchCue() {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const notes = [392.0, 523.25, 659.25];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      const t = now + idx * 0.07;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      env.gain.setValueAtTime(0.001, t);
      env.gain.linearRampToValueAtTime(0.16, t + 0.02);
      env.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
      osc.connect(env);
      env.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.42);
    });
  }

  dispose() {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.masterGain = null;
    this.diveGain = null;
    this.diveFilter = null;
  }
}
