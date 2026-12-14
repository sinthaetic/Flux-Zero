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

/**
 * Gnistor när skeppet skrapar mot räcket: korta, glödheta streck som sprutar bakåt och faller.
 * Ligger i världen (inte i kameran), så de blir kvar bakom skeppet när det rusar vidare.
 */
export class Sparks {
  readonly mesh: THREE.Mesh;
  private n = 280;
  private p = new Float32Array(this.n * 3);
  private v = new Float32Array(this.n * 3);
  private floor = new Float32Array(this.n);
  private life = new Float32Array(this.n);
  private max = new Float32Array(this.n);
  private heat = new Float32Array(this.n);
  private aHead: THREE.BufferAttribute;
  private aTail: THREE.BufferAttribute;
  private aCol: THREE.BufferAttribute;
  private next = 0;
  private acc = 0;
  private ref = new THREE.Vector3();
  private uH = { value: 1000 };

  constructor() {
    // varje gnista = ett tunt, kameravänt band från svans till huvud (rörelseoskärpa som en kortslutare),
    // ett par pixlar brett med skarp vit kärna – bloom ger glöden, inte suddiga sprites
    const n = this.n, geo = new THREE.BufferGeometry();
    const head = new Float32Array(n * 12), tail = new Float32Array(n * 12), col = new Float32Array(n * 12);
    const side = new Float32Array(n * 4), end = new Float32Array(n * 4), idx: number[] = [];
    for (let i = 0; i < n; i++) {
      side.set([-1, 1, -1, 1], i * 4);
      end.set([0, 0, 1, 1], i * 4);
      const b = i * 4;
      idx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3);
    }
    this.aHead = new THREE.BufferAttribute(head, 3).setUsage(THREE.DynamicDrawUsage);
    this.aTail = new THREE.BufferAttribute(tail, 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 12), 3));
    geo.setAttribute('aHead', this.aHead);
    geo.setAttribute('aTail', this.aTail);
    geo.setAttribute('aCol', this.aCol);
    geo.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
    geo.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
    geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uH: this.uH },
      vertexShader: `
attribute vec3 aHead, aTail, aCol; attribute float aSide, aEnd;
uniform float uH;
varying vec3 vCol; varying float vS, vE;
void main() {
  vec4 h = modelViewMatrix * vec4(aHead, 1.0), t = modelViewMatrix * vec4(aTail, 1.0);
  vec4 p = mix(t, h, aEnd);
  vec2 d = h.xy / max(0.05, -h.z) - t.xy / max(0.05, -t.z);
  d = length(d) > 1e-5 ? normalize(d) : vec2(1.0, 0.0);
  // bredd: ~2 px vid huvudet, smalnar mot svansen – minst en pixel så de inte flimrar bort
  float px = 2.0 * max(0.05, -p.z) / (projectionMatrix[1][1] * uH);
  float w = max(mix(0.006, 0.016, aEnd), px * mix(0.9, 2.2, aEnd));
  p.xy += vec2(-d.y, d.x) * aSide * w;
  vCol = aCol; vS = aSide; vE = aEnd;
  gl_Position = projectionMatrix * p;
}`,
      fragmentShader: `
varying vec3 vCol; varying float vS, vE;
void main() {
  float core = 1.0 - smoothstep(0.0, 1.0, abs(vS));
  float a = core * core * (0.25 + 0.75 * vE);
  // het kärna nästan vit, kanterna i gnistans egen färg
  vec3 c = mix(vCol, vec3(max(vCol.r, max(vCol.g, vCol.b))), core * core * vE * 0.5);
  gl_FragColor = vec4(c * a, 1.0);
}`,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
      fog: false,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    const sz = new THREE.Vector2();
    this.mesh.onBeforeRender = (r) => { this.uH.value = r.getDrawingBufferSize(sz).y; };
  }

  /** Släpp `count` gnistor vid `at`. `base` = skeppets hastighet (världen), `out` = bort från räcket, `up` = vägens normal. */
  emit(count: number, at: THREE.Vector3, base: THREE.Vector3, out: THREE.Vector3, up: THREE.Vector3, power = 1): void {
    const fl = at.dot(up) - 0.42;
    for (let k = 0; k < count; k++) {
      const i = this.next;
      this.next = (this.next + 1) % this.n;
      const r = Math.random;
      const i3 = i * 3;
      this.p[i3] = at.x + (r() - 0.5) * 0.3;
      this.p[i3 + 1] = at.y + (r() - 0.5) * 0.3;
      this.p[i3 + 2] = at.z + (r() - 0.5) * 0.3;
      // metallspån: följer skeppet men tappar fart, sprätter snabbt ut i en solfjäder från kontaktpunkten
      const keep = 0.78 + r() * 0.18;
      const o = (4 + r() * r() * 22) * power, u = (1 + r() * 10) * power, j = 5 * power;
      this.v[i3] = base.x * keep + out.x * o + up.x * u + (r() - 0.5) * j;
      this.v[i3 + 1] = base.y * keep + out.y * o + up.y * u + (r() - 0.5) * j;
      this.v[i3 + 2] = base.z * keep + out.z * o + up.z * u + (r() - 0.5) * j;
      this.floor[i] = fl;
      // de flesta slocknar snabbt, några få lever länge och studsar på vägen
      this.max[i] = this.life[i] = r() < 0.12 ? 0.6 + r() * 0.5 : 0.12 + r() * 0.3;
      this.heat[i] = 0.75 + r() * 0.25;
    }
  }

  /** Fortlöpande skrap: ungefär `rate` gnistor per sekund. */
  stream(dt: number, rate: number, at: THREE.Vector3, base: THREE.Vector3, out: THREE.Vector3, up: THREE.Vector3): void {
    this.acc += dt * rate;
    const c = Math.floor(this.acc);
    this.acc -= c;
    if (c > 0) this.emit(c, at, base, out, up, 0.8);
  }

  /** `ref` = kamerans/skeppets fart: strecklängden följer gnistans fart relativt kameran (som slutartid). */
  update(dt: number, up: THREE.Vector3, ref?: THREE.Vector3): void {
    if (ref) this.ref.copy(ref);
    const H = this.aHead.array as Float32Array, T = this.aTail.array as Float32Array, C = this.aCol.array as Float32Array;
    const gx = -up.x * 26 * dt, gy = -up.y * 26 * dt, gz = -up.z * 26 * dt;
    const drag = Math.exp(-dt * 0.9);
    const R = this.ref, SH = 1 / 45;
    for (let i = 0; i < this.n; i++) {
      const i3 = i * 3, q = i * 12;
      if (this.life[i] <= 0) {
        if (C[q] !== 0 || C[q + 3] !== 0) C.fill(0, q, q + 12);
        continue;
      }
      this.life[i] -= dt;
      const v = this.v;
      v[i3] = (v[i3] + gx) * drag; v[i3 + 1] = (v[i3 + 1] + gy) * drag; v[i3 + 2] = (v[i3 + 2] + gz) * drag;
      let x = (this.p[i3] += v[i3] * dt), y = (this.p[i3 + 1] += v[i3 + 1] * dt), z = (this.p[i3 + 2] += v[i3 + 2] * dt);
      // studs mot vägbanan: tappar det mesta av farten uppåt, glider vidare och svalnar
      const hgt = x * up.x + y * up.y + z * up.z - this.floor[i];
      if (hgt < 0) {
        const vn = v[i3] * up.x + v[i3 + 1] * up.y + v[i3 + 2] * up.z;
        if (vn < 0) {
          const kb = -1.35 * vn;
          v[i3] += up.x * kb; v[i3 + 1] += up.y * kb; v[i3 + 2] += up.z * kb;
          v[i3] *= 0.8; v[i3 + 1] *= 0.8; v[i3 + 2] *= 0.8;
          this.heat[i] *= 0.8;
        }
        x -= up.x * hgt; y -= up.y * hgt; z -= up.z * hgt;
        this.p[i3] = x; this.p[i3 + 1] = y; this.p[i3 + 2] = z;
      }
      // svans: relativ fart × slutartid, minst 12 cm så stillastående gnistor ändå är streck
      let rx = (v[i3] - R.x) * SH, ry = (v[i3 + 1] - R.y) * SH, rz = (v[i3 + 2] - R.z) * SH;
      const rl = Math.hypot(rx, ry, rz);
      if (rl < 0.12) { const s = 0.12 / Math.max(rl, 1e-4); rx *= s; ry *= s; rz *= s; }
      else if (rl > 2.2) { const s = 2.2 / rl; rx *= s; ry *= s; rz *= s; }
      // svalnar: vitgul → orange → mörkröd, ljuset dör ut sist
      const k = Math.max(0, this.life[i] / this.max[i]) * this.heat[i];
      const e = 3.4 * Math.min(1, k * 1.6) + 0.35;
      const cr = e * (1.0), cg = e * (0.18 + 0.72 * k * k), cb = e * (0.03 + 0.5 * k * k * k);
      for (let c = 0; c < 4; c++) {
        const o = q + c * 3;
        H[o] = x; H[o + 1] = y; H[o + 2] = z;
        T[o] = x - rx; T[o + 1] = y - ry; T[o + 2] = z - rz;
        C[o] = cr; C[o + 1] = cg; C[o + 2] = cb;
      }
    }
    this.aHead.needsUpdate = true;
    this.aTail.needsUpdate = true;
    this.aCol.needsUpdate = true;
  }
}
