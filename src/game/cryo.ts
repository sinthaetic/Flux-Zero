import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Track } from './track';
import { emberTime, loadPreviewCrystals } from './preview';

/**
 * Cryo Circuit: frusen megastad i en glaciär. Norrsken på himlen, iskristaller och glaciärväggar
 * längs banan, en frusen sjö med lysande sprickor under staden, frost på vägen och stilla snöfall.
 */

const rng = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

/** Frost längs vägkanterna och små glittrande iskorn (kedjas efter förhandsvägens shader). */
export function addFrost(m: THREE.MeshStandardMaterial): void {
  if (m.userData.crFrost) return;
  m.userData.crFrost = true;
  const prev = m.onBeforeCompile;
  const prevKey = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (sh, r) => {
    prev.call(m, sh, r);
    sh.uniforms.crT = emberTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vCrUv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvCrUv = uv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec2 vCrUv;
uniform float crT;
float crH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float crN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(crH(i), crH(i + vec2(1, 0)), f.x), mix(crH(i + vec2(0, 1)), crH(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
float crFrost;
vec2 crP;
{
  // meter över vägen: x från mitten, y längs banan
  crP = vec2((vCrUv.x - 0.5) * 26.0, vCrUv.y * 26.0);
  float ax = abs(crP.x);
  float n = crN(crP * 0.7) * 0.6 + crN(crP * 2.3) * 0.3 + crN(crP * 7.0) * 0.1;
  // frost kryper in från kanterna, i fläckar; spåren mitt i filerna hålls rena
  float edge = smoothstep(6.0, 12.5, ax + n * 3.0);
  float drift = smoothstep(0.62, 0.8, crN(crP * vec2(0.18, 0.05)) + n * 0.2);
  crFrost = clamp(edge * (0.55 + 0.45 * n) + drift * 0.35 * n, 0.0, 1.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.68, 0.85) * (0.75 + 0.25 * n), crFrost * 0.55);
  roughnessFactor = mix(roughnessFactor, 0.55, crFrost);
}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{
  // glitter: små iskorn som blixtrar till när man kör förbi
  vec2 g = floor(crP * 5.0);
  float h = crH(g);
  float tw = pow(max(0.0, sin(crT * 3.0 + h * 60.0 + crP.y * 0.4)), 30.0);
  float sz = smoothstep(0.32, 0.0, length(fract(crP * 5.0) - 0.5));
  float aa = 1.0 - smoothstep(0.05, 0.3, fwidth(crP.y));
  totalEmissiveRadiance += vec3(0.75, 0.92, 1.0) * step(0.93, h) * tw * sz * crFrost * aa * 3.0;
}`);
  };
  m.customProgramCacheKey = () => prevKey() + '_crfrost';
  m.needsUpdate = true;
}

export class Cryo {
  readonly group = new THREE.Group();
  private sky = new THREE.Group();
  private ice: THREE.Mesh;
  private snowMat: THREE.ShaderMaterial;
  private mats: THREE.Material[] = [];
  private geos: THREE.BufferGeometry[] = [];

  constructor(
    readonly track: Track,
    quality: 'high' | 'low',
    env: THREE.Texture | null,
  ) {
    const tracks = [track, ...track.forks.map((f) => f.track)];
    let minY = Infinity;
    for (const t of tracks) for (let i = 0; i < t.n; i++) minY = Math.min(minY, t.pos[i * 3 + 1]);
    const iceY = minY - 45;
    const hi = quality === 'high';
    this.buildAurora();
    this.group.add(this.sky);
    this.ice = this.buildIce(iceY, env);
    this.group.add(this.ice);
    this.buildCrystals(tracks, iceY, env, hi ? 650 : 320);
    this.snowMat = this.buildSnow(hi ? 1600 : 800);
  }

  private keep(m: THREE.Material, g?: THREE.BufferGeometry): void {
    this.mats.push(m);
    if (g) this.geos.push(g);
  }

  /** Norrsken: några långa, veckade ljusridåer högt upp som böljar långsamt. */
  private buildAurora(): void {
    const mat = new THREE.ShaderMaterial({
      uniforms: { t: emberTime },
      vertexShader: /* glsl */ `
        uniform float t;
        varying vec2 vUv; varying float vSeed;
        void main() {
          vUv = uv;
          vSeed = fract(modelMatrix[3][0] * 0.001 + modelMatrix[3][2] * 0.0013);
          vec3 p = position;
          float u = uv.x;
          // veck som vandrar längs ridån
          p.z += sin(u * 18.0 + t * 0.25 + vSeed * 6.0) * 90.0 + sin(u * 41.0 - t * 0.4) * 35.0;
          p.y += sin(u * 9.0 + t * 0.15) * 60.0;
          gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float t;
        varying vec2 vUv; varying float vSeed;
        void main() {
          float u = vUv.x, v = vUv.y;
          // vertikala strålar som flimrar, starkast längs nederkanten
          float rays = 0.55 + 0.45 * sin(u * 260.0 + sin(u * 37.0 + t * 0.6) * 4.0 + t * 0.8);
          rays *= 0.6 + 0.4 * sin(u * 90.0 - t * 0.35 + vSeed * 10.0);
          float bottom = smoothstep(0.0, 0.08, v) * (1.0 - smoothstep(0.08, 1.0, v));
          float ends = smoothstep(0.0, 0.15, u) * smoothstep(1.0, 0.85, u);
          float breathe = 0.65 + 0.35 * sin(t * 0.21 + u * 6.0 + vSeed * 9.0);
          vec3 green = vec3(0.15, 1.0, 0.55), teal = vec3(0.1, 0.8, 1.0), pink = vec3(0.95, 0.25, 0.85);
          vec3 c = mix(green, teal, smoothstep(0.2, 0.7, v + 0.2 * sin(u * 5.0)));
          c = mix(c, pink, smoothstep(0.55, 1.0, v) * 0.8);
          float a = rays * bottom * ends * breathe;
          gl_FragColor = vec4(c * a * 0.75, 1.0);
        }`,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    const g = new THREE.PlaneGeometry(3400, 520, 160, 1).translate(0, 260, 0);
    const curtains = [
      { a: -0.5, d: 2300, y: 520 },
      { a: 0.9, d: 2500, y: 620 },
      { a: 2.4, d: 2200, y: 480 },
      { a: 3.9, d: 2600, y: 700 },
      { a: 5.2, d: 2400, y: 560 },
    ];
    for (const c of curtains) {
      const m = new THREE.Mesh(g, mat);
      m.position.set(Math.cos(c.a) * c.d, c.y, Math.sin(c.a) * c.d);
      m.lookAt(0, c.y, 0);
      m.rotateX(-0.25); // lutar in över staden
      m.frustumCulled = false;
      m.renderOrder = -2;
      this.sky.add(m);
    }
    this.keep(mat, g);
  }

  /** Frusen sjö: mörk blank is med lysande sprickor och snödrivor. */
  private buildIce(y: number, env: THREE.Texture | null): THREE.Mesh {
    const g = new THREE.PlaneGeometry(9000, 9000, 1, 1).rotateX(-Math.PI / 2);
    const m = new THREE.MeshStandardMaterial({ color: 0x0c2240, roughness: 0.12, metalness: 0.2, envMap: env, envMapIntensity: 1.3 });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.crT = emberTime;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vIceW;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvIceW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec3 vIceW;
uniform float crT;
vec2 iH2(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
float iH(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float iN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(iH(i), iH(i + vec2(1, 0)), f.x), mix(iH(i + vec2(0, 1)), iH(i + vec2(1, 1)), f.x), f.y); }
// avstånd till närmaste cellkant (Voronoi) = sprickor
float iCrack(vec2 p) {
  vec2 n = floor(p), f = fract(p);
  vec2 mg, mr; float md = 8.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j)); vec2 o = iH2(n + g); vec2 r = g + o - f;
    float d = dot(r, r); if (d < md) { md = d; mr = r; mg = g; }
  }
  md = 8.0;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec2 g = mg + vec2(float(i), float(j)); vec2 o = iH2(n + g); vec2 r = g + o - f;
    if (dot(mr - r, mr - r) > 0.00001) md = min(md, dot(0.5 * (mr + r), normalize(r - mr)));
  }
  return md;
}`)
        .replace('#include <map_fragment>', `#include <map_fragment>
float iDist = length(vIceW - cameraPosition);
float iFar = smoothstep(150.0, 900.0, iDist);
vec2 iP = vIceW.xz / 38.0;
float iCr = iCrack(iP + iN(iP * 3.0) * 0.25);
float iCr2 = iCrack(iP * 3.1 + 7.0);
float iSnow = smoothstep(0.55, 0.75, iN(vIceW.xz * 0.006) + iN(vIceW.xz * 0.03) * 0.25);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.34, 0.44, 0.58), iSnow * 0.8);`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.8, iSnow);`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{
  float aa = fwidth(iCr) * 1.5 + 0.004;
  float line = 1.0 - smoothstep(0.0, 0.025 + aa, iCr);
  float line2 = (1.0 - smoothstep(0.0, 0.03 + fwidth(iCr2) * 1.5, iCr2)) * 0.4;
  float glow = exp(-iCr * 14.0) * 0.35;
  float pulse = 0.75 + 0.25 * sin(crT * 0.8 + iH(floor(iP)) * 6.28);
  vec3 cc = vec3(0.2, 0.75, 1.0);
  totalEmissiveRadiance += cc * (line * 1.4 + line2 + glow) * pulse * (1.0 - iSnow * 0.8) * (1.0 - iFar * 0.85);
}`);
    };
    m.customProgramCacheKey = () => 'crice';
    const mesh = new THREE.Mesh(g, m);
    mesh.position.y = y;
    mesh.frustumCulled = false;
    this.keep(m, g);
    return mesh;
  }

  /** Iskristaller i klungor längs banan och höga glaciärväggar där banan går lågt. */
  private buildCrystals(tracks: Track[], iceY: number, env: THREE.Texture | null, count: number): void {
    // kristall: sexkantigt prisma med spets
    const prism = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true).translate(0, 0.5, 0);
    const tip = new THREE.ConeGeometry(1, 0.45, 6, 1, true).translate(0, 1.225, 0);
    const geo = mergeGeometries([prism.toNonIndexed(), tip.toNonIndexed()])!;
    geo.computeVertexNormals();
    prism.dispose();
    tip.dispose();
    const mat = new THREE.MeshStandardMaterial({ color: 0x3a6a9c, roughness: 0.1, metalness: 0.3, envMap: env, envMapIntensity: 0.85, flatShading: true });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.crT = emberTime;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vCrH;\nvarying float vCrS;\nvarying vec3 vCrW;')
        .replace('#include <project_vertex>', `#include <project_vertex>
vCrH = position.y;
vCrS = fract(instanceMatrix[3][0] * 0.0371 + instanceMatrix[3][2] * 0.0193);
vCrW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vCrH;\nvarying float vCrS;\nvarying vec3 vCrW;\nuniform float crT;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{
  // ljus inifrån isen: djupblått nertill, ljust turkost mot spetsen, och en långsam puls
  vec3 vd = normalize(cameraPosition - vCrW);
  float facing = abs(dot(normal, normalize((viewMatrix * vec4(vd, 0.0)).xyz)));
  vec3 deep = vec3(0.03, 0.18, 0.45), lite = vec3(0.35, 0.95, 1.0);
  vec3 inner = mix(deep, lite, smoothstep(0.1, 1.2, vCrH));
  float pulse = 0.7 + 0.3 * sin(crT * 0.9 + vCrS * 30.0 + vCrH * 2.0);
  if (vCrS > 0.86) inner = mix(inner, vec3(1.0, 0.35, 0.9), 0.55); // några rosa
  totalEmissiveRadiance += inner * (0.15 + 0.6 * (1.0 - facing) + 0.25 * facing) * pulse * 0.42;
}`);
    };
    mat.customProgramCacheKey = () => 'crcrystal';
    const r = rng(5151);
    const near = (x: number, y: number, z: number, rad: number, h: number): boolean => {
      for (const t of tracks) {
        for (let i = 0; i < t.n; i++) {
          const dx = t.pos[i * 3] - x, dz = t.pos[i * 3 + 2] - z;
          const dy = t.pos[i * 3 + 1] - y;
          if (dx * dx + dz * dz < (rad + t.half[i] + 6) ** 2 && dy > -12 && dy < h + 14) return true;
        }
      }
      return false;
    };
    const list: THREE.Matrix4[] = [];
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const t0 = tracks[0];
    let guard = 0;
    while (list.length < count && guard++ < count * 12) {
      const i = Math.floor(r() * t0.n);
      const px = t0.pos[i * 3], py = t0.pos[i * 3 + 1], pz = t0.pos[i * 3 + 2];
      const rx = t0.right[i * 3], rz = t0.right[i * 3 + 2];
      const low = py < -50; // glaciärdal: höga väggar
      const side = r() < 0.5 ? -1 : 1;
      const off = t0.half[i] + (low ? 14 + r() * 70 : 10 + r() * 120);
      const cx = px + rx * side * off, cz = pz + rz * side * off;
      // klunga på 3–7 kristaller ur isen (eller nära vägens höjd på bergsidor)
      const baseY = low ? iceY : Math.max(iceY, py - 30 - r() * 60);
      const big = low ? 1.6 + r() * 2.2 : 0.6 + r() * 1.2;
      const n = 3 + Math.floor(r() * 5);
      for (let k = 0; k < n && list.length < count; k++) {
        const x = cx + (r() - 0.5) * 14 * big, z = cz + (r() - 0.5) * 14 * big;
        const rad = (2 + r() * 4) * big;
        const h = (py - baseY) + (low ? 20 + r() * 60 : 6 + r() * 30) * big * 0.7;
        // kristallerna lutar upp till ~8°: räkna med att toppen kan hänga ut över vägen
        if (h < 4 || near(x, baseY - 4, z, rad + h * 0.16, h * 1.45)) continue; // spetsen gör kristallen 1,45·h hög
        e.set((r() - 0.5) * 0.28, r() * Math.PI, (r() - 0.5) * 0.28);
        q.setFromEuler(e);
        list.push(new THREE.Matrix4().compose(new THREE.Vector3(x, baseY - 4, z), q, new THREE.Vector3(rad, h, rad)));
      }
    }
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((m4, i) => im.setMatrixAt(i, m4));
    im.frustumCulled = false;
    this.group.add(im);
    this.keep(mat, geo);
    // Blender-kristallerna (ojämna prismor, snedslipade spetsar, småkristaller vid foten) ersätter prismorna när de laddats
    void loadPreviewCrystals().then((kit) => {
      const vars = ['cr_a', 'cr_b', 'cr_c'].map((k) => kit?.get(k)?.[0]?.geometry).filter((g): g is THREE.BufferGeometry => !!g);
      if (!vars.length || this.disposed) return;
      vars.forEach((g, v) => {
        const mine = list.filter((_, i) => i % vars.length === v);
        const vim = new THREE.InstancedMesh(g, mat, mine.length);
        mine.forEach((m4, i) => vim.setMatrixAt(i, m4));
        vim.frustumCulled = false;
        this.group.add(vim);
      });
      this.group.remove(im);
    });
  }

  /** Stilla snöfall runt kameran. */
  private buildSnow(n: number): THREE.ShaderMaterial {
    const g = new THREE.BufferGeometry();
    const P = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) P[i] = Math.random() * 120;
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    const mat = new THREE.ShaderMaterial({
      uniforms: { t: emberTime, cam: { value: new THREE.Vector3() }, px: { value: 1 }, k: { value: 1 } },
      vertexShader: /* glsl */ `
        uniform float t; uniform vec3 cam; uniform float px;
        varying float vA;
        void main() {
          vec3 p = position + vec3(sin(t * 0.5 + position.y * 0.3) * 3.0, -t * 4.0, cos(t * 0.4 + position.x * 0.3) * 3.0);
          p = mod(p - cam + 60.0, 120.0) - 60.0 + cam;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          float d = -mv.z;
          vA = (1.0 - smoothstep(25.0, 60.0, d)) * smoothstep(1.0, 3.0, d);
          gl_PointSize = clamp(px * 14.0 / max(d, 0.5), 1.0, 7.0 * px);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float k; varying float vA;
        void main() {
          float a = smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5)) * vA * k;
          gl_FragColor = vec4(vec3(0.85, 0.93, 1.0) * a * 0.7, 1.0);
        }`,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const pts = new THREE.Points(g, mat);
    pts.frustumCulled = false;
    this.group.add(pts);
    this.keep(mat, g);
    return mat;
  }

  update(camPos: THREE.Vector3, pixelRatio: number, snowing: number): void {
    this.sky.position.set(camPos.x, 0, camPos.z);
    this.ice.position.set(Math.round(camPos.x / 100) * 100, this.ice.position.y, Math.round(camPos.z / 100) * 100);
    this.snowMat.uniforms.cam.value.copy(camPos);
    this.snowMat.uniforms.px.value = pixelRatio;
    // vädrets eget snöfall tar över när det snöar ordentligt
    this.snowMat.uniforms.k.value = 1 - 0.7 * snowing;
  }

  private disposed = false;
  dispose(): void {
    this.disposed = true;
    for (const m of this.mats) m.dispose();
    for (const g of this.geos) g.dispose();
  }
}
