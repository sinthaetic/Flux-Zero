import * as THREE from 'three';
import { Track, Frame, makeFrame } from './track';
import { Ship } from './ship';

export type ItemId = 'missile' | 'mine' | 'shield' | 'pulse';

const PICKUP_AT = [0.1, 0.3, 0.52, 0.74, 0.9];
const PICKUP_X = [-6, 0, 6];
const COOLDOWN = 5;
const HOVER = 1.2;

interface Pickup {
  s: number;
  x: number;
  mesh: THREE.Group;
  cool: number;
}
interface Missile {
  s: number;
  x: number;
  speed: number;
  target: Ship | null;
  owner: Ship | null;
  life: number;
  mesh: THREE.Mesh;
}
interface Mine {
  s: number;
  x: number;
  owner: Ship | null;
  age: number;
  mesh: THREE.Mesh;
}
interface Pulse {
  mesh: THREE.Mesh;
  t: number;
  s: number;
  x: number;
}

export interface ItemEvents {
  pickup?(ship: Ship, item: ItemId): void;
  used?(ship: Ship, item: ItemId): void;
  hit?(ship: Ship, item: ItemId): void;
}

const WEIGHTS: Record<'front' | 'mid' | 'back', Array<[ItemId, number]>> = {
  front: [['shield', 3], ['mine', 3], ['missile', 2], ['pulse', 1]],
  mid: [['missile', 3], ['mine', 2], ['shield', 2], ['pulse', 2]],
  back: [['missile', 4], ['pulse', 3], ['shield', 2], ['mine', 1]],
};

function pickRandom(list: Array<[ItemId, number]>): ItemId {
  const tot = list.reduce((a, [, w]) => a + w, 0);
  let r = Math.random() * tot;
  for (const [id, w] of list) {
    r -= w;
    if (r <= 0) return id;
  }
  return list[0][0];
}

const wrapD = (d: number, L: number) => ((((d + L / 2) % L) + L) % L) - L / 2;

/** Uppsamlingsplattor, missiler, minor och chockvågor. All logik i bandkoordinater (s, x). */
export class ItemSystem {
  readonly group = new THREE.Group();
  events: ItemEvents = {};
  private pickups: Pickup[] = [];
  private missiles: Missile[] = [];
  private mines: Mine[] = [];
  private pulses: Pulse[] = [];
  private f: Frame = makeFrame();
  private t = 0;
  private missileGeo = new THREE.ConeGeometry(0.28, 2.2, 8).rotateX(-Math.PI / 2);
  private mineGeo = new THREE.OctahedronGeometry(1.15, 0);
  private missileMat = new THREE.MeshBasicMaterial({ color: 0xff8a1f });
  private mineMat = new THREE.MeshBasicMaterial({ color: 0xff2b4a });
  private pulseGeo = new THREE.TorusGeometry(1, 0.07, 6, 40).rotateX(Math.PI / 2);
  private pulseMat = new THREE.MeshBasicMaterial({ color: 0x19e6ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });

  constructor(private track: Track) {
    const L = track.length;
    const cellGeo = new THREE.OctahedronGeometry(0.85, 0);
    const ringGeo = new THREE.TorusGeometry(1.35, 0.07, 6, 24);
    const cellMat = new THREE.MeshBasicMaterial({ color: 0xff2bd6, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x19e6ff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false });
    for (const fr of PICKUP_AT) {
      const s = fr * L;
      if (this.blocked(s)) continue;
      const xs = track.halfAt(s) < 12 ? [0] : PICKUP_X;
      for (const x of xs) {
        const mesh = new THREE.Group();
        mesh.add(new THREE.Mesh(cellGeo, cellMat), new THREE.Mesh(ringGeo, ringMat));
        this.group.add(mesh);
        this.pickups.push({ s, x, mesh, cool: 0 });
      }
    }
  }

