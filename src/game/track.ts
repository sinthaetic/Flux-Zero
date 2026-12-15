import * as THREE from 'three';

export const TRACK_WIDTH = 26;
/** Hemlig väg: hologramväggen sitter mellan dessa avstånd (m) efter avfartens början. */
export const SECRET_IN0 = 6;
export const SECRET_IN1 = 110;
const SAMPLES = 2000;
import type { StringKey } from '../strings';

export type TrackId = 'neon' | 'sun' | 'dusk' | 'cyber' | 'mecha' | 'abyss' | 'cryo' | 'kaiten';
export type Theme = 'night' | 'day' | 'dusk' | 'cyber' | 'mecha' | 'water' | 'ice' | 'tokyo';
/** Stadsteman (mörkt, lysande skyltar) – resten är utomhusmiljöer med kust/himmel. */
export const isNight = (t: Theme): boolean => t === 'night' || t === 'tokyo' || t === 'cyber' || t === 'mecha' || t === 'water' || t === 'ice';

export interface TrackDef {
  id: TrackId;
  nameKey: StringKey;
  subKey: StringKey;
  theme: Theme;
  /** Skala hela banan (ger varvtid ≈ 45–50 s i grundfart). */
  scale: number;
  /** Kontrollpunkter [x, höjd, z]. Sluten spline, start/mål vid (0,0,0) rakt mot +x. */
  control: Array<[number, number, number]>;
  /** Tunnel: index i control för första/sista punkten inuti. */
  tunnel?: [number, number];
  /** Hopp: vägen saknas mellan control[a] och control[b] – skeppet flyger över. */
  jumps?: Array<[number, number]>;
  /** Hål: halva vägbredden saknas (side −1 = vänster, +1 = höger) mellan control[a] och control[b]. */
  holes?: Array<[number, number, -1 | 1]>;
  /** Smala partier: vägbredden × faktor mellan control[a] och control[b]. */
  narrows?: Array<[number, number, number]>;
  /** Genvägar: ramp i högerfilen vid control[a]; landning vid control[b]. */
  skips?: Array<[number, number]>;
  /** Vridning: banan rullar `angle` rad mellan control[a] och control[b] (±2π = hel korkskruv, annars hålls vinkeln och rullas tillbaka efter b). Valfri mjuk inrullning `ease` (enheter). */
  rolls?: Array<[number, number, number, number?]>;
  /** Öppen bana (sidoväg): spline från första till sista kontrollpunkten, ingen slinga. */
  open?: boolean;
  /** Sidoväg: vägbredden växer från halva till hel över dessa sträckor [start, slut] (enheter). */
  taper?: [number, number];
  /** Förgreningar: sidovägar som lämnar och ansluter till huvudbanan. */
  forks?: ForkDef[];
  /** Landmärke: kontrollpunkter [a, b] som varvar runt ett torn (spiralen) – tornet byggs i mitten. */
  spire?: [number, number];
  /** Vertikala loopar: kontrollpunkter [a, b] (in/ut). Ramen bärs då genom loopen i stället för att utgå från världens uppåt. */
  loops?: Array<[number, number]>;
  /** Kamerazoner [a, b]: kameran håller sig rättvänd mot världen (man ser att man kör upp och ner). */
  camFixed?: Array<[number, number]>;
  /** Kamerazoner [a, b]: kameran rullar helt med vägen (hela världen verkar snurra). */
  camFollow?: Array<[number, number]>;
}

