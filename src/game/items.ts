import * as THREE from 'three';
import { Track, Frame, makeFrame } from './track';
import { Ship } from './ship';

export type ItemId = 'missile' | 'mine' | 'shield' | 'pulse' | 'seeker';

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
  mesh: THREE.Group;
  flame: THREE.Mesh;
  smokeT: number;
  /** jägare: söker upp ledaren, flyger förbi alla andra */
  seek?: boolean;
}
interface Puff {
  mesh: THREE.Mesh;
  t: number;
  life: number;
  grow: number;
}
interface Boom {
  group: THREE.Group;
  t: number;
  size: number;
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
  hit?(ship: Ship, item: ItemId, owner: Ship | null): void;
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
  private puffs: Puff[] = [];
  private booms: Boom[] = [];
  private puffGeo = new THREE.IcosahedronGeometry(0.5, 0);
  private boomGeo = new THREE.IcosahedronGeometry(1, 1);
  private boomRing = new THREE.TorusGeometry(1, 0.06, 6, 36);
  private bodyGeo = new THREE.CylinderGeometry(0.2, 0.2, 1.8, 10).rotateX(Math.PI / 2);
  private noseGeo = new THREE.ConeGeometry(0.2, 0.75, 10).rotateX(-Math.PI / 2).translate(0, 0, -1.28);
  private bandGeo = new THREE.CylinderGeometry(0.215, 0.215, 0.22, 10).rotateX(Math.PI / 2).translate(0, 0, 0.1);
  private finGeo = new THREE.BoxGeometry(0.04, 0.55, 0.55).translate(0, 0.36, 0.72);
  private flameGeo = new THREE.ConeGeometry(0.17, 1.7, 8, 1, true).rotateX(Math.PI / 2).translate(0, 0, 1.75);
  private bodyMat = new THREE.MeshBasicMaterial({ color: 0xdde6f2 });
  private noseMat = new THREE.MeshBasicMaterial({ color: 0xff2b4a });
  private bandMat = new THREE.MeshBasicMaterial({ color: 0xff8a1f });
  private finMat = new THREE.MeshBasicMaterial({ color: 0x19e6ff, side: THREE.DoubleSide });
  private flameMat = new THREE.MeshBasicMaterial({ color: 0xff8a2b, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  private seekBodyMat = new THREE.MeshBasicMaterial({ color: 0x2a1840 });
  private seekNoseMat = new THREE.MeshBasicMaterial({ color: 0xff2bd6 });
  private seekBandMat = new THREE.MeshBasicMaterial({ color: 0xb26bff });
  private seekFlameMat = new THREE.MeshBasicMaterial({ color: 0xc070ff, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  private mineGeo = new THREE.OctahedronGeometry(1.15, 0);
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

  /** Förhandsversion: vapencell ur Blender – metallbur, lysande kristallkärna som snurrar, neonband och en ljuscirkel under. */
  private pvCore: THREE.MeshBasicMaterial | null = null;
  previewCells(kit: Map<string, THREE.Mesh[]> | null, env: THREE.Texture | null): void {
    const parts = kit?.get('cell');
    if (!parts || this.pvCore) return;
    const frame = new THREE.MeshStandardMaterial({ color: 0x1a1e26, metalness: 0.85, roughness: 0.3, envMap: env });
    const core = new THREE.MeshBasicMaterial({ color: 0xff2bd6, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
    const band = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x19e6ff).multiplyScalar(2.2) });
    this.pvCore = core;
    const halo = new THREE.Mesh(
      new THREE.RingGeometry(0.6, 2.2, 32).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { col: { value: new THREE.Color(0xff2bd6) } },
        vertexShader: 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: 'uniform vec3 col; varying vec2 vP; void main(){ float r = length(vP); float a = smoothstep(2.2,1.2,r) * smoothstep(0.6,1.0,r) * 0.35 + smoothstep(0.06,0.0,abs(r-1.7)) * 0.5; gl_FragColor = vec4(col * a, 1.0); }',
      }),
    );
    for (const p of this.pickups) {
      p.mesh.clear();
      const cage = new THREE.Group();
      const gem = new THREE.Group();
      for (const m of parts) {
        const nm = (m.material as THREE.Material).name;
        const mm = new THREE.Mesh(m.geometry, nm === 'frame' ? frame : nm === 'core' ? core : band);
        (nm === 'core' ? gem : cage).add(mm);
      }
      const h = halo.clone();
      h.position.y = (-(HOVER + 0.3) + 0.08) / 0.85;
      p.mesh.add(cage, gem, h);
      p.mesh.scale.setScalar(0.85);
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
    for (const p of this.puffs) this.group.remove(p.mesh);
    for (const b of this.booms) this.group.remove(b.group);
    this.puffs = [];
    this.booms = [];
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

  private puff(at: THREE.Vector3, size: number, life: number, grow: number): void {
    const mesh = new THREE.Mesh(
      this.puffGeo,
      new THREE.MeshBasicMaterial({ color: 0xff9a3a, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    mesh.position.copy(at);
    mesh.scale.setScalar(size);
    this.group.add(mesh);
    this.puffs.push({ mesh, t: 0, life, grow });
  }

  /** Explosion: ljusklot + chockring + gnistor. */
  private boom(s: number, x: number, size: number): void {
    const g = new THREE.Group();
    const core = new THREE.Mesh(
      this.boomGeo,
      new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    const ring = new THREE.Mesh(
      this.boomRing,
      new THREE.MeshBasicMaterial({ color: 0xff4a2b, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    ring.rotation.x = Math.PI / 2;
    g.add(core, ring);
    this.place(g, s, x, HOVER + 0.3);
    this.group.add(g);
    this.booms.push({ group: g, t: 0, size });
    for (let i = 0; i < 10; i++) {
      const p = new THREE.Vector3().copy(g.position);
      p.x += (Math.random() - 0.5) * 3 * size;
      p.y += Math.random() * 2.5 * size;
      p.z += (Math.random() - 0.5) * 3 * size;
      this.puff(p, 0.5 * size, 0.55 + Math.random() * 0.3, 5 + Math.random() * 4);
    }
  }

  /** Spelaren (eller AI) trycker på knappen. */
  use(ship: Ship, ships: Ship[]): void {
    const item = ship.item;
    if (!item || ship.koT > 0 || ship.fork || ship.spJam) return; // föremål fungerar inte på sidovägar eller under störsändaren
    ships = ships.filter((o) => !o.fork);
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
        const mesh = new THREE.Group();
        const flame = new THREE.Mesh(this.flameGeo, this.flameMat);
        mesh.add(
          new THREE.Mesh(this.bodyGeo, this.bodyMat),
          new THREE.Mesh(this.noseGeo, this.noseMat),
          new THREE.Mesh(this.bandGeo, this.bandMat),
          flame,
        );
        for (let k = 0; k < 4; k++) {
          const fin = new THREE.Mesh(this.finGeo, this.finMat);
          fin.rotation.z = (k * Math.PI) / 2;
          mesh.add(fin);
        }
        mesh.scale.setScalar(1.5);
        this.group.add(mesh);
        this.missiles.push({ s: ship.s + 5, x: ship.x, speed: Math.max(300, ship.speed + 140), target, owner: ship, life: 4.5, mesh, flame, smokeT: 0 });
        break;
      }
      case 'seeker': {
        // jägare: låser på den som leder loppet och flyger förbi alla andra
        let target: Ship | null = null;
        for (const o of ships) if (o !== ship && o.koT <= 0 && (!target || o.prog > target.prog)) target = o;
        if (!target) break;
        const speed = Math.max(380, ship.speed + 200);
        const gap = wrapD(target.s - ship.s, L) < 0 ? wrapD(target.s - ship.s, L) + L : wrapD(target.s - ship.s, L);
        const life = Math.min(18, gap / Math.max(60, speed - target.speed) + 3);
        const mesh = new THREE.Group();
        const flame = new THREE.Mesh(this.flameGeo, this.seekFlameMat);
        mesh.add(new THREE.Mesh(this.bodyGeo, this.seekBodyMat), new THREE.Mesh(this.noseGeo, this.seekNoseMat), new THREE.Mesh(this.bandGeo, this.seekBandMat), flame);
        for (let k = 0; k < 4; k++) {
          const fin = new THREE.Mesh(this.finGeo, this.seekBandMat);
          fin.rotation.z = (k * Math.PI) / 2 + Math.PI / 4;
          mesh.add(fin);
        }
        mesh.scale.setScalar(1.9);
        this.group.add(mesh);
        this.missiles.push({ s: ship.s + 5, x: ship.x, speed, target, owner: ship, life, mesh, flame, smokeT: 0, seek: true });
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
            if (o.hit(Math.sign(o.x - ship.x) || 1)) this.events.hit?.(o, 'pulse', ship);
          }
        }
        break;
      }
    }
    this.events.used?.(ship, item);
  }

  /** Tidsjakt utan rivaler: inga föremål på banan, det finns ingen att använda dem mot. */
  private off = false;
  setOff(off: boolean): void {
    this.off = off;
    for (const p of this.pickups) p.mesh.visible = !off;
  }

  private give(ship: Ship, ships: Ship[]): void {
    let rank = 0;
    for (const o of ships) if (o.s > ship.s) rank++;
    const pool = rank <= 1 ? WEIGHTS.front : rank <= 4 ? WEIGHTS.mid : WEIGHTS.back;
    // jägaren: ovanlig, bara för de två sista, och bara en i luften åt gången
    const seekerOut = this.missiles.some((m) => m.seek) || ships.some((o) => o.item === 'seeker');
    ship.item = rank >= 6 && !seekerOut && Math.random() < 0.14 ? 'seeker' : pickRandom(pool);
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
    if ((it === 'missile' && (ahead || waited)) || (it === 'mine' && (behind || waited)) || (it === 'shield' && ((behind && Math.random() < dt * 2) || waited)) || (it === 'pulse' && (near > 0 || ship.itemT > 14)) || it === 'seeker') {
      this.use(ship, ships);
    }
  }

  /** Närmaste missil som jagar `ship`: tid kvar till träff (s) och sidled (missilens x minus skeppets). */
  threat(ship: Ship): { eta: number; dx: number; seek: boolean } | null {
    const L = this.track.length;
    let best: { eta: number; dx: number; seek: boolean } | null = null;
    for (const m of this.missiles) {
      if (m.target !== ship) continue;
      const gap = wrapD(ship.s - m.s, L);
      if (gap < 0) continue;
      const eta = gap / Math.max(20, m.speed - ship.speed);
      if (eta < Math.min(m.life, 6) && (!best || eta < best.eta)) best = { eta, dx: m.x - ship.x, seek: !!m.seek };
    }
    return best;
  }

  update(dt: number, allShips: Ship[], player: Ship): void {
    const ships = allShips.some((o) => o.fork) ? allShips.filter((o) => !o.fork) : allShips;
    this.t += dt;
    const L = this.track.length;
    // plattor
    if (this.pvCore) this.pvCore.color.setHex(0xff2bd6).multiplyScalar(1.3 + 0.6 * Math.sin(this.t * 4));
    for (const p of this.pickups) {
      if (this.off) continue;
      p.cool = Math.max(0, p.cool - dt);
      p.mesh.visible = p.cool <= 0;
      if (p.cool <= 0) {
        this.place(p.mesh, p.s, p.x, HOVER + 0.3 + Math.sin(this.t * 2 + p.s) * 0.15);
        p.mesh.rotation.y = this.t * 1.8;
        if (this.pvCore) p.mesh.children[1].rotation.y = -this.t * 3.2;
        else p.mesh.children[1].rotation.x = this.t * 1.2;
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
      if (m.target?.spJam) m.target = null; // störsändare: låsningen bryts
      if (m.target && m.target.koT <= 0) {
        const want = m.target.x - m.x;
        // missiler svänger trögare på slutet: en hård väjning i rätt ögonblick (när varningen blinkar) räddar
        const close = wrapD(m.target.s - m.s, L) / Math.max(20, m.speed - m.target.speed);
        const rate = m.seek ? (close < 0.5 ? 9 : 30) : close < 0.9 ? 3 : 26;
        m.x += Math.max(-rate, Math.min(rate, want * 4)) * dt;
      } else if (m.seek) m.life = Math.min(m.life, 0.4); // målet borta: självförstör
      let done = m.life <= 0;
      // en mina i vägen tar missilen (släpp en mina bakom dig som skydd)
      for (let j = this.mines.length - 1; j >= 0; j--) {
        const mn = this.mines[j];
        if (Math.abs(wrapD(mn.s - m.s, L)) < 4 && Math.abs(mn.x - m.x) < 3.4) {
          this.boom(mn.s, mn.x, 1.3);
          this.group.remove(mn.mesh);
          this.mines.splice(j, 1);
          m.life = 0;
          done = true;
          break;
        }
      }
      for (const o of done ? [] : ships) {
        if (o === m.owner || o.koT > 0) continue;
        if (m.seek && o !== m.target) continue; // jägaren flyger förbi alla utom ledaren
        // svept träfftest: missilen får inte hoppa förbi skeppet mellan två bildrutor
        const gNow = wrapD(o.s - m.s, L);
        const gPrev = gNow + (m.speed - o.speed) * dt;
        const crossed = gPrev > 0 && gNow < 0 && gPrev < 40;
        if ((Math.abs(gNow) < 4.5 || crossed) && Math.abs(o.x - m.x) < (m.seek ? 3.4 : 2.7)) {
          if (o.hit(Math.sign(o.x - m.x) || 1)) this.events.hit?.(o, m.seek ? 'seeker' : 'missile', m.owner);
          this.boom(o.s, o.x, m.seek ? 1.7 : 1);
          if (m.seek) {
            // tryckvåg: skepp tätt intill ledaren åker också med
            for (const q of ships) {
              if (q === o || q === m.owner || q.koT > 0) continue;
              if (Math.abs(wrapD(q.s - o.s, L)) < 9 && Math.abs(q.x - o.x) < 6 && q.hit(Math.sign(q.x - o.x) || 1)) this.events.hit?.(q, 'seeker', m.owner);
            }
          }
          done = true;
          break;
        }
      }
      if (done) {
        if (m.life <= 0) this.boom(m.s, m.x, 0.6);
        this.group.remove(m.mesh);
        this.missiles.splice(i, 1);
      } else {
        this.place(m.mesh, m.s, m.x, HOVER + 0.2);
        m.flame.scale.set(1, 1, 0.8 + Math.random() * 0.5);
        m.smokeT -= dt;
        while (m.smokeT <= 0) {
          m.smokeT += 0.025;
          this.puff(m.mesh.position, 0.4 + Math.random() * 0.15, 0.6, 2.2);
        }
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
        if (o.koT > 0 || o.airH > 1 || o.spJam) continue;
        if (o === m.owner && m.age < 1.2) continue;
        if (Math.abs(wrapD(o.s - m.s, L)) < 3.6 && Math.abs(o.x - m.x) < 3.2) {
          if (o.hit(Math.sign(o.x - m.x) || (Math.random() < 0.5 ? 1 : -1))) this.events.hit?.(o, 'mine', m.owner);
          this.boom(m.s, m.x, 1.3);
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
    // rök och explosioner
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i];
      p.t += dt;
      const k = p.t / p.life;
      if (k >= 1) {
        this.group.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.puffs.splice(i, 1);
        continue;
      }
      p.mesh.scale.multiplyScalar(1 + p.grow * dt);
      const mat = p.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.8 * (1 - k);
      mat.color.setHex(k < 0.35 ? 0xff9a3a : 0x883018);
    }
    for (let i = this.booms.length - 1; i >= 0; i--) {
      const b = this.booms[i];
      b.t += dt;
      const k = b.t / 0.5;
      if (k >= 1) {
        this.group.remove(b.group);
        for (const c of b.group.children) (c as THREE.Mesh).material instanceof THREE.Material && ((c as THREE.Mesh).material as THREE.Material).dispose();
        this.booms.splice(i, 1);
        continue;
      }
      const [core, ring] = b.group.children as THREE.Mesh[];
      core.scale.setScalar(b.size * (1 + k * 4.5));
      (core.material as THREE.MeshBasicMaterial).opacity = (1 - k) ** 2;
      ring.scale.setScalar(b.size * (1.5 + k * 11));
      (ring.material as THREE.MeshBasicMaterial).opacity = 1 - k;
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