  private blocked(s: number): boolean {
    const t = this.track;
    return (
      t.gaps.some((g) => s > g.s0 - 80 && s < g.s1 + 60) ||
      t.holes.some((h) => s > h.s0 - 60 && s < h.s1 + 20)
    );
  }

  reset(ships: Ship[]): void {
    for (const m of this.missiles) this.group.remove(m.mesh);
    for (const m of this.mines) this.group.remove(m.mesh);
    for (const p of this.pulses) this.group.remove(p.mesh);
    this.missiles = [];
    this.mines = [];
    this.pulses = [];
    for (const p of this.pickups) p.cool = 0;
    for (const s of ships) {
      s.item = null;
      s.shieldT = 0;
      s.spinT = 0;
    }
  }

  private place(obj: THREE.Object3D, s: number, x: number, lift: number): void {
    this.track.frameAt(s, this.f);
    obj.position.copy(this.f.pos).addScaledVector(this.f.right, x).addScaledVector(this.f.up, lift);
  }

  /** Spelaren (eller AI) trycker på knappen. */
  use(ship: Ship, ships: Ship[]): void {
    const item = ship.item;
    if (!item || ship.koT > 0) return;
    ship.item = null;
    ship.itemT = 0;
    const L = this.track.length;
    switch (item) {
      case 'shield':
        ship.shieldT = 7;
        break;
      case 'mine': {
        const mesh = new THREE.Mesh(this.mineGeo, this.mineMat);
        this.group.add(mesh);
        this.mines.push({ s: ship.s - 7, x: ship.x, owner: ship, age: 0, mesh });
        break;
      }
      case 'missile': {
        let target: Ship | null = null;
        let best = 1e9;
        for (const o of ships) {
          if (o === ship || o.koT > 0) continue;
          const d = wrapD(o.s - ship.s, L);
          if (d > 6 && d < 700 && d + Math.abs(o.x - ship.x) * 4 < best) {
            best = d + Math.abs(o.x - ship.x) * 4;
            target = o;
          }
        }
        const mesh = new THREE.Mesh(this.missileGeo, this.missileMat);
        this.group.add(mesh);
        this.missiles.push({ s: ship.s + 5, x: ship.x, speed: Math.max(300, ship.speed + 140), target, owner: ship, life: 4.5, mesh });
        break;
      }
      case 'pulse': {
        const mesh = new THREE.Mesh(this.pulseGeo, this.pulseMat.clone());
        this.group.add(mesh);
        this.pulses.push({ mesh, t: 0, s: ship.s, x: ship.x });
        for (const o of ships) {
          if (o === ship) continue;
          const d = wrapD(o.s - ship.s, L);
          if (Math.abs(d) < 55 && Math.abs(o.x - ship.x) < 30) {
            if (o.hit(Math.sign(o.x - ship.x) || 1)) this.events.hit?.(o, 'pulse');
          }
        }
        break;
      }
    }
    this.events.used?.(ship, item);
  }

  private give(ship: Ship, ships: Ship[]): void {
    let rank = 0;
    for (const o of ships) if (o.s > ship.s) rank++;
    const pool = rank <= 1 ? WEIGHTS.front : rank <= 4 ? WEIGHTS.mid : WEIGHTS.back;
    ship.item = pickRandom(pool);
    ship.itemT = 0;
    this.events.pickup?.(ship, ship.item);
  }

  /** AI avgör när föremålet ska användas. */
  private aiUse(ship: Ship, dt: number, ships: Ship[]): void {
    if (!ship.item) return;
    ship.itemT += dt;
    if (ship.itemT < 1.8) return;
    const L = this.track.length;
    let ahead = false;
    let behind = false;
    let near = 0;
    for (const o of ships) {
      if (o === ship || o.koT > 0) continue;
      const d = wrapD(o.s - ship.s, L);
      const dx = Math.abs(o.x - ship.x);
      if (d > 20 && d < 260 && dx < 12) ahead = true;
      if (d < -4 && d > -55 && dx < 9) behind = true;
      if (Math.abs(d) < 40 && dx < 22) near++;
    }
    const waited = ship.itemT > 9;
    const it = ship.item;
    if ((it === 'missile' && (ahead || waited)) || (it === 'mine' && (behind || waited)) || (it === 'shield' && ((behind && Math.random() < dt * 2) || waited)) || (it === 'pulse' && (near > 0 || ship.itemT > 14))) {
      this.use(ship, ships);
    }
  }

