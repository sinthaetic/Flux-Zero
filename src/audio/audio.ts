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

  // ---- modern effektkedja: kompressor + kort rumsklang + lätt dist ----
  private fx: { in: GainNode; verb: GainNode; grit: GainNode } | null = null;
  private chain(): { in: GainNode; verb: GainNode; grit: GainNode } | null {
    const c = this.ctx;
    if (!c) return null;
    if (this.fx) return this.fx;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 8;
    comp.ratio.value = 5;
    comp.attack.value = 0.002;
    comp.release.value = 0.12;
    comp.connect(this.sfxBus);
    const inp = c.createGain();
    inp.connect(comp);
    // syntetisk impuls: kort, mörk, metallisk hall
    const len = Math.floor(c.sampleRate * 0.9);
    const ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const k = i / len;
        lp += ((Math.random() * 2 - 1) - lp) * (0.55 - k * 0.4);
        d[i] = lp * Math.pow(1 - k, 2.6);
      }
    }
    const conv = c.createConvolver();
    conv.buffer = ir;
    const verb = c.createGain();
    verb.gain.value = 0.32;
    verb.connect(conv);
    conv.connect(comp);
    const shaper = c.createWaveShaper();
    const n = 1024, curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      curve[i] = Math.tanh(x * 3.2) / Math.tanh(3.2);
    }
    shaper.curve = curve;
    shaper.oversample = '2x';
    const grit = c.createGain();
    grit.connect(shaper);
    shaper.connect(inp);
    shaper.connect(verb);
    this.fx = { in: inp, verb, grit };
    return this.fx;
  }

  private env(g: GainNode, t: number, vol: number, att: number, dur: number): void {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + Math.max(0.001, att));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }
  private route(g: GainNode, wet: number, grit = false): void {
    const f = this.fx!;
    g.connect(grit ? f.grit : f.in);
    if (wet > 0 && !grit) {
      const w = this.ctx!.createGain();
      w.gain.value = wet;
      g.connect(w);
      w.connect(f.verb);
    }
  }
  /** oscillator med tonhöjdsfall och valfritt lågpass */
  private osc(o: {
    f: number; f1?: number; dur: number; vol: number; type?: OscillatorType; when?: number; att?: number;
    drop?: number; lp?: number; lp1?: number; wet?: number; grit?: boolean; detune?: number;
  }): void {
    const c = this.ctx;
    if (!c || !this.chain()) return;
    const t = c.currentTime + (o.when ?? 0);
    const s = c.createOscillator();
    s.type = o.type ?? 'sine';
    if (o.detune) s.detune.value = o.detune;
    s.frequency.setValueAtTime(o.f, t);
    if (o.f1) s.frequency.exponentialRampToValueAtTime(o.f1, t + (o.drop ?? o.dur));
    const g = c.createGain();
    this.env(g, t, o.vol, o.att ?? 0.003, o.dur);
    let node: AudioNode = s;
    if (o.lp) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.Q.value = 0.8;
      f.frequency.setValueAtTime(o.lp, t);
      if (o.lp1) f.frequency.exponentialRampToValueAtTime(o.lp1, t + o.dur);
      node.connect(f);
      node = f;
    }
    node.connect(g);
    this.route(g, o.wet ?? 0.2, o.grit);
    s.start(t);
    s.stop(t + o.dur + 0.05);
  }
  /** filtrerat brus */
  private nz(o: {
    dur: number; vol: number; f: number; f1?: number; type?: BiquadFilterType; q?: number; when?: number; att?: number;
    wet?: number; grit?: boolean; rate?: number;
  }): void {
    const c = this.ctx;
    if (!c || !this.chain()) return;
    const t = c.currentTime + (o.when ?? 0);
    const s = c.createBufferSource();
    s.buffer = this.noiseBuf;
    s.playbackRate.value = o.rate ?? 1;
    const f = c.createBiquadFilter();
    f.type = o.type ?? 'bandpass';
    f.Q.value = o.q ?? 0.9;
    f.frequency.setValueAtTime(o.f, t);
    if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, t + o.dur);
    const g = c.createGain();
    this.env(g, t, o.vol, o.att ?? 0.002, o.dur);
    s.connect(f);
    f.connect(g);
    this.route(g, o.wet ?? 0.25, o.grit);
    s.start(t, Math.random() * 1.5);
    s.stop(t + o.dur + 0.05);
  }
  /** FM-ton: elektriska/metalliska klanger */
  private fm(o: { f: number; f1?: number; ratio: number; index: number; dur: number; vol: number; when?: number; wet?: number; att?: number }): void {
    const c = this.ctx;
    if (!c || !this.chain()) return;
    const t = c.currentTime + (o.when ?? 0);
    const car = c.createOscillator();
    const mod = c.createOscillator();
    const mg = c.createGain();
    car.frequency.setValueAtTime(o.f, t);
    mod.frequency.setValueAtTime(o.f * o.ratio, t);
    if (o.f1) {
      car.frequency.exponentialRampToValueAtTime(o.f1, t + o.dur);
      mod.frequency.exponentialRampToValueAtTime(o.f1 * o.ratio, t + o.dur);
    }
    mg.gain.setValueAtTime(o.f * o.index, t);
    mg.gain.exponentialRampToValueAtTime(o.f * o.index * 0.05 + 1, t + o.dur);
    mod.connect(mg);
    mg.connect(car.frequency);
    const g = c.createGain();
    this.env(g, t, o.vol, o.att ?? 0.002, o.dur);
    car.connect(g);
    this.route(g, o.wet ?? 0.3);
    car.start(t);
    mod.start(t);
    car.stop(t + o.dur + 0.05);
    mod.stop(t + o.dur + 0.05);
  }
  /** kort slag i bröstet: sinus med snabbt tonhöjdsfall */
  private kick(f0: number, f1: number, dur: number, vol: number, when = 0): void {
    this.osc({ f: f0, f1, drop: dur * 0.45, dur, vol, when, att: 0.001, wet: 0.05 });
  }

  /** jetsug: högpassat brus genom en svepande kamfilter-flanger, ingen bas */
  private jet(o: { dur: number; vol: number; d0: number; d1: number; hp: number; when?: number; att?: number; wet?: number }): void {
    const c = this.ctx;
    if (!c || !this.chain()) return;
    const t = c.currentTime + (o.when ?? 0);
    const s = c.createBufferSource();
    s.buffer = this.noiseBuf;
    const hp = c.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = o.hp;
    hp.Q.value = 0.7;
    const dl = c.createDelay(0.05);
    dl.delayTime.setValueAtTime(o.d0, t);
    dl.delayTime.exponentialRampToValueAtTime(o.d1, t + o.dur);
    const fb = c.createGain();
    fb.gain.value = 0.72;
    const g = c.createGain();
    this.env(g, t, o.vol, o.att ?? 0.05, o.dur);
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 6500;
    lp.Q.value = 0.5;
    s.connect(lp);
    lp.connect(hp);
    hp.connect(g);
    hp.connect(dl);
    dl.connect(fb);
    fb.connect(dl);
    dl.connect(g);
    this.route(g, o.wet ?? 0.3);
    s.start(t, Math.random() * 1.5);
    s.stop(t + o.dur + 0.05);
  }
  /** elektriskt sprak: täta, slumpade högfrekventa knäppar */
  private crackle(dur: number, vol: number, rate: number, when = 0, lo = 2500, hi = 7000): void {
    let tt = 0;
    while (tt < dur) {
      const k = 1 - tt / dur;
      this.nz({ dur: 0.008 + Math.random() * 0.018, vol: vol * (0.4 + Math.random() * 0.6) * k + 0.001, f: lo + Math.random() * (hi - lo), q: 3, when: when + tt, wet: 0.35 });
      tt += (0.4 + Math.random() * 1.2) / rate;
    }
  }

  boostSfx(): void {
    // mjukt, mörkt sug som drar upp i mellanregistret och smälter ihop med motorn
    const c = this.ctx;
    if (!c || !this.chain()) return;
    const t = c.currentTime;
    const s = c.createBufferSource();
    s.buffer = this.noiseBuf;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 0.8;
    bp.frequency.setValueAtTime(450, t);
    bp.frequency.exponentialRampToValueAtTime(1500, t + 0.45);
    bp.frequency.exponentialRampToValueAtTime(900, t + 1.1);
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2400;
    lp.Q.value = 0.5;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22, t + 0.12);
    g.gain.setTargetAtTime(0.0001, t + 0.35, 0.22);
    s.connect(bp);
    bp.connect(lp);
    lp.connect(g);
    this.route(g, 0.15);
    s.start(t, Math.random() * 1.5);
    s.stop(t + 1.6);
    // lite luft ovanpå, svag
    this.nz({ dur: 0.7, vol: 0.035, f: 3000, q: 0.7, att: 0.1, wet: 0.2 });
    // mjuk stigande överton, nästan dold under suget
    for (const d of [-8, 8]) this.osc({ f: 420, f1: 760, drop: 0.4, dur: 0.75, vol: 0.022, type: 'triangle', detune: d, lp: 1600, att: 0.1, wet: 0.2 });
  }
  beep(final = false): void {
    // mjuk, glasig nedräkningston
    const f = final ? 1046.5 : 523.25;
    this.fm({ f, ratio: 2, index: 0.9, dur: final ? 0.9 : 0.35, vol: 0.16, wet: 0.45, att: 0.004 });
    this.osc({ f: f / 2, dur: final ? 0.7 : 0.25, vol: 0.08, type: 'triangle', wet: 0.3 });
    if (final) this.osc({ f: f * 1.5, dur: 0.8, vol: 0.06, wet: 0.5, when: 0.02 });
  }
  lapSfx(): void {
    [783.99, 1174.66].forEach((f, i) => this.fm({ f, ratio: 3.01, index: 0.6, dur: 0.5, vol: 0.12, when: i * 0.08, wet: 0.5 }));
  }
  finishSfx(): void {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.fm({ f, ratio: 2, index: 0.7, dur: 0.9, vol: 0.11, when: i * 0.1, wet: 0.55 }));
    for (const d of [-10, 10]) this.osc({ f: 130.8, dur: 1.6, vol: 0.06, type: 'sawtooth', detune: d, lp: 600, lp1: 2400, att: 0.3, when: 0.3, wet: 0.5 });
  }
  recordSfx(): void {
    [783.99, 987.77, 1174.66, 1567.98].forEach((f, i) => this.fm({ f, ratio: 3.01, index: 0.8, dur: 0.7, vol: 0.1, when: i * 0.09, wet: 0.55 }));
    this.nz({ dur: 1.2, vol: 0.06, f: 7000, type: 'highpass', att: 0.3, when: 0.2, wet: 0.6 });
  }
  pickupSfx(): void {
    // laddning: kort digitalt "lås" + glittrig klang
    this.fm({ f: 1318.5, ratio: 1.5, index: 1.2, dur: 0.22, vol: 0.1, wet: 0.35 });
    this.fm({ f: 1975.5, ratio: 1.5, index: 0.8, dur: 0.35, vol: 0.08, when: 0.06, wet: 0.45 });
    this.nz({ dur: 0.08, vol: 0.08, f: 6000, type: 'highpass', wet: 0.2 });
  }
  fireSfx(item?: string): void {
    if (item === 'pulse') {
      // plasmaskott: skarpt knäpp + stigande, ljus laddningston + sprak
      this.nz({ dur: 0.025, vol: 0.4, f: 4000, type: 'highpass', wet: 0.1 });
      this.jet({ dur: 0.35, vol: 0.24, d0: 0.004, d1: 0.0004, hp: 1500, att: 0.005, wet: 0.35 });
      this.nz({ dur: 0.25, vol: 0.3, f: 1200, f1: 2600, q: 1.6, att: 0.004, wet: 0.35 });
      this.osc({ f: 700, f1: 1800, drop: 0.12, dur: 0.22, vol: 0.08, type: 'sawtooth', lp: 5000, wet: 0.4 });
      this.crackle(0.3, 0.3, 70);
    } else if (item === 'mine') {
      // metalliskt klonk när minan släpps
      [412, 1093, 1817, 2911].forEach((f, i) => this.osc({ f, dur: 0.35 - i * 0.05, vol: 0.08 - i * 0.012, wet: 0.35 }));
      this.nz({ dur: 0.06, vol: 0.25, f: 2500, q: 1.5, wet: 0.2 });
      this.kick(110, 50, 0.14, 0.35);
    } else if (item === 'shield') {
      // sköld: stigande skimmer
      for (const d of [-12, 0, 12]) this.osc({ f: 220, f1: 440, dur: 0.7, vol: 0.06, type: 'sawtooth', detune: d, lp: 400, lp1: 5000, att: 0.06, wet: 0.5 });
      this.fm({ f: 880, f1: 1760, ratio: 2.01, index: 1.5, dur: 0.6, vol: 0.06, att: 0.05, wet: 0.6 });
    } else {
      // missil: tändknall + raketsug som drar iväg
      this.nz({ dur: 0.05, vol: 0.45, f: 3000, type: 'highpass', wet: 0.1 });
      this.kick(150, 42, 0.2, 0.6);
      this.nz({ dur: 0.75, vol: 0.32, f: 2400, f1: 500, type: 'lowpass', q: 0.7, att: 0.02, wet: 0.35, grit: true });
      this.nz({ dur: 0.6, vol: 0.14, f: 5000, f1: 1500, q: 1.2, att: 0.04, wet: 0.4 });
    }
  }
  /** explosion: knäck + djupt slag + mullrande, lätt distat brus + hall */
