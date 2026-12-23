import { Track } from './track';
import { Ship, BASE_SPEED, CENT_K } from './ship';

export type Difficulty = 'easy' | 'normal' | 'hard';

/** Basfart (andel av grundfart), gummiband och boostlust per svårighetsgrad. */
export const DIFFICULTY: Record<Difficulty, { speed: number; rubber: number; boost: number; pads: number; aggr: number; skip: number }> = {
  easy: { speed: 0.7, rubber: 0.05, boost: 0.2, pads: 0.4, aggr: 0, skip: 0.2 },
  normal: { speed: 0.93, rubber: 0.11, boost: 0.55, pads: 0.7, aggr: 0.22, skip: 0.5 },
  hard: { speed: 1.0, rubber: 0.15, boost: 0.9, pads: 0.9, aggr: 0.5, skip: 0.8 },
};

export interface AiOutput {
  steer: number;
  boost: boolean;
  brake: boolean;
  scale: number;
}


/** Datorförare: håller en fil, väjer för skepp framför, tar boostplattor och boostar på raksträckor. */
/** Pressar framför ett skepp (sätts av banfarorna, null utan pressar). */
export let pressLookup: ((sh: Ship, dist: number) => { s: number; x: number; w: number }[]) | null = null;
export function setPressLookup(f: typeof pressLookup): void {
  pressLookup = f;
}

export class AiDriver {
  private lane: number;
  private laneT = 0;
  private skill: number;
  private spread: number; // lite olika fart mellan förarna
  private boostUntil = 0;
  private clock = 0;
  private padTarget: number | null = null;
  private ramUntil = 0;
  private skipSeen: object | null = null;
  private brSeen = new Map<object, boolean>();
  private pressKey = '';
  private pressMiss = false;
  private takeSkip = false;
  private forkSeen: object | null = null;
  private takeFork = false;
  private padTargetBlocks = false;
  private ramX = 0;

  constructor(private diff: Difficulty, seed: number) {
    const r = (n: number) => {
      const x = Math.sin(seed * 12.9898 + n * 78.233) * 43758.5453;
      return x - Math.floor(x);
    };
    this.lane = (r(1) - 0.5) * 12;
    this.spread = (r(2) - 0.5) * 0.05;
    this.skill = DIFFICULTY[diff].speed + this.spread;
    this.laneT = r(3) * 4;
  }

  setDifficulty(d: Difficulty): void {
    this.diff = d;
    this.skill = DIFFICULTY[d].speed + this.spread;
  }

