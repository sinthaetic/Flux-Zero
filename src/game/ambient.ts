import * as THREE from 'three';
import { Track, makeFrame, TRACK_WIDTH, type Theme } from './track';

const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

const HOLO_FRAG = /* glsl */ `
uniform float uTime; uniform vec3 uCol; uniform float uSeed;
varying vec2 vUv;
float h(float n){ return fract(sin(n * 12.9898 + uSeed) * 43758.5453); }
void main() {
  vec2 uv = vUv;
  // rader av "text": slumpade block som skiftar långsamt
  float rows = 7.0;
  float row = floor(uv.y * rows);
  float ry = fract(uv.y * rows);
  float scroll = uTime * (0.15 + h(row) * 0.35) * (h(row + 3.0) > 0.5 ? 1.0 : -1.0);
  float cx = floor((uv.x + scroll) * 14.0);
  float on = step(0.35, h(row * 17.0 + cx)) * step(0.12, ry) * step(ry, 0.8);
  float title = step(5.0, row) * 1.3;
  float frame = step(uv.x, 0.02) + step(0.98, uv.x) + step(uv.y, 0.03) + step(0.97, uv.y);
  float scan = 0.75 + 0.25 * sin(uv.y * 260.0 - uTime * 6.0);
  float flick = 0.82 + 0.18 * sin(uTime * 31.0 + uSeed * 9.0) * step(0.93, h(floor(uTime * 3.0) + uSeed));
  float a = (on * 0.7 + title * on + frame * 0.9) * scan * flick;
  // mjuk kant i sidled så panelen inte ser kantig ut
  a *= smoothstep(0.0, 0.06, uv.x) * smoothstep(1.0, 0.94, uv.x);
  gl_FragColor = vec4(uCol * a, a * 0.85);
}`;

/**
 * Levande miljö: hologramskyltar längs banan och flygande trafik (i båda riktningarna).
 * Bara på natt/skymning där stad och neon finns.
 */
const BLOCK_STEP = 4;

export class Ambient {
  readonly group = new THREE.Group();
  private holos: THREE.ShaderMaterial[] = [];
  private traffic: THREE.InstancedMesh | null = null;
  private lanes: Array<{ s0: number; v: number; lat: number; h: number; len: number; block?: Uint8Array }> = [];
  private f = makeFrame();
  private m = new THREE.Matrix4();
  private t = 0;
  private sc = new THREE.Vector3();

  constructor(private track: Track, theme: Theme, quality: 'high' | 'low' | 'ultra') {
    if (theme === 'day') return;
    this.buildHolos(theme, quality === 'ultra' ? 22 : quality === 'high' ? 14 : 8);
    this.buildTraffic(theme, quality === 'ultra' ? 120 : quality === 'high' ? 70 : 34);
  }

