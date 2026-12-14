import * as THREE from 'three';
import { Track, makeFrame } from './track';
import type { Ship } from './ship';

/**
 * Banfaror: stamp-pressar i Titanverket och blixtnedslag i regn. Allt syns innan det slår till:
 * pressarna lyser rött och sänker sig lite, blixten markerar sin punkt på vägen en sekund i förväg.
 */
export type HazardKind = 'press' | 'strike';

interface Press {
  s: number;
  x: number;
  w: number;
  per: number;
  ph: number;
  ram: THREE.Group;
  warn: THREE.MeshBasicMaterial;
  pad: THREE.MeshBasicMaterial;
  down: boolean;
}
interface Strike {
  s: number;
  x: number;
  t: number;
  ring: THREE.Mesh;
  bolt: THREE.Group | null;
  hit: boolean;
}

const PRESS_TOP = 9.5; // kolvens underkant i viloläge (m över vägen)
const WARN = 0.5; // sekunder av rött sken innan slaget
const STRIKE_WARN = 1.25;

const wrapD = (d: number, L: number): number => ((((d + L / 2) % L) + L) % L) - L / 2;

export class Hazards {
  readonly group = new THREE.Group();
  private presses: Press[] = [];
  private strikes: Strike[] = [];
  private t = 0;
  private nextStrike = 9;
  private f = makeFrame();
  private cool = new Map<Ship, number>();
  private m4 = new THREE.Matrix4();
  /** träff på ett skepp */
  onHit: (ship: Ship, kind: HazardKind) => void = () => {};
  /** blixten slog ner (för ljus och åska) */
  onStrike: (near: boolean) => void = () => {};
  /** en press slog i närheten av spelaren (0–1 hur nära) */
  onSlam: (k: number) => void = () => {};

