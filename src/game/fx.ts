import * as THREE from 'three';

/** Ljusstreck som flyger förbi kameran (fartkänsla). Barn till kameran. */
export class Streaks {
  readonly mesh: THREE.Mesh;
  private count: number;
  private pos: Float32Array;
  private rad: Float32Array;
  private ang: Float32Array;
  private z: Float32Array;
  private len: Float32Array;
  private geo: THREE.BufferGeometry;
  private mat: THREE.MeshBasicMaterial;

  constructor(count = 110) {
    this.count = count;
    this.pos = new Float32Array(count * 12);
    this.rad = new Float32Array(count);
    this.ang = new Float32Array(count);
    this.z = new Float32Array(count);
    this.len = new Float32Array(count);
    const col = new Float32Array(count * 12);
    const idx: number[] = [];
    const pal = [new THREE.Color(0x19e6ff), new THREE.Color(0xff2bd6), new THREE.Color(0xffffff), new THREE.Color(0xff9a1f)];
    for (let i = 0; i < count; i++) {
      this.rad[i] = 6 + Math.random() * 18;
      this.ang[i] = Math.random() * Math.PI * 2;
      this.z[i] = -Math.random() * 110;
      this.len[i] = 0.6 + Math.random();
      const c = pal[Math.floor(Math.random() * pal.length)];
      // v0,v1 = huvud (ljust), v2,v3 = svans (svart → osynligt med additiv)
      for (let v = 0; v < 2; v++) col.set([c.r, c.g, c.b], i * 12 + v * 3);
      idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2);
    }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.geo.setIndex(idx);
    this.mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
      fog: false,
      side: THREE.DoubleSide,
      opacity: 0,
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;
  }

  update(dt: number, speed: number, boostK: number): void {
    const vis = Math.min(1, speed / 150) * 0.18 + boostK * 0.85;
    this.mat.opacity = vis;
    this.mesh.visible = vis > 0.01;
    if (!this.mesh.visible) return;
    const adv = (speed * 0.8 + 60) * dt;
    const L = 0.8 + speed * 0.012 + boostK * 9;
    for (let i = 0; i < this.count; i++) {
      this.z[i] += adv;
      if (this.z[i] > -1) {
        this.z[i] = -110 - Math.random() * 20;
        this.ang[i] = Math.random() * Math.PI * 2;
        this.rad[i] = 6 + Math.random() * 18;
      }
      const x = Math.cos(this.ang[i]) * this.rad[i];
      const y = Math.sin(this.ang[i]) * this.rad[i] * 0.7;
      const r = Math.hypot(x, y) || 1;
      const w = (0.03 + boostK * 0.035) * this.len[i];
      const tx = (-y / r) * w, ty = (x / r) * w;
      const zT = this.z[i] - L * this.len[i];
      const o = i * 12;
      this.pos[o] = x - tx; this.pos[o + 1] = y - ty; this.pos[o + 2] = this.z[i];
      this.pos[o + 3] = x + tx; this.pos[o + 4] = y + ty; this.pos[o + 5] = this.z[i];
      this.pos[o + 6] = x - tx; this.pos[o + 7] = y - ty; this.pos[o + 8] = zT;
      this.pos[o + 9] = x + tx; this.pos[o + 10] = y + ty; this.pos[o + 11] = zT;
    }
    this.geo.getAttribute('position').needsUpdate = true;
  }
}

let dotT: THREE.Texture | null = null;
function dotTex(): THREE.Texture {
  if (dotT) return dotT;
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.35, 'rgba(255,255,255,0.5)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 32, 32);
  dotT = new THREE.CanvasTexture(c);
  return dotT;
}

/**
 * Gnistor när skeppet skrapar mot räcket: korta, glödheta streck som sprutar bakåt och faller.
 * Ligger i världen (inte i kameran), så de blir kvar bakom skeppet när det rusar vidare.
 */
export class Sparks {
  readonly mesh: THREE.LineSegments;
  private dots: THREE.Points;
  private dpos: THREE.BufferAttribute;
  private dcol: THREE.BufferAttribute;
  private n = 160;
  private p = new Float32Array(this.n * 3);
  private v = new Float32Array(this.n * 3);
  private life = new Float32Array(this.n);
  private max = new Float32Array(this.n);
  private pos: THREE.BufferAttribute;
  private col: THREE.BufferAttribute;
  private next = 0;
  private acc = 0;
  private g = new THREE.Vector3();

