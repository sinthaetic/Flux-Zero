import { load, save } from '../storage';

/** Genererat ljud (motor + effekter) via Web Audio. Startar först efter unlock() från ett tryck. */
/** Motorkaraktär per skepp: lätta svävare vinande och luftiga, tunga skepp mullrande och dova. */
export interface EngineProfile {
  f0: number; fk: number; fb: number; // grundton, per fartenhet, per boost
  t1: OscillatorType; t2: OscillatorType; ratio: number;
  sub: number; // djup sinus en oktav under (0..)
  whine: number; whineK: number; // högt vin (gain, frekvensmultipel)
  cut0: number; cutK: number; cutB: number; // lågpass
  vol: number; wind: number; windF: number;
  lfoHz: number; lfoD: number; // pulsering / tuggande (0 = ingen)
}
const P = (o: Partial<EngineProfile>): EngineProfile => ({ f0: 48, fk: 70, fb: 40, t1: 'sawtooth', t2: 'square', ratio: 1.505, sub: 0, whine: 0, whineK: 3, cut0: 200, cutK: 420, cutB: 500, vol: 1, wind: 1, windF: 1, lfoHz: 0, lfoD: 0, ...o });
export const ENGINE_PROFILES: Record<string, EngineProfile> = {
  vektor: P({}),
  // lätta: höga, svävande vin med mycket luft
  kestrel: P({ f0: 66, fk: 95, fb: 55, t1: 'triangle', t2: 'sine', ratio: 2.0, whine: 0.9, whineK: 4, cut0: 420, cutK: 900, cutB: 800, vol: 0.9, wind: 1.35, windF: 1.3 }),
  shard: P({ f0: 58, fk: 85, fb: 50, t1: 'square', t2: 'sawtooth', ratio: 1.01, whine: 0.5, whineK: 3, cut0: 300, cutK: 700, cutB: 700, lfoHz: 26, lfoD: 0.28, wind: 1.15 }),
  helix: P({ f0: 74, fk: 120, fb: 60, t1: 'sawtooth', t2: 'sine', ratio: 2.0, whine: 1.4, whineK: 2.5, cut0: 380, cutK: 800, cutB: 700, vol: 0.9, wind: 1.1, windF: 1.2 }),
  // smygande: djup, nästan tyst
  corvid: P({ f0: 36, fk: 50, fb: 30, t1: 'sine', t2: 'triangle', ratio: 1.5, sub: 1.1, cut0: 140, cutK: 260, cutB: 300, vol: 0.75, wind: 0.6, windF: 0.8 }),
  // tunga: lågt, tuggande motormuller
  bastion: P({ f0: 34, fk: 40, fb: 28, t1: 'sawtooth', t2: 'square', ratio: 1.5, sub: 1.0, cut0: 150, cutK: 280, cutB: 380, vol: 1.25, wind: 0.7, windF: 0.8, lfoHz: 5.5, lfoD: 0.22 }),
  mammoth: P({ f0: 29, fk: 34, fb: 24, t1: 'sawtooth', t2: 'square', ratio: 1.498, sub: 1.5, cut0: 120, cutK: 230, cutB: 300, vol: 1.45, wind: 0.6, windF: 0.7, lfoHz: 7, lfoD: 0.34 }),
  // hetsig: spottande, rasande
  ember: P({ f0: 42, fk: 62, fb: 70, t1: 'sawtooth', t2: 'sawtooth', ratio: 1.02, sub: 0.6, cut0: 190, cutK: 520, cutB: 900, vol: 1.2, wind: 0.9, lfoHz: 15, lfoD: 0.3 }),
};

export class AudioEngine {
  ctx: AudioContext | null = null;
  master!: GainNode;
  sfxBus!: GainNode;
  musicBus!: GainNode;
  sfxOn = load<boolean>('sfx', true);
  musicOn = load<boolean>('music', true);

