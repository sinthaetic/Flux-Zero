import { load, save } from '../storage';

/** Genererat ljud (motor + effekter) via Web Audio. Startar först efter unlock() från ett tryck. */
export class AudioEngine {
  ctx: AudioContext | null = null;
  master!: GainNode;
  sfxBus!: GainNode;
  musicBus!: GainNode;
  sfxOn = load<boolean>('sfx', true);
  musicOn = load<boolean>('music', true);

  private noiseBuf!: AudioBuffer;
  private eng: { o1: OscillatorNode; o2: OscillatorNode; lp: BiquadFilterNode; g: GainNode; wind: GainNode; windF: BiquadFilterNode; src: AudioBufferSourceNode } | null = null;

  unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.9;
      this.master.connect(this.ctx.destination);
      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = this.sfxOn ? 1 : 0;
      this.sfxBus.connect(this.master);
      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = this.musicOn ? 1 : 0;
      this.musicBus.connect(this.master);
      const len = this.ctx.sampleRate * 2;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    void this.ctx.resume();
  }

  suspend(): void {
    void this.ctx?.suspend();
  }
  resume(): void {
    void this.ctx?.resume();
  }

  setSfx(on: boolean): void {
    this.sfxOn = on;
    save('sfx', on);
    if (this.ctx) this.sfxBus.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.03);
  }
  setMusic(on: boolean): void {
    this.musicOn = on;
    save('music', on);
    if (this.ctx) this.musicBus.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.05);
  }

  // ---- motor ----
  startEngine(): void {
    const c = this.ctx;
    if (!c || this.eng) return;
    const o1 = c.createOscillator();
    o1.type = 'sawtooth';
    const o2 = c.createOscillator();
    o2.type = 'square';
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 3;
    const g = c.createGain();
    g.gain.value = 0;
    o1.connect(lp);
    o2.connect(lp);
    lp.connect(g);
    g.connect(this.sfxBus);
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const windF = c.createBiquadFilter();
    windF.type = 'bandpass';
    windF.Q.value = 0.8;
    const wind = c.createGain();
    wind.gain.value = 0;
    src.connect(windF);
    windF.connect(wind);
    wind.connect(this.sfxBus);
    o1.start();
    o2.start();
    src.start();
    this.eng = { o1, o2, lp, g, wind, windF, src };
  }

  /** speed 0..1.6 (1 = grundfart), boost 0..1 */
  setEngine(speed: number, boost: number): void {
    const c = this.ctx;
    const e = this.eng;
    if (!c || !e) return;
    const t = c.currentTime;
    const f = 48 + speed * 70 + boost * 40;
    e.o1.frequency.setTargetAtTime(f, t, 0.05);
    e.o2.frequency.setTargetAtTime(f * 1.505, t, 0.05);
    // mjukare och tystare: lägre filter, lägre volym, och en långsam pulsering så det inte blir ett konstant tjut
    const pulse = 1 + 0.12 * Math.sin(t * 2.3) + 0.06 * Math.sin(t * 5.1);
    e.lp.frequency.setTargetAtTime(200 + speed * 420 + boost * 500, t, 0.1);
    e.g.gain.setTargetAtTime((0.008 + Math.min(1, speed) * 0.014 + boost * 0.016) * pulse, t, 0.08);
    e.windF.frequency.setTargetAtTime(450 + speed * 1500, t, 0.12);
    e.wind.gain.setTargetAtTime(Math.min(1.2, speed) * 0.022 + boost * 0.04, t, 0.12);
  }

  stopEngine(): void {
    const c = this.ctx;
    const e = this.eng;
    if (!c || !e) return;
    this.eng = null;
    const t = c.currentTime;
    e.g.gain.setTargetAtTime(0, t, 0.15);
    e.wind.gain.setTargetAtTime(0, t, 0.15);
    setTimeout(() => {
      e.o1.stop();
      e.o2.stop();
      e.src.stop();
    }, 800);
  }

  // ---- effekter ----
  private tone(freq: number, dur: number, type: OscillatorType, vol: number, when = 0, slideTo?: number): void {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime + when;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(this.sfxBus);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private noise(dur: number, f0: number, f1: number, vol: number, q = 1): void {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime;
    const s = c.createBufferSource();
    s.buffer = this.noiseBuf;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = q;
    bp.frequency.setValueAtTime(f0, t);
    bp.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.2);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(bp);
    bp.connect(g);
    g.connect(this.sfxBus);
    s.start(t);
    s.stop(t + dur + 0.05);
  }

  // ---- regn & åska ----
  private rainWash: { g: GainNode; lfoG: GainNode } | null = null;
  private lastDrop = 0;

  /**
   * Regn: enskilda droppar (korta, slumpade toner/sidor) i stället för konstant brus,
   * plus ett mycket lågt, långsamt svallande underlag. level 0..1.
   */
  setRain(level: number): void {
    const c = this.ctx;
    if (!c) return;
    if (!this.rainWash) {
      if (level < 0.02) return;
      const src = c.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 650;
      bp.Q.value = 0.6;
      const g = c.createGain();
      g.gain.value = 0;
      const lfo = c.createOscillator();
      lfo.frequency.value = 0.11;
      const lfoG = c.createGain();
      lfoG.gain.value = 0;
      lfo.connect(lfoG);
      lfoG.connect(g.gain);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.sfxBus);
      src.start();
      lfo.start();
      this.rainWash = { g, lfoG };
    }
    const t = c.currentTime;
    this.rainWash.g.gain.setTargetAtTime(level * 0.018, t, 0.4);
    this.rainWash.lfoG.gain.setTargetAtTime(level * 0.012, t, 0.4);
    // droppar: antal växer med regnstyrkan, tidpunkten är slumpad
    if (level < 0.05 || t - this.lastDrop < 0.03) return;
    const n = Math.min(4, Math.floor((t - this.lastDrop) * level * 22 + Math.random()));
    this.lastDrop = t;
    for (let i = 0; i < n; i++) this.drop(level, t + Math.random() * 0.03);
  }

  private drop(level: number, t: number): void {
    const c = this.ctx!;
    const s = c.createBufferSource();
    s.buffer = this.noiseBuf;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1800 + Math.random() * 4200;
    bp.Q.value = 4 + Math.random() * 6;
    const g = c.createGain();
    const v = (0.015 + Math.random() * 0.05) * (0.4 + level);
    const dur = 0.012 + Math.random() * 0.03;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(bp);
    bp.connect(g);
    if (typeof c.createStereoPanner === 'function') {
      const pan = c.createStereoPanner();
      pan.pan.value = Math.random() * 2 - 1;
      g.connect(pan);
      pan.connect(this.sfxBus);
    } else g.connect(this.sfxBus);
    s.start(t, Math.random() * 1.5);
    s.stop(t + dur + 0.02);
  }

  /** Åska: mullrande lågpassbrus efter en fördröjning (ljud går långsammare än ljus). */
  thunder(delay: number, power: number): void {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime + delay;
    const s = c.createBufferSource();
    s.buffer = this.noiseBuf;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(420, t);
    lp.frequency.exponentialRampToValueAtTime(70, t + 3.2);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.9 * power, t + 0.12);
    g.gain.setTargetAtTime(0.35 * power, t + 0.2, 0.4);
    g.gain.setTargetAtTime(0.0001, t + 1.3, 0.8);
    s.connect(lp);
    lp.connect(g);
    g.connect(this.sfxBus);
    s.start(t);
    s.stop(t + 4.2);
  }

  boostSfx(): void {
    this.noise(1.1, 300, 5200, 0.35, 0.9);
    this.tone(180, 0.7, 'sawtooth', 0.08, 0, 700);
  }
  beep(final = false): void {
    this.tone(final ? 880 : 440, final ? 0.5 : 0.18, 'square', 0.12);
  }
  lapSfx(): void {
    [660, 880].forEach((f, i) => this.tone(f, 0.18, 'triangle', 0.16, i * 0.09));
  }
  finishSfx(): void {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.35, 'triangle', 0.16, i * 0.11));
    this.tone(262, 1.1, 'sawtooth', 0.06, 0.3);
  }
  recordSfx(): void {
    [784, 988, 1175, 1568, 1175, 1568].forEach((f, i) => this.tone(f, 0.22, 'square', 0.09, i * 0.09));
  }
  pickupSfx(): void {
    [880, 1320].forEach((f, i) => this.tone(f, 0.12, 'square', 0.1, i * 0.07));
  }
  fireSfx(): void {
    this.noise(0.4, 2400, 300, 0.3, 1.2);
    this.tone(500, 0.25, 'sawtooth', 0.07, 0, 150);
  }
  hitSfx(): void {
    this.noise(0.28, 900, 120, 0.5, 0.6);
    this.tone(90, 0.25, 'sine', 0.3, 0, 40);
  }
}
