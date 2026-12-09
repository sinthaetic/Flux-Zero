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
