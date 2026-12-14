import { load, save } from '../storage';

/** Färdiga CC0-ljud (Kenney, rubberduck/OpenGameArt, se public/sfx/CREDITS.txt) – valda av användaren.
 *  Platser utan fil använder de genererade effekterna. */
type SfxSlot = 'boost' | 'boostPad' | 'wall' | 'pulseFire' | 'pulseHit' | 'missileFire' | 'missileHit' | 'mineHit' | 'shield';
const SFX_FILE: Partial<Record<SfxSlot, string>> = {
  boost: 'thrusterFire_004',
  boostPad: 'sfx_06b',
  wall: 'impactMetal_002',
  pulseFire: 'laserLarge_000',
  pulseHit: 'sfx_14b',
  missileHit: 'explosionCrunch_000',
  shield: 'teleport_02',
};
const SFX_GAIN: Record<SfxSlot, number> = { boost: 0.2, boostPad: 0.18, wall: 0.32, pulseFire: 0.35, pulseHit: 0.38, missileFire: 0.35, missileHit: 0.42, mineHit: 0.5, shield: 0.35 };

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

  private bufs = new Map<string, AudioBuffer | null>();
  private loadSample(name: string): void {
    const c = this.ctx;
    if (!c || this.bufs.has(name)) return;
    this.bufs.set(name, null);
    fetch(`${import.meta.env.BASE_URL}sfx/${name}.mp3`)
      .then((r) => r.arrayBuffer())
      .then((ab) => c.decodeAudioData(ab))
      .then((b) => this.bufs.set(name, b))
      .catch(() => this.bufs.delete(name));
  }
  /** spelar platsens färdiga ljud om det är laddat; annars false (genererat ljud används) */
  private sample(slot: SfxSlot, vol = 1, o: { rate?: number; len?: number; lp?: number } = {}): boolean {
    const c = this.ctx;
    const name = SFX_FILE[slot];
    if (!c || !name || !this.chain()) return false;
    const b = this.bufs.get(name);
    if (!b) {
      this.loadSample(name);
      return false;
    }
    const t = c.currentTime;
    const s = c.createBufferSource();
    s.buffer = b;
    s.playbackRate.value = (o.rate ?? 1) * (0.97 + Math.random() * 0.06);
    const g = c.createGain();
    g.gain.setValueAtTime(SFX_GAIN[slot] * vol, t);
    if (o.len) {
      g.gain.setTargetAtTime(0.0001, t + o.len * 0.6, o.len * 0.15);
    }
    let node: AudioNode = s;
    if (o.lp) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = o.lp;
      f.Q.value = 0.5;
      s.connect(f);
      node = f;
    }
    node.connect(g);
    this.route(g, 0.12);
    s.start(t);
    if (o.len) s.stop(t + o.len + 0.1);
    return true;
  }

  /** levande boost: tonhöjd som drar upp och lägger sig, filter som öppnar och stänger,
   *  ett svagt fladder och en panorering som sveper förbi – lite olika varje gång */
  private boostSample(slot: 'boost' | 'boostPad'): boolean {
    const c = this.ctx;
    const name = SFX_FILE[slot]!;
    if (!c || !this.chain()) return false;
    const b = this.bufs.get(name);
    if (!b) {
      this.loadSample(name);
      return false;
    }
    const pad = slot === 'boostPad';
    const t = c.currentTime;
    const r = () => 0.92 + Math.random() * 0.16;
    // kort: bara uppsvepet, inte ett långt sus
    const dur = Math.min(b.duration, pad ? 0.55 : 0.75);
    const s = c.createBufferSource();
    s.buffer = b;
    const r0 = (pad ? 0.95 : 0.82) * r();
    s.playbackRate.setValueAtTime(r0, t);
    s.playbackRate.exponentialRampToValueAtTime(r0 * (pad ? 1.25 : 1.35), t + (pad ? 0.18 : 0.32));
    s.playbackRate.exponentialRampToValueAtTime(r0 * 1.05, t + dur * 0.9);
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 1.4;
    f.frequency.setValueAtTime(650, t);
    f.frequency.exponentialRampToValueAtTime((pad ? 3000 : 2400) * r(), t + (pad ? 0.15 : 0.28));
    f.frequency.exponentialRampToValueAtTime(900, t + dur * 0.95);
    const g = c.createGain();
    const v = SFX_GAIN[slot] * r();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + (pad ? 0.04 : 0.09));
    g.gain.setTargetAtTime(v * 0.55, t + 0.3, 0.2);
    g.gain.setTargetAtTime(0.0001, t + dur * 0.6, dur * 0.18);
    // fladder: snabb, svag amplitudvariation som gör suget mindre platt
    const lfo = c.createOscillator();
    lfo.frequency.setValueAtTime(6 + Math.random() * 3, t);
    lfo.frequency.linearRampToValueAtTime(13 + Math.random() * 4, t + dur);
    const lg = c.createGain();
    lg.gain.value = v * 0.22;
    lfo.connect(lg);
    lg.connect(g.gain);
    s.connect(f);
    f.connect(g);
    let out: AudioNode = g;
    if (typeof c.createStereoPanner === 'function') {
      const pn = c.createStereoPanner();
      const side = Math.random() < 0.5 ? -1 : 1;
      pn.pan.setValueAtTime(-0.35 * side, t);
      pn.pan.linearRampToValueAtTime(0.35 * side, t + dur * 0.8);
      g.connect(pn);
      out = pn;
    }
    const og = c.createGain();
    out.connect(og);
    this.route(og, 0.18);
    s.start(t);
    lfo.start(t);
    s.stop(t + dur / r0 + 0.2);
    lfo.stop(t + dur / r0 + 0.2);
    return true;
  }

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
    for (const n of Object.values(SFX_FILE)) if (n) this.loadSample(n);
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
    // fartvind: mörkare och svagare än förut, med långsamma byar så det inte blir ett jämnt hårtorksbrus
    this.gust += (Math.random() - 0.5) * 0.08 - (this.gust - 1) * 0.02;
    this.gust = Math.max(0.55, Math.min(1.45, this.gust));
    const gust = this.gust * (1 + 0.15 * Math.sin(t * 0.7) + 0.1 * Math.sin(t * 1.9));
    e.windF.frequency.setTargetAtTime((260 + speed * 650 + boost * 250) * p.windF * (0.75 + gust * 0.3), t, 0.25);
    e.wind.gain.setTargetAtTime((Math.min(1.2, speed) * 0.011 + boost * 0.008) * p.wind * gust, t, 0.25);
  }
  private lastThr = 0.7;
  private gust = 1;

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
    inp.gain.value = 0.7; // alla effekter lite lägre så de inte tar över motor och musik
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

  /** elektriskt sprak: täta, slumpade högfrekventa knäppar */
  private crackle(dur: number, vol: number, rate: number, when = 0, lo = 2500, hi = 7000): void {
    let tt = 0;
    while (tt < dur) {
      const k = 1 - tt / dur;
      this.nz({ dur: 0.008 + Math.random() * 0.018, vol: vol * (0.4 + Math.random() * 0.6) * k + 0.001, f: lo + Math.random() * (hi - lo), q: 3, when: when + tt, wet: 0.35 });
      tt += (0.4 + Math.random() * 1.2) / rate;
    }
  }

  /** boost: manuell och boostplatta har var sitt ljud */
  boostSfx(pad = false): void {
    if (this.boostSample(pad ? 'boostPad' : 'boost')) return;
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
  /** missilvarning: mjukt, dovt dubbelpip i mellanregistret (inte gällt) */
  warnSfx(urgent = 0): void {
    const f = 587.33 + urgent * 110;
    this.fm({ f, ratio: 1.5, index: 0.5, dur: 0.12, vol: 0.075, wet: 0.2, att: 0.004 });
    this.fm({ f, ratio: 1.5, index: 0.5, dur: 0.12, vol: 0.06, wet: 0.2, att: 0.004, when: 0.1 });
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
    if (item !== 'mine' && this.sample(item === 'pulse' ? 'pulseFire' : item === 'shield' ? 'shield' : 'missileFire')) return;
    if (item === 'pulse') {
      // plasmaskott: mjukt "tsjoff" som stiger, lite dovt sprak
      this.nz({ dur: 0.24, vol: 0.38, f: 800, f1: 1900, q: 1.1, att: 0.006, wet: 0.2 });
      this.osc({ f: 520, f1: 1040, drop: 0.14, dur: 0.22, vol: 0.09, type: 'triangle', lp: 2000, wet: 0.25 });
      this.crackle(0.22, 0.14, 50, 0.02, 1200, 3000);
    } else if (item === 'mine') {
      // dovt metalliskt klonk när minan släpps
      this.kick(140, 80, 0.08, 0.25);
      [330, 870].forEach((f, i) => this.osc({ f, dur: 0.3 - i * 0.08, vol: 0.05 - i * 0.02, wet: 0.25 }));
      this.nz({ dur: 0.08, vol: 0.1, f: 1200, type: 'lowpass', q: 0.6, wet: 0.15 });
    } else if (item === 'shield') {
      // sköld: mjukt stigande skimmer
      for (const d of [-12, 12]) this.osc({ f: 330, f1: 660, dur: 0.7, vol: 0.055, type: 'sawtooth', detune: d, lp: 500, lp1: 2200, att: 0.08, wet: 0.4 });
      this.fm({ f: 660, f1: 1320, ratio: 2.01, index: 0.8, dur: 0.6, vol: 0.055, att: 0.06, wet: 0.45 });
    } else {
      // missil: dov tändning + raketsus som drar iväg
      this.kick(130, 70, 0.12, 0.3);
      this.nz({ dur: 0.65, vol: 0.26, f: 800, f1: 1400, q: 0.7, att: 0.02, wet: 0.25 });
      this.nz({ dur: 0.25, vol: 0.1, f: 1500, type: 'lowpass', q: 0.6, att: 0.004, wet: 0.15 });
    }
  }
  /** missilträff: dov smäll med mullrande svans */
  explodeSfx(size = 1): void {
    this.kick(120, 55, 0.2, 0.55 * size);
    this.nz({ dur: 0.6, vol: 0.45 * size, f: 1400, type: 'lowpass', q: 0.5, att: 0.003, wet: 0.35 });
    this.crackle(0.45, 0.05 * size, 35, 0.06, 800, 2500);
  }
  /** mina: tung, djup sprängning med lång mullring och svagt metalliskt eko */
  mineBoomSfx(): void {
    this.osc({ f: 48, dur: 0.6, vol: 0.5, att: 0.004, wet: 0.05 });
    this.nz({ dur: 1.2, vol: 0.35, f: 500, type: 'lowpass', q: 0.5, att: 0.01, wet: 0.4, rate: 0.5 });
    [311, 847].forEach((f, i) => this.osc({ f, dur: 0.9 - i * 0.2, vol: 0.022 - i * 0.008, att: 0.004, wet: 0.5, when: 0.01 }));
  }
  /** pulsträff: elektrisk stöt – dovt surr och sprak */
  shockSfx(): void {
    this.osc({ f: 55, dur: 0.2, vol: 0.25, att: 0.002, wet: 0.05 });
    this.nz({ dur: 0.3, vol: 0.2, f: 1500, q: 2, att: 0.003, wet: 0.25 });
    this.osc({ f: 220, dur: 0.4, vol: 0.07, type: 'sawtooth', lp: 1200, lp1: 500, wet: 0.2 });
    this.crackle(0.5, 0.22, 60, 0.02, 1000, 3000);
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
    if (this.sample('wall', v)) return;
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
    if (this.sample(item === 'pulse' ? 'pulseHit' : item === 'mine' ? 'mineHit' : 'missileHit')) return;
    if (item === 'pulse') this.shockSfx();
    else if (item === 'mine') this.mineBoomSfx();
    else this.explodeSfx(1);
  }
}