export interface ForkDef {
  /** Kontrollpunkt i huvudbanan där vägen delar sig / ansluter igen. */
  a: number;
  b: number;
  /** Vilken halva av huvudvägen sidovägen utgår från (+1 höger, −1 vänster). */
  side: 1 | -1;
  /** Sidovägens kontrollpunkter (råa enheter, som `control`). */
  control: Array<[number, number, number]>;
  /** Hoppen/smala partier på sidovägen, index i `control`. */
  jumps?: Array<[number, number]>;
  narrows?: Array<[number, number, number]>;
  /** Längd (enheter) där huvudvägens halva saknas vid delning/anslutning. */
  hole?: number;
  /** Sidoväg: avstånd från vägens mitt till sidovägens mitt vid delning (enheter). */
  x0?: number;
  /** Längd (enheter) där sidovägen växer från halv till hel bredd. */
  taper?: number;
  /** Texter (nycklar) för huvudvägen/sidovägen i banderollen vid vägval. */
  mainKey?: StringKey;
  sideKey?: StringKey;
  /** Sidovägen går högre än huvudvägen (standard) – styr pilarnas riktning på skyltarna. */
  sideHigh?: boolean;
  /** Boostplattor på sidovägen (andel av längden); standard: nära starten och vid 74 %. */
  pads?: number[];
  /** Hemlig väg: ingen avfart i vägen – man kör in genom en hologramvägg vid början. Inga skyltar, datorn tar den aldrig. */
  secret?: boolean;
}

export interface Fork {
  sa: number;
  sb: number;
  side: 1 | -1;
  x0: number;
  hole: number;
  track: Track;
  mainKey: StringKey;
  sideKey: StringKey;
  sideHigh: boolean;
  pads?: number[];
  secret?: boolean;
}

export interface Roll {
  s0: number;
  s1: number;
  angle: number;
  ease: number;
}

/** Spärr på vägen (blockerar en del av bredden). `r` = slumprank: aktiv om r < barrierLevel. */
export interface Barrier {
  s: number;
  x: number;
  w: number;
  r: number;
  /** Glidande spärr: amplitud, period (s) och fas. */
  amp?: number;
  per?: number;
  ph?: number;
}

export interface Skip {
  s0: number;
  s1: number;
}
/** Sidoläge (x) som krävs för att ta genvägen. */
export const SKIP_X = 4.5;

export interface Gap {
  s0: number;
  s1: number;
  /** Bågens toppunkt (höjd över vägen). */
  H: number;
}
export interface Hole {
  s0: number;
  s1: number;
  side: -1 | 1;
  /** Hålet hör till en förgrening (avfart/påfart) – inga extra varningar. */
  fork?: boolean;
}

export interface Frame {
  pos: THREE.Vector3;
  tan: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
}

export function makeFrame(): Frame {
  return { pos: new THREE.Vector3(), tan: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3() };
}

const WORLD_UP = new THREE.Vector3(0, 1, 0);

export class Track {
  readonly n: number;
  readonly open: boolean;
  readonly forks: Fork[] = [];
  readonly length: number;
  readonly ds: number;
  readonly pos: Float32Array;
  readonly tan: Float32Array;
  readonly right: Float32Array;
  readonly up: Float32Array;
  /** Jämnad krökning (rad per enhet), positiv = högersväng. */
  readonly curv: Float32Array;

  /** Tunnelns sträcka [s0, s1] i bandistans, om banan har någon. */
  tunnel: [number, number] | null = null;
  readonly gaps: Gap[] = [];
  readonly holes: Hole[] = [];
  /** Sträckor där vägräcket saknas på en sida (hemliga vägens hologramvägg). */
  readonly wallGaps: Array<{ s0: number; s1: number; side: -1 | 1 }> = [];
  readonly skips: Skip[] = [];
  readonly rolls: Roll[] = [];
  readonly barriers: Barrier[] = [];
  /** 0 = inga spärrar, 1 = alla (sätts av svårighetsgraden). */
  barrierLevel = 1;
  barrierTime = 0;
  /** Spärrens sidoläge just nu. */
  barrierX(b: Barrier, ahead = 0): number {
    return b.amp ? b.x + b.amp * Math.sin(((this.barrierTime + ahead) / b.per!) * Math.PI * 2 + b.ph!) : b.x;
  }
  /** Sträckor [s0, s1] där banan går i en vertikal loop. */
  readonly loops: Array<{ s0: number; s1: number }> = [];
  /** Kamerazoner (se TrackDef.camFixed/camFollow). */
  readonly camZones: Array<{ s0: number; s1: number; fixed: boolean }> = [];
  /** Kamerans läge vid s: fixed = 0–1 rättvänd mot världen, follow = 0–1 rullar helt med vägen. */
  camModeAt(s: number): { fixed: number; follow: number } {
    let fixed = 0, follow = 0;
    const E = 70;
    for (const z of this.camZones) {
      let d = s;
      if (!this.open) { const L = this.length; d = ((s - z.s0) % L + L) % L + z.s0; if (d > z.s1 + E) d -= L; }
      const sm = (u: number) => { const c = Math.max(0, Math.min(1, u)); return c * c * (3 - 2 * c); };
      const w = sm((d - z.s0) / E) * (1 - sm((d - z.s1) / E));
      if (z.fixed) fixed = Math.max(fixed, w); else follow = Math.max(follow, w);
    }
    return { fixed, follow };
  }
  /** Halv vägbredd per sampling. */
  readonly half: Float32Array;