  private noiseBuf!: AudioBuffer;
  private eng: {
    o1: OscillatorNode; o2: OscillatorNode; sub: OscillatorNode; wh: OscillatorNode; lfo: OscillatorNode;
    lp: BiquadFilterNode; g: GainNode; subG: GainNode; whG: GainNode; trem: GainNode; lfoG: GainNode;
    wind: GainNode; windF: BiquadFilterNode; src: AudioBufferSourceNode; p: EngineProfile;
  } | null = null;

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
  startEngine(shipId = 'vektor'): void {
    const c = this.ctx;
    if (!c) return;
    if (this.eng) this.killEngine(true);
    const p = ENGINE_PROFILES[shipId] ?? ENGINE_PROFILES.vektor;
    const o1 = c.createOscillator();
    o1.type = p.t1;
    const o2 = c.createOscillator();
    o2.type = p.t2;
    const sub = c.createOscillator();
    sub.type = 'sine';
    const wh = c.createOscillator();
    wh.type = 'sine';
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 3;
    const trem = c.createGain();
    trem.gain.value = 1 - p.lfoD * 0.5;
    const lfo = c.createOscillator();
    lfo.frequency.value = p.lfoHz || 1;
    const lfoG = c.createGain();
    lfoG.gain.value = p.lfoHz ? p.lfoD * 0.5 : 0;
    lfo.connect(lfoG);
    lfoG.connect(trem.gain);
    const g = c.createGain();
    g.gain.value = 0;
    const subG = c.createGain();
    subG.gain.value = 0;
    const whG = c.createGain();
    whG.gain.value = 0;
    o1.connect(lp);
    o2.connect(lp);
    lp.connect(trem);
    sub.connect(subG);
    subG.connect(trem);
    trem.connect(g);
    wh.connect(whG);
    whG.connect(g);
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
    for (const o of [o1, o2, sub, wh, lfo]) o.start();
    src.start();
    this.eng = { o1, o2, sub, wh, lfo, lp, g, subG, whG, trem, lfoG, wind, windF, src, p };
  }

  /** speed 0..1.6 (1 = grundfart), boost 0..1, thr = gaspådrag (broms ≈ 0,1, marsch ≈ 0,7, boost ≈ 1,5) */
  setEngine(speed: number, boost: number, thr = 0.7, braking = false): void {
    const c = this.ctx;
    const e = this.eng;
    if (!c || !e) return;
    const t = c.currentTime;
    const p = e.p;
    // belastning: motorn "tar i" vid gas och boost, släpper vid broms
    const load = Math.max(0, Math.min(1.3, thr / 1.4));
    const rise = thr > this.lastThr; // snabbt upp, mjukare ner
    this.lastThr = thr;
    const tc = rise ? 0.04 : 0.12;
    const f = (p.f0 + speed * p.fk + boost * p.fb) * (0.9 + load * 0.14) * (braking ? 0.93 : 1);
    e.o1.frequency.setTargetAtTime(f, t, tc);
    e.o2.frequency.setTargetAtTime(f * p.ratio, t, tc);
    e.sub.frequency.setTargetAtTime(f * 0.5, t, tc + 0.01);
    e.wh.frequency.setTargetAtTime(f * p.whineK * (1 + boost * 0.15), t, tc + 0.01);
    // mjukare och tystare: lägre filter, lägre volym, och en långsam pulsering så det inte blir ett konstant tjut
    const pulse = 1 + 0.12 * Math.sin(t * 2.3) + 0.06 * Math.sin(t * 5.1);
    // broms: dovt och dämpat (filtret stängs), gas/boost: öppet och morrande
    e.lp.frequency.setTargetAtTime((p.cut0 + speed * p.cutK + boost * p.cutB) * (0.4 + load * 0.75), t, rise ? 0.05 : 0.14);
    const vol = (0.008 + Math.min(1, speed) * 0.014 + boost * 0.016) * pulse * p.vol * (0.55 + load * 0.55);
    e.g.gain.setTargetAtTime(vol, t, rise ? 0.05 : 0.12);
    e.subG.gain.setTargetAtTime(p.sub * 1.4 * (0.7 + load * 0.4), t, 0.1);
    e.whG.gain.setTargetAtTime(p.whine * (0.15 + Math.min(1.2, speed) * 0.5 + boost * 0.4) * 0.6 * (0.35 + load * 0.75), t, 0.1);
    e.windF.frequency.setTargetAtTime((450 + speed * 1500) * p.windF, t, 0.12);
    e.wind.gain.setTargetAtTime((Math.min(1.2, speed) * 0.022 + boost * 0.04) * p.wind, t, 0.12);
  }
  private lastThr = 0.7;

  stopEngine(): void {
    this.killEngine(false);
  }

  private killEngine(now: boolean): void {
    const c = this.ctx;
    const e = this.eng;
    if (!c || !e) return;
    this.eng = null;
    const t = c.currentTime;
    e.g.gain.setTargetAtTime(0, t, now ? 0.02 : 0.15);
    e.wind.gain.setTargetAtTime(0, t, now ? 0.02 : 0.15);
    setTimeout(() => {
      for (const o of [e.o1, e.o2, e.sub, e.wh, e.lfo]) o.stop();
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
