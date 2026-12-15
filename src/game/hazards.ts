import * as THREE from 'three';
import { Track, makeFrame } from './track';
import type { Ship } from './ship';

/**
 * Banfaror: stamp-pressar i Titanverket, blixtnedslag i regn, störningsfält i Kaiten Tokyo, isfläckar i Cryo,
 * sidvind på Neon Citys höga broar och vattenfall i The Deep. Allt syns innan det slår till.
 */
export type HazardKind = 'press' | 'strike' | 'glitch' | 'falls' | 'wind' | 'ice';

/** Störningsfält: hologramvägg över ena sidan av vägen som byter sida med flimmer i förväg. */
interface Glitch {
  s: number;
  len: number;
  hw: number;
  per: number;
  ph: number;
  side: number;
  k: number;
  box: THREE.Mesh;
  mat: THREE.ShaderMaterial;
}
/** Isfläck: blank is över en eller två filer. */
interface IcePatch {
  s: number;
  x: number;
  w: number;
  len: number;
}
/** Vindzon på en hög bro: byar åt omväxlande håll, vindstreck varnar. */
interface WindZone {
  s0: number;
  s1: number;
  per: number;
  ph: number;
  mat: THREE.ShaderMaterial;
  force: number;
  dir: number;
  gustOn: boolean;
}
/** Vattenfall: ridåer över två av tre filer i motsatt takt. */
interface Fall {
  s: number;
  x: number;
  w: number;
  per: number;
  ph: number;
  mat: THREE.ShaderMaterial;
  foam: THREE.ShaderMaterial;
  on: boolean;
}

interface Press {
  s: number;
  x: number;
  w: number;
  per: number;
  ph: number;
  ram: THREE.Group;
  warn: THREE.MeshBasicMaterial;
  pad: THREE.MeshBasicMaterial;
  down: boolean;
}
interface Strike {
  s: number;
  x: number;
  t: number;
  ring: THREE.Mesh;
  bolt: THREE.Group | null;
  hit: boolean;
}

const PRESS_TOP = 9.5; // kolvens underkant i viloläge (m över vägen)
/** Störningsfältets bredd i andel av halva vägbredden (0,8 ≈ 40 % av vägen). */
const GLITCH_W = 0.8;
const PAIR = 52; // avstånd mellan portalerna i ett par (m)
const WARN = 0.5; // sekunder av rött sken innan slaget
const STRIKE_WARN = 1.25;

const wrapD = (d: number, L: number): number => ((((d + L / 2) % L) + L) % L) - L / 2;

export class Hazards {
  readonly group = new THREE.Group();
  private presses: Press[] = [];
  private strikes: Strike[] = [];
  private t = 0;
  private nextStrike = 14;
  private f = makeFrame();
  private cool = new Map<Ship, number>();
  private m4 = new THREE.Matrix4();
  /** träff på ett skepp */
  onHit: (ship: Ship, kind: HazardKind) => void = () => {};
  /** blixten slog ner (för ljus och åska) */
  onStrike: (near: boolean) => void = () => {};
  /** en press slog i närheten av spelaren (0–1 hur nära) */
  onSlam: (k: number) => void = () => {};