  update(dt: number, ships: Ship[], player: Ship): void {
    this.t += dt;
    const L = this.track.length;
    // plattor
    for (const p of this.pickups) {
      p.cool = Math.max(0, p.cool - dt);
      p.mesh.visible = p.cool <= 0;
      if (p.cool <= 0) {
        this.place(p.mesh, p.s, p.x, HOVER + 0.3 + Math.sin(this.t * 2 + p.s) * 0.15);
        p.mesh.rotation.y = this.t * 1.8;
        p.mesh.children[1].rotation.x = this.t * 1.2;
        for (const sh of ships) {
          if (sh.item || sh.koT > 0) continue;
          if (Math.abs(wrapD(sh.s - p.s, L)) < 5 && Math.abs(sh.x - p.x) < 4.2) {
            p.cool = COOLDOWN;
            this.give(sh, ships);
            break;
          }
        }
      }
    }
    // AI-användning
    for (const sh of ships) if (sh !== player) this.aiUse(sh, dt, ships);
    // missiler
    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const m = this.missiles[i];
      m.life -= dt;
      m.s += m.speed * dt;
      if (m.target && m.target.koT <= 0) {
        const want = m.target.x - m.x;
        m.x += Math.max(-26, Math.min(26, want * 4)) * dt;
      }
      let done = m.life <= 0;
      for (const o of ships) {
        if (o === m.owner || o.koT > 0) continue;
        if (Math.abs(wrapD(o.s - m.s, L)) < 4.5 && Math.abs(o.x - m.x) < 3.4) {
          if (o.hit(Math.sign(o.x - m.x) || 1)) this.events.hit?.(o, 'missile');
          done = true;
          break;
        }
      }
      if (done) {
        this.group.remove(m.mesh);
        this.missiles.splice(i, 1);
      } else {
        this.place(m.mesh, m.s, m.x, HOVER + 0.2);
        this.track.frameAt(m.s, this.f);
        m.mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(this.f.right, this.f.up, this.f.tan.clone().negate()));
      }
    }
    // minor
    for (let i = this.mines.length - 1; i >= 0; i--) {
      const m = this.mines[i];
      m.age += dt;
      let done = m.age > 25;
      for (const o of ships) {
        if (o.koT > 0 || o.airH > 1) continue;
        if (o === m.owner && m.age < 1.2) continue;
        if (Math.abs(wrapD(o.s - m.s, L)) < 3.6 && Math.abs(o.x - m.x) < 3.2) {
          if (o.hit(Math.sign(o.x - m.x) || (Math.random() < 0.5 ? 1 : -1))) this.events.hit?.(o, 'mine');
          done = true;
          break;
        }
      }
      if (done) {
        this.group.remove(m.mesh);
        this.mines.splice(i, 1);
      } else {
        this.place(m.mesh, m.s, m.x, HOVER - 0.1 + Math.sin(this.t * 4 + i) * 0.08);
        m.mesh.rotation.y = this.t * 2;
        m.mesh.scale.setScalar(1 + Math.sin(this.t * 8) * 0.08);
      }
    }
    // chockvågor
    for (let i = this.pulses.length - 1; i >= 0; i--) {
      const p = this.pulses[i];
      p.t += dt;
      this.place(p.mesh, p.s + p.t * 20, p.x, HOVER);
      p.mesh.scale.setScalar(2 + p.t * 60);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - p.t / 0.55);
      if (p.t > 0.55) {
        this.group.remove(p.mesh);
        this.pulses.splice(i, 1);
      }
    }
  }
}