  private steel = new THREE.MeshStandardMaterial({ color: 0x3a3f48, metalness: 0.8, roughness: 0.4 });
  private plate = new THREE.MeshStandardMaterial({ color: 0x23262c, metalness: 0.6, roughness: 0.55 });
  private stripe = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xffa000, emissiveIntensity: 1.2, metalness: 0.3, roughness: 0.5 });
  private padGeo = new THREE.PlaneGeometry(1, 4.6).rotateX(-Math.PI / 2);
  private ringGeo = new THREE.RingGeometry(2.7, 4.5, 40);
  private discGeo = new THREE.CircleGeometry(4.5, 40);
  private colGeo = new THREE.CylinderGeometry(0.5, 1.4, 70, 12, 1, true).rotateX(Math.PI / 2).translate(0, 0, 35);
  private glowMat = new THREE.MeshBasicMaterial({ color: 0x5a8cff, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  private boltMat = new THREE.MeshBasicMaterial({ color: 0xcfe6ff, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  private boltGeo = new THREE.BoxGeometry(0.6, 1, 0.6);

  constructor(private track: Track) {
    if (track.def.theme === 'mecha') this.buildPresses();
  }

  /** Pressar: några portaler över banan, varje med två kolvar i olika filer och motsatt takt – en fil är alltid fri. */
  private buildPresses(): void {
    const L = this.track.length;
    const spots: number[] = [];
    let s = 900;
    while (s < L - 600 && spots.length < 5) {
      if (this.track.clearAt(s) && this.track.clearAt(s + 30) && this.track.clearAt(s - 30)) {
        spots.push(s);
        s += 1300;
      } else s += 40;
    }
    let seed = 11;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    const pillarGeo = new THREE.BoxGeometry(1.4, 14, 1.8);
    const beamGeo = new THREE.BoxGeometry(1, 1.6, 2.2);
    for (const ps of spots) {
      const hw = this.track.halfAt(ps);
      const lane = hw * 0.62;
      const w = Math.min(8, hw * 0.6);
      const gantry = new THREE.Group();
      for (const side of [-1, 1]) {
        const p = new THREE.Mesh(pillarGeo, this.steel);
        p.position.set(side * (hw + 1.6), 7, 0);
        gantry.add(p);
      }
      const beam = new THREE.Mesh(beamGeo, this.steel);
      beam.scale.x = hw * 2 + 4.6;
      beam.position.y = 14.2;
      gantry.add(beam);
      this.placeObj(gantry, ps, 0, 0);
      this.group.add(gantry);
      // två av tre filer får en kolv, i motsatt takt
      const free = Math.floor(rnd() * 3);
      const lanes = [-lane, 0, lane].filter((_, i) => i !== free);
      const per = 2.8 + rnd() * 0.8;
      const ph = rnd();
      lanes.forEach((x, k) => {
        const ram = new THREE.Group();
        const head = new THREE.Mesh(new THREE.BoxGeometry(w, 2.2, 3.2), this.plate);
        head.position.y = 1.1;
        const warn = new THREE.MeshBasicMaterial({ color: 0xff1030, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
        const glow = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, 0.25, 3.4), warn);
        glow.position.y = 0.05;
        const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, 0.35, 3.25), this.stripe);
        band.position.y = 2.0;
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 12, 10), this.steel);
        rod.position.y = 2.2 + 6;
        ram.add(head, glow, band, rod);
        this.group.add(ram);
        // markering på vägen: svagt orange i vila, pulserande rött före slaget
        const pad = new THREE.MeshBasicMaterial({ color: 0xff7a10, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
        const padMesh = new THREE.Mesh(this.padGeo, pad);
        padMesh.scale.set(w + 0.6, 1, 1);
        this.placeObj(padMesh, ps, x, 0.07);
        this.group.add(padMesh);
        this.presses.push({ s: ps, x, w, per, ph: (ph + k * 0.5) % 1, ram, warn, pad, down: false });
      });
    }
  }

  private placeObj(o: THREE.Object3D, s: number, x: number, lift: number): void {
    this.track.frameAt(s, this.f);
    o.position.copy(this.f.pos).addScaledVector(this.f.right, x).addScaledVector(this.f.up, lift);
    this.m4.makeBasis(this.f.right, this.f.up, this.f.tan.clone().negate());
    o.quaternion.setFromRotationMatrix(this.m4);
  }

  /** Kolvens höjd (m över vägen) och varningsgrad 0–1 vid tid t. */
  private pressState(p: Press): { y: number; warn: number; down: boolean } {
    const u = (((this.t / p.per + p.ph) % 1) + 1) % 1;
    const T = p.per;
    const tw0 = 0.62, tw1 = tw0 + WARN / T, slam = tw1 + 0.12 / T, hold = slam + 0.35 / T;
    if (u < tw0) return { y: PRESS_TOP, warn: 0, down: false };
    if (u < tw1) {
      const k = (u - tw0) / (tw1 - tw0);
      return { y: PRESS_TOP - 0.8 * k, warn: k, down: false };
    }
    if (u < slam) {
      const k = (u - tw1) / (slam - tw1);
      return { y: PRESS_TOP - 0.8 - (PRESS_TOP - 0.8) * k * k, warn: 1, down: k > 0.6 };
    }
    if (u < hold) return { y: 0, warn: 1, down: true };
    const k = (u - hold) / (1 - hold);
    return { y: PRESS_TOP * (1 - (1 - k) * (1 - k)), warn: 1 - k, down: false };
  }

  update(dt: number, ships: Ship[], player: Ship, rain: { rain: number; visible: number; theme: string }, racing: boolean): void {
    this.t += dt;
    const L = this.track.length;
    for (const [sh, c] of this.cool) this.cool.set(sh, c - dt);
    // pressar
    for (const p of this.presses) {
      const st = this.pressState(p);
      this.placeObj(p.ram, p.s, p.x, st.y);
      const pulse = 0.6 + 0.4 * Math.sin(this.t * 40);
      p.warn.opacity = st.warn * pulse;
      p.pad.opacity = 0.12 + 0.5 * st.warn * pulse;
      p.pad.color.setHex(st.warn > 0.05 ? 0xff1a30 : 0xff7a10);
      const pd = Math.abs(wrapD(player.s - p.s, L));
      if (st.down && !p.down && pd < 140) this.onSlam(1 - pd / 140); // dovt slag nära spelaren
      p.down = st.down;
      if (!st.down || !racing) continue;
      for (const sh of ships) {
        if (sh.fork || sh.koT > 0 || (this.cool.get(sh) ?? 0) > 0) continue;
        if (Math.abs(wrapD(sh.s - p.s, L)) < 2.6 && Math.abs(sh.x - p.x) < p.w / 2 + 1.1) {
          this.cool.set(sh, 1.2);
          if (sh.hit(Math.sign(sh.x - p.x) || 1)) {
            sh.speed *= 0.8;
            this.onHit(sh, 'press');
          }
        }
      }
    }
    // blixtnedslag i regn (inte snö)
    const stormOk = racing && rain.theme !== 'ice' && rain.rain > 0.5 && rain.visible > 0.2;
    if (stormOk) {
      this.nextStrike -= dt;
      if (this.nextStrike <= 0 && !player.fork) {
        this.nextStrike = 7 + Math.random() * 8;
        const s = player.s + 150 + Math.random() * 90;
        const hw = this.track.halfAt(s) - 2.5;
        const x = Math.random() < 0.45 ? Math.max(-hw, Math.min(hw, player.x + (Math.random() - 0.5) * 6)) : (Math.random() * 2 - 1) * hw;
        const m0 = (c: number) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
        const ring = new THREE.Mesh(this.ringGeo, m0(0xd8ecff));
        // fylld skiva och en svag ljuspelare uppåt så att punkten syns på håll
        const disc = new THREE.Mesh(this.discGeo, m0(0x7fb8ff));
        const col = new THREE.Mesh(this.colGeo, m0(0x8fc4ff));
        ring.add(disc, col);
        this.group.add(ring);
        this.strikes.push({ s, x, t: 0, ring, bolt: null, hit: false });
      }
    }
    for (let i = this.strikes.length - 1; i >= 0; i--) {
      const k = this.strikes[i];
      k.t += dt;
      // markering på vägen: ring som pulserar allt snabbare och drar ihop sig
      this.placeObj(k.ring, k.s, k.x, 0.15);
      k.ring.rotateX(-Math.PI / 2);
      const m = k.ring.material as THREE.MeshBasicMaterial;
      if (k.t < STRIKE_WARN) {
        const a = k.t / STRIKE_WARN;
        k.ring.scale.setScalar(1.4 - 0.5 * a);
        const pulse = 0.55 + 0.45 * Math.sin(k.t * (10 + a * 30));
        m.opacity = Math.min(1, (0.6 + 0.6 * a) * pulse);
        (k.ring.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>).material.opacity = (0.15 + 0.3 * a) * pulse;
        (k.ring.children[1] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>).material.opacity = 0.08 + 0.22 * a;
      } else if (!k.bolt) {
        k.bolt = this.makeBolt();
        this.placeObj(k.bolt, k.s, k.x, 0);
        this.group.add(k.bolt);
        this.onStrike(Math.abs(wrapD(player.s - k.s, L)) < 260);
        for (const sh of ships) {
          if (sh.fork || sh.koT > 0) continue;
          if (Math.abs(wrapD(sh.s - k.s, L)) < 4.5 && Math.abs(sh.x - k.x) < 4.5 && sh.hit(Math.sign(sh.x - k.x) || 1)) this.onHit(sh, 'strike');
        }
      }
      if (k.bolt) {
        const a = (k.t - STRIKE_WARN) / 0.35;
        this.boltMat.opacity = Math.max(0, 1 - a) * (Math.random() < 0.3 ? 0.4 : 1);
        m.opacity = Math.max(0, 1 - a) * 1.4;
        this.glowMat.opacity = this.boltMat.opacity * 0.45;
        for (const c of k.ring.children) ((c as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - a) * 0.5;
        k.ring.scale.setScalar(0.9 + a * 1.5);
        if (a >= 1) {
          this.group.remove(k.ring, k.bolt);
          m.dispose();
          for (const c of k.ring.children) ((c as THREE.Mesh).material as THREE.Material).dispose();
          this.strikes.splice(i, 1);
        }
      }
    }
  }

  /** Taggig blixt från skyn ner till vägen (byggd av tunna lådor). */
  private makeBolt(): THREE.Group {
    const g = new THREE.Group();
    let x = 0, z = 0, y = 0;
    const H = 140;
    const steps = 14;
    for (let i = 0; i < steps; i++) {
      const y1 = y + (H / steps) * (0.7 + Math.random() * 0.6);
      const x1 = (Math.random() - 0.5) * 9 * (i / steps + 0.25);
      const z1 = (Math.random() - 0.5) * 9 * (i / steps + 0.25);
      const a = new THREE.Vector3(x, y, z), b = new THREE.Vector3(x1, y1, z1);
      const seg = new THREE.Mesh(this.boltGeo, this.boltMat);
      seg.position.copy(a).add(b).multiplyScalar(0.5);
      seg.scale.set(i < 3 ? 1.6 : 1, a.distanceTo(b), i < 3 ? 1.6 : 1);
      seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      g.add(seg);
      const glow = new THREE.Mesh(this.boltGeo, this.glowMat);
      glow.position.copy(seg.position);
      glow.quaternion.copy(seg.quaternion);
      glow.scale.set(seg.scale.x * 4, seg.scale.y, seg.scale.z * 4);
      g.add(glow);
      x = x1; y = y1; z = z1;
    }
    return g;
  }

  get hasPresses(): boolean {
    return this.presses.length > 0;
  }

  /** Närmaste press framför (för datorns väjning): sidoläge och bredd, eller null. */
  pressAhead(sh: Ship, dist: number): { s: number; x: number; w: number }[] {
    const L = this.track.length;
    const out: { s: number; x: number; w: number }[] = [];
    for (const p of this.presses) {
      const d = wrapD(p.s - sh.s, L);
      if (d > -3 && d < dist && !sh.fork) out.push({ s: p.s, x: p.x, w: p.w });
    }
    return out;
  }

  dispose(): void {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.geometry !== this.ringGeo && m.geometry !== this.boltGeo && m.geometry !== this.discGeo && m.geometry !== this.colGeo) m.geometry.dispose();
    });
  }
}
