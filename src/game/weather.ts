import * as THREE from 'three';
import type { Theme } from './track';

export type WeatherMode = 'auto' | 'off' | 'rain';

/** Hur ofta och hur hårt det regnar på respektive miljö. */
const PROFILE: Record<Theme, { chance: number; max: number; storm: number }> = {
  night: { chance: 0.4, max: 1, storm: 0.5 },
  mecha: { chance: 0.25, max: 0.9, storm: 0.4 },
  cyber: { chance: 0.55, max: 1, storm: 0.55 },
  dusk: { chance: 0.3, max: 0.9, storm: 0.35 },
  water: { chance: 0.2, max: 0.8, storm: 0.2 },
  ice: { chance: 0.6, max: 1, storm: 0.1 },
  day: { chance: 0.15, max: 0.75, storm: 0.12 },
};

export interface WeatherShip {
  group: THREE.Object3D;
  speed: number;
  airH: number;
}

const MAX_DROPS = 12;
/** Regnar det under det här loppet? Avgörs en gång per lopp (inte vid varje väntetimer). */
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

interface Drop {
  x: number;
  y: number;
  r: number;
  age: number;
  life: number;
  vy: number;
  jerk: number;
}

function dotTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.4, 'rgba(255,255,255,0.35)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

/**
 * Väder: regnet kommer och går i slumpade faser (klart → uppbyggnad → regn → ibland åska → avtagande),
 * så ett lopp aldrig regnar likadant två gånger. Ritar regnstrimmor, vattenspray bakom skeppen och
 * droppar på linsen. Banans väta och disig himmel styrs utifrån `rain`/`wet` av Game.
 */
export class Weather {
  mode: WeatherMode = 'auto';
  /** Nederbörd 0..1 (efter tunnel-dämpning används `visible`). */
  rain = 0;
  /** Blöt väg 0..1, torkar långsammare än regnet avtar. */
  wet = 0;
  /** Regn som når kameran (0 i tunnlar). */
  visible = 0;
  stormy = false;
  flash = 0;
  onThunder: (delay: number, power: number) => void = () => {};

  readonly rainLines: THREE.LineSegments;
  readonly spray: THREE.Points;
  readonly drops: Drop[] = [];
  readonly dropU = Array.from({ length: MAX_DROPS }, () => new THREE.Vector4(0, 0, 0, 0));

  private theme: Theme = 'night';
  private phase: 'clear' | 'build' | 'rain' | 'ease' = 'clear';
  private timer = 20;
  private dur = 1;
  private from = 0;
  private peak = 0.8;
  private wander = [rnd(0, 6), rnd(0, 6), rnd(0, 6)];
  private t = 0;
  private nextSplash = 1;
  private nextFlash = 8;
  private pending: number[] = [];
  private n: number;
  private lp: Float32Array;
  private lc: Float32Array;
  private px: Float32Array;
  private pc: Float32Array;
  private pv: Float32Array;
  private pl: Float32Array;
  private pn = 0;
  private sprayN: number;
  private tmpQ = new THREE.Quaternion();
  private tmpV = new THREE.Vector3();
  private down = new THREE.Vector3();

