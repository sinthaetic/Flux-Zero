import * as THREE from 'three';
import { Track, TRACK_WIDTH, Frame, makeFrame } from './track';
import { SHIPS, buildShipModel, type ShipDef } from './shipmodels';

export const BASE_SPEED = 150; // enheter/s  (≈ 540 km/h i mätaren)
export const BOOST_SPEED = 235;
export const KMH_PER_UNIT = 3.6;
const BOOST_COL = new THREE.Color(0xff8a1f);
const LIMIT = TRACK_WIDTH / 2 - 1.7;
const HOVER = 1.1;

function glowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.3, 'rgba(255,255,255,0.45)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export interface ShipUpdate {
  hitWall: boolean;
  padHit: boolean;
  boostStarted: boolean;
}

export class Ship {
  readonly group = new THREE.Group();
  /** Ljuspöl på banan under skeppet. */
  readonly underglow: THREE.Mesh;
  private body = new THREE.Group();
  private flames: THREE.Mesh[] = [];
  private flameGlow: THREE.Sprite[] = [];
  private baseGlow = 0x19e6ff;
  private flameMat = new THREE.MeshBasicMaterial({
    color: 0x19e6ff,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  s = 0;
  x = 0;
  vx = 0;
  speed = 0;
  energy = 1;
  boostK = 0; // 0..1 jämnad
  padBoost = 0; // sekunder kvar
  hitFlash = 0;
  steerSm = 0;
  boosting = false;
  braking = false;
  private hitCd = 0;
  private padCd = 0;
  private t = 0;
  private frame: Frame = makeFrame();
  private q = new THREE.Quaternion();
  private qa = new THREE.Quaternion();
  private m = new THREE.Matrix4();
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();
  private euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private wasBoosting = false;

  constructor(def: ShipDef = SHIPS[0]) {
    this.group.add(this.body);
    this.underglow = new THREE.Mesh(
      new THREE.PlaneGeometry(9, 12),
      new THREE.MeshBasicMaterial({
        map: glowTexture(),
        color: 0x19e6ff,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
      }),
    );
    this.underglow.matrixAutoUpdate = false;
    this.setModel(def);
  }

  /** Byt skeppsmodell (även under körning). */
  setModel(def: ShipDef): void {
    for (const c of [...this.body.children]) {
      this.body.remove(c);
      c.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
      });
    }
    this.flames = [];
    this.flameGlow = [];
    this.baseGlow = def.glow;
    const model = buildShipModel(def);
    this.body.add(model.group);
    for (const e of model.engines) {
      const flameGeo = new THREE.ConeGeometry(0.2, 1, 10, 1, true);
      flameGeo.rotateX(Math.PI / 2);
      flameGeo.translate(0, 0, 0.5);
      const flame = new THREE.Mesh(flameGeo, this.flameMat);
      flame.position.copy(e).add(new THREE.Vector3(0, 0, 0.05));
      this.body.add(flame);
      this.flames.push(flame);
      const spr = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: glowTexture(), color: def.glow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
      );
      spr.position.copy(e).add(new THREE.Vector3(0, 0, 0.1));
      this.body.add(spr);
      this.flameGlow.push(spr);
    }
    this.body.scale.setScalar(def.scale);
  }

  reset(s: number, x = 0): void {
    this.s = s;
    this.x = x;
    this.vx = 0;
    this.speed = 0;
    this.energy = 1;
    this.boostK = 0;
    this.padBoost = 0;
    this.hitFlash = 0;
    this.steerSm = 0;
    this.boosting = false;
    this.wasBoosting = false;
    this.hitCd = 0;
    this.padCd = 0;
  }

  /** Knuff från en annan farkost: sidoimpuls och fartförlust. */
  bump(sideImpulse: number, speedMul: number): void {
    this.vx += sideImpulse;
    this.speed *= speedMul;
    this.hitFlash = Math.max(this.hitFlash, 0.6);
  }

  /** Autopilot (meny, efter målgång). */
  autopilotSteer(): number {
    return THREE.MathUtils.clamp(-this.x * 0.22 + Math.sin(this.t * 0.7) * 0.25, -1, 1);
  }

  update(
    dt: number,
    track: Track,
    steerIn: number,
    boostHeld: boolean,
    pads: ReadonlyArray<{ s: number; x: number }>,
    opts: { cruise?: number; drive?: boolean; brake?: boolean; scale?: number } = {},
  ): ShipUpdate {
    const res: ShipUpdate = { hitWall: false, padHit: false, boostStarted: false };
    this.t += dt;
    const drive = opts.drive ?? true;
    const k = track.curvatureAt(this.s);

    // boost
    this.padBoost = Math.max(0, this.padBoost - dt);
    this.padCd = Math.max(0, this.padCd - dt);
    const braking = !!opts.brake && drive;
    this.braking = braking;
    const wantBoost = drive && boostHeld && !braking && this.energy > 0.02;
    if (wantBoost) this.energy = Math.max(0, this.energy - dt * 0.34);
    else this.energy = Math.min(1, this.energy + dt * (this.boosting ? 0 : 0.09));
    if (braking) this.padBoost = 0;
    this.boosting = wantBoost || this.padBoost > 0;
    if (this.boosting && !this.wasBoosting) res.boostStarted = true;
    this.wasBoosting = this.boosting;
    this.boostK += ((this.boosting ? 1 : 0) - this.boostK) * Math.min(1, dt * (this.boosting ? 5 : 2.2));

    // fart
    const target = opts.cruise ?? (braking ? BASE_SPEED * 0.45 : this.boosting ? BOOST_SPEED : BASE_SPEED * (opts.scale ?? 1));
    const acc = this.speed < target ? (this.boosting ? 120 : 48) : braking ? 170 : 40;
    this.speed += Math.sign(target - this.speed) * Math.min(Math.abs(target - this.speed), acc * dt);
    if (!drive && !opts.cruise) this.speed = 0;

    // sidled
    this.steerSm += (steerIn - this.steerSm) * Math.min(1, dt * 14);
    const grip = braking ? 1.35 : 1; // broms ger bättre grepp i kurvor
    const latMax = (17 + this.speed * 0.02) * grip;
    const tvx = this.steerSm * latMax - (k * this.speed * this.speed * 0.13 * 0.18) / grip;
    this.vx += (tvx - this.vx) * Math.min(1, dt * 6.5);
    this.x += this.vx * dt;
    this.hitCd = Math.max(0, this.hitCd - dt);
    this.hitFlash = Math.max(0, this.hitFlash - dt * 2.5);
    if (Math.abs(this.x) > LIMIT) {
      const side = Math.sign(this.x);
      this.x = side * LIMIT;
      if (this.vx * side > 0) this.vx *= -0.25;
      this.speed *= 1 - Math.min(0.5, dt * 1.6); // skrap
      if (this.hitCd <= 0) {
        this.hitCd = 0.35;
        this.hitFlash = 1;
        this.speed *= 0.88;
        res.hitWall = true;
      }
    }

    const prevS = this.s;
    this.s += this.speed * dt;

    // boostplattor
    if (this.padCd <= 0 && drive) {
      const w = track.wrap(this.s);
      for (const p of pads) {
        let d = p.s - w;
        if (d > track.length / 2) d -= track.length;
        if (d < -track.length / 2) d += track.length;
        if (Math.abs(d) < 9 + this.speed * dt && Math.abs(this.x - p.x) < 5.5) {
          this.padBoost = 1.7;
          this.padCd = 1.2;
          this.energy = Math.min(1, this.energy + 0.12);
          res.padHit = true;
          break;
        }
      }
    }
    void prevS;
    return res;
  }

  /** Placera 3D-objekten från aktuellt läge. */
  place(track: Track): Frame {
    const f = track.frameAt(this.s, this.frame);
    const bob = Math.sin(this.t * 2.3) * 0.12 + Math.sin(this.t * 5.1) * 0.03;
    const k = track.curvatureAt(this.s);
    this.tmp.copy(f.pos).addScaledVector(f.right, this.x).addScaledVector(f.up, HOVER + bob);
    this.group.position.copy(this.tmp);
    this.m.makeBasis(f.right, f.up, this.tmp2.copy(f.tan).negate());
    this.q.setFromRotationMatrix(this.m);
    const yaw = -Math.atan2(this.vx, Math.max(40, this.speed)) * 1.6;
    const roll = -this.steerSm * 0.5 - k * 9 * (this.speed / BASE_SPEED) + Math.sin(this.t * 1.7) * 0.035 + this.hitFlash * Math.sin(this.t * 60) * 0.12;
    const pitch = -this.boostK * 0.06 + Math.sin(this.t * 2.1 + 1) * 0.015;
    this.qa.setFromEuler(this.euler.set(pitch, yaw, roll, 'YXZ'));
    this.q.multiply(this.qa);
    this.group.quaternion.copy(this.q);

    // motorflamma
    const len = 1.2 + (this.speed / BASE_SPEED) * 1.3 + this.boostK * 1.6 + Math.sin(this.t * 40) * 0.15;
    const col = this.flameMat.color;
    col.setHex(this.baseGlow).lerp(BOOST_COL, this.boostK);
    if (this.braking) col.setHex(0xff2b4a);
    for (const fl of this.flames) fl.scale.set(1 + this.boostK * 0.4, 1 + this.boostK * 0.4, len);
    for (const sp of this.flameGlow) {
      (sp.material as THREE.SpriteMaterial).color.copy(col);
      sp.scale.setScalar(0.8 + this.boostK * 1.2);
    }

    // ljuspöl
    this.m.makeBasis(f.right, f.tan, f.up);
    this.m.setPosition(this.tmp2.copy(f.pos).addScaledVector(f.right, this.x).addScaledVector(f.up, 0.12));
    this.underglow.matrix.copy(this.m);
    const mat = this.underglow.material as THREE.MeshBasicMaterial;
    mat.color.copy(col);
    mat.opacity = 0.4 + this.boostK * 0.35;
    return f;
  }
}
