import * as THREE from 'three';

export const TRACK_WIDTH = 26;
const SAMPLES = 2000;
/** Skala hela banan (ger varvtid ≈ 45–50 s i grundfart). */
const SCALE = 1.6;

/** Banans kontrollpunkter [x, höjd, z]. Sluten spline, start/mål vid (0,0,0) rakt mot +x. */
const CONTROL: Array<[number, number, number]> = [
  [0, 0, 0],
  [300, 4, -20],
  [650, 14, 0],
  [900, 30, 150],
  [950, 45, 450],
  [750, 55, 650],
  [450, 35, 600],
  [350, 20, 800],
  [500, 40, 1050],
  [250, 60, 1250],
  [-150, 40, 1150],
  [-300, 15, 850],
  [-250, 0, 550],
  [-500, -10, 350],
  [-450, -8, 50],
  [-250, -4, -100],
];

export interface Frame {
  pos: THREE.Vector3;
  tan: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
}

export function makeFrame(): Frame {
  return { pos: new THREE.Vector3(), tan: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3() };
}

const WORLD_UP = new THREE.Vector3(0, 1, 0);

export class Track {
  readonly n = SAMPLES;
  readonly length: number;
  readonly ds: number;
  readonly pos: Float32Array;
  readonly tan: Float32Array;
  readonly right: Float32Array;
  readonly up: Float32Array;
  /** Jämnad krökning (rad per enhet), positiv = högersväng. */
  readonly curv: Float32Array;

  constructor() {
    const n = this.n;
    const curve = new THREE.CatmullRomCurve3(
      CONTROL.map((p) => new THREE.Vector3(p[0] * SCALE, p[1] * SCALE, p[2] * SCALE)),
      true,
      'centripetal',
    );
    curve.arcLengthDivisions = 6000;
    this.length = curve.getLength();
    this.ds = this.length / n;
    const pts = curve.getSpacedPoints(n);

    this.pos = new Float32Array(n * 3);
    this.tan = new Float32Array(n * 3);
    this.right = new Float32Array(n * 3);
    this.up = new Float32Array(n * 3);
    this.curv = new Float32Array(n);

    const T = new THREE.Vector3();
    const R = new THREE.Vector3();
    const U = new THREE.Vector3();
    const flatR = new Float32Array(n * 3);

    for (let i = 0; i < n; i++) {
      const a = pts[(i - 1 + n) % n];
      const b = pts[(i + 1) % n];
      T.subVectors(b, a).normalize();
      R.crossVectors(T, WORLD_UP).normalize();
      this.pos.set([pts[i].x, pts[i].y, pts[i].z], i * 3);
      this.tan.set([T.x, T.y, T.z], i * 3);
      flatR.set([R.x, R.y, R.z], i * 3);
    }

    // Krökning
    const raw = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const p = ((i - 1 + n) % n) * 3;
      const q = ((i + 1) % n) * 3;
      const dx = this.tan[q] - this.tan[p];
      const dy = this.tan[q + 1] - this.tan[p + 1];
      const dz = this.tan[q + 2] - this.tan[p + 2];
      raw[i] = (dx * flatR[i * 3] + dy * flatR[i * 3 + 1] + dz * flatR[i * 3 + 2]) / (2 * this.ds);
    }
    const W = 14;
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let j = -W; j <= W; j++) sum += raw[(i + j + n) % n];
      this.curv[i] = sum / (2 * W + 1);
    }

    // Slutliga ramar med bankning in mot kurvan
    for (let i = 0; i < n; i++) {
      const bank = THREE.MathUtils.clamp(this.curv[i] * 45, -0.42, 0.42);
      T.fromArray(this.tan, i * 3);
      R.fromArray(flatR, i * 3);
      // up0 = cross(R, T) ger +Y för vågrät bana
      U.crossVectors(R, T).normalize();
      const nu = U.clone().multiplyScalar(Math.cos(bank)).addScaledVector(R, Math.sin(bank)).normalize();
      const nr = new THREE.Vector3().crossVectors(T, nu).normalize();
      this.up.set([nu.x, nu.y, nu.z], i * 3);
      this.right.set([nr.x, nr.y, nr.z], i * 3);
    }
  }

  wrap(s: number): number {
    return ((s % this.length) + this.length) % this.length;
  }

  frameAt(s: number, out: Frame): Frame {
    const u = this.wrap(s) / this.ds;
    const f = Math.floor(u);
    const t = u - f;
    const i0 = (f % this.n) * 3;
    const i1 = ((f + 1) % this.n) * 3;
    const l = (arr: Float32Array, v: THREE.Vector3) =>
      v.set(
        arr[i0] + (arr[i1] - arr[i0]) * t,
        arr[i0 + 1] + (arr[i1 + 1] - arr[i0 + 1]) * t,
        arr[i0 + 2] + (arr[i1 + 2] - arr[i0 + 2]) * t,
      );
    l(this.pos, out.pos);
    l(this.tan, out.tan).normalize();
    l(this.right, out.right).normalize();
    l(this.up, out.up).normalize();
    return out;
  }

  curvatureAt(s: number): number {
    const u = this.wrap(s) / this.ds;
    const f = Math.floor(u);
    const t = u - f;
    return this.curv[f % this.n] * (1 - t) + this.curv[(f + 1) % this.n] * t;
  }
}
