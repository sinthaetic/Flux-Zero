import * as THREE from 'three';
import { LAPS } from '../config';
import { Track } from './track';
import { World, FOG_COLOR } from './world';
import { Ship } from './ship';
import { ChaseCam } from './camera';
import { Streaks } from './fx';
import { Post } from './post';

export type GameState = 'menu' | 'countdown' | 'racing' | 'paused' | 'finished';
export type Quality = 'auto' | 'high' | 'low';

export interface GameEvents {
  countdown(n: number): void;
  go(): void;
  lap(lapNo: number, lapMs: number, isBest: boolean): void;
  lastLap(): void;
  finish(totalMs: number, laps: number[]): void;
  hitWall(): void;
  boost(): void;
}

export interface Controls {
  steer(dt: number): number;
  boost(): boolean;
  brake(): boolean;
}

const START_S = -70;

export class Game {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly track = new Track();
  readonly world: World;
  readonly ship = new Ship();
  readonly cam = new ChaseCam();
  private streaks = new Streaks();
  private post: Post;
  state: GameState = 'menu';
  events: Partial<GameEvents> = {};
  controls: Controls = { steer: () => 0, boost: () => false, brake: () => false };
  onFrame: (dt: number) => void = () => {};

  // race
  clock = 0; // ms sedan nedräkning slutade
  raceStart = -1;
  lapStart = -1;
  lapTimes: number[] = [];
  bestLapMs = Infinity; // personligt bästa (sätts utifrån)
  lapIndex = -1; // -1 före startlinjen
  private countdownT = 0;
  private lastCount = 4;
  private raf = 0;
  private lastT = 0;
  private running = false;

  // adaptiv upplösning
  private pixelRatioCap: number;
  private pixelRatio: number;
  private ema = 16;
  private slowFor = 0;
  private fastFor = 0;
  private quality: Quality = 'auto';