  constructor() {
    const geo = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(this.n * 6), 3);
    this.col = new THREE.BufferAttribute(new Float32Array(this.n * 6), 3);
    this.pos.setUsage(THREE.DynamicDrawUsage);
    this.col.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.pos);
    geo.setAttribute('color', this.col);
    this.mesh = new THREE.LineSegments(
      geo,
      new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }),
    );
    this.mesh.frustumCulled = false;
    // glödande huvuden (punkter syns bättre än 1-pixelsstreck på mobilskärmar)
    const dg = new THREE.BufferGeometry();
    this.dpos = new THREE.BufferAttribute(new Float32Array(this.n * 3), 3);
    this.dcol = new THREE.BufferAttribute(new Float32Array(this.n * 3), 3);
    this.dpos.setUsage(THREE.DynamicDrawUsage);
    this.dcol.setUsage(THREE.DynamicDrawUsage);
    dg.setAttribute('position', this.dpos);
    dg.setAttribute('color', this.dcol);
    this.dots = new THREE.Points(
      dg,
      new THREE.PointsMaterial({ size: 0.85, map: dotTex(), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }),
    );
    this.dots.frustumCulled = false;
    this.mesh.add(this.dots);
  }

  /** Släpp `count` gnistor vid `at`. `base` = skeppets hastighet (världen), `out` = bort från räcket, `up` = vägens normal. */
  emit(count: number, at: THREE.Vector3, base: THREE.Vector3, out: THREE.Vector3, up: THREE.Vector3, power = 1): void {
    for (let k = 0; k < count; k++) {
      const i = this.next;
      this.next = (this.next + 1) % this.n;
      const r = Math.random;
      this.p[i * 3] = at.x;
      this.p[i * 3 + 1] = at.y;
      this.p[i * 3 + 2] = at.z;
      // släpar efter skeppet (60–85 % av farten), sprätter ut från räcket och uppåt
      const keep = 0.82 + r() * 0.16;
      const o = (3 + r() * 9) * power, u = (2 + r() * 8) * power;
      this.v[i * 3] = base.x * keep + out.x * o + up.x * u + (r() - 0.5) * 4;
      this.v[i * 3 + 1] = base.y * keep + out.y * o + up.y * u + (r() - 0.5) * 4;
      this.v[i * 3 + 2] = base.z * keep + out.z * o + up.z * u + (r() - 0.5) * 4;
      this.max[i] = this.life[i] = 0.25 + r() * 0.4;
    }
  }

  /** Fortlöpande skrap: ungefär `rate` gnistor per sekund. */
  stream(dt: number, rate: number, at: THREE.Vector3, base: THREE.Vector3, out: THREE.Vector3, up: THREE.Vector3): void {
    this.acc += dt * rate;
    const c = Math.floor(this.acc);
    this.acc -= c;
    if (c > 0) this.emit(c, at, base, out, up, 0.8);
  }

  update(dt: number, up: THREE.Vector3): void {
    const P = this.pos.array as Float32Array, C = this.col.array as Float32Array;
    const DP = this.dpos.array as Float32Array, DC = this.dcol.array as Float32Array;
    const g = this.g.copy(up).multiplyScalar(-30 * dt);
    for (let i = 0; i < this.n; i++) {
      const j = i * 6;
      if (this.life[i] <= 0) {
        P[j] = P[j + 3] = P[j + 1] = P[j + 4] = P[j + 2] = P[j + 5] = 0;
        C[j] = C[j + 1] = C[j + 2] = C[j + 3] = C[j + 4] = C[j + 5] = 0;
        DC[i * 3] = DC[i * 3 + 1] = DC[i * 3 + 2] = 0;
        continue;
      }
      this.life[i] -= dt;
      const i3 = i * 3;
      this.v[i3] += g.x; this.v[i3 + 1] += g.y; this.v[i3 + 2] += g.z;
      const x = (this.p[i3] += this.v[i3] * dt), y = (this.p[i3 + 1] += this.v[i3 + 1] * dt), z = (this.p[i3 + 2] += this.v[i3 + 2] * dt);
      // strecket: från gnistan bakåt längs dess egen fart (relativt vägen syns de som korta glödstreck)
      const tl = 0.02;
      P[j] = x; P[j + 1] = y; P[j + 2] = z;
      P[j + 3] = x - this.v[i3] * tl; P[j + 4] = y - this.v[i3 + 1] * tl; P[j + 5] = z - this.v[i3 + 2] * tl;
      const k = Math.max(0, this.life[i] / this.max[i]);
      // vitglödande → orange → röd när de svalnar
      const hr = 3.2 * k + 0.4, hg = 2.2 * k * k + 0.12 * k, hb = 1.2 * k * k * k;
      C[j] = hr; C[j + 1] = hg; C[j + 2] = hb;
      C[j + 3] = hr * 0.3; C[j + 4] = hg * 0.2; C[j + 5] = 0;
      DP[i3] = x; DP[i3 + 1] = y; DP[i3 + 2] = z;
      DC[i3] = hr * 0.7; DC[i3 + 1] = hg * 0.7; DC[i3 + 2] = hb * 0.7;
    }
    this.pos.needsUpdate = true;
    this.col.needsUpdate = true;
    this.dpos.needsUpdate = true;
    this.dcol.needsUpdate = true;
  }
}