  update(
    dt: number,
    me: Ship,
    others: ReadonlyArray<Ship>,
    track: Track,
    pads: ReadonlyArray<{ s: number; x: number }>,
    playerS: number,
  ): AiOutput {
    this.clock += dt;
    const cfg = DIFFICULTY[this.diff];
    const L = track.length;

    // byt fil ibland
    this.laneT -= dt;
    if (this.laneT <= 0) {
      this.laneT = 3 + Math.random() * 5;
      this.lane = (Math.random() - 0.5) * 14;
    }
    let target = this.lane;

    // boostplatta framför?
    const w = track.wrap(me.s);
    if (this.padTarget === null) {
      for (let i = 0; i < pads.length; i++) {
        let d = pads[i].s - w;
        if (d < -L / 2) d += L;
        if (d > L / 2) d -= L;
        if (d > 20 && d < 140 && Math.random() < cfg.pads * dt * 6) {
          this.padTarget = pads[i].x;
          break;
        }
      }
    }
    if (this.padTarget !== null) {
      target = this.padTarget;
      // släpp målet när platsen passerats
      let released = true;
      for (const p of pads) {
        let d = p.s - w;
        if (d < -L / 2) d += L;
        if (d > L / 2) d -= L;
        if (d > -4 && d < 140 && p.x === this.padTarget) released = false;
      }
      if (released) this.padTarget = null;
    }

    // väja för skepp precis framför
    for (const o of others) {
      if (o === me || o.fork !== me.fork) continue;
      let d = o.s - me.s;
      d = ((((d + L / 2) % L) + L) % L) - L / 2;
      if (d > 0 && d < 28 && Math.abs(o.x - me.x) < 4.5) {
        target = o.x + (o.x > 0 ? -1 : 1) * 5.5;
        break;
      }
    }
    // ibland: knuffa en granne mot kanten
    if (this.clock > this.ramUntil && me.koT <= 0 && me.invuln <= 0 && Math.random() < cfg.aggr * dt) {
      for (const o of others) {
        if (o === me || o.koT > 0 || o.fork !== me.fork) continue;
        let d = o.s - me.s;
        d = ((((d + L / 2) % L) + L) % L) - L / 2;
        if (Math.abs(d) < 7 && Math.abs(o.x - me.x) < 9 && Math.abs(o.x) > 3) {
          this.ramUntil = this.clock + 0.9;
          this.ramX = o.x + (o.x > me.x ? 3 : -3);
          break;
        }
      }
    }
    if (this.clock < this.ramUntil) target = this.ramX;
    const SIDE = track.halfAt(me.s + 25) - 3.5;
    target = Math.max(-SIDE - (SIDE > 6 ? 2 : 0), Math.min(SIDE + (SIDE > 6 ? 2 : 0), target));
    // genväg: ibland, i rätt fil och med fart
    const sk = track.skipAhead(me.s, 320);
    if (sk !== this.skipSeen) {
      this.skipSeen = sk;
      this.takeSkip = Math.random() < cfg.skip;
    }
    if (sk && this.takeSkip && me.speed > 120 && !this.padTargetBlocks) target = Math.min(SIDE + 2, 8);
    // hål i vägen: håll dig på hela halvan
    const hole = track.holeAhead(me.s, 380);
    if (hole) target = -hole.side * 6.5;
    // spärrar: väj till närmaste fria läge (lätt AI missar ibland)
    const brs = track.barrierAhead(me.s, 120);
    if (brs.length) {
      for (const br of brs) {
        if (!this.brSeen.has(br)) this.brSeen.set(br, Math.random() < (this.diff === 'easy' ? 0.3 : this.diff === 'normal' ? 0.12 : 0.03));
      }
      const live = brs.filter((b) => !this.brSeen.get(b));
      const bx = (b: (typeof live)[number]): number => track.barrierX(b, Math.max(0, (b.s - me.s) / Math.max(60, me.speed)));
      const hit = live.find((b) => Math.abs(target - bx(b)) < b.w / 2 + 2.6);
      if (hit) {
        const side = track.halfAt(me.s + 25) - 3;
        const hx = bx(hit);
        const cands = [hx - hit.w / 2 - 3.2, hx + hit.w / 2 + 3.2].filter((c) => Math.abs(c) <= side && live.every((b) => Math.abs(b.s - hit.s) > 30 || Math.abs(c - bx(b)) > b.w / 2 + 2.6));
        if (cands.length) target = cands.reduce((a, c) => (Math.abs(c - target) < Math.abs(a - target) ? c : a));
      }
      if (this.brSeen.size > 40) this.brSeen.clear();
    }
    // stamp-pressar: väj till fri fil (lätt AI missar ibland)
    const prs = pressLookup ? pressLookup(me, 110) : [];
    if (prs.length) {
      const key = prs.map((q) => q.s).join();
      if (key !== this.pressKey) {
        this.pressKey = key;
        this.pressMiss = Math.random() < (this.diff === 'easy' ? 0.35 : this.diff === 'normal' ? 0.15 : 0.04);
      }
      const hit = this.pressMiss ? undefined : prs.find((q) => Math.abs(target - q.x) < q.w / 2 + 2.4);
      if (hit) {
        const side = track.halfAt(me.s + 25) - 3;
        const cands = [-side, 0, side, hit.x - hit.w / 2 - 3, hit.x + hit.w / 2 + 3].filter((c) => Math.abs(c) <= side && prs.every((q) => Math.abs(q.s - hit.s) > 20 || Math.abs(c - q.x) > q.w / 2 + 2.2));
        if (cands.length) target = cands.reduce((a, c) => (Math.abs(c - target) < Math.abs(a - target) ? c : a));
      }
    }
    // förgrening: välj väg (slumpas en gång per avfart) och håll rätt fil
    let fk = null as (typeof track.forks)[number] | null;
    for (const f of track.forks) {
      if (f.secret) continue; // den hemliga gränden tar datorn aldrig
      let d = f.sa - w;
      if (d < -L / 2) d += L;
      if (d > -8 && d < 320) fk = f;
    }
    if (fk !== this.forkSeen) {
      this.forkSeen = fk;
      this.takeFork = fk !== null && Math.random() < 0.3 + cfg.skip * 0.6;
    }
    if (fk && this.takeFork && me.speed > 110) target = fk.side * 7;
    else if (fk) target = -fk.side * 6;

    // styrning: önskad sidohastighet + kompensation för centrifugalkraft
    const k = track.curvatureAt(me.s + me.speed * 0.25);
    const cent = (k * me.speed * me.speed * CENT_K) / me.gripK;
    const latMax = (17 + me.speed * 0.02) * me.handlingK;
    const vxDes = Math.max(-11, Math.min(11, (target - me.x) * 1.3));
    const steer = Math.max(-1, Math.min(1, (vxDes + cent) / latMax));

    // boost på raksträckor
    const straight = Math.abs(k) < 0.0035 && Math.abs(track.curvatureAt(me.s + 60)) < 0.0045;
    let boost = false;
    if (this.clock < this.boostUntil) boost = me.energy > 0.05 && straight;
    else if (straight && me.energy > 0.6 && Math.random() < cfg.boost * dt * 0.5) this.boostUntil = this.clock + 1.2 + Math.random();

    // gummiband
    let ahead = (playerS - me.prog) / 450;
    ahead = Math.max(-1, Math.min(1, ahead));
    const scale = this.skill + ahead * cfg.rubber * (ahead > 0 ? 1 : 0.7);

    // broms om för snabbt in i kraftig kurva
    // kurvan framför kräver mer sidokraft än skeppet orkar → bromsa
    const kAhead = Math.max(Math.abs(track.curvatureAt(me.s + 40)), Math.abs(track.curvatureAt(me.s + 90)), Math.abs(track.curvatureAt(me.s + 140)));
    const needLat = (kAhead * me.speed * me.speed * CENT_K) / me.gripK;
    const haveLat = (17 + me.speed * 0.02) * me.handlingK;
    const brake = needLat > haveLat * 1.02 && me.speed > BASE_SPEED * 0.55 && !track.gapAhead(me.s, 260) && !me.inGap && !(this.takeSkip && track.skipAhead(me.s, 260));
    return { steer, boost, brake, scale };
  }
}