  constructor(quality: 'high' | 'low') {
    this.n = quality === 'high' ? 650 : 320;
    this.lp = new Float32Array(this.n * 6);
    this.lc = new Float32Array(this.n * 6);
    for (let i = 0; i < this.n; i++) {
      this.seed(i, true);
      const b = 0.5 + Math.random() * 0.5;
      // huvud ljust, svans svart (additiv blandning → osynligt)
      this.lc.set([0.62 * b, 0.74 * b, 0.95 * b, 0, 0, 0], i * 6);
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(this.lp, 3).setUsage(THREE.DynamicDrawUsage));
    lg.setAttribute('color', new THREE.BufferAttribute(this.lc, 3));
    this.rainLines = new THREE.LineSegments(
      lg,
      new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: 0 }),
    );
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;

    this.sprayN = quality === 'high' ? 220 : 90;
    this.px = new Float32Array(this.sprayN * 3);
    this.pc = new Float32Array(this.sprayN * 3);
    this.pv = new Float32Array(this.sprayN * 3);
    this.pl = new Float32Array(this.sprayN);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(this.px, 3).setUsage(THREE.DynamicDrawUsage));
    sg.setAttribute('color', new THREE.BufferAttribute(this.pc, 3).setUsage(THREE.DynamicDrawUsage));
    this.spray = new THREE.Points(
      sg,
      new THREE.PointsMaterial({ map: dotTexture(), size: 0.9, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: true }),
    );
    this.spray.frustumCulled = false;
    this.spray.visible = false;
    for (let i = 0; i < this.sprayN; i++) this.px[i * 3 + 1] = -9999;
  }

  /** Ny bana/tema: slumpa fram en ny väderkurva. */
  private willRain = false;

  begin(theme: Theme, inMenu: boolean): void {
    this.theme = theme;
    this.stormy = false;
    this.drops.length = 0;
    // snö (ice): vita flingor, regn: blåaktiga streck
    for (let i = 0; i < this.n; i++) {
      const b = 0.5 + Math.random() * 0.5;
      if (theme === 'ice') this.lc.set([0.95 * b, 0.98 * b, 1.0 * b, 0.95 * b, 0.98 * b, 1.0 * b], i * 6);
      else this.lc.set([0.62 * b, 0.74 * b, 0.95 * b, 0, 0, 0], i * 6);
    }
    (this.rainLines.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    const p = PROFILE[theme];
    this.willRain = Math.random() < p.chance;
    this.rain = this.wet = 0;
    if (this.mode === 'rain') {
      this.phase = 'rain';
      this.peak = 0.85;
      this.timer = 1e9;
      this.rain = this.wet = 0.8;
    } else if (this.mode === 'auto' && inMenu && this.willRain && Math.random() < 0.4) {
      this.willRain = false;
      this.startRain(true);
    } else {
      this.phase = 'clear';
      this.timer = rnd(15, 50);
    }
  }

  /** Ett lopp startar: är det klart väder kommer regnet snart nog att dyka upp. */
  raceStart(): void {
    if (this.mode !== 'auto' || this.phase !== 'clear') return;
    this.willRain = Math.random() < PROFILE[this.theme].chance;
    if (this.willRain) this.timer = Math.min(this.timer, rnd(12, 40));
    else this.timer = Math.max(this.timer, 60);
  }

  setMode(m: WeatherMode): void {
    this.mode = m;
    this.begin(this.theme, true);
  }

  private startRain(instant = false): void {
    const p = PROFILE[this.theme];
    this.peak = rnd(0.35, 0.45) + Math.random() * (p.max - 0.4);
    this.peak = Math.min(p.max, Math.max(0.35, this.peak));
    this.stormy = this.peak > 0.7 && Math.random() < p.storm * 1.3;
    this.from = this.rain;
    this.phase = instant ? 'rain' : 'build';
    this.dur = instant ? 0 : rnd(7, 14);
    this.timer = instant ? rnd(25, 60) : this.dur;
    if (instant) this.rain = this.peak * 0.8;
    this.nextFlash = rnd(3, 9);
  }

  private seed(i: number, anywhere: boolean): void {
    const a = i * 6;
    const z = -1 - Math.random() ** 1.6 * 70;
    const x = rnd(-1, 1) * (-z * 0.7 + 3), y = rnd(-1, 1) * (-z * 0.4 + 3) + 1;
    void anywhere;
    this.lp.set([x, y, z, x, y, z], a);
  }

  /** Antal dropp som träffar linsen (plask, landning, vindpust). */
  splash(n: number, big = false): void {
    if (this.theme === 'ice') return; // snö blir inte vattendroppar på linsen
    if (this.visible < 0.12 && !big) return;
    for (let i = 0; i < n; i++) {
      if (this.drops.length >= MAX_DROPS) this.drops.shift();
      const r = big ? rnd(0.05, 0.1) : rnd(0.02, 0.06);
      this.drops.push({ x: rnd(0.04, 0.96), y: rnd(0.15, 0.95), r, age: 0, life: rnd(2.2, 5), vy: rnd(0.004, 0.03), jerk: rnd(0, 6) });
    }
  }

  update(
    dt: number,
    camera: THREE.Camera,
    speed: number,
    ships: WeatherShip[],
    inTunnel: boolean,
    aspect: number,
  ): void {
    this.t += dt;
    this.step(dt);

    // slingrande intensitet så regnet pulserar naturligt
    const w = this.t;
    const wob = 1 + 0.16 * Math.sin(w * 0.23 + this.wander[0]) + 0.1 * Math.sin(w * 0.61 + this.wander[1]) + 0.05 * Math.sin(w * 1.7 + this.wander[2]);
    const r = Math.min(1, this.rain * wob);
    const k = 1 - Math.exp(-dt * (inTunnel ? 4 : 1.4));
    this.visible += ((inTunnel ? 0 : r) - this.visible) * k;
    this.wet += ((this.rain > 0.05 ? Math.max(0.3, this.rain) : 0) - this.wet) * (1 - Math.exp(-dt * (this.rain > 0.05 ? 0.5 : 0.04)));

    this.updateLines(dt, camera, speed);
    this.updateDrops(dt, speed, aspect);
    this.updateSpray(dt, ships);
    this.updateLightning(dt);
  }

  private step(dt: number): void {
    if (this.mode === 'off') {
      this.rain = Math.max(0, this.rain - dt * 0.5);
      return;
    }
    if (this.mode === 'rain') {
      this.rain += (0.85 - this.rain) * Math.min(1, dt);
      return;
    }
    this.timer -= dt;
    const p = PROFILE[this.theme];
    switch (this.phase) {
      case 'clear':
        this.rain = Math.max(0, this.rain - dt * 0.2);
        if (this.timer <= 0) {
          if (this.willRain) {
            this.willRain = Math.random() < 0.12; // högst en skur, ibland en till
            this.startRain();
          } else this.timer = rnd(15, 45);
        }
        break;
      case 'build':
        this.rain = this.from + (this.peak - this.from) * Math.min(1, 1 - this.timer / this.dur);
        if (this.timer <= 0) {
          this.phase = 'rain';
          this.timer = rnd(25, 70);
        }
        break;
      case 'rain':
        // vandra mellan skurar och lugnare perioder
        this.rain += (this.peak - this.rain) * Math.min(1, dt * 0.3);
        if (Math.random() < dt * 0.05) this.peak = Math.min(p.max, Math.max(0.3, this.peak + rnd(-0.3, 0.3)));
        if (this.timer <= 0) {
          this.phase = 'ease';
          this.dur = rnd(10, 22);
          this.timer = this.dur;
          this.from = this.rain;
        }
        break;
      case 'ease':
        this.rain = this.from * Math.max(0, this.timer / this.dur);
        if (this.timer <= 0) {
          this.phase = 'clear';
          this.rain = 0;
          this.stormy = false;
          this.timer = rnd(25, 80);
        }
        break;
    }
  }

  private updateLines(dt: number, camera: THREE.Camera, speed: number): void {
    const v = this.visible;
    const on = v > 0.02;
    this.rainLines.visible = on;
    if (!on) return;
    (this.rainLines.material as THREE.LineBasicMaterial).opacity = Math.min(1, v * 1.3);
    // regnet faller mot världens "ner", oavsett kamerans lutning (korkskruv m.m.)
    camera.getWorldQuaternion(this.tmpQ).invert();
    const snow = this.theme === 'ice';
    this.down.set(snow ? 0.3 : 0.12, -1, 0).normalize().applyQuaternion(this.tmpQ).multiplyScalar(snow ? 5 + v * 3 : 34 + v * 12);
    const vx = this.down.x, vy = this.down.y, vz = this.down.z + speed * 0.3;
    const cnt = Math.floor(this.n * (snow ? 0.35 + 0.65 * v : 0.25 + 0.75 * v));
    const L = snow ? 0.012 + speed * 0.00012 : 0.03 + speed * 0.0002;
    for (let i = 0; i < this.n; i++) {
      const a = i * 6;
      if (i >= cnt) {
        // dolda droppar parkeras utanför bild
        this.lp[a + 2] = this.lp[a + 5] = 5;
        continue;
      }
      let x = this.lp[a] + vx * dt, y = this.lp[a + 1] + vy * dt, z = this.lp[a + 2] + vz * dt;
      if (snow) x += Math.sin(this.t * 1.3 + i * 1.7) * 1.6 * dt;
      if (z > -0.6 || y < -(-z * 0.4 + 5) || Math.abs(x) > -z * 0.7 + 5) {
        z = -1 - Math.random() ** 1.6 * 70;
        x = rnd(-1, 1) * (-z * 0.7 + 3);
        y = rnd(-1, 1) * (-z * 0.4 + 3) + 1;
      }
      this.lp[a] = x;
      this.lp[a + 1] = y;
      this.lp[a + 2] = z;
      this.lp[a + 3] = x - vx * L;
      this.lp[a + 4] = y - vy * L;
      this.lp[a + 5] = z - vz * L;
    }
    this.rainLines.geometry.attributes.position.needsUpdate = true;
  }

  private updateDrops(dt: number, speed: number, aspect: number): void {
    const v = this.visible;
    this.nextSplash -= dt;
    if (v > 0.12 && this.nextSplash <= 0) {
      this.nextSplash = rnd(0.25, 1.6) / (0.4 + v * 1.4);
      this.splash(Math.random() < 0.15 ? 3 : 1);
    }
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.age += dt;
      if (d.age > d.life) {
        this.drops.splice(i, 1);
        continue;
      }
      // droppar glider ryckvis: tyngdkraft nedåt vid låg fart, och luftflödet skjuter dem utåt från mitten
      // (snett ut åt sidorna, uppåt över kanten) ju fortare man åker
      const stick = Math.max(0, Math.sin(d.age * 3 + d.jerk)) ** 2;
      const sk = Math.min(1, speed / 320);
      const jerk = 0.3 + stick * 2;
      d.y -= d.vy * 6 * jerk * dt * (1 - 0.7 * sk);
      const rx = d.x - 0.5, ry = d.y - 0.56;
      const rl = Math.max(0.05, Math.hypot(rx, ry));
      const push = sk * (0.08 + d.vy * 8) * (0.4 + stick * 1.6) * dt;
      d.x += (rx / rl) * push;
      d.y += (ry / rl) * push * 0.7;
      d.r *= 1 - dt * 0.05; // de krymper när de smetas ut
      if (d.x < -0.1 || d.x > 1.1 || d.y > 1.1) d.age = d.life;
      if (d.y < -0.1) d.age = d.life;
    }
    for (let i = 0; i < MAX_DROPS; i++) {
      const d = this.drops[i];
      if (!d) this.dropU[i].set(0, 0, 0, 0);
      else {
        const a = Math.min(1, d.age / 0.12) * Math.min(1, (d.life - d.age) / (d.life * 0.3));
        this.dropU[i].set(d.x, d.y, d.r, a);
      }
    }
    void aspect;
  }

  private updateSpray(dt: number, ships: WeatherShip[]): void {
    const wet = this.wet;
    this.spray.visible = wet > 0.08;
    if (!this.spray.visible) return;
    // emission: ju blötare och snabbare, desto mer spray
    for (const sh of ships) {
      if (sh.airH > 0.4) continue;
      const rate = wet * (0.2 + sh.speed * 0.01) * 38 * dt;
      let c = Math.floor(rate) + (Math.random() < rate % 1 ? 1 : 0);
      while (c-- > 0) {
        const i = this.pn++ % this.sprayN;
        this.tmpV.set(rnd(-1.4, 1.4), rnd(-0.1, 0.1), 1.9).applyQuaternion(sh.group.quaternion).add(sh.group.position);
        this.px.set([this.tmpV.x, this.tmpV.y, this.tmpV.z], i * 3);
        const s = sh.speed;
        this.tmpV.set(rnd(-3, 3), rnd(2, 6), rnd(2, 6) + s * 0.08).applyQuaternion(sh.group.quaternion);
        this.pv.set([this.tmpV.x, this.tmpV.y, this.tmpV.z], i * 3);
        this.pl[i] = 1;
      }
    }
    for (let i = 0; i < this.sprayN; i++) {
      if (this.pl[i] <= 0) {
        this.pc[i * 3] = this.pc[i * 3 + 1] = this.pc[i * 3 + 2] = 0;
        continue;
      }
      this.pl[i] -= dt * 1.7;
      this.pv[i * 3 + 1] -= 9 * dt;
      this.px[i * 3] += this.pv[i * 3] * dt;
      this.px[i * 3 + 1] += this.pv[i * 3 + 1] * dt;
      this.px[i * 3 + 2] += this.pv[i * 3 + 2] * dt;
      const a = Math.max(0, this.pl[i]) * 0.4;
      this.pc[i * 3] = 0.5 * a;
      this.pc[i * 3 + 1] = 0.62 * a;
      this.pc[i * 3 + 2] = 0.85 * a;
    }
    this.spray.geometry.attributes.position.needsUpdate = true;
    this.spray.geometry.attributes.color.needsUpdate = true;
  }

  private updateLightning(dt: number): void {
    // blixtens ljus: två-tre snabba blinkningar
    this.flash = Math.max(0, this.flash - dt * 3.2);
    for (let i = this.pending.length - 1; i >= 0; i--) {
      this.pending[i] -= dt;
      if (this.pending[i] <= 0) {
        this.pending.splice(i, 1);
        this.flash = Math.max(this.flash, rnd(0.55, 1));
      }
    }
    if (!this.stormy || this.rain < 0.6) return;
    this.nextFlash -= dt;
    if (this.nextFlash <= 0) {
      this.nextFlash = rnd(6, 20);
      const bolts = 1 + Math.floor(Math.random() * 3);
      for (let b = 0; b < bolts; b++) this.pending.push(b * rnd(0.09, 0.2));
      this.onThunder(rnd(0.5, 3), rnd(0.6, 1));
    }
  }
}