  constructor(canvas: HTMLCanvasElement) {
    const dpr = window.devicePixelRatio || 1;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: dpr < 2,
      alpha: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
    this.post = new Post(this.renderer);
    this.pixelRatioCap = Math.min(dpr, 2);
    this.pixelRatio = this.pixelRatioCap;
    this.renderer.setClearColor(FOG_COLOR);
    this.scene.fog = new THREE.Fog(FOG_COLOR, 60, 950);
    this.scene.background = new THREE.Color(FOG_COLOR);

    this.world = new World(this.track, dpr >= 3 ? 'low' : 'high');
    this.scene.add(this.world.group);

    this.scene.add(new THREE.HemisphereLight(0x8aa8ff, 0x301050, 1.6));
    const sun = new THREE.DirectionalLight(0xff7ad9, 1.4);
    sun.position.set(-0.4, 0.8, 0.5);
    this.scene.add(sun);

    this.scene.add(this.ship.group);
    this.scene.add(this.ship.underglow);
    this.scene.add(this.cam.camera);
    this.cam.camera.add(this.streaks.mesh);

    this.resetShip();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 250));
  }

  setQuality(q: Quality): void {
    this.quality = q;
    this.post.enabled = q !== 'low';
    this.pixelRatioCap = q === 'low' ? Math.min(window.devicePixelRatio, 1.25) : Math.min(window.devicePixelRatio || 1, 2);
    this.pixelRatio = q === 'low' ? this.pixelRatioCap : Math.min(this.pixelRatio, this.pixelRatioCap);
    this.resize();
  }

  resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h, false);
    const db = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.post.setSize(db.x, db.y);
    this.cam.camera.aspect = w / h;
    // smal skärm → större vertikalt FOV så banan inte känns klippt
    this.cam.fovBase = w / h < 1.5 ? 76 : 68;
    this.cam.camera.updateProjectionMatrix();
  }

  private resetShip(): void {
    this.ship.reset(START_S);
    this.clock = 0;
    this.raceStart = this.lapStart = -1;
    this.lapTimes = [];
    this.lapIndex = -1;
    this.ship.place(this.track);
    this.cam.snap();
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastT = performance.now();
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - this.lastT) / 1000);
      this.lastT = now;
      this.tick(dt);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  // ---- tillståndsövergångar ----
  toMenu(): void {
    this.state = 'menu';
    this.ship.reset(this.track.length * 0.02);
    this.ship.speed = 100;
    this.cam.snap();
  }

  beginCountdown(): void {
    this.resetShip();
    this.state = 'countdown';
    this.countdownT = 3.2;
    this.lastCount = 4;
  }

  pause(): void {
    if (this.state === 'racing') this.state = 'paused';
  }

  resume(): void {
    if (this.state === 'paused') this.state = 'racing';
  }

  // ---- huvudloop ----
  private tick(dt: number): void {
    this.adapt(dt);
    const ship = this.ship;
    const track = this.track;

    if (this.state === 'paused') {
      this.render(0);
      return;
    }

    if (this.state === 'countdown') {
      this.countdownT -= dt;
      const n = Math.ceil(this.countdownT);
      if (n < this.lastCount && n >= 1) {
        this.lastCount = n;
        this.events.countdown?.(n);
      }
      if (this.countdownT <= 0) {
        this.state = 'racing';
        this.events.go?.();
      }
      ship.update(dt, track, 0, false, this.world.pads, { drive: false });
    } else if (this.state === 'racing') {
      const prevS = ship.s;
      const r = ship.update(dt, track, this.controls.steer(dt), this.controls.boost(), this.world.pads, { brake: this.controls.brake() });
      this.clock += dt * 1000;
      if (r.hitWall) {
        this.cam.addShake(1);
        this.events.hitWall?.();
      }
      if (r.padHit || r.boostStarted) this.events.boost?.();
      this.checkLines(prevS, dt);
    } else {
      // meny / efter mål: autopilot
      const cruise = this.state === 'finished' ? 95 : 105;
      ship.update(dt, track, ship.autopilotSteer(), false, this.world.pads, { cruise });
    }
    this.render(dt);
  }

  private checkLines(prevS: number, dt: number): void {
    const L = this.track.length;
    const a = Math.floor(prevS / L);
    const b = Math.floor(this.ship.s / L);
    if (b <= a) return;
    const into = (this.ship.s - b * L) / Math.max(1, this.ship.speed); // s sedan linjen
    const tCross = this.clock - into * 1000;
    void dt;
    this.lapIndex = b;
    if (b === 0) {
      this.raceStart = this.lapStart = tCross;
      return;
    }
    const lapMs = tCross - this.lapStart;
    this.lapTimes.push(lapMs);
    this.lapStart = tCross;
    const isBest = lapMs < Math.min(this.bestLapMs, ...this.lapTimes.slice(0, -1));
    if (b >= LAPS) {
      this.state = 'finished';
      this.events.lap?.(b, lapMs, isBest);
      this.events.finish?.(tCross - this.raceStart, [...this.lapTimes]);
    } else {
      this.events.lap?.(b, lapMs, isBest);
      if (b === LAPS - 1) this.events.lastLap?.();
    }
  }

  get currentLapMs(): number {
    return this.lapStart < 0 ? 0 : Math.max(0, this.clock - this.lapStart);
  }
  get totalMs(): number {
    return this.raceStart < 0 ? 0 : Math.max(0, this.clock - this.raceStart);
  }
  get lapNumber(): number {
    return Math.min(LAPS, Math.max(1, this.lapIndex + 1));
  }

  private render(dt: number): void {
    const f = this.ship.place(this.track);
    this.cam.update(dt, this.ship, this.track, f, this.state === 'menu' || this.state === 'finished');
    this.streaks.update(dt, this.ship.speed, this.ship.boostK);
    this.world.update(dt, this.cam.camera.position);
    this.post.render(this.scene, this.cam.camera, this.ship.boostK);
    this.onFrame(dt);
  }

  /** Sänker upplösningen om bildrutorna blir för långsamma, höjer när det finns marginal. */
  private adapt(dt: number): void {
    if (this.quality !== 'auto') return;
    const ms = dt * 1000;
    this.ema += (ms - this.ema) * 0.08;
    if (this.ema > 20.5) {
      this.slowFor += dt;
      this.fastFor = 0;
    } else if (this.ema < 13) {
      this.fastFor += dt;
      this.slowFor = 0;
    } else {
      this.slowFor = this.fastFor = 0;
    }
    if (this.slowFor > 1.2 && this.post.enabled && this.post.supported) {
      this.post.enabled = false; // första åtgärd: stäng av bloom
      this.slowFor = 0;
      this.ema = 16;
    } else if (this.slowFor > 1.2 && this.pixelRatio > 0.8) {
      this.pixelRatio = Math.max(0.75, this.pixelRatio - 0.25);
      this.slowFor = 0;
      this.ema = 16;
      this.resize();
    } else if (this.fastFor > 6 && this.pixelRatio < this.pixelRatioCap) {
      this.pixelRatio = Math.min(this.pixelRatioCap, this.pixelRatio + 0.25);
      this.fastFor = 0;
      this.resize();
    }
  }

  get speedKmh(): number {
    return this.ship.speed * 3.6;
  }
}