  constructor(readonly def: TrackDef) {
    const open = (this.open = !!def.open);
    const curve = new THREE.CatmullRomCurve3(
      def.control.map((p) => new THREE.Vector3(p[0] * def.scale, p[1] * def.scale, p[2] * def.scale)),
      !open,
      'centripetal',
    );
    curve.arcLengthDivisions = open ? 2000 : 6000;
    this.length = curve.getLength();
    const n = (this.n = open ? Math.max(40, Math.ceil(this.length / 4) + 1) : SAMPLES);
    this.ds = open ? this.length / (n - 1) : this.length / n;
    const pts = curve.getSpacedPoints(open ? n - 1 : n);
    const wi = (i: number) => (open ? Math.max(0, Math.min(n - 1, i)) : ((i % n) + n) % n);
    // närmaste samplingspunkt till en kontrollpunkt (för tunnel/hopp/hål)
    const nearest = (ci: number) => {
      const c = def.control[ci];
      let best = 0;
      let bd = Infinity;
      for (let i = 0; i < n; i++) {
        const dx = pts[i].x - c[0] * def.scale, dy = pts[i].y - c[1] * def.scale, dz = pts[i].z - c[2] * def.scale;
        const d = dx * dx + dy * dy + dz * dz;
        if (d < bd) { bd = d; best = i; }
      }
      return best * this.ds;
    };
    if (def.tunnel) this.tunnel = [nearest(def.tunnel[0]), nearest(def.tunnel[1])];
    for (const [a, b] of def.jumps ?? []) {
      const s0 = nearest(a), s1 = nearest(b);
      this.gaps.push({ s0, s1, H: Math.max(5, (s1 - s0) * 0.09) });
    }
    for (const [a, b, angle, ease] of def.rolls ?? []) this.rolls.push({ s0: nearest(a), s1: nearest(b), angle, ease: ease ?? 140 });
    for (const [a, b] of def.skips ?? []) this.skips.push({ s0: nearest(a), s1: nearest(b) });
    for (const [a, b] of def.camFixed ?? []) this.camZones.push({ s0: nearest(a), s1: nearest(b), fixed: true });
    for (const [a, b] of def.camFollow ?? []) this.camZones.push({ s0: nearest(a), s1: nearest(b), fixed: false });
    for (const [a, b, side] of def.holes ?? []) this.holes.push({ s0: nearest(a), s1: nearest(b), side });
    this.half = new Float32Array(n).fill(TRACK_WIDTH / 2);
    if (def.taper) {
      const [t0, t1] = def.taper;
      const sm = (u: number) => u * u * (3 - 2 * u);
      for (let i = 0; i < n; i++) {
        const s = i * this.ds;
        const e = Math.min(t0 > 0 ? sm(Math.min(1, s / t0)) : 1, t1 > 0 ? sm(Math.min(1, (this.length - s) / t1)) : 1);
        this.half[i] = (TRACK_WIDTH / 2) * (0.5 + 0.5 * e);
      }
    }
    const EASE = 55;
    for (const [a, b, f] of def.narrows ?? []) {
      const s0 = nearest(a), s1 = nearest(b);
      for (let i = 0; i < n; i++) {
        const s = i * this.ds;
        let e = 0;
        if (s >= s0 && s <= s1) e = 1;
        else if (s >= s0 - EASE && s < s0) e = (s - (s0 - EASE)) / EASE;
        else if (s > s1 && s <= s1 + EASE) e = 1 - (s - s1) / EASE;
        e = e * e * (3 - 2 * e);
        this.half[i] = Math.min(this.half[i], (TRACK_WIDTH / 2) * (1 - (1 - f) * e));
      }
    }
    // ramper: vägen stiger mot hoppets kant och landningen sänks ned igen
    const RAMP = 60;
    const RAMP_H = 6;
    const smooth = (u: number) => u * u * (3 - 2 * u);
    for (const gp of this.gaps) {
      for (let i = 0; i < n; i++) {
        const s = i * this.ds;
        let off = 0;
        if (s >= gp.s0 - RAMP && s < gp.s0) off = RAMP_H * smooth((s - (gp.s0 - RAMP)) / RAMP);
        else if (s >= gp.s0 && s <= gp.s1) off = RAMP_H;
        else if (s > gp.s1 && s < gp.s1 + RAMP) off = RAMP_H * (1 - smooth((s - gp.s1) / RAMP));
        if (off) pts[i].y += off;
      }
    }

    this.pos = new Float32Array(n * 3);
    this.tan = new Float32Array(n * 3);
    this.right = new Float32Array(n * 3);
    this.up = new Float32Array(n * 3);
    this.curv = new Float32Array(n);

    const T = new THREE.Vector3();
    const R = new THREE.Vector3();
    const U = new THREE.Vector3();
    const flatR = new Float32Array(n * 3);

    const LB = 36;
    const zones = (def.loops ?? []).map(([a, b]) => [Math.round(nearest(a) / this.ds), Math.round(nearest(b) / this.ds)] as const);
    for (const [i0, i1] of zones) this.loops.push({ s0: i0 * this.ds, s1: i1 * this.ds });
    const Rm = new THREE.Vector3();
    const Rf = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const a = pts[wi(i - 1)];
      const b = pts[wi(i + 1)];
      T.subVectors(b, a).normalize();
      Rf.crossVectors(T, WORLD_UP);
      const flatOk = Rf.length() > 1e-3;
      if (flatOk) Rf.normalize();
      let z: (typeof zones)[number] | undefined;
      for (const zn of zones) if (i >= zn[0] && i <= zn[1] + LB) z = zn; // senast startade zon gäller (täta loopar)
      if (z) {
        // loop: bär ramen (rotationsminimerande) så att höger inte vänder vid lodrät tangent
        if (i === z[0]) Rm.copy(Rf);
        else Rm.addScaledVector(T, -Rm.dot(T)).normalize();
        const w = i <= z[1] ? 0 : Math.min(1, (i - z[1]) / LB);
        const ww = w * w * (3 - 2 * w);
        R.copy(Rm);
        if (flatOk && ww > 0) R.lerp(Rf, ww).normalize();
      } else R.copy(Rf);
      this.pos.set([pts[i].x, pts[i].y, pts[i].z], i * 3);
      this.tan.set([T.x, T.y, T.z], i * 3);
      flatR.set([R.x, R.y, R.z], i * 3);
    }

