import * as THREE from 'three';
import { load, save } from '../storage';

/** En inspelad runda: tidsstämplade lägen (x,y,z, kvaternion, bansträcka) som spelas upp som genomskinlig "ghost". */
export interface GhostLap {
  ms: number;
  ship: string;
  /** 9 tal per prov: t(ms), x, y, z, qx, qy, qz, qw, s */
  d: Float32Array;
}
const W = 9;

const key = (trackId: string) => `ghost.${trackId}`;

function toB64(a: Float32Array): string {
  const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  let s = '';
  for (let i = 0; i < u.length; i += 0x4000) s += String.fromCharCode(...u.subarray(i, i + 0x4000));
  return btoa(s);
}
function fromB64(s: string): Float32Array {
  const bin = atob(s);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new Float32Array(u.buffer);
}

export function loadGhost(trackId: string): GhostLap | null {
  try {
    const r = load<{ ms: number; ship: string; d: string } | null>(key(trackId), null);
    if (!r || !r.d) return null;
    const d = fromB64(r.d);
    return d.length >= W * 10 ? { ms: r.ms, ship: r.ship, d } : null;
  } catch {
    return null;
  }
}
export function saveGhost(trackId: string, g: GhostLap): void {
  try {
    save(key(trackId), { ms: g.ms, ship: g.ship, d: toB64(g.d) });
  } catch {
    /* lagring full – ghost finns kvar i minnet under sessionen */
  }
}

/** Spelar in aktuell runda. */
export class GhostRecorder {
  private buf: number[] = [];
  private nextT = 0;
  reset(): void {
    this.buf.length = 0;
    this.nextT = 0;
  }
  sample(t: number, p: THREE.Vector3, q: THREE.Quaternion, s: number): void {
    if (t < this.nextT) return;
    this.nextT = t + 55;
    this.buf.push(t, p.x, p.y, p.z, q.x, q.y, q.z, q.w, s);
  }
  finish(ms: number, ship: string): GhostLap | null {
    if (this.buf.length < W * 20) return null;
    return { ms, ship, d: new Float32Array(this.buf) };
  }
}

const tp = new THREE.Vector3();
const tq = new THREE.Quaternion();
const tq2 = new THREE.Quaternion();

/** Läge vid rundtid t (ms). Returnerar false om t ligger utanför. */
export function ghostAt(g: GhostLap, t: number, outP: THREE.Vector3, outQ: THREE.Quaternion): boolean {
  const d = g.d;
  const n = d.length / W;
  if (t < d[0] - 200 || t > d[(n - 1) * W] + 400) return false;
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (d[m * W] <= t) lo = m;
    else hi = m;
  }
  const a = lo * W, b = Math.min(n - 1, lo + 1) * W;
  const k = b === a ? 0 : Math.max(0, Math.min(1, (t - d[a]) / (d[b] - d[a])));
  tp.set(d[a + 1], d[a + 2], d[a + 3]);
  outP.set(d[b + 1], d[b + 2], d[b + 3]).sub(tp).multiplyScalar(k).add(tp);
  tq.set(d[a + 4], d[a + 5], d[a + 6], d[a + 7]);
  tq2.set(d[b + 4], d[b + 5], d[b + 6], d[b + 7]);
  outQ.copy(tq).slerp(tq2, k);
  return true;
}

/** Tidpunkt (ms) då ghosten passerade bansträckan s. */
export function ghostTimeAtS(g: GhostLap, s: number): number | null {
  const d = g.d;
  const n = d.length / W;
  if (s < d[8] || s > d[(n - 1) * W + 8]) return null;
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (d[m * W + 8] <= s) lo = m;
    else hi = m;
  }
  const a = lo * W, b = Math.min(n - 1, lo + 1) * W;
  const ds = d[b + 8] - d[a + 8];
  const k = ds <= 0 ? 0 : (s - d[a + 8]) / ds;
  return d[a] + (d[b] - d[a]) * k;
}
