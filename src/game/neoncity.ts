import * as THREE from 'three';
import type { Track } from './track';
import { emberTime } from './preview';

/**
 * Neon City: egen vägyta med kretsbanor där datapulser rusar framåt,
 * en holografisk måne, svepande strålkastare och reklamluftskepp.
 */

/** Kretskortsväg: lägger kretsbanor, lödpunkter och pulser ovanpå förhandsvägen (previewRoad måste ha körts först). */
export function addNeonRoad(m: THREE.MeshStandardMaterial): void {
  if (m.userData.ncRoad || !m.userData.pvRoad) return;
  m.userData.ncRoad = true;
  const prev = m.onBeforeCompile;
  const prevKey = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (sh, r) => {
    prev.call(m, sh, r);
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
{
  // lugnare grundlinjer, så att kretsarna bär ytan
  roadGlow *= 0.6;
  float trace = 0.0, pad = 0.0;
  vec3 pulse = vec3(0.0), traceC = vec3(0.0);
  float fy = fract(ry / 12.0) * 12.0;
  float cell = floor(ry / 12.0);
  for (int k = 0; k < 4; k++) {
    float fk = float(k);
    float baseX = -8.6 + fk * 5.733;
    float h = rH(vec2(fk, cell)), h2 = rH(vec2(fk, cell + 1.0));
    float x0 = baseX + (h - 0.5) * 2.2, x1 = baseX + (h2 - 0.5) * 2.2;
    // banan byter spår i en snedsträcka mot nästa block
    float tj = smoothstep(8.5, 11.0, fy);
    float x = mix(x0, x1, tj);
    float slope = (x1 - x0) / 2.5 * step(8.5, fy) * step(fy, 11.0);
    float d = abs(rx - x) / sqrt(1.0 + slope * slope);
    float on = step(0.18, h);
    trace += rLine(d, 0.045) * on;
    // lödpunkt med hål i mitten vid blockets början
    float pd = length(vec2(rx - x0, fy - 1.5));
    pad += rLine(abs(pd - 0.2), 0.06) * on * step(0.55, h);
    // datapuls: ljust huvud med svans bakåt, rusar framåt längs banan
    float hk = rH(vec2(fk, 7.0));
    float P = 38.0 + 30.0 * hk;
    float sp = 26.0 + 22.0 * rH(vec2(fk, 3.0));
    float back = fract((pvT * sp - ry) / P + hk) * P;
    float tail = exp(-back / 3.5) * (1.0 - smoothstep(0.0, 0.05, -back));
    vec3 pc = mod(fk, 2.0) < 0.5 ? pvRoadA : pvRoadB;
    pulse += pc * rLine(d, 0.09) * tail * on;
    traceC += pc * rLine(d, 0.045) * on;
  }
  float aaN = 1.0 - smoothstep(0.08, 0.45, fwidth(ry));
  roadGlow += (traceC * 0.7 + vec3(0.9, 0.95, 1.0) * pad * 0.9) * aaN + pulse * 5.0 * aaN;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.014, 0.03), clamp(trace, 0.0, 1.0) * 0.5);
}`,
    );
  };
  m.customProgramCacheKey = () => prevKey() + '_ncroad';
  m.needsUpdate = true;
}

export class NeonCity {
  readonly group = new THREE.Group();
  private moon: THREE.Group;
  private moonDir = new THREE.Vector3(0.55, 0.32, -0.77).normalize();
  private lights: Array<{ mesh: THREE.Mesh; ph: number; sp: number; tilt: number }> = [];
  private ships: Array<{ g: THREE.Group; r: number; a: number; sp: number; y: number }> = [];
  private center = new THREE.Vector3();
  private mats: THREE.Material[] = [];
  private geos: THREE.BufferGeometry[] = [];
  private t = 0;

  constructor(
    readonly track: Track,
    quality: 'high' | 'low',
    env: THREE.Texture | null,
  ) {
    const tracks = [track, ...track.forks.map((f) => f.track)];
    let minY = Infinity, maxY = -Infinity;
    const box = new THREE.Box3();
    for (const t of tracks) for (let i = 0; i < t.n; i++) {
      const y = t.pos[i * 3 + 1];
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      box.expandByPoint(new THREE.Vector3(t.pos[i * 3], y, t.pos[i * 3 + 2]));
    }
    box.getCenter(this.center);
    const size = box.getSize(new THREE.Vector3());
    const hi = quality === 'high';
    this.moon = this.buildMoon();
    this.group.add(this.moon);
    this.buildSearchlights(track, minY - 25, hi ? 12 : 6);
    this.buildAirships(env, maxY, Math.max(size.x, size.z) * 0.5, hi ? 3 : 2);
  }

  private keep<T extends THREE.Material>(m: T, g?: THREE.BufferGeometry): T {
    this.mats.push(m);
    if (g) this.geos.push(g);
    return m;
  }

  /** Holografisk måne: blek skiva med kratrar, svepande rasterlinjer, glitchband och tunna ringar. */
  private buildMoon(): THREE.Group {
    const g = new THREE.Group();
    const disc = new THREE.PlaneGeometry(1, 1);
    const mat = this.keep(new THREE.ShaderMaterial({
      uniforms: { t: emberTime },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float t;
        varying vec2 vUv;
        float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          // glitch: ibland förskjuts ett band i sidled
          float band = floor(p.y * 14.0 + floor(t * 3.0) * 7.0);
          float gl = step(0.93, h(vec2(band, floor(t * 5.0)))) * (h(vec2(band, 2.0)) - 0.5) * 0.09;
          p.x += gl;
          float r = length(p) / 0.62;
          float disc = 1.0 - smoothstep(0.985, 1.0, r);
          // kratrar och mare
          vec2 q = p * 3.2;
          float m = n(q) * 0.55 + n(q * 2.3) * 0.3 + n(q * 6.0) * 0.15;
          float sh = 0.55 + 0.45 * smoothstep(0.35, 0.75, m);
          float limb = sqrt(max(0.0, 1.0 - r * r));
          vec3 col = mix(vec3(0.55, 0.45, 0.95), vec3(0.95, 0.9, 1.0), sh) * (0.45 + 0.55 * limb);
          // rasterlinjer och en ljus svep som rullar nedåt
          float scan = 0.8 + 0.2 * sin(vUv.y * 420.0);
          float sweep = exp(-pow((fract(vUv.y + t * 0.07) - 0.5) * 18.0, 2.0));
          col *= scan;
          col += vec3(0.4, 1.0, 1.0) * sweep * 0.35 * disc;
          // kantglöd i cyan och yttre magentahalo
          float rim = exp(-pow((r - 1.0) * 22.0, 2.0));
          float halo = exp(-max(0.0, r - 1.0) * 5.0) * (1.0 - disc);
          // två tunna ringar
          float ring = exp(-pow((r - 1.32) * 90.0, 2.0)) * (0.6 + 0.4 * sin(atan(p.y, p.x) * 3.0 + t * 0.6))
                     + exp(-pow((r - 1.5) * 140.0, 2.0)) * 0.5;
          vec3 c = col * disc * 1.15 + vec3(0.3, 1.0, 1.0) * rim * 1.4 + vec3(1.0, 0.25, 0.85) * (halo * 0.45 + ring * 0.9);
          // färgförskjutning i glitchbandet
          c += vec3(1.0, 0.1, 0.6) * abs(gl) * 9.0 * disc;
          gl_FragColor = vec4(c * 0.75, 1.0);
        }`,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }), disc);
    const m = new THREE.Mesh(disc, mat);
    m.scale.setScalar(1100);
    m.renderOrder = -1;
    m.frustumCulled = false;
    g.add(m);
    return g;
  }

  /** Strålkastare från gatunivå: genomskinliga ljuskäglor som sveper över himlen. */
  private buildSearchlights(track: Track, groundY: number, count: number): void {
    const H = 1100;
    const geo = new THREE.CylinderGeometry(70, 1.5, H, 28, 1, true).translate(0, H / 2, 0);
    this.geos.push(geo);
    const cols = [0x2af0ff, 0xff3ad0, 0xd8e4ff];
    for (let k = 0; k < count; k++) {
      const mat = this.keep(new THREE.ShaderMaterial({
        uniforms: { col: { value: new THREE.Color(cols[k % 3]) }, H: { value: H } },
        vertexShader: /* glsl */ `
          varying float vY; varying vec3 vN; varying vec3 vV; varying float vD;
          void main() {
            vY = position.y;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vN = normalize(mat3(modelMatrix) * normal);
            vV = normalize(cameraPosition - wp.xyz);
            vD = distance(cameraPosition, wp.xyz);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 col; uniform float H;
          varying float vY; varying vec3 vN; varying vec3 vV; varying float vD;
          void main() {
            float along = vY / H;
            float fall = pow(1.0 - along, 1.6) * smoothstep(0.0, 0.02, along);
            float edge = pow(abs(dot(normalize(vN), vV)), 1.4);
            gl_FragColor = vec4(col * fall * edge * 0.4 * smoothstep(60.0, 260.0, vD), 1.0);
          }`,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
      }));
      const mesh = new THREE.Mesh(geo, mat);
      // vid sidan av banan, jämnt fördelade
      const i = Math.floor(((k + 0.5) / count) * track.n) % track.n;
      const side = k % 2 ? 1 : -1;
      const off = 90 + ((k * 53) % 110);
      mesh.position.set(
        track.pos[i * 3] + track.right[i * 3] * off * side,
        groundY,
        track.pos[i * 3 + 2] + track.right[i * 3 + 2] * off * side,
      );
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.lights.push({ mesh, ph: k * 1.7, sp: 0.18 + ((k * 37) % 10) * 0.02, tilt: 0.28 + ((k * 29) % 10) * 0.025 });
    }
  }

  /** Luftskepp med holografiska reklamskärmar på sidorna och blinkande positionsljus. */
  private buildAirships(env: THREE.Texture | null, maxY: number, radius: number, count: number): void {
    const body = new THREE.SphereGeometry(1, 32, 16).scale(30, 26, 110);
    const fin = new THREE.BoxGeometry(2, 34, 26).translate(0, 0, -98);
    const finH = new THREE.BoxGeometry(60, 2, 24).translate(0, 0, -98);
    const gond = new THREE.BoxGeometry(14, 8, 36).translate(0, -28, 6);
    const screen = new THREE.PlaneGeometry(120, 30);
    const lamp = new THREE.SphereGeometry(1.8, 8, 6);
    this.geos.push(body, fin, finH, gond, screen, lamp);
    const hull = this.keep(new THREE.MeshStandardMaterial({ color: 0x1c2030, metalness: 0.55, roughness: 0.38, envMap: env, envMapIntensity: 0.9 }));
    const red = this.keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.3, 0.4) }));
    const grn = this.keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 4, 1) }));
    const adCols: Array<[number, number]> = [[0xff3ad0, 0x2af0ff], [0xffb02a, 0xff3a6a], [0x6aff9a, 0x7a5cff]];
    for (let k = 0; k < count; k++) {
      const scr = this.keep(new THREE.ShaderMaterial({
        uniforms: { t: emberTime, a: { value: new THREE.Color(adCols[k % 3][0]) }, b: { value: new THREE.Color(adCols[k % 3][1]) }, seed: { value: k * 3.7 } },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `
          uniform float t, seed; uniform vec3 a, b;
          varying vec2 vUv;
          float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          void main() {
            vec2 p = vUv;
            float slide = floor(t * 0.25 + seed);
            // "glyfer": block i ett rutnät som byts per bild, rullande text i nederkant
            vec2 g = floor(vec2(p.x * 16.0, p.y * 4.0));
            float on = step(0.45, h(g + slide * 13.0)) * step(0.2, p.y);
            vec2 f = fract(vec2(p.x * 16.0, p.y * 4.0));
            float blk = on * step(0.12, f.x) * step(f.x, 0.88) * step(0.15, f.y) * step(f.y, 0.85);
            float tick = step(p.y, 0.16) * step(0.5, h(vec2(floor(p.x * 40.0 - t * 6.0), 1.0 + slide)));
            float wipe = smoothstep(0.0, 0.08, fract(t * 0.25 + seed));
            vec3 c = mix(a, b, p.x + 0.3 * sin(t + p.y * 3.0)) * (blk * 1.6 + 0.12) * wipe + b * tick * 1.2;
            float frame = 1.0 - step(0.015, p.x) * step(p.x, 0.985) * step(0.04, p.y) * step(p.y, 0.96);
            c += a * frame * 2.0;
            c *= 0.85 + 0.15 * sin(p.y * 220.0);
            gl_FragColor = vec4(c, 1.0);
          }`,
        side: THREE.DoubleSide,
        fog: false,
      }));
      const g = new THREE.Group();
      g.add(new THREE.Mesh(body, hull), new THREE.Mesh(fin, hull), new THREE.Mesh(finH, hull), new THREE.Mesh(gond, hull));
      for (const s of [-1, 1]) {
        const sc = new THREE.Mesh(screen, scr);
        sc.position.set(s * 30.5, 0, 4);
        sc.rotation.y = (s * Math.PI) / 2;
        g.add(sc);
        const l = new THREE.Mesh(lamp, s < 0 ? red : grn);
        l.position.set(s * 31, -10, 60);
        g.add(l);
      }
      const top = new THREE.Mesh(lamp, red);
      top.position.set(0, 27, 0);
      g.add(top);
      g.userData.top = top;
      g.traverse((o) => { o.frustumCulled = false; });
      this.group.add(g);
      this.ships.push({ g, r: radius * (0.55 + 0.25 * k), a: k * 2.3, sp: (k % 2 ? -1 : 1) * (0.012 + 0.004 * k), y: maxY + 140 + k * 70 });
    }
  }

  update(dt: number, camPos: THREE.Vector3): void {
    this.t += dt;
    const t = this.t;
    this.moon.position.copy(camPos).addScaledVector(this.moonDir, 2900);
    this.moon.lookAt(camPos);
    for (const L of this.lights) {
      const a = L.ph + t * L.sp;
      L.mesh.rotation.set(Math.sin(a) * L.tilt, 0, Math.cos(a * 0.8) * L.tilt, 'YXZ');
    }
    for (const s of this.ships) {
      s.a += s.sp * dt;
      const x = this.center.x + Math.cos(s.a) * s.r;
      const z = this.center.z + Math.sin(s.a) * s.r;
      s.g.position.set(x, s.y + Math.sin(t * 0.3 + s.a) * 6, z);
      // nosen i färdriktningen
      s.g.rotation.y = Math.atan2(-Math.sin(s.a) * Math.sign(s.sp), Math.cos(s.a) * Math.sign(s.sp));
      (s.g.userData.top as THREE.Object3D).visible = (t + s.a) % 1.4 < 0.15;
    }
  }

  dispose(): void {
    for (const m of this.mats) m.dispose();
    for (const g of this.geos) g.dispose();
  }
}
