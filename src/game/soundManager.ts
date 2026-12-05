export class IslandSoundManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sizzleGain: GainNode | null = null;
  private waterGain: GainNode | null = null;
  private enabled = true;
  private initialized = false;
  private sizzlePulseTimer = 0;

  isEnabled(): boolean {
    return this.enabled;
  }

  unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.enabled ? 0.75 : 0;
    this.masterGain.connect(this.ctx.destination);

    // 3-second looping white noise buffer
    const bufferSize = this.ctx.sampleRate * 3;
    const noiseBuffer = this.ctx.createBuffer(
      1,
      bufferSize,
      this.ctx.sampleRate,
    );
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    // 1. Fountain babbling brook ambient sound (Bandpass 700Hz)
    const waterSource = this.ctx.createBufferSource();
    waterSource.buffer = noiseBuffer;
    waterSource.loop = true;

    const waterFilter = this.ctx.createBiquadFilter();
    waterFilter.type = 'bandpass';
    waterFilter.frequency.value = 700;
    waterFilter.Q.value = 1.6;

    this.waterGain = this.ctx.createGain();
    this.waterGain.gain.value = 0.032;

    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = 0.35;
    lfoGain.gain.value = 0.012;
    lfo.connect(lfoGain);
    lfoGain.connect(this.waterGain.gain);
    lfo.start();

    waterSource.connect(waterFilter);
    waterFilter.connect(this.waterGain);
    this.waterGain.connect(this.masterGain);
    waterSource.start();

    // 2. Cooking pan sizzle loop (Highpass 2500Hz)
    const sizzleSource = this.ctx.createBufferSource();
    sizzleSource.buffer = noiseBuffer;
    sizzleSource.loop = true;

    const sizzleFilter = this.ctx.createBiquadFilter();
    sizzleFilter.type = 'highpass';
    sizzleFilter.frequency.value = 2500;

    this.sizzleGain = this.ctx.createGain();
    this.sizzleGain.gain.value = 0;

    sizzleSource.connect(sizzleFilter);
    sizzleFilter.connect(this.sizzleGain);
    this.sizzleGain.connect(this.masterGain);
    sizzleSource.start();

    this.initialized = true;
  }

  toggle(): boolean {
    this.enabled = !this.enabled;
    this.unlock();
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.enabled ? 0.75 : 0,
        this.ctx.currentTime,
        0.05,
      );
    }
    return this.enabled;
  }

  updateSizzle(isCooking: boolean, dt: number): void {
    if (!this.initialized || !this.sizzleGain || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (!isCooking || !this.enabled) {
      this.sizzleGain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }
    this.sizzlePulseTimer -= dt;
    if (this.sizzlePulseTimer <= 0) {
      this.sizzlePulseTimer = 0.045 + Math.random() * 0.08;
      const peak = 0.025 + Math.random() * 0.055;
      this.sizzleGain.gain.setTargetAtTime(peak, now, 0.012);
    }
  }

  playPlant(): void {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(290, now);
    osc.frequency.exponentialRampToValueAtTime(460, now + 0.09);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  playHarvest(): void {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.14);
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  playCookDone(): void {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    [784, 1046.5].forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.09);
      gain.gain.setValueAtTime(0.12, now + idx * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.25);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 0.27);
    });
  }

  playCoin(): void {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const notes = [
      { freq: 1318.5, start: 0, dur: 0.12 },
      { freq: 1760.0, start: 0.075, dur: 0.28 },
    ];
    notes.forEach((n) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.freq, now + n.start);
      gain.gain.setValueAtTime(0.18, now + n.start);
      gain.gain.exponentialRampToValueAtTime(0.001, now + n.start + n.dur);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + n.start);
      osc.stop(now + n.start + n.dur + 0.02);
    });
  }

  playExpansion(): void {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const arpeggio = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    arpeggio.forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + i * 0.085;
      const osc = this.ctx.createOscillator();
      const oscOver = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      oscOver.type = 'triangle';
      oscOver.frequency.setValueAtTime(freq * 2, t);

      gain.gain.setValueAtTime(0.16, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);

      const overGain = this.ctx.createGain();
      overGain.gain.value = 0.03;

      osc.connect(gain);
      oscOver.connect(overGain);
      overGain.connect(gain);
      gain.connect(this.masterGain);

      osc.start(t);
      oscOver.start(t);
      osc.stop(t + 0.48);
      oscOver.stop(t + 0.48);
    });
  }

  playAchievement(): void {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const chord = [587.33, 739.99, 880.0, 1174.66];
    chord.forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + i * 0.07;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.16, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.52);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.55);
    });
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.initialized = false;
    this.masterGain = null;
    this.sizzleGain = null;
    this.waterGain = null;
  }
}