explodeSfx(size = 1): void {
    // missil: skarp, ljus detonation + splitter
    this.nz({ dur: 0.04, vol: 0.6 * size, f: 1800, type: 'highpass', wet: 0.2 });
    this.kick(110, 45, 0.22, 0.7 * size);
    this.nz({ dur: 0.7, vol: 0.42 * size, f: 2600, type: 'lowpass', q: 0.5, att: 0.003, wet: 0.5, grit: true });
    this.nz({ dur: 0.45, vol: 0.16 * size, f: 5000, type: 'highpass', wet: 0.45, when: 0.01 });
    this.crackle(0.6, 0.14 * size, 45, 0.08, 1500, 6000);
  }
  /** mina: tung, djup sprängning med lång mullring och metalliskt eko */
  mineBoomSfx(): void {
    this.nz({ dur: 0.02, vol: 0.3, f: 3000, type: 'highpass', wet: 0.1 });
    this.osc({ f: 48, dur: 0.6, vol: 0.75, att: 0.004, wet: 0.05 });
    this.nz({ dur: 1.5, vol: 0.55, f: 520, type: 'lowpass', q: 0.5, att: 0.01, wet: 0.55, grit: true, rate: 0.5 });
    this.nz({ dur: 0.9, vol: 0.14, f: 1800, q: 0.7, att: 0.02, wet: 0.6 });
    [311, 847, 1529, 2389].forEach((f, i) => this.osc({ f, dur: 1.1 - i * 0.2, vol: 0.035 - i * 0.007, att: 0.004, wet: 0.7, when: 0.01 }));
  }
  /** pulsträff: elektrisk stöt med sprakande svans */
