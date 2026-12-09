import * as THREE from 'three';
import { Track, Frame, makeFrame } from './track';
import { Ship, BASE_SPEED } from './ship';
import { reducedMotion } from '../env';

/** Följekamera med fartberoende synfält, boost-skak och lutning. */
export class ChaseCam {
  readonly camera: THREE.PerspectiveCamera;
  private f = makeFrame();
  private f2 = makeFrame();
  private pos = new THREE.Vector3();
  private look = new THREE.Vector3();
  private tmp = new THREE.Vector3();
  private rollSm = 0;
  private brakeK = 0;
  private shake = 0;
  private t = 0;
  private init = false;
  fovBase = 70;

  constructor() {
    this.camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.3, 3400);
  }

  snap(): void {
    this.init = false;
  }

  addShake(a: number): void {
    this.shake = Math.max(this.shake, a);
  }

  update(dt: number, ship: Ship, track: Track, shipFrame: Frame, cinematic = false): void {
    this.t += dt;
    const bk = ship.boostK;
    // Dynamisk vy: högre grundläge (överblick), lägre och längre bak vid boost (fartkänsla),
    // högre och närmare vid broms (se skeppet och kurvan).
    this.brakeK += ((ship.braking ? 1 : 0) - this.brakeK) * Math.min(1, dt * 4);
    const back = (cinematic ? 13 : 5.6) + bk * 2.6 - this.brakeK * 0.6;
    const height = (cinematic ? 4.2 : 3.2) - bk * 0.9 + this.brakeK * 0.6;
    const lateral = ship.x * (cinematic ? 0.5 : 0.78);
    track.frameAt(ship.s - back, this.f);
    this.tmp.copy(this.f.pos).addScaledVector(this.f.right, lateral).addScaledVector(this.f.up, height);
    track.frameAt(ship.s + 22, this.f2);
    const lookT = this.f2.pos.clone().addScaledVector(this.f2.right, ship.x * 0.5).addScaledVector(this.f2.up, 0.6);

    if (!this.init) {
      this.pos.copy(this.tmp);
      this.look.copy(lookT);
      this.init = true;
    } else {
      const a = 1 - Math.exp(-dt * 14);
      this.pos.lerp(this.tmp, a);
      this.look.lerp(lookT, 1 - Math.exp(-dt * 10));
    }

    const cam = this.camera;
    cam.position.copy(this.pos);
    cam.up.copy(this.f.up).lerp(this.tmp.set(0, 1, 0), 0.25).normalize();
    cam.lookAt(this.look);

    // skak
    this.shake = Math.max(0, this.shake - dt * 2.2);
    const sh = (this.shake * 0.35 + bk * 0.07 + (ship.speed / BASE_SPEED) * 0.01) * (reducedMotion ? 0.15 : 1);
    if (sh > 0.001) {
      cam.position.addScaledVector(cam.getWorldDirection(this.tmp).cross(cam.up), (Math.random() - 0.5) * sh);
      cam.position.addScaledVector(cam.up, (Math.random() - 0.5) * sh);
    }

    // kamerarull
    const rollT = -ship.steerSm * 0.07 - track.curvatureAt(ship.s) * 5;
    this.rollSm += (rollT - this.rollSm) * Math.min(1, dt * 4);
    cam.rotateZ(this.rollSm);

    const fovT = this.fovBase + bk * (reducedMotion ? 8 : 24) + (ship.speed / BASE_SPEED) * 4;
    cam.fov += (fovT - cam.fov) * Math.min(1, dt * 5);
    cam.updateProjectionMatrix();
    void shipFrame;
  }
}
