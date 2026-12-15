import * as THREE from 'three';
import type { Theme } from './track';

export type WeatherMode = 'auto' | 'off' | 'rain';

/** Hur ofta och hur hårt det regnar på respektive miljö. */
const PROFILE: Record<Theme, { chance: number; max: number; storm: number }> = {
  night: { chance: 0.4, max: 1, storm: 0.5 },
  tokyo: { chance: 0.45, max: 0.9, storm: 0.3 },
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

const MAX_DROPS = 32;
/** Regnar det under det här loppet? Avgörs en gång per lopp (inte vid varje väntetimer). */
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

interface Drop {
  x: number;
  y: number;
  r: number;
  age: number;
  life: number;
  vx: number;
  vy: number;
  /** slumpad slingring (vatten tar aldrig en rak väg) */
  seed: number;
  /** hur länge droppen har legat still (fäster mot ytan) */
  hold: number;
  /** längd på det våta spåret bakom droppen (skärmenheter) */
  trail: number;
  /** riktning droppen senast rörde sig (för utdragning och spår) */
  dx: number;
  dy: number;
  /** liten pärla som lämnats i ett spår: rör sig inte */
  bead: boolean;
}

/** Mjuk regnstrimma: gaussisk på bredden, tonar ut mot svansen. */
function streakTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 64;
  const g = c.getContext('2d')!;
  const img = g.createImageData(16, 64);
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 16; x++) {
      const u = (x + 0.5) / 16 - 0.5;
      const v = (y + 0.5) / 64; // 0 = svans, 1 = huvud
      const a = Math.exp(-u * u * 40) * Math.pow(v, 1.4) * Math.min(1, (1 - v) * 12);
      const i = (y * 16 + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = Math.round(a * 255);
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.flipY = false;
  return t;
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

  readonly rainLines: THREE.Mesh;
  /** Plask på vägbanan runt spelaren. */
  readonly splashes: THREE.Points;
  private sp: Float32Array;
  private sv: Float32Array;
  private sl: Float32Array;
  private sc: Float32Array;
  private sn = 0;
  private spN: number;
  private rq: Float32Array;
  private rqc: Float32Array;
  readonly spray: THREE.Points;
  readonly drops: Drop[] = [];
  readonly dropU = Array.from({ length: MAX_DROPS }, () => new THREE.Vector4(0, 0, 0, 0));
  /** per droppe: rörelseriktning (x, y), utdragning, spårlängd */
  readonly dropV = Array.from({ length: MAX_DROPS }, () => new THREE.Vector4(0, -1, 1, 0));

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
    // regnstrimmor som tunna, mjuka band (4 hörn per strimma) i kamerans rum
    this.rq = new Float32Array(this.n * 12);
    this.rqc = new Float32Array(this.n * 12);
    const uv = new Float32Array(this.n * 8);
    const idx: number[] = [];
    for (let i = 0; i < this.n; i++) {
      uv.set([0, 0, 1, 0, 0, 1, 1, 1], i * 8);
      const a = i * 4;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(this.rq, 3).setUsage(THREE.DynamicDrawUsage));
    lg.setAttribute('color', new THREE.BufferAttribute(this.rqc, 3));
    lg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    lg.setIndex(idx);
    this.rainLines = new THREE.Mesh(
      lg,
      new THREE.MeshBasicMaterial({ map: streakTexture(), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: 0, side: THREE.DoubleSide }),
    );
    this.rainLines.renderOrder = 5;
    this.spN = quality === 'high' ? 600 : 260;
    this.sp = new Float32Array(this.spN * 3);
    this.sv = new Float32Array(this.spN * 3);
    this.sl = new Float32Array(this.spN);
    this.sc = new Float32Array(this.spN * 3);
    for (let i = 0; i < this.spN; i++) this.sp[i * 3 + 1] = -9999;
    const sg2 = new THREE.BufferGeometry();
    sg2.setAttribute('position', new THREE.BufferAttribute(this.sp, 3).setUsage(THREE.DynamicDrawUsage));
    sg2.setAttribute('color', new THREE.BufferAttribute(this.sc, 3).setUsage(THREE.DynamicDrawUsage));
    this.splashes = new THREE.Points(
      sg2,
      new THREE.PointsMaterial({ map: dotTexture(), size: 0.22, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: true }),
    );
    this.splashes.frustumCulled = false;
    this.splashes.visible = false;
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
    this.nextFlash = rnd(8, 16);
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
      // varierad storlek: många små pärlor, en del mellanstora, få stora (små sitter kvar längre, stora rinner)
      const u = Math.random();
      const r = big ? rnd(0.035, 0.085) * (Math.random() < 0.4 ? 0.5 : 1) : u < 0.45 ? rnd(0.008, 0.017) : u < 0.87 ? rnd(0.017, 0.038) : rnd(0.038, 0.07);
      const x = rnd(0.04, 0.96), y = rnd(0.12, 0.95);
      this.addDrop({ x, y, r, age: 0, life: r < 0.017 ? rnd(2, 5) : rnd(3, 7), vx: 0, vy: 0, seed: rnd(0, 100), hold: 0, trail: 0, dx: 0, dy: -1, bead: false });
      // ett plask stänker ibland några mikropärlor runt nedslaget
      if (r > 0.03 && Math.random() < 0.5) {
        for (let k = 0, m = 1 + ((Math.random() * 3) | 0); k < m; k++) {
          const a = rnd(0, 6.283), dd = r * rnd(1.4, 2.6);
          this.addDrop({ x: x + Math.cos(a) * dd * 0.56, y: y + Math.sin(a) * dd, r: rnd(0.006, 0.012), age: 0, life: rnd(1.5, 3.5), vx: 0, vy: 0, seed: 0, hold: 0, trail: 0, dx: 0, dy: -1, bead: true });
        }
      }
    }
  }
  private addDrop(d: Drop): void {
    if (this.drops.length >= MAX_DROPS) {
      // ersätt helst en gammal liten pärla, annars den äldsta
      let k = this.drops.findIndex((o) => o.bead);
      if (k < 0) k = 0;
      this.drops.splice(k, 1);
    }
    this.drops.push(d);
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
    this.updateSplashes(dt, ships[0]);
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
    (this.rainLines.material as THREE.MeshBasicMaterial).opacity = Math.min(1, v * 1.4);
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
    // bygg band: huvud → svans, bredd vinkelrätt mot strimman i bildplanet
    const q = this.rq, qc = this.rqc, lc = this.lc;
    for (let i = 0; i < this.n; i++) {
      const a = i * 6, b = i * 12;
      let hx = this.lp[a], hy = this.lp[a + 1], hz = this.lp[a + 2];
      let tx = this.lp[a + 3], ty = this.lp[a + 4], tz = this.lp[a + 5];
      const dz = -hz;
      let w = snow ? 0.02 + dz * 0.0035 : 0.007 + dz * 0.0016;
      if (snow) {
        // flingor: korta, nästan runda
        const cx = (hx + tx) / 2, cy = (hy + ty) / 2;
        hx = cx; hy = cy + w * 1.2; tx = cx; ty = cy - w * 1.2; tz = hz;
        w *= 1.2;
      }
      let px = -(hy - ty), py = hx - tx;
      const pl = Math.hypot(px, py) || 1;
      px = (px / pl) * w;
      py = (py / pl) * w;
      q[b] = tx - px; q[b + 1] = ty - py; q[b + 2] = tz;
      q[b + 3] = tx + px; q[b + 4] = ty + py; q[b + 5] = tz;
      q[b + 6] = hx - px; q[b + 7] = hy - py; q[b + 8] = hz;
      q[b + 9] = hx + px; q[b + 10] = hy + py; q[b + 11] = hz;
      const r = lc[a], g = lc[a + 1], bl = lc[a + 2];
      // längre bort: svagare (dis)
      const f = Math.max(0.25, 1 - dz / 80);
      for (let k = 0; k < 4; k++) { qc[b + k * 3] = r * f; qc[b + k * 3 + 1] = g * f; qc[b + k * 3 + 2] = bl * f; }
    }
    this.rainLines.geometry.attributes.position.needsUpdate = true;
    this.rainLines.geometry.attributes.color.needsUpdate = true;
  }

  /** Linsdroppar: fäster, växer, går ihop, glider ryckigt nedåt vid låg fart och slits utåt/uppåt
   *  av fartvinden vid hög fart – utdragna, med våta spår och små pärlor efter sig. */
  private updateDrops(dt: number, speed: number, aspect: number): void {
    const v = this.visible;
    this.nextSplash -= dt;
    const sk = Math.min(1.3, speed / 300); // fartvind 0..1,3
    if (v > 0.12 && this.nextSplash <= 0) {
      // vid fart träffar fler dropp linsen
      this.nextSplash = rnd(0.1, 0.7) / ((0.4 + v * 1.6) * (1 + sk * 1.2));
      this.splash(Math.random() < 0.15 ? 3 : 1);
    }
    const ds = this.drops;
    for (let i = ds.length - 1; i >= 0; i--) {
      const d = ds[i];
      d.age += dt;
      if (d.age > d.life || d.r < 0.004) {
        ds.splice(i, 1);
        continue;
      }
      if (d.bead) {
        d.r *= 1 - dt * 0.12;
        d.trail = 0;
        continue;
      }
      // krafter (skärmkoordinater, y uppåt): tyngd nedåt, luftflöde utåt från flyktpunkten och lite uppåt
      const rx = (d.x - 0.5) * aspect, ry = d.y - 0.56;
      const rl = Math.max(0.06, Math.hypot(rx, ry));
      const mass = d.r * d.r * 900; // ~1 för en medelstor droppe
      let fx = (rx / rl) * sk * sk * 1.1;
      let fy = (ry / rl) * sk * sk * 0.8 + sk * 0.25 - 0.55 * (1 - Math.min(1, sk) * 0.8);
      // slingring: vatten letar sig fram i små sicksack
      const wig = Math.sin(d.age * 5.3 + d.seed) + Math.sin(d.age * 2.1 + d.seed * 1.7) * 0.6;
      fx += wig * 0.35 * (0.3 + sk);
      // fäster mot ytan: små dropp ligger still tills fartvinden eller vikten tar över (stick-slip)
      const force = Math.hypot(fx, fy) * (0.35 + mass);
      const grip = 0.55 + Math.sin(d.age * 1.7 + d.seed) * 0.15;
      if (force < grip) {
        d.hold += dt;
        d.vx *= Math.max(0, 1 - dt * 12);
        d.vy *= Math.max(0, 1 - dt * 12);
      } else {
        d.hold = 0;
        const acc = (force - grip) / (0.4 + mass) * 0.9;
        const fl = Math.hypot(fx, fy) || 1;
        d.vx += (fx / fl) * acc * dt;
        d.vy += (fy / fl) * acc * dt;
        const vmax = 0.12 + sk * 0.9;
        const vl = Math.hypot(d.vx, d.vy);
        if (vl > vmax) { d.vx *= vmax / vl; d.vy *= vmax / vl; }
      }
      const vl = Math.hypot(d.vx, d.vy);
      d.x += (d.vx / aspect) * dt;
      d.y += d.vy * dt;
      if (vl > 0.01) {
        d.dx += (d.vx / vl - d.dx) * Math.min(1, dt * 10);
        d.dy += (d.vy / vl - d.dy) * Math.min(1, dt * 10);
        const n = Math.hypot(d.dx, d.dy) || 1;
        d.dx /= n; d.dy /= n;
        // spåret växer när den rör sig, droppen tappar vatten till spåret
        d.trail = Math.min(0.05 + sk * 0.35, d.trail + vl * dt);
        d.r *= 1 - vl * dt * 0.35;
        // ibland blir en liten pärla kvar i spåret
        if (Math.random() < vl * dt * 9 && d.r > 0.02) {
          d.r *= 0.96;
          this.addDrop({ x: d.x - (d.dx * d.r * 1.6) / aspect, y: d.y - d.dy * d.r * 1.6, r: d.r * rnd(0.15, 0.4), age: 0, life: rnd(0.8, 2.5), vx: 0, vy: 0, seed: 0, hold: 0, trail: 0, dx: 0, dy: -1, bead: true });
        }
      } else d.trail = Math.max(0, d.trail - dt * 0.12); // spåret torkar
      if (d.x < -0.15 || d.x > 1.15 || d.y < -0.15 || d.y > 1.15) d.age = d.life;
    }
    // sammanslagning: dropp som nuddar varandra blir en större (bevarar volymen)
    for (let i = 0; i < ds.length; i++) {
      const a = ds[i];
      for (let j = i + 1; j < ds.length; j++) {
        const b = ds[j];
        const dx = (a.x - b.x) * aspect, dy = a.y - b.y;
        if (dx * dx + dy * dy < (a.r + b.r) * (a.r + b.r) * 0.55) {
          const big = a.r >= b.r ? a : b, sm = big === a ? b : a;
          const ra = big.r ** 3, rb = sm.r ** 3;
          big.r = Math.cbrt(ra + rb);
          big.vx += sm.vx * 0.3; big.vy += sm.vy * 0.3;
          big.bead = false;
          big.life = Math.max(big.life, big.age + 2);
          sm.age = sm.life + 1;
        }
      }
    }
    for (let i = ds.length - 1; i >= 0; i--) if (ds[i].age > ds[i].life) ds.splice(i, 1);
    for (let i = 0; i < MAX_DROPS; i++) {
      const d = ds[i];
      if (!d) {
        this.dropU[i].set(0, 0, 0, 0);
        this.dropV[i].set(0, -1, 1, 0);
      } else {
        const a = Math.min(1, d.age / 0.08) * Math.min(1, (d.life - d.age) / Math.min(1.2, d.life * 0.3));
        this.dropU[i].set(d.x, d.y, d.r, a);
        const vl = Math.hypot(d.vx, d.vy);
        this.dropV[i].set(d.dx, d.dy, 1 + Math.min(2.2, vl * 9), d.trail);
      }
    }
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

  /** Plask på vägen framför och runt spelaren: små kronor av droppar som studsar upp. */
  private updateSplashes(dt: number, ship: WeatherShip | undefined): void {
    const v = this.visible;
    const snow = this.theme === 'ice';
    this.splashes.visible = !snow && (v > 0.05 || this.sn > 0);
    if (!this.splashes.visible) return;
    if (ship && v > 0.05) {
      const rate = v * 260 * dt;
      let c = Math.floor(rate) + (Math.random() < rate % 1 ? 1 : 0);
      const q = ship.group.quaternion;
      while (c-- > 0) {
        // vägbanan ligger ~1,1 m under skeppet
        this.tmpV.set(rnd(-11, 11), -1.05, -rnd(2, 60)).applyQuaternion(q).add(ship.group.position);
        const bx = this.tmpV.x, by = this.tmpV.y, bz = this.tmpV.z;
        for (let k = 0; k < 3; k++) {
          const i = this.sn++ % this.spN;
          this.sp[i * 3] = bx; this.sp[i * 3 + 1] = by; this.sp[i * 3 + 2] = bz;
          this.tmpV.set(rnd(-1, 1), rnd(1.2, 2.6), rnd(-1, 1)).applyQuaternion(q);
          this.sv[i * 3] = this.tmpV.x; this.sv[i * 3 + 1] = this.tmpV.y; this.sv[i * 3 + 2] = this.tmpV.z;
          this.sl[i] = rnd(0.7, 1);
        }
      }
    }
    let alive = 0;
    for (let i = 0; i < this.spN; i++) {
      if (this.sl[i] <= 0) {
        this.sc[i * 3] = this.sc[i * 3 + 1] = this.sc[i * 3 + 2] = 0;
        continue;
      }
      alive++;
      this.sl[i] -= dt * 3.2;
      this.sv[i * 3 + 1] -= 14 * dt;
      this.sp[i * 3] += this.sv[i * 3] * dt;
      this.sp[i * 3 + 1] += this.sv[i * 3 + 1] * dt;
      this.sp[i * 3 + 2] += this.sv[i * 3 + 2] * dt;
      const a = Math.max(0, this.sl[i]) * 0.55;
      this.sc[i * 3] = 0.7 * a;
      this.sc[i * 3 + 1] = 0.8 * a;
      this.sc[i * 3 + 2] = 1.0 * a;
    }
    if (!alive) this.sn = 0;
    this.splashes.geometry.attributes.position.needsUpdate = true;
    this.splashes.geometry.attributes.color.needsUpdate = true;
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
      this.nextFlash = rnd(14, 35); // glesare blixtar på himlen
      const bolts = 1 + Math.floor(Math.random() * 3);
      for (let b = 0; b < bolts; b++) this.pending.push(b * rnd(0.09, 0.2));
      this.onThunder(rnd(0.5, 3), rnd(0.6, 1));
    }
  }
}