  private buildHolos(theme: Theme, n: number): void {
    const L = this.track.length;
    const pal = theme === 'water' ? [0x2affd0, 0x19e6ff, 0xff2bd6] : theme === 'ice' ? [0xbfe8ff, 0x19e6ff, 0xffffff] : theme === 'mecha' ? [0xff6a1a, 0xffffff, 0x7ad0ff] : theme === 'cyber' ? [0x2affd0, 0xff7a1a, 0xff2bd6, 0xffd36a] : theme === 'night' ? [0x19e6ff, 0xff2bd6, 0xff9a1f, 0xb6ff2a] : [0xff9a5a, 0xff4d8a, 0xffd36a];
    const f = this.f;
    const geo = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < n; i++) {
      const s = ((i + 0.3 + hash(i) * 0.4) / n) * L;
      const side = hash(i + 50) > 0.5 ? 1 : -1;
      this.track.frameAt(s, f);
      const off = TRACK_WIDTH / 2 + 38 + hash(i + 9) * 55;
      const w = 34 + hash(i + 3) * 30;
      const h = w * (0.5 + hash(i + 4) * 0.25);
      const mat = new THREE.ShaderMaterial({
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: HOLO_FRAG,
        uniforms: { uTime: { value: 0 }, uCol: { value: new THREE.Color(pal[i % pal.length]) }, uSeed: { value: hash(i + 77) * 40 } },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.scale.set(w, h, 1);
      mesh.position.copy(f.pos).addScaledVector(f.right, side * off).addScaledVector(f.up, 26 + hash(i + 6) * 42);
      // vänd skylten mot banan, lätt vinklad framåt så den syns på väg in
      const look = new THREE.Vector3().copy(f.pos).addScaledVector(f.tan, -60 - hash(i + 8) * 60).addScaledVector(f.up, 12);
      mesh.lookAt(look);
      mesh.frustumCulled = false;
      this.holos.push(mat);
      this.group.add(mesh);
    }
  }

  private buildTraffic(theme: Theme, n: number): void {
    const L = this.track.length;
    const geo = new THREE.BoxGeometry(1.4, 0.6, 6);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const im = new THREE.InstancedMesh(geo, mat, n);
    const pal = (theme === 'water' ? [0x2affd0, 0x19e6ff, 0xffffff, 0xff2bd6] : theme === 'ice' ? [0xffffff, 0xbfe8ff, 0x19e6ff, 0xff5ae0] : theme === 'mecha' ? [0xff6a1a, 0xffffff, 0x7ad0ff, 0xff3030] : theme === 'cyber' ? [0x2affd0, 0xff7a1a, 0xff2bd6, 0xffffff, 0xffd36a] : theme === 'night' ? [0x19e6ff, 0xff2bd6, 0xff9a1f, 0xffffff, 0x7a5cff] : [0xff9a5a, 0xffd36a, 0xffffff]).map((c) => new THREE.Color(c));
    for (let i = 0; i < n; i++) {
      const dir = hash(i + 200) > 0.45 ? 1 : -1;
      this.lanes.push({
        s0: hash(i + 300) * L,
        v: dir * (55 + hash(i + 400) * 90),
        lat: (hash(i + 500) > 0.5 ? 1 : -1) * (TRACK_WIDTH / 2 + 22 + hash(i + 600) * 90),
        h: 14 + hash(i + 700) * 70,
        len: 1 + hash(i + 800) * 2.2,
      });
      im.setColorAt(i, pal[i % pal.length]);
    }
    this.blockRoads();
    im.frustumCulled = false;
    this.traffic = im;
    this.group.add(im);
    this.updateTraffic();
  }

  /**
   * Trafiken följer banan på avstånd, men där banan slingrar sig (spiraler, korsningar) kan en fil skära
   * genom en annan del av vägen. Markera de sträckorna så att farkosten göms där.
   */
  private blockRoads(): void {
    const roads = [this.track, ...this.track.forks.map((fk) => fk.track)];
    const cell = 40;
    const grid = new Map<string, Array<[Track, number]>>();
    for (const t of roads) {
      for (let i = 0; i < t.n; i++) {
        const k = Math.floor(t.pos[i * 3] / cell) + ',' + Math.floor(t.pos[i * 3 + 2] / cell);
        let a = grid.get(k);
        if (!a) grid.set(k, (a = []));
        a.push([t, i]);
      }
    }
    const L = this.track.length;
    const n = Math.ceil(L / BLOCK_STEP);
    const f = this.f;
    for (const ln of this.lanes) {
      const block = new Uint8Array(n);
      const pad = Math.ceil((ln.len * 3 + 8) / BLOCK_STEP); // farkosten är 6·len lång
      for (let j = 0; j < n; j++) {
        this.track.frameAt(j * BLOCK_STEP, f);
        const px = f.pos.x + f.right.x * ln.lat + f.up.x * ln.h, py = f.pos.y + f.right.y * ln.lat + f.up.y * ln.h, pz = f.pos.z + f.right.z * ln.lat + f.up.z * ln.h;
        const gx = Math.floor(px / cell), gz = Math.floor(pz / cell);
        let hit = false;
        for (let a = -1; a <= 1 && !hit; a++) {
          for (let b = -1; b <= 1 && !hit; b++) {
            for (const [t, i] of grid.get(gx + a + ',' + (gz + b)) ?? []) {
              const vx = px - t.pos[i * 3], vy = py - t.pos[i * 3 + 1], vz = pz - t.pos[i * 3 + 2];
              const lat = vx * t.right[i * 3] + vy * t.right[i * 3 + 1] + vz * t.right[i * 3 + 2];
              const hg = vx * t.up[i * 3] + vy * t.up[i * 3 + 1] + vz * t.up[i * 3 + 2];
              if (Math.abs(lat) < t.half[i] + 8 && hg > -6 && hg < 16 && vx * vx + vy * vy + vz * vz < lat * lat + hg * hg + 30 * 30) {
                hit = true;
                break;
              }
            }
          }
        }
        if (hit) for (let d = -pad; d <= pad; d++) block[(j + d + n) % n] = 1;
      }
      ln.block = block;
    }
  }

  private updateTraffic(): void {
    const im = this.traffic;
    if (!im) return;
    const L = this.track.length;
    const f = this.f;
    for (let i = 0; i < this.lanes.length; i++) {
      const ln = this.lanes[i];
      const s = (((ln.s0 + ln.v * this.t) % L) + L) % L;
      this.track.frameAt(s, f);
      this.m.makeBasis(f.right, f.up, f.tan);
      const hide = ln.block && ln.block[Math.floor(s / BLOCK_STEP) % ln.block.length];
      this.m.scale(hide ? this.sc.set(0, 0, 0) : this.sc.set(1, 1, ln.len));
      this.m.setPosition(f.pos.x + f.right.x * ln.lat + f.up.x * ln.h, f.pos.y + f.right.y * ln.lat + f.up.y * ln.h, f.pos.z + f.right.z * ln.lat + f.up.z * ln.h);
      im.setMatrixAt(i, this.m);
    }
    im.instanceMatrix.needsUpdate = true;
  }

  update(dt: number): void {
    if (!this.holos.length && !this.traffic) return;
    this.t += dt;
    for (const m of this.holos) m.uniforms.uTime.value = this.t;
    this.updateTraffic();
  }
}
