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
  private fixD = new THREE.Vector3();
  private fixA = new THREE.Vector3();
  private fixB = new THREE.Vector3();
  private fixC = new THREE.Vector3();
  private back = 5;
  private height = 3;
  private lat = 0;
  private lookLat = 0;
  private brakeK = 0;
  private shake = 0;
  private t = 0;
  private init = false;
  private flightK = 0;
  private flightDir = new THREE.Vector3(1, 0, 0);
  fovBase = 70;

  constructor() {
    this.camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.3, 3400);
  }

  snap(): void {
    this.init = false;
  }

  /** Skeppet byter väg (delning/anslutning): behåll kamerans världsläge genom att flytta sidoläget. */
  shiftLat(d: number): void {
    this.lat += d;
    this.lookLat += d;
    this.switching = true;
  }
  private switching = false;
  private lastPos = new THREE.Vector3();
  private lastLook = new THREE.Vector3();
  private velP = new THREE.Vector3();
  private velL = new THREE.Vector3();
  private offP = new THREE.Vector3();
  private offL = new THREE.Vector3();

  addShake(a: number): void {
    this.shake = Math.max(this.shake, a);
  }

  update(dt: number, ship: Ship, track: Track, shipFrame: Frame, cinematic = false, finishT = -1, intro = -1, introFront = 0): void {
    this.t += dt;
    const bk = ship.boostK;
    // Dynamisk vy: högre grundläge (överblick), lägre och längre bak vid boost (fartkänsla),
    // högre och närmare vid broms (se skeppet och kurvan).
    this.brakeK += ((ship.braking ? 1 : 0) - this.brakeK) * Math.min(1, dt * 4);
    const backT = (cinematic ? 13 : 8.2) + bk * 1.6 - this.brakeK * 0.4;
    const heightT = (cinematic ? 4.2 : 3.8) - bk * 0.6 + this.brakeK * 0.5;
    const cx = Math.max(-13, Math.min(13, ship.x));
    const latT = cx * (cinematic ? 0.5 : 0.78);
    const lookLatT = cx * 0.5;
    if (!this.init) {
      this.back = backT;
      this.height = heightT;
      this.lat = latT;
      this.lookLat = lookLatT;
      this.init = true;
    } else {
      // Mjukning bara på avstånd/höjd/sidoläge (i bandriktning) – aldrig på positionen längs banan,
      // annars släpar kameran efter och avståndet växer med farten.
      const k = (r: number) => 1 - Math.exp(-dt * r);
      this.back += (backT - this.back) * k(4);
      this.height += (heightT - this.height) * k(5);
      this.lat += (latT - this.lat) * k(10);
      this.lookLat += (lookLatT - this.lookLat) * k(8);
    }
    // i luften: kameran följer med upp och lite bakåt men blicken stannar nära banan, så skeppet och landningen syns
    const air = Math.min(ship.airH, 60);
    const sBack = ship.s - this.back - air * 0.35;
    // sidoväg (öppen bana): strax efter delningen ligger kameran före vägens början, förläng bakåt i stället för att klampa
    const open = track.open && sBack < 0;
    track.frameAt(open ? 0 : sBack, this.f);
    if (open) this.f.pos.addScaledVector(this.f.tan, sBack);
    this.pos.copy(this.f.pos).addScaledVector(this.f.right, this.lat).addScaledVector(this.f.up, this.height + air);
    track.frameAt(ship.s + 18, this.f2);
    this.look.copy(this.f2.pos).addScaledVector(this.f2.right, this.lookLat).addScaledVector(this.f2.up, -0.5 + air * 0.65);

    // intro före start: börja snett ovanför och framför fältet, glid längs sidan bakåt och landa bakom spelaren
    if (intro >= 0) {
      const u = Math.min(1, intro);
      const e = u * u * u * (u * (u * 6 - 15) + 10); // smootherstep
      const sCam = introFront + 16 + (ship.s - this.back - (introFront + 16)) * e;
      const lat = this.lat + 13 * Math.pow(1 - e, 1.3);
      const hgt = this.height + 3.4 * (1 - e) * (1 - e);
      track.frameAt(sCam, this.f2);
      this.pos.copy(this.f2.pos).addScaledVector(this.f2.right, lat).addScaledVector(this.f2.up, hgt);
      // blicken följer fältet: från främre raden till platsen framför spelaren
      const sLook = introFront + (ship.s + 18 - introFront) * e;
      track.frameAt(sLook, this.f2);
      this.look.copy(this.f2.pos).addScaledVector(this.f2.right, this.lookLat * e).addScaledVector(this.f2.up, 0.6 - 1.1 * e);
    }
    // målgång: kameran svepar från bakom skeppet till snett framifrån
    if (finishT >= 0) {
      const u = Math.min(1, finishT / 3.4);
      const e = u * u * (3 - 2 * u);
      const phi = e * 2.45 + Math.min(1, Math.max(0, finishT - 3.4)) * 0.0;
      const dist = 8.2 + e * 1.6;
      const hgt = 3.4 - e * 1.4;
      track.frameAt(ship.s, this.f2);
      const p = ship.group.position;
      this.tmp.copy(this.f2.tan).multiplyScalar(-Math.cos(phi)).addScaledVector(this.f2.right, Math.sin(phi)).multiplyScalar(dist).addScaledVector(this.f2.up, hgt).add(p);
      const w = Math.min(1, finishT / 0.5);
      const ws = w * w * (3 - 2 * w);
      this.pos.lerp(this.tmp, ws);
      this.look.lerp(this.f2.tan.clone().multiplyScalar(2 + e * 1.5).add(p).addScaledVector(this.f2.up, 0.4), ws);
    }
    // väg byts (delning/anslutning): ta upp kamerakastet mjukt
    if (this.switching) {
      this.switching = false;
      this.offP.copy(this.lastPos).add(this.velP).sub(this.pos);
      this.offL.copy(this.lastLook).add(this.velL).sub(this.look);
      if (this.offP.length() > 12) this.offP.setLength(12);
    }
    if (this.offP.lengthSq() > 1e-4) {
      const d = Math.exp(-dt * 6);
      this.offP.multiplyScalar(d);
      this.offL.multiplyScalar(d);
      this.pos.add(this.offP);
      this.look.add(this.offL);
    }
    this.velP.subVectors(this.pos, this.lastPos);
    this.velL.subVectors(this.look, this.lastLook);
    this.lastPos.copy(this.pos);
    this.lastLook.copy(this.look);

    // genväg: följ skeppet i luften i stället för vägen
    const fl = ship.flight;
    if (fl) this.flightDir.subVectors(fl.pb, fl.pa).normalize();
    this.flightK += ((fl ? 1 : 0) - this.flightK) * Math.min(1, dt * (fl ? 6 : 3));
    if (this.flightK < 0.003) this.flightK = 0;
    if (this.flightK > 0) {
      const p = ship.group.position;
      // lite högre och längre bak än vid marken; blicken glider mot landningsplatsen under fallet
      this.pos.lerp(this.tmp.copy(p).addScaledVector(this.flightDir, -12).add(new THREE.Vector3(0, 6.5, 0)), this.flightK);
      const u = fl ? Math.min(1, fl.t / fl.T) : 1;
      const toLand = Math.max(0, (u - 0.35) / 0.65);
      this.tmp.copy(p).addScaledVector(this.flightDir, 14);
      this.tmp.y -= 2.5;
      if (fl) this.tmp.lerp(new THREE.Vector3().copy(fl.pb).addScaledVector(fl.rb, ship.x - fl.x0), toLand * toLand * 0.6);
      this.look.lerp(this.tmp, this.flightK);
    }
    const cam = this.camera;
    cam.position.copy(this.pos);
    const cm = track.camModeAt(ship.s);
    // follow-zon: rulla helt med vägen; annars en fjärdedel mot världens uppåt (som förut)
    cam.up.copy(this.f.up).lerp(this.tmp.set(0, 1, 0), 0.25 * (1 - cm.follow) + 0.75 * this.flightK).normalize();
    if (cm.fixed > 0.001 && this.flightK < 0.5) {
      // fast zon: vrid kamerans uppåt runt blickriktningen mot världens uppåt – vägen vänder sig, kameran inte
      const d = this.fixD.subVectors(this.look, this.pos).normalize();
      const a = this.fixA.copy(cam.up).addScaledVector(d, -cam.up.dot(d)).normalize();
      const b = this.fixB.set(0, 1, 0).addScaledVector(d, -d.y);
      if (b.lengthSq() > 1e-4) {
        b.normalize();
        const ang = Math.atan2(this.fixC.crossVectors(a, b).dot(d), a.dot(b));
        cam.up.copy(a).applyAxisAngle(d, ang * cm.fixed);
      }
    }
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