    // Krökning
    const raw = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const p = wi(i - 1) * 3;
      const q = wi(i + 1) * 3;
      const dx = this.tan[q] - this.tan[p];
      const dy = this.tan[q + 1] - this.tan[p + 1];
      const dz = this.tan[q + 2] - this.tan[p + 2];
      raw[i] = (dx * flatR[i * 3] + dy * flatR[i * 3 + 1] + dz * flatR[i * 3 + 2]) / (2 * this.ds);
    }
    const W = 14;
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let j = -W; j <= W; j++) sum += raw[wi(i + j)];
      this.curv[i] = sum / (2 * W + 1);
    }

    // Slutliga ramar med bankning in mot kurvan
    for (let i = 0; i < n; i++) {
      const bank = THREE.MathUtils.clamp(this.curv[i] * 45, -0.42, 0.42);
      T.fromArray(this.tan, i * 3);
      R.fromArray(flatR, i * 3);
      // up0 = cross(R, T) ger +Y för vågrät bana
      U.crossVectors(R, T).normalize();
      let nu = U.clone().multiplyScalar(Math.cos(bank)).addScaledVector(R, Math.sin(bank)).normalize();
      const roll = this.rollAt(i * this.ds);
      if (roll) {
        const side = new THREE.Vector3().crossVectors(T, nu);
        nu = nu.multiplyScalar(Math.cos(roll)).addScaledVector(side, Math.sin(roll)).normalize();
      }
      const nr = new THREE.Vector3().crossVectors(T, nu).normalize();
      this.up.set([nu.x, nu.y, nu.z], i * 3);
      this.right.set([nr.x, nr.y, nr.z], i * 3);
    }

    // förgreningar: sidovägar som egna öppna banor
    for (const fk of def.forks ?? []) {
      const sa = nearest(fk.a), sb = nearest(fk.b);
      const hole = fk.hole ?? 50;
      const branch = new Track({
        id: def.id,
        nameKey: def.nameKey,
        subKey: def.subKey,
        theme: def.theme,
        scale: def.scale,
        control: fk.control,
        open: true,
        taper: fk.secret ? [0, fk.taper ?? 40] : [fk.taper ?? 70, fk.taper ?? 70],
        jumps: fk.jumps,
        narrows: fk.narrows,
      });
      if (fk.secret) {
        this.holes.push({ s0: sb - hole, s1: sb, side: fk.side, fork: true });
        this.wallGaps.push({ s0: sa + SECRET_IN0, s1: sa + SECRET_IN1, side: fk.side });
        branch.wallGaps.push({ s0: 0, s1: SECRET_IN1 + 6, side: (-fk.side) as -1 | 1 });
      } else this.holes.push({ s0: sa + 6, s1: sa + hole, side: fk.side, fork: true }, { s0: sb - hole, s1: sb, side: fk.side, fork: true });
      this.forks.push({ secret: fk.secret, sa, sb, side: fk.side, x0: fk.x0 ?? TRACK_WIDTH / 4, hole, track: branch, mainKey: fk.mainKey ?? 'routeValley', sideKey: fk.sideKey ?? 'routeBridge', sideHigh: fk.sideHigh ?? true, pads: fk.pads });
    }
    if (!open) this.genBarriers();
  }

  /** Sida där räcket är öppet vid s (0 = inget). */
  wallOpen(s: number): -1 | 0 | 1 {
    if (!this.wallGaps.length) return 0;
    s = ((s % this.length) + this.length) % this.length;
    for (const w of this.wallGaps) if (s >= w.s0 && s <= w.s1) return w.side;
    return 0;
  }

  /** Ren raksträcka utan hopp, hål, avfarter, loopar eller skarpa kurvor (för spärrar och faror). */
  clearAt(s: number): boolean {
    const L = this.length;
    const near = (s: number, a: number, b: number, m0: number, m1: number): boolean => s > a - m0 && s < b + m1;
    if (s < 420 || s > L - 320) return false;
    for (const g of this.gaps) if (near(s, g.s0, g.s1, 110, 40)) return false;
    for (const h of this.holes) if (near(s, h.s0, h.s1, 90, 30)) return false;
    for (const f of this.forks) if (near(s, f.sa, f.sb, 90, 40)) return false;
    for (const l of this.loops) if (near(s, l.s0, l.s1, 80, 80)) return false;
    for (const k of this.skips) if (near(s, k.s0, k.s1, 120, 40)) return false;
    for (const ro of this.rolls) if (near(s, ro.s0 - ro.ease, ro.s1 + ro.ease, 40, 40)) return false;
    if (Math.abs(this.curv[Math.floor(s / this.ds) % this.n]) > 0.011) return false;
    return true;
  }

  /** Spärrar: enstaka block, par med lucka och slalom – på rena sträckor, med fast slump per bana. */
  private genBarriers(): void {
    let seed = 7;
    for (const ch of this.def.id) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
    const rnd = (): number => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    const L = this.length;
    const clear = (s: number): boolean => this.clearAt(s);
    let s = 480 + rnd() * 120;
    while (s < L - 320) {
      const pat = rnd();
      const hw = this.halfAt(s);
      const list: Array<[number, number]> = []; // [dist, x]
      let slide = false;
      if (pat < 0.55) {
        slide = rnd() < 0.85;
        list.push([0, slide ? 0 : (rnd() < 0.5 ? -1 : 1) * (1.5 + rnd() * (hw * 0.45))]);
      }
      else if (pat < 0.8) {
        const gx = (rnd() - 0.5) * hw * 0.8; // luckans mitt
        list.push([0, gx - hw * 0.55 - 1.2], [0, gx + hw * 0.55 + 1.2]);
      } else {
        const sd = rnd() < 0.5 ? -1 : 1;
        for (let i = 0; i < 3; i++) list.push([i * 52, sd * (i % 2 ? -1 : 1) * hw * 0.32]);
      }
      const rank = rnd();
      for (const [dd, x] of list) {
        const bs = s + dd;
        if (!clear(bs)) continue;
        const half = this.halfAt(bs);
        const bx = Math.max(-half + 3, Math.min(half - 3, x));
        if (slide) this.barriers.push({ s: bs, x: 0, w: 10, r: rank, amp: Math.min(hw * 0.5, hw - 6.5), per: 3.4 + rnd() * 2.2, ph: rnd() * 6.28 });
        else this.barriers.push({ s: bs, x: bx, w: 5, r: rank });
      }
      s += 230 + rnd() * 200;
    }
  }

  /** Aktiv spärr som skeppet (på sidoläge x) korsar när s går prevS → s? */
  barrierCross(prevS: number, s: number, x: number): Barrier | null {
    if (this.barrierLevel <= 0) return null;
    const a = this.wrap(prevS), b = a + (s - prevS);
    for (const br of this.barriers) {
      if (br.r >= this.barrierLevel) continue;
      if (br.s >= a - 1.5 && br.s <= b + 1.5 && Math.abs(x - this.barrierX(br)) < br.w / 2 + 1.1) return br;
    }
    return null;
  }
  /** Närmaste aktiva spärr inom `dist` framför s (för AI). */
  barrierAhead(s: number, dist: number): Barrier[] {
    if (this.barrierLevel <= 0) return [];
    const w = this.wrap(s);
    const out: Barrier[] = [];
    for (const br of this.barriers) {
      if (br.r >= this.barrierLevel) continue;
      let d = br.s - w;
      if (d < -this.length / 2) d += this.length;
      if (d > -4 && d < dist) out.push(br);
    }
    return out;
  }

  /** Ligger s i en vertikal loop (med marginal `m`)? */
  inLoop(s: number, m = 0): boolean {
    if (!this.loops.length) return false;
    const w = this.wrap(s);
    for (const l of this.loops) if (w >= l.s0 - m && w <= l.s1 + m) return true;
    return false;
  }

  /** Banans rullning (rad) vid s. */
  rollAt(s: number): number {
    let a = 0;
    for (const r of this.rolls) {
      const sm = (u: number) => {
        const c = Math.max(0, Math.min(1, u));
        return c * c * (3 - 2 * c);
      };
      if (Math.abs(r.angle) >= Math.PI * 2 - 0.01) a += r.angle * sm((s - r.s0) / (r.s1 - r.s0));
      else a += r.angle * (sm((s - (r.s0 - r.ease)) / r.ease) - sm((s - r.s1) / r.ease));
    }
    return a;
  }
  /** Genväg som korsas mellan föregående och nuvarande s (i högerfilen). */
  skipCross(prevS: number, s: number, x: number): Skip | null {
    if (x < SKIP_X) return null;
    const L = this.length;
    for (const k of this.skips) if (Math.floor((prevS - k.s0) / L) < Math.floor((s - k.s0) / L)) return k;
    return null;
  }
  skipAhead(s: number, dist: number): Skip | null {
    const w = this.wrap(s);
    for (const k of this.skips) {
      let d = k.s0 - w;
      if (d < -this.length / 2) d += this.length;
      if (d > -5 && d < dist) return k;
    }
    return null;
  }
  /** Vägens lutning dy/ds vid s (stigning). */
  pitchAt(s: number): number {
    const u = this.wrap(s) / this.ds;
    const i = Math.floor(u) % this.n;
    const a = this.wi(i - 1) * 3 + 1;
    const b = this.wi(i + 1) * 3 + 1;
    return (this.pos[b] - this.pos[a]) / (2 * this.ds);
  }
  /** Halv vägbredd vid s. */
  halfAt(s: number): number {
    const u = this.wrap(s) / this.ds;
    const f = Math.floor(u);
    const k = u - f;
    return this.half[this.wi(f)] * (1 - k) + this.half[this.wi(f + 1)] * k;
  }
  /** Om s ligger över ett hopp: andel u (0..1) och bågens höjd H. */
  gapAt(s: number): { u: number; H: number; s0: number; len: number } | null {
    const w = this.wrap(s);
    for (const g of this.gaps) if (w >= g.s0 && w <= g.s1) return { u: (w - g.s0) / (g.s1 - g.s0), H: g.H, s0: g.s0, len: g.s1 - g.s0 };
    return null;
  }
  /** Hopp inom `dist` framför s (för AI). */
  gapAhead(s: number, dist: number): Gap | null {
    const w = this.wrap(s);
    for (const g of this.gaps) {
      let d = g.s0 - w;
      if (d < -this.length / 2) d += this.length;
      if (d > -30 && d < dist) return g;
    }
    return null;
  }
  holeAt(s: number, x: number): Hole | null {
    const w = this.wrap(s);
    for (const h of this.holes) if (w >= h.s0 && w <= h.s1 && x * h.side > 1.2) return h;
    return null;
  }
  holeAhead(s: number, dist: number): Hole | null {
    const w = this.wrap(s);
    for (const h of this.holes) {
      let d = h.s0 - w;
      if (d < -this.length / 2) d += this.length;
      if ((d > -10 && d < dist) || (w >= h.s0 && w <= h.s1)) return h;
    }
    return null;
  }

  private wi(i: number): number {
    return this.open ? Math.max(0, Math.min(this.n - 1, i)) : ((i % this.n) + this.n) % this.n;
  }

  wrap(s: number): number {
    if (this.open) return Math.max(0, Math.min(this.length - 1e-4, s));
    return ((s % this.length) + this.length) % this.length;
  }

  /** Projicerar en världspunkt på banan nära s0: ger bandistans (samma varvräkning som s0) och sidoläge. */
  project(p: THREE.Vector3, s0: number, win = 30): { s: number; x: number } {
    const i0 = Math.round(this.wrap(s0) / this.ds);
    const K = Math.ceil(win / this.ds);
    let bk = 0, bd = Infinity;
    for (let k = -K; k <= K; k++) {
      const a = this.wi(i0 + k) * 3;
      const dx = this.pos[a] - p.x, dy = this.pos[a + 1] - p.y, dz = this.pos[a + 2] - p.z;
      const d = dx * dx + dy * dy + dz * dz;
      if (d < bd) { bd = d; bk = k; }
    }
    let s = s0 + bk * this.ds; // närmaste sampling
    const f = this.frameAt(s, makeFrame());
    s += (p.x - f.pos.x) * f.tan.x + (p.y - f.pos.y) * f.tan.y + (p.z - f.pos.z) * f.tan.z;
    this.frameAt(s, f);
    return { s, x: (p.x - f.pos.x) * f.right.x + (p.y - f.pos.y) * f.right.y + (p.z - f.pos.z) * f.right.z };
  }

  frameAt(s: number, out: Frame): Frame {
    const u = this.wrap(s) / this.ds;
    const f = Math.floor(u);
    const t = u - f;
    const i0 = this.wi(f) * 3;
    const i1 = this.wi(f + 1) * 3;
    const l = (arr: Float32Array, v: THREE.Vector3) =>
      v.set(
        arr[i0] + (arr[i1] - arr[i0]) * t,
        arr[i0 + 1] + (arr[i1 + 1] - arr[i0 + 1]) * t,
        arr[i0 + 2] + (arr[i1 + 2] - arr[i0 + 2]) * t,
      );
    l(this.pos, out.pos);
    l(this.tan, out.tan).normalize();
    l(this.right, out.right).normalize();
    l(this.up, out.up).normalize();
    return out;
  }

  curvatureAt(s: number): number {
    const u = this.wrap(s) / this.ds;
    const f = Math.floor(u);
    const t = u - f;
    return this.curv[this.wi(f)] * (1 - t) + this.curv[this.wi(f + 1)] * t;
  }
}