  private steel = new THREE.MeshStandardMaterial({ color: 0x3a3f48, metalness: 0.8, roughness: 0.4 });
  private plate = new THREE.MeshStandardMaterial({ color: 0x23262c, metalness: 0.6, roughness: 0.55 });
  private stripe = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xffa000, emissiveIntensity: 1.2, metalness: 0.3, roughness: 0.5 });
  private padGeo = new THREE.PlaneGeometry(1, 4.6).rotateX(-Math.PI / 2);
  private ringGeo = new THREE.RingGeometry(2.7, 4.5, 40);
  private discGeo = new THREE.CircleGeometry(4.5, 40);
  private colGeo = new THREE.CylinderGeometry(0.5, 1.4, 70, 12, 1, true).rotateX(Math.PI / 2).translate(0, 0, 35);
  private glowMat = new THREE.MeshBasicMaterial({ color: 0x5a8cff, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  private boltMat = new THREE.MeshBasicMaterial({ color: 0xcfe6ff, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  private boltGeo = new THREE.BoxGeometry(0.6, 1, 0.6);
  private glitches: Glitch[] = [];
  private ice: IcePatch[] = [];
  private winds: WindZone[] = [];
  private falls: Fall[] = [];
  private onIce = new Set<Ship>();
  private inGlitch = new Map<Ship, Glitch>();
  private mats: THREE.Material[] = [];

  constructor(private track: Track, opts: { waterY?: number | null } = {}) {
    const th = track.def.theme;
    if (th === 'mecha') this.buildPresses();
    if (th === 'tokyo') this.buildGlitch();
    if (th === 'ice') this.buildIce();
    if (th === 'night') this.buildWind();
    if (th === 'water' && opts.waterY != null) this.buildFalls(opts.waterY);
  }

  /** Rena platser längs banan med minst `gap` meters mellanrum. */
  private spots(start: number, gap: number, max: number, ok: (s: number) => boolean = () => true, margin = 30): number[] {
    const L = this.track.length;
    const out: number[] = [];
    let s = start;
    while (s < L - 500 && out.length < max) {
      const tn = this.track.tunnel; // inga faror i tunnlar (portaler och kolvar får inte gå genom taket)
      const inTn = !!tn && s > tn[0] - 60 && s < tn[1] + 60;
      if (!inTn && this.track.clearAt(s) && this.track.clearAt(s + margin) && this.track.clearAt(s - margin) && ok(s)) {
        out.push(s);
        s += gap;
      } else s += 40;
    }
    return out;
  }

  // ---------------- Kaiten Tokyo: störningsfält ----------------
  private buildGlitch(): void {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    this.spots(1500, 2700, 3, undefined, 24).forEach((ps, i) => {
      const hw = this.track.halfAt(ps);
      const mat = new THREE.ShaderMaterial({
        uniforms: { t: { value: 0 }, k: { value: 0 }, warn: { value: 0 }, seed: { value: i * 7.3 } },
        vertexShader: /* glsl */ `
          varying vec2 vUv; varying vec3 vN;
          void main() { vUv = uv; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `
          uniform float t, k, warn, seed;
          varying vec2 vUv; varying vec3 vN;
          float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          void main() {
            vec2 u = vUv;
            // rasterlinjer som rullar uppåt, block som tänds och släcks hackigt
            float scan = 0.55 + 0.45 * sin((u.y - t * 0.8) * 90.0);
            float blk = step(0.72, h(floor(u * vec2(10.0, 6.0)) + floor(t * 14.0) + seed));
            float edge = max(smoothstep(0.9, 1.0, abs(u.x * 2.0 - 1.0)), smoothstep(0.88, 1.0, abs(u.y * 2.0 - 1.0)));
            float tear = step(0.93, h(vec2(floor(u.y * 24.0), floor(t * 9.0) + seed)));
            vec3 mag = vec3(1.0, 0.16, 0.75), cy = vec3(0.1, 0.9, 1.0);
            vec3 c = mix(mag, cy, step(0.5, fract(u.y * 6.0 + t * 2.0 + tear * 0.5)));
            float flick = warn > 0.0 ? step(0.45, h(vec2(floor(t * 22.0), seed))) : 1.0;
            float a = (0.26 * scan + 0.4 * blk + edge * 1.1 + tear * 0.7) * max(k, warn * 0.6 * flick);
            // golvet (normal uppåt) svagare, så att vägen syns
            a *= abs(vN.y) > 0.5 ? 0.35 : 1.0;
            gl_FragColor = vec4(c * a * 1.6, 1.0);
          }`,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      this.mats.push(mat);
      const box = new THREE.Mesh(geo, mat);
      this.group.add(box);
      this.glitches.push({ s: ps, len: 16, hw, per: 7 + (i % 3), ph: i * 0.37, side: i % 2 ? 1 : -1, k: 0, box, mat });
    });
  }

  /** Fältets läge: sida, styrka 0–1 och om det varnar för sidbyte. */
  private glitchState(g: Glitch): { side: number; k: number; warn: number } {
    const u = (((this.t / g.per + g.ph) % 1) + 1) % 1;
    const half = u < 0.5 ? 0 : 1;
    const v = (u % 0.5) * 2; // 0–1 inom halvperioden
    const side = half ? -1 : 1;
    const W = 1.6 / (g.per / 2); // de sista 1,6 s varnar
    const k = v < 0.08 ? v / 0.08 : v > 1 - W ? Math.max(0, 1 - (v - (1 - W)) / W) : 1;
    const warn = v > 1 - W ? (v - (1 - W)) / W : 0;
    return { side, k, warn };
  }

  // ---------------- Cryo: isfläckar ----------------
  private buildIce(): void {
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    let seed = 23;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (const ps of this.spots(800, 1000, 7, undefined, 20)) {
      const hw = this.track.halfAt(ps);
      const lane = hw * 0.62;
      const lanes = [-lane, 0, lane];
      // en eller två filer, alltid minst en fri
      const n = rnd() < 0.45 ? 2 : 1;
      const first = Math.floor(rnd() * (4 - n));
      const xs = lanes.slice(first, first + n);
      const x = xs.reduce((a, b) => a + b, 0) / xs.length;
      const w = lane * (n === 2 ? 1.9 : 1.05);
      const len = 18 + rnd() * 10;
      const mat = new THREE.ShaderMaterial({
        uniforms: { t: { value: 0 }, seed: { value: rnd() * 50 } },
        vertexShader: /* glsl */ `
          varying vec2 vUv; varying vec3 vW;
          void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragmentShader: /* glsl */ `
          uniform float t, seed;
          varying vec2 vUv; varying vec3 vW;
          float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
          void main() {
            vec2 p = vUv * 2.0 - 1.0;
            float wob = n(vUv * 5.0 + seed) * 0.25;
            float r = length(p * vec2(1.0, 1.0)) + wob;
            float body = 1.0 - smoothstep(0.78, 0.92, r);
            float rim = smoothstep(0.6, 0.86, r) * body;
            // sprickor och frostkant
            vec2 q = vW.xz * 0.6;
            float cr = abs(n(q) - 0.5) < 0.025 ? 1.0 : 0.0;
            vec3 c = mix(vec3(0.45, 0.82, 1.0), vec3(0.9, 0.98, 1.0), rim) * (0.75 + 0.3 * n(q * 3.0)) + cr * vec3(0.7, 0.95, 1.0) * 1.5;
            // lysande kant så att fläcken syns på håll mot den ljusa vägen
            float line = smoothstep(0.66, 0.8, r) * (1.0 - smoothstep(0.8, 0.9, r));
            c += vec3(0.25, 0.85, 1.0) * line * (2.2 + 0.6 * sin(t * 4.0 + seed));
            // blänk som glider förbi när man närmar sig
            float glint = pow(max(0.0, sin(vW.x * 0.3 + vW.z * 0.2 - t * 2.0)), 24.0) * 0.6;
            float sp = step(0.985, h(floor(vW.xz * 4.0))) * (0.5 + 0.5 * sin(t * 6.0 + h(floor(vW.xz * 4.0)) * 40.0));
            gl_FragColor = vec4(c + glint + sp * 1.5, body * (0.78 + rim * 0.22));
          }`,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      });
      this.mats.push(mat);
      const m = new THREE.Mesh(geo, mat);
      m.scale.set(w, 1, len);
      this.placeObj(m, ps, x, 0.06);
      this.group.add(m);
      this.ice.push({ s: ps, x, w, len });
    }
  }

  // ---------------- Neon City: sidvind på höga broar ----------------
  private buildWind(): void {
    const t = this.track;
    const L = t.length;
    let maxY = -Infinity, minY = Infinity;
    for (let i = 0; i < t.n; i++) { maxY = Math.max(maxY, t.pos[i * 3 + 1]); minY = Math.min(minY, t.pos[i * 3 + 1]); }
    const thr = minY + (maxY - minY) * 0.72;
    // sammanhängande höga sträckor
    const runs: Array<[number, number]> = [];
    let a = -1;
    for (let s = 0; s < L; s += 10) {
      const i = Math.floor(s / t.ds) % t.n;
      const hi = t.pos[i * 3 + 1] > thr && t.clearAt(s);
      if (hi && a < 0) a = s;
      if (!hi && a >= 0) { if (s - a >= 120) runs.push([a, s]); a = -1; }
    }
    runs.sort((p, q) => q[1] - q[0] - (p[1] - p[0]));
    runs.slice(0, 2).forEach(([r0, r1], zi) => {
      const mid = (r0 + r1) / 2, half = Math.min(170, (r1 - r0) / 2);
      const s0 = mid - half, s1 = mid + half;
      // vindstreck: tunna streck som far tvärs över bron
      const N = 220;
      const base: number[] = [], right: number[] = [], up: number[] = [], corner: number[] = [], seedA: number[] = [];
      const idx: number[] = [];
      let sd = 91 + zi;
      const rnd = () => ((sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296);
      for (let k = 0; k < N; k++) {
        const ss = s0 + rnd() * (s1 - s0);
        t.frameAt(ss, this.f);
        const y = 0.4 + rnd() * 5;
        const sdv = rnd();
        for (let c = 0; c < 4; c++) {
          base.push(this.f.pos.x + this.f.up.x * y, this.f.pos.y + this.f.up.y * y, this.f.pos.z + this.f.up.z * y);
          right.push(this.f.right.x, this.f.right.y, this.f.right.z);
          up.push(this.f.up.x, this.f.up.y, this.f.up.z);
          corner.push(c & 1 ? 1 : -1, c & 2 ? 1 : -1);
          seedA.push(sdv);
        }
        const b = k * 4;
        idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(base, 3));
      g.setAttribute('aRight', new THREE.Float32BufferAttribute(right, 3));
      g.setAttribute('aUp', new THREE.Float32BufferAttribute(up, 3));
      g.setAttribute('aCorner', new THREE.Float32BufferAttribute(corner, 2));
      g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seedA, 1));
      g.setIndex(idx);
      const span = t.halfAt(mid) * 2 + 30;
      const mat = new THREE.ShaderMaterial({
        uniforms: { t: { value: 0 }, k: { value: 0 }, dir: { value: 1 }, span: { value: span } },
        vertexShader: /* glsl */ `
          attribute vec3 aRight; attribute vec3 aUp; attribute vec2 aCorner; attribute float aSeed;
          uniform float t, k, dir, span;
          varying float vA; varying float vX;
          void main() {
            float ph = fract(aSeed * 7.13 + t * (0.9 + aSeed * 0.6));
            float off = (ph - 0.5) * span * dir;
            float len = 5.0 + aSeed * 6.0;
            vec3 p = position + aRight * (off + aCorner.x * len * 0.5) + aUp * aCorner.y * 0.05;
            vA = k * smoothstep(0.0, 0.15, ph) * smoothstep(1.0, 0.85, ph) * step(0.35 * (1.0 - k), aSeed);
            vX = aCorner.x * dir;
            gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          varying float vA; varying float vX;
          void main() {
            // ljusast i fronten av strecket
            float tail = smoothstep(-1.0, 1.0, vX);
            gl_FragColor = vec4(vec3(0.75, 0.95, 1.0) * vA * tail * 1.4, 1.0);
          }`,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      this.mats.push(mat);
      const mesh = new THREE.Mesh(g, mat);
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.winds.push({ s0, s1, per: 6.5 + zi, ph: zi * 0.4, mat, force: 0, dir: 1, gustOn: false });
    });
  }

  /** Byns läge: kraft (m/s åt sidan), varningsgrad och riktning. */
  private windState(z: WindZone): { force: number; warn: number; dir: number } {
    const c = this.t / z.per + z.ph;
    const u = ((c % 1) + 1) % 1;
    const dir = Math.floor(c) % 2 ? 1 : -1;
    // 0–0.3 lugnt, 0.3–0.5 varning (strecken kommer), 0.5–0.85 by, sen avtagande
    if (u < 0.3) return { force: 0, warn: 0, dir };
    if (u < 0.5) return { force: 0, warn: (u - 0.3) / 0.2, dir };
    if (u < 0.85) return { force: Math.sin(((u - 0.5) / 0.35) * Math.PI * 0.5 + Math.PI * 0.25) * 11, warn: 1, dir };
    return { force: 11 * (1 - (u - 0.85) / 0.15) * 0.7, warn: 1 - (u - 0.85) / 0.15, dir };
  }

  // ---------------- The Deep: vattenfall ----------------
  private buildFalls(waterY: number): void {
    const t = this.track;
    const above = (s: number): boolean => {
      for (const d of [-20, 0, 20]) {
        t.frameAt(s + d, this.f);
        if (this.f.pos.y < waterY + 10) return false;
      }
      return true;
    };
    let seed = 41;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    const curtain = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    const foamGeo = new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2);
    const beamGeo = new THREE.BoxGeometry(1, 1.8, 3.4);
    const pillarGeo = new THREE.BoxGeometry(1.6, 1, 2.2);
    const H = 16;
    for (const ps of this.spots(900, 1250, 5, above, 24)) {
      const hw = t.halfAt(ps);
      const lane = hw * 0.62;
      const w = Math.min(8.5, hw * 0.62);
      // ränna över banan som vattnet faller från
      const gantry = new THREE.Group();
      const beam = new THREE.Mesh(beamGeo, this.plate);
      beam.scale.x = hw * 2 + 5;
      beam.position.y = H + 0.9;
      gantry.add(beam);
      for (const side of [-1, 1]) {
        const p = new THREE.Mesh(pillarGeo, this.steel);
        p.scale.y = H + 1.8;
        p.position.set(side * (hw + 1.8), (H + 1.8) / 2, 0);
        gantry.add(p);
      }
      this.placeObj(gantry, ps, 0, 0);
      this.group.add(gantry);
      const free = Math.floor(rnd() * 3);
      const lanes = [-lane, 0, lane].filter((_, i) => i !== free);
      const per = 3.4 + rnd() * 0.8;
      const ph = rnd();
      lanes.forEach((x, k) => {
        const mat = new THREE.ShaderMaterial({
          uniforms: { t: { value: 0 }, k: { value: 0 } },
          vertexShader: /* glsl */ `
            varying vec2 vUv;
            void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
          fragmentShader: /* glsl */ `
            uniform float t, k;
            varying vec2 vUv;
            float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
            float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
              return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
            void main() {
              vec2 u = vUv;
              // strängar som forsar nedåt; ridån "rullar ut" uppifrån när den slås på
              float fall = n(vec2(u.x * 26.0, u.y * 3.0 + t * 7.0)) * 0.6 + n(vec2(u.x * 60.0, u.y * 6.0 + t * 11.0)) * 0.4;
              float edge = smoothstep(0.0, 0.08, u.x) * smoothstep(1.0, 0.92, u.x);
              float front = smoothstep(1.0 - k * 1.05, 1.0 - k * 1.05 + 0.08, u.y);
              float drip = step(0.82, h(vec2(floor(u.x * 18.0), floor(t * 3.0)))) * smoothstep(0.75, 1.0, u.y);
              float a = (0.35 + 0.65 * fall) * edge * max(front, drip * 0.6);
              vec3 c = mix(vec3(0.25, 0.75, 0.95), vec3(0.9, 1.0, 1.0), fall);
              gl_FragColor = vec4(c * 1.1, a * 0.85);
            }`,
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false,
        });
        const foam = new THREE.ShaderMaterial({
          uniforms: { t: { value: 0 }, k: { value: 0 } },
          vertexShader: /* glsl */ `
            varying vec2 vP;
            void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
          fragmentShader: /* glsl */ `
            uniform float t, k;
            varying vec2 vP;
            float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
            void main() {
              float r = length(vP);
              float ring = 0.5 + 0.5 * sin(r * 18.0 - t * 9.0);
              float sp = step(0.9, h(floor(vP * 9.0) + floor(t * 12.0)));
              float a = (1.0 - smoothstep(0.6, 1.0, r)) * (0.35 + 0.4 * ring + sp * 0.5) * k;
              gl_FragColor = vec4(vec3(0.85, 0.97, 1.0), a);
            }`,
          transparent: true,
          depthWrite: false,
          toneMapped: false,
        });
        this.mats.push(mat, foam);
        const c = new THREE.Mesh(curtain, mat);
        c.scale.set(w, H, 1);
        this.placeObj(c, ps, x, 0);
        // ridån står tvärs över filen (vänd mot den som kommer)
        this.group.add(c);
        const fm = new THREE.Mesh(foamGeo, foam);
        fm.scale.set(w * 0.75, 1, 3.2);
        this.placeObj(fm, ps, x, 0.1);
        this.group.add(fm);
        this.falls.push({ s: ps, x, w, per, ph: (ph + k * 0.5) % 1, mat, foam, on: false });
      });
    }
  }

  /** Vattenfallets styrka 0–1 (0,6 s varning med droppar, sedan fullt flöde). */
  private fallState(f: Fall): { k: number; warn: boolean } {
    const u = (((this.t / f.per + f.ph) % 1) + 1) % 1;
    if (u < 0.42) return { k: 0, warn: false };
    const T = f.per;
    const w1 = 0.42 + 0.7 / T;
    if (u < w1) return { k: 0, warn: true };
    const ramp = Math.min(1, (u - w1) / (0.25 / T));
    const out = u > 0.92 ? Math.max(0, 1 - (u - 0.92) / 0.08) : 1;
    return { k: ramp * out, warn: false };
  }

  /** Pressar: några portaler över banan, varje med två kolvar i olika filer och motsatt takt – en fil är alltid fri. */
  private buildPresses(): void {
    const L = this.track.length;
    const spots: number[] = [];
    let s = 900;
    while (s < L - 600 && spots.length < 5) {
      const tn = this.track.tunnel;
      if (!(tn && s > tn[0] - 60 && s < tn[1] + 60) && this.track.clearAt(s) && this.track.clearAt(s + 30) && this.track.clearAt(s - 30) && this.track.clearAt(s + PAIR + 30)) {
        spots.push(s);
        s += 1300;
      } else s += 40;
    }
    let seed = 11;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    const pillarGeo = new THREE.BoxGeometry(1.4, 14, 1.8);
    const beamGeo = new THREE.BoxGeometry(1, 1.6, 2.2);
    // varje plats har två portaler tätt efter varandra med olika fri fil: man måste väva mellan dem
    let lastFree = -1;
    for (const ps of spots.flatMap((p) => [p, p + PAIR])) {
      const hw = this.track.halfAt(ps);
      const lane = hw * 0.62;
      const w = Math.min(8, hw * 0.6);
      const gantry = new THREE.Group();
      for (const side of [-1, 1]) {
        const p = new THREE.Mesh(pillarGeo, this.steel);
        p.position.set(side * (hw + 1.6), 7, 0);
        gantry.add(p);
      }
      const beam = new THREE.Mesh(beamGeo, this.steel);
      beam.scale.x = hw * 2 + 4.6;
      beam.position.y = 14.2;
      gantry.add(beam);
      this.placeObj(gantry, ps, 0, 0);
      this.group.add(gantry);
      // två av tre filer får en kolv, i motsatt takt
      const free = lastFree < 0 ? Math.floor(rnd() * 3) : (lastFree + 1 + Math.floor(rnd() * 2)) % 3;
      lastFree = lastFree < 0 ? free : -1;
      const lanes = [-lane, 0, lane].filter((_, i) => i !== free);
      const per = 2.8 + rnd() * 0.8;
      const ph = rnd();
      lanes.forEach((x, k) => {
        const ram = new THREE.Group();
        const head = new THREE.Mesh(new THREE.BoxGeometry(w, 2.2, 3.2), this.plate);
        head.position.y = 1.1;
        const warn = new THREE.MeshBasicMaterial({ color: 0xff1030, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
        const glow = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, 0.25, 3.4), warn);
        glow.position.y = 0.05;
        const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, 0.35, 3.25), this.stripe);
        band.position.y = 2.0;
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 12, 10), this.steel);
        rod.position.y = 2.2 + 6;
        ram.add(head, glow, band, rod);
        this.group.add(ram);
        // markering på vägen: svagt orange i vila, pulserande rött före slaget
        const pad = new THREE.MeshBasicMaterial({ color: 0xff7a10, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
        const padMesh = new THREE.Mesh(this.padGeo, pad);
        padMesh.scale.set(w + 0.6, 1, 1);
        this.placeObj(padMesh, ps, x, 0.07);
        this.group.add(padMesh);
        this.presses.push({ s: ps, x, w, per, ph: (ph + k * 0.5) % 1, ram, warn, pad, down: false });
      });
    }
  }

  private placeObj(o: THREE.Object3D, s: number, x: number, lift: number): void {
    this.track.frameAt(s, this.f);
    o.position.copy(this.f.pos).addScaledVector(this.f.right, x).addScaledVector(this.f.up, lift);
    this.m4.makeBasis(this.f.right, this.f.up, this.f.tan.clone().negate());
    o.quaternion.setFromRotationMatrix(this.m4);
  }

  /** Kolvens höjd (m över vägen) och varningsgrad 0–1 vid tid t. */
  private pressState(p: Press): { y: number; warn: number; down: boolean } {
    const u = (((this.t / p.per + p.ph) % 1) + 1) % 1;
    const T = p.per;
    const tw0 = 0.62, tw1 = tw0 + WARN / T, slam = tw1 + 0.12 / T, hold = slam + 0.5 / T;
    if (u < tw0) return { y: PRESS_TOP, warn: 0, down: false };
    if (u < tw1) {
      const k = (u - tw0) / (tw1 - tw0);
      return { y: PRESS_TOP - 0.8 * k, warn: k, down: false };
    }
    if (u < slam) {
      const k = (u - tw1) / (slam - tw1);
      return { y: PRESS_TOP - 0.8 - (PRESS_TOP - 0.8) * k * k, warn: 1, down: k > 0.6 };
    }
    if (u < hold) return { y: 0, warn: 1, down: true };
    const k = (u - hold) / (1 - hold);
    return { y: PRESS_TOP * (1 - (1 - k) * (1 - k)), warn: 1 - k, down: false };
  }

  update(dt: number, ships: Ship[], player: Ship, rain: { rain: number; visible: number; theme: string }, racing: boolean): void {
    this.t += dt;
    const L = this.track.length;
    for (const [sh, c] of this.cool) this.cool.set(sh, c - dt);
    // pressar
    for (const p of this.presses) {
      const st = this.pressState(p);
      this.placeObj(p.ram, p.s, p.x, st.y);
      const pulse = 0.6 + 0.4 * Math.sin(this.t * 40);
      p.warn.opacity = st.warn * pulse;
      p.pad.opacity = 0.12 + 0.5 * st.warn * pulse;
      p.pad.color.setHex(st.warn > 0.05 ? 0xff1a30 : 0xff7a10);
      const pd = Math.abs(wrapD(player.s - p.s, L));
      if (st.down && !p.down && pd < 140) this.onSlam(1 - pd / 140); // dovt slag nära spelaren
      p.down = st.down;
      // farlig så länge kolven är nere i skeppshöjd (slaget, vilan och början av lyftet)
      if (st.y > 2.6 || !racing) continue;
      for (const sh of ships) {
        if (sh.fork || sh.koT > 0 || (this.cool.get(sh) ?? 0) > 0) continue;
        if (Math.abs(wrapD(sh.s - p.s, L)) < 2.6 && Math.abs(sh.x - p.x) < p.w / 2 + 1.1) {
          this.cool.set(sh, 1.2);
          if (sh.hit(Math.sign(sh.x - p.x) || 1)) {
            sh.speed *= 0.8;
            this.onHit(sh, 'press');
          }
        }
      }
    }
    this.updateZones(ships, player, racing);
    // blixtnedslag i regn (inte snö)
    const stormOk = racing && rain.theme !== 'ice' && rain.rain > 0.5 && rain.visible > 0.2;
    if (stormOk) {
      this.nextStrike -= dt;
      if (this.nextStrike <= 0 && !player.fork) {
        this.nextStrike = 16 + Math.random() * 12; // glesare: ett nedslag var 16–28:e sekund
        const s = player.s + 150 + Math.random() * 90;
        const hw = this.track.halfAt(s) - 2.5;
        const x = Math.random() < 0.45 ? Math.max(-hw, Math.min(hw, player.x + (Math.random() - 0.5) * 6)) : (Math.random() * 2 - 1) * hw;
        const m0 = (c: number) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
        const ring = new THREE.Mesh(this.ringGeo, m0(0xd8ecff));
        // fylld skiva och en svag ljuspelare uppåt så att punkten syns på håll
        const disc = new THREE.Mesh(this.discGeo, m0(0x7fb8ff));
        const col = new THREE.Mesh(this.colGeo, m0(0x8fc4ff));
        ring.add(disc, col);
        this.group.add(ring);
        this.strikes.push({ s, x, t: 0, ring, bolt: null, hit: false });
      }
    }
    for (let i = this.strikes.length - 1; i >= 0; i--) {
      const k = this.strikes[i];
      k.t += dt;
      // markering på vägen: ring som pulserar allt snabbare och drar ihop sig
      this.placeObj(k.ring, k.s, k.x, 0.15);
      k.ring.rotateX(-Math.PI / 2);
      const m = k.ring.material as THREE.MeshBasicMaterial;
      if (k.t < STRIKE_WARN) {
        const a = k.t / STRIKE_WARN;
        k.ring.scale.setScalar(1.4 - 0.5 * a);
        const pulse = 0.55 + 0.45 * Math.sin(k.t * (10 + a * 30));
        m.opacity = Math.min(1, (0.6 + 0.6 * a) * pulse);
        (k.ring.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>).material.opacity = (0.15 + 0.3 * a) * pulse;
        (k.ring.children[1] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>).material.opacity = 0.08 + 0.22 * a;
      } else if (!k.bolt) {
        k.bolt = this.makeBolt();
        this.placeObj(k.bolt, k.s, k.x, 0);
        this.group.add(k.bolt);
        this.onStrike(Math.abs(wrapD(player.s - k.s, L)) < 260);
        for (const sh of ships) {
          if (sh.fork || sh.koT > 0) continue;
          if (Math.abs(wrapD(sh.s - k.s, L)) < 4.5 && Math.abs(sh.x - k.x) < 4.5 && sh.hit(Math.sign(sh.x - k.x) || 1)) this.onHit(sh, 'strike');
        }
      }
      if (k.bolt) {
        const a = (k.t - STRIKE_WARN) / 0.35;
        this.boltMat.opacity = Math.max(0, 1 - a) * (Math.random() < 0.3 ? 0.4 : 1);
        m.opacity = Math.max(0, 1 - a) * 1.4;
        this.glowMat.opacity = this.boltMat.opacity * 0.45;
        for (const c of k.ring.children) ((c as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - a) * 0.5;
        k.ring.scale.setScalar(0.9 + a * 1.5);
        if (a >= 1) {
          this.group.remove(k.ring, k.bolt);
          m.dispose();
          for (const c of k.ring.children) ((c as THREE.Mesh).material as THREE.Material).dispose();
          this.strikes.splice(i, 1);
        }
      }
    }
  }

  private updateZones(ships: Ship[], player: Ship, racing: boolean): void {
    const L = this.track.length;
    const t = this.t;
    for (const sh of ships) {
      sh.slick = 0;
      sh.wind = 0;
    }
    // störningsfält
    for (const g of this.glitches) {
      const st = this.glitchState(g);
      g.side = st.side;
      g.k = st.k;
      const w = g.hw * GLITCH_W;
      const x = st.side * (g.hw - w / 2 + 0.4);
      g.box.scale.set(w, 5, g.len);
      this.placeObj(g.box, g.s, x, 2.5);
      g.mat.uniforms.t.value = t;
      g.mat.uniforms.k.value = st.k;
      g.mat.uniforms.warn.value = st.warn;
      if (!racing || st.k < 0.75) continue;
      for (const sh of ships) {
        if (sh.fork || sh.koT > 0) continue;
        const inside = Math.abs(wrapD(sh.s - g.s, L)) < g.len / 2 && Math.abs(sh.x - x) < w / 2 + 0.6;
        if (inside) {
          if (this.inGlitch.get(sh) !== g) {
            this.inGlitch.set(sh, g);
            sh.glitchHit();
            this.onHit(sh, 'glitch');
          }
          sh.slowT = Math.max(sh.slowT, 1.0);
        }
      }
    }
    // ett nytt fält räknas först när man lämnat det förra
    for (const [sh, g] of this.inGlitch) if (Math.abs(wrapD(sh.s - g.s, L)) > g.len) this.inGlitch.delete(sh);
    // isfläckar
    if (this.ice.length) {
      for (const sh of ships) {
        if (sh.fork || sh.inGap || sh.freeAir || sh.flight) continue;
        let on = false;
        for (const p of this.ice) {
          const ds = wrapD(sh.s - p.s, L) / (p.len / 2), dx = (sh.x - p.x) / (p.w / 2);
          if (ds * ds + dx * dx < 0.8) on = true;
        }
        if (on) {
          sh.slick = 1;
          if (!this.onIce.has(sh)) {
            this.onIce.add(sh);
            if (sh.speed > 50) sh.iceSpin(Math.sign(sh.vx) || (Math.random() < 0.5 ? -1 : 1));
            if (sh === player) this.onHit(sh, 'ice');
          }
        } else this.onIce.delete(sh);
      }
    }
    // sidvind
    for (const z of this.winds) {
      const st = this.windState(z);
      z.mat.uniforms.t.value = t;
      z.mat.uniforms.k.value = Math.max(st.warn * 0.55, Math.min(1, st.force / 8));
      z.mat.uniforms.dir.value = st.dir;
      const gust = st.force > 2;
      for (const sh of ships) {
        if (sh.fork || sh.koT > 0) continue;
        const ds = sh.s - z.s0;
        if (ds > 0 && sh.s < z.s1) {
          // byn ramper in och ut vid zonens ändar
          const edge = Math.min(1, ds / 40, (z.s1 - sh.s) / 40);
          sh.wind = st.dir * st.force * edge * (racing ? 1 : 0.4);
          if (gust && !z.gustOn && sh === player && racing) this.onHit(sh, 'wind');
        }
      }
      z.gustOn = gust;
    }
    // vattenfall
    for (const f of this.falls) {
      const st = this.fallState(f);
      f.mat.uniforms.t.value = t;
      f.mat.uniforms.k.value = st.warn ? 0.06 : st.k;
      f.foam.uniforms.t.value = t;
      f.foam.uniforms.k.value = st.k;
      const on = st.k > 0.6;
      f.on = on;
      if (!on || !racing) continue;
      for (const sh of ships) {
        if (sh.fork || sh.koT > 0 || (this.cool.get(sh) ?? 0) > 0) continue;
        if (Math.abs(wrapD(sh.s - f.s, L)) < 2.2 && Math.abs(sh.x - f.x) < f.w / 2 + 0.9) {
          this.cool.set(sh, 1.2);
          sh.speed *= 0.72;
          sh.slowT = Math.max(sh.slowT, 0.8);
          sh.kick += (Math.sign(sh.x - f.x) || 1) * 4;
          this.onHit(sh, 'falls');
        }
      }
    }
  }

  /** Taggig blixt från skyn ner till vägen (byggd av tunna lådor). */
  private makeBolt(): THREE.Group {
    const g = new THREE.Group();
    let x = 0, z = 0, y = 0;
    const H = 140;
    const steps = 14;
    for (let i = 0; i < steps; i++) {
      const y1 = y + (H / steps) * (0.7 + Math.random() * 0.6);
      const x1 = (Math.random() - 0.5) * 9 * (i / steps + 0.25);
      const z1 = (Math.random() - 0.5) * 9 * (i / steps + 0.25);
      const a = new THREE.Vector3(x, y, z), b = new THREE.Vector3(x1, y1, z1);
      const seg = new THREE.Mesh(this.boltGeo, this.boltMat);
      seg.position.copy(a).add(b).multiplyScalar(0.5);
      seg.scale.set(i < 3 ? 1.6 : 1, a.distanceTo(b), i < 3 ? 1.6 : 1);
      seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      g.add(seg);
      const glow = new THREE.Mesh(this.boltGeo, this.glowMat);
      glow.position.copy(seg.position);
      glow.quaternion.copy(seg.quaternion);
      glow.scale.set(seg.scale.x * 4, seg.scale.y, seg.scale.z * 4);
      g.add(glow);
      x = x1; y = y1; z = z1;
    }
    return g;
  }

  get hasPresses(): boolean {
    return this.presses.length + this.glitches.length + this.ice.length + this.falls.length > 0;
  }

  /** Närmaste press framför (för datorns väjning): sidoläge och bredd, eller null. */
  pressAhead(sh: Ship, dist: number): { s: number; x: number; w: number }[] {
    const L = this.track.length;
    const out: { s: number; x: number; w: number }[] = [];
    const ahead = (s: number) => {
      const d = wrapD(s - sh.s, L);
      return d > -3 && d < dist && !sh.fork;
    };
    for (const p of this.presses) if (ahead(p.s)) out.push({ s: p.s, x: p.x, w: p.w });
    for (const f of this.falls) if (ahead(f.s)) out.push({ s: f.s, x: f.x, w: f.w });
    for (const p of this.ice) if (ahead(p.s)) out.push({ s: p.s, x: p.x, w: p.w * 0.8 });
    for (const g of this.glitches) {
      if (!ahead(g.s) || g.k < 0.3) continue;
      const w = g.hw * GLITCH_W;
      out.push({ s: g.s, x: g.side * (g.hw - w / 2 + 0.4), w });
    }
    return out;
  }

  dispose(): void {
    for (const m of this.mats) m.dispose();
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.geometry !== this.ringGeo && m.geometry !== this.boltGeo && m.geometry !== this.discGeo && m.geometry !== this.colGeo) m.geometry.dispose();
    });
  }
}
