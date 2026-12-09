import * as THREE from 'three';
import { Track, TRACK_WIDTH, Frame, makeFrame } from './track';

export const BASE_SPEED = 150; // enheter/s  (≈ 540 km/h i mätaren)
export const BOOST_SPEED = 235;
export const KMH_PER_UNIT = 3.6;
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
  private wasBoosting = false;

  constructor() {
    const hullMat = new THREE.MeshLambertMaterial({ color: 0xdfe8ff, flatShading: true });
    const darkMat = new THREE.MeshLambertMaterial({ color: 0x1a2040, flatShading: true });
    const accent = new THREE.MeshBasicMaterial({ color: 0xff2bd6 });
    const cyan = new THREE.MeshBasicMaterial({ color: 0x19e6ff });

    const hullGeo = new THREE.ConeGeometry(1.15, 4.8, 4);
    hullGeo.rotateX(-Math.PI / 2);
    hullGeo.scale(1.15, 0.34, 1);
    const hull = new THREE.Mesh(hullGeo, hullMat);
    hull.position.z = -0.1;
    this.body.add(hull);

    const canopyGeo = new THREE.ConeGeometry(0.5, 1.9, 4);
    canopyGeo.rotateX(-Math.PI / 2);
    canopyGeo.scale(0.9, 0.7, 1);
    const canopy = new THREE.Mesh(canopyGeo, cyan);
    canopy.position.set(0, 0.28, -0.1);
    this.body.add(canopy);

    for (const sx of [-1, 1]) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.9, 1.5), accent);
      fin.position.set(sx * 1.35, 0.35, 1.25);
      fin.rotation.z = sx * 0.25;
      this.body.add(fin);
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.4, 1.5, 8), darkMat);
      pod.rotation.x = Math.PI / 2;
      pod.position.set(sx * 0.62, 0.05, 1.75);
      this.body.add(pod);
      const flameGeo = new THREE.ConeGeometry(0.3, 1, 10, 1, true);
      flameGeo.rotateX(Math.PI / 2);
      flameGeo.translate(0, 0, 0.5);
      const flame = new THREE.Mesh(flameGeo, this.flameMat);
      flame.position.set(sx * 0.62, 0.05, 2.5);
      this.body.add(flame);
      this.flames.push(flame);
      const spr = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: glowTexture(), color: 0x19e6ff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
      );
      spr.position.set(sx * 0.62, 0.05, 2.55);
      spr.scale.setScalar(2.2);
      this.body.add(spr);
      this.flameGlow.push(spr);
    }
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 2.2), accent);
    stripe.position.set(0, 0.19, 0.6);
    this.body.add(stripe);
    this.body.scale.setScalar(1.5);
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
  }

  reset(s: number): void {
    this.s = s;
    this.x = 0;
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
    opts: { cruise?: number; drive?: boolean; brake?: boolean } = {},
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
    const target = opts.cruise ?? (braking ? BASE_SPEED * 0.45 : this.boosting ? BOOST_SPEED : BASE_SPEED);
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
    this.m.makeBasis(f.right, f.up, new THREE.Vector3().copy(f.tan).negate());
    this.q.setFromRotationMatrix(this.m);
    const yaw = -Math.atan2(this.vx, Math.max(40, this.speed)) * 1.6;
    const roll = -this.steerSm * 0.5 - k * 9 * (this.speed / BASE_SPEED) + Math.sin(this.t * 1.7) * 0.035 + this.hitFlash * Math.sin(this.t * 60) * 0.12;
    const pitch = -this.boostK * 0.06 + Math.sin(this.t * 2.1 + 1) * 0.015;
    this.qa.setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ'));
    this.q.multiply(this.qa);
    this.group.quaternion.copy(this.q);

    // motorflamma
    const len = 1.2 + (this.speed / BASE_SPEED) * 1.3 + this.boostK * 1.6 + Math.sin(this.t * 40) * 0.15;
    const col = this.flameMat.color;
    col.setHex(0x19e6ff).lerp(new THREE.Color(0xff8a1f), this.boostK);
    if (this.braking) col.setHex(0xff2b4a);
    for (const fl of this.flames) fl.scale.set(1 + this.boostK * 0.4, 1 + this.boostK * 0.4, len);
    for (const sp of this.flameGlow) {
      (sp.material as THREE.SpriteMaterial).color.copy(col);
      sp.scale.setScalar(2 + this.boostK * 2.2);
    }

    // ljuspöl
    this.m.makeBasis(f.right, f.tan, f.up);
    this.m.setPosition(new THREE.Vector3().copy(f.pos).addScaledVector(f.right, this.x).addScaledVector(f.up, 0.12));
    this.underglow.matrix.copy(this.m);
    const mat = this.underglow.material as THREE.MeshBasicMaterial;
    mat.color.copy(col);
    mat.opacity = 0.4 + this.boostK * 0.35;
    return f;
  }
}