shockSfx(): void {
    // pulsträff: kraftig ljusbåge – vit smäll, sprakande gnistregn, elektriskt surr
    this.nz({ dur: 0.04, vol: 0.6, f: 1500, type: 'highpass', wet: 0.2 });
    this.osc({ f: 55, dur: 0.22, vol: 0.4, att: 0.002, wet: 0.05 });
    this.crackle(0.7, 0.32, 110, 0.02, 2000, 9000);
    this.jet({ dur: 0.6, vol: 0.2, d0: 0.0011, d1: 0.0028, hp: 1800, att: 0.005, wet: 0.45 });
    this.osc({ f: 120, dur: 0.45, vol: 0.05, type: 'sawtooth', lp: 3500, lp1: 900, grit: true });
  }
  private lastImpact = -1;
  /** vägg/krock: dov, kort duns med lite metall – inget gnissel */
  impactSfx(hard = 1): void {
    const c = this.ctx;
    if (!c) return;
    // väggskrap ger många träffar i rad: spela högst ett ljud per 0,2 s
    if (c.currentTime - this.lastImpact < 0.2) return;
    this.lastImpact = c.currentTime;
    const v = 0.6 + 0.4 * hard;
    this.kick(160, 80, 0.09, 0.36 * v);
    this.nz({ dur: 0.16, vol: 0.3 * v, f: 1500, type: 'lowpass', q: 0.6, att: 0.002, wet: 0.12 });
    [430, 1010].forEach((f, i) => this.osc({ f, dur: 0.14 - i * 0.04, vol: (0.025 - i * 0.01) * v, wet: 0.15 }));
  }
  /** landning: dovt, kort tryck */
  landSfx(): void {
    this.kick(80, 38, 0.12, 0.45);
    this.nz({ dur: 0.12, vol: 0.18, f: 700, f1: 200, type: 'lowpass', wet: 0.1 });
  }
hitSfx(item?: string): void {
    if (item === 'pulse') this.shockSfx();
    else if (item === 'mine') this.mineBoomSfx();
    else this.explodeSfx(1);
  }
}
