import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Track } from './track';
import { emberTime, photoSurface, METAL_PLATE } from './preview';

/**
 * Titan Works: robotfabriken. Paneldetaljer på robotarna, golv av järnplåt med kanaler av smält
 * metall, gnistregn, tornkranar med hängande last och smältugnar som häller glödande metall.
 */

const rng = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

/** Paneler, nitar, varningsränder och smuts på robotarnas pansar (världskoordinater, så skalan blir rätt). */
export function addMechDetail(m: THREE.MeshStandardMaterial, kind: string): void {
  if (m.userData.mcDetail) return;
  m.userData.mcDetail = true;
  const prev = m.onBeforeCompile;
  const prevKey = m.customProgramCacheKey.bind(m);
  const armor = kind.startsWith('armor');
  m.onBeforeCompile = (sh, r) => {
    prev.call(m, sh, r);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMcW;\nvarying vec3 vMcN;')
      .replace('#include <project_vertex>', `#include <project_vertex>
{
  vec4 w = vec4(transformed, 1.0);
  mat3 nm = mat3(modelMatrix);
  #ifdef USE_INSTANCING
    w = instanceMatrix * w;
    nm = nm * mat3(instanceMatrix);
  #endif
  vMcW = (modelMatrix * w).xyz;
  vMcN = normalize(nm * objectNormal);
}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vMcW;
varying vec3 vMcN;
float mcH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float mcN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mcH(i), mcH(i + vec2(1, 0)), f.x), mix(mcH(i + vec2(0, 1)), mcH(i + vec2(1, 1)), f.x), f.y); }
float mcL(float d, float w) { float aa = fwidth(d) * 1.2 + 1e-4; return 1.0 - smoothstep(w - aa, w + aa, d); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
float mcEdge = 0.0;
{
  // triplanar: välj de två axlar som ligger i ytan
  vec3 an = abs(normalize(vMcN));
  vec2 uv = an.x > an.y && an.x > an.z ? vMcW.zy : (an.y > an.z ? vMcW.xz : vMcW.xy);
  float far = 1.0 - smoothstep(0.3, 1.2, max(fwidth(uv.x), fwidth(uv.y)) / 3.0);
  // stora plåtar (6 m) delade i mindre (2 m) i vissa rutor
  vec2 big = uv / 6.0;
  vec2 cell = floor(big);
  float split = step(0.8, mcH(cell));
  vec2 g = split > 0.5 ? uv / 3.0 : big;
  vec2 fg = abs(fract(g) - 0.5);
  float seam = max(mcL(0.5 - fg.x, 0.012), mcL(0.5 - fg.y, 0.012));
  // nitar längs plåtkanterna
  vec2 rv = fract(uv / 0.75) - 0.5;
  float rivet = mcL(length(rv), 0.09) * step(0.4, max(fg.x, fg.y)) * step(max(fg.x, fg.y), 0.47);
  // varningsränder på några plåtar
  float hz = ${armor ? '1.0' : '0.0'} * step(0.965, mcH(cell + 17.0));
  float stripe = step(0.5, fract((uv.x + uv.y) / 1.4)) * hz;
  // smuts: mörkare nertill och i skarvar, lite rost/oljefläckar
  float dirt = mcN(uv * 0.35) * 0.6 + mcN(uv * 1.7) * 0.4;
  float grime = smoothstep(0.45, 0.9, dirt) * 0.35;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06, 0.05, 0.045), stripe * 0.85);
  diffuseColor.rgb *= 1.0 - (seam * 0.4 + grime * 0.8) * far;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.6 + vec3(0.05), rivet * far * 0.6);
  mcEdge = seam * far;
}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = clamp(roughnessFactor + mcEdge * 0.25, 0.0, 1.0);`);
  };
  m.customProgramCacheKey = () => prevKey() + '_mcdet';
  m.needsUpdate = true;
}

/** Sätt uv så att ett mönster upprepas per meter oavsett lådans storlek (för fackverk). */
function boxUv(w: number, h: number, d: number, per: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  const n = g.getAttribute('normal') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i));
    const [su, sv] = nx > 0.5 ? [d, h] : ny > 0.5 ? [w, d] : [w, h];
    uv.setXY(i, (uv.getX(i) * su) / per, (uv.getY(i) * sv) / per);
  }
  return g.toNonIndexed();
}

export class Mecha {
  readonly group = new THREE.Group();
  private mats: THREE.Material[] = [];
  private geos: THREE.BufferGeometry[] = [];
  private floor: THREE.Mesh;
  private lights: THREE.MeshBasicMaterial;
  private t = 0;

  constructor(
    readonly track: Track,
    floorY: number,
    robots: { x: number; z: number }[],
    quality: 'high' | 'low',
    env: THREE.Texture | null,
  ) {
    const hi = quality === 'high';
    this.floor = this.buildFloor(floorY, env);
    this.group.add(this.floor);
    const r = rng(2024);
    const cranes = this.siteSpots(r, hi ? 11 : 7, 140, 320, robots);
    this.cranePos = cranes;
    this.lights = this.buildCranes(cranes, floorY, r, env);
    const furn = this.siteSpots(r, hi ? 6 : 4, 90, 220, robots);
    this.buildFurnaces(furn, floorY, env);
    this.buildSparks(cranes, furn, robots, floorY, hi ? 60 : 30);
  }

  private keep(m: THREE.Material, g?: THREE.BufferGeometry): void {
    this.mats.push(m);
    if (g) this.geos.push(g);
  }

  /** Platser en bit från banan (och från robotarna), med vägens höjd där. */
  private siteSpots(r: () => number, n: number, dMin: number, dMax: number, avoid: { x: number; z: number }[]): { x: number; z: number; y: number }[] {
    const t = this.track;
    const out: { x: number; z: number; y: number }[] = [];
    let guard = 0;
    while (out.length < n && guard++ < n * 60) {
      const i = Math.floor(r() * t.n);
      const side = r() < 0.5 ? -1 : 1;
      const d = dMin + r() * (dMax - dMin);
      const x = t.pos[i * 3] + t.right[i * 3] * side * d, z = t.pos[i * 3 + 2] + t.right[i * 3 + 2] * side * d;
      let ok = true;
      for (let k = 0; k < t.n && ok; k += 3) {
        const dx = t.pos[k * 3] - x, dz = t.pos[k * 3 + 2] - z;
        if (dx * dx + dz * dz < (dMin * 0.8) ** 2) ok = false;
      }
      for (const a of [...avoid, ...out]) if (Math.hypot(a.x - x, a.z - z) < 260) ok = false;
      if (ok) out.push({ x, z, y: t.pos[i * 3 + 1] });
    }
    return out;
  }

  /** Golv av järnplåt med kanaler av smält metall som rinner långsamt. */
  private buildFloor(y: number, env: THREE.Texture | null): THREE.Mesh {
    const g = new THREE.PlaneGeometry(9000, 9000, 1, 1).rotateX(-Math.PI / 2);
    const m = new THREE.MeshStandardMaterial({ color: 0x24201e, roughness: 0.55, metalness: 0.7, envMap: env, envMapIntensity: 0.6 });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.mcT = emberTime;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vFlW;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvFlW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec3 vFlW;
uniform float mcT;
float fH(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float fN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(fH(i), fH(i + vec2(1, 0)), f.x), mix(fH(i + vec2(0, 1)), fH(i + vec2(1, 1)), f.x), f.y); }
float fL(float d, float w) { float aa = fwidth(d) * 1.2 + 1e-4; return 1.0 - smoothstep(w - aa, w + aa, d); }`)
        .replace('#include <map_fragment>', `#include <map_fragment>
float flDist = length(vFlW - cameraPosition);
float flFar = smoothstep(200.0, 1200.0, flDist);
vec2 fp = vFlW.xz;
// plåtar 12 m med skarvar och slitage
vec2 pc = floor(fp / 12.0);
vec2 pf = abs(fract(fp / 12.0) - 0.5);
float pseam = max(fL(0.5 - pf.x, 0.006), fL(0.5 - pf.y, 0.006)) * (1.0 - flFar);
diffuseColor.rgb *= (0.8 + 0.35 * fH(pc)) * (1.0 - pseam * 0.6) * (0.85 + 0.3 * fN(fp * 0.08));
// kanaler: slingrande band i ett grovt rutnät
float cx = abs(fract((fp.x + sin(fp.y * 0.004) * 60.0) / 260.0) - 0.5) * 260.0;
float cz = abs(fract((fp.y + sin(fp.x * 0.005) * 50.0) / 340.0) - 0.5) * 340.0;
float ch = min(cx, cz);
float molten = 1.0 - smoothstep(3.0, 5.0, ch);
float rim = (1.0 - smoothstep(5.0, 9.0, ch)) - molten;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.03, 0.02), clamp(rim, 0.0, 1.0));`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{
  // flytande metall: ljusa ådror som rör sig, svalnad skorpa i fläckar
  vec2 fl = fp * 0.05 + vec2(mcT * 0.15, mcT * 0.1);
  float flow = fN(fl) * 0.6 + fN(fl * 2.7 - mcT * 0.2) * 0.4;
  float crust = smoothstep(0.55, 0.75, fN(fp * 0.09 + mcT * 0.03));
  vec3 hot = mix(vec3(1.0, 0.28, 0.03), vec3(1.0, 0.75, 0.25), smoothstep(0.4, 0.85, flow));
  totalEmissiveRadiance += hot * molten * (1.6 + 1.4 * flow) * (1.0 - crust * 0.75);
  // glöd som sprider sig ut på plåtarna bredvid
  totalEmissiveRadiance += vec3(0.9, 0.25, 0.04) * exp(-max(ch - 4.0, 0.0) / 9.0) * 0.22 * (1.0 - molten);
}`);
    };
    m.customProgramCacheKey = () => 'mcfloor';
    const mesh = new THREE.Mesh(g, m);
    mesh.position.y = y;
    mesh.frustumCulled = false;
    this.keep(m, g);
    return mesh;
  }

  /** Tornkranar i fackverk: mast, utliggare, motvikt, vajer med hängande last och blinkande ljus. */
  private buildCranes(spots: { x: number; z: number; y: number }[], floorY: number, r: () => number, env: THREE.Texture | null): THREE.MeshBasicMaterial {
    // fackverksmönster: kryss i rutor (alfa)
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g2 = c.getContext('2d')!;
    g2.clearRect(0, 0, 64, 64);
    g2.strokeStyle = '#fff';
    g2.lineWidth = 6;
    g2.strokeRect(3, 3, 58, 58);
    g2.lineWidth = 4;
    g2.beginPath();
    g2.moveTo(4, 4); g2.lineTo(60, 60);
    g2.moveTo(60, 4); g2.lineTo(4, 60);
    g2.stroke();
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    const truss = new THREE.MeshStandardMaterial({ color: 0xffa020, roughness: 0.5, metalness: 0.4, alphaMap: tex, alphaTest: 0.5, side: THREE.DoubleSide, envMap: env, envMapIntensity: 0.8 });
    const solid = new THREE.MeshStandardMaterial({ color: 0x3a3c40, roughness: 0.5, metalness: 0.6, envMap: env, envMapIntensity: 0.8 });
    const load = new THREE.MeshStandardMaterial({ color: 0xd8dde4, roughness: 0.4, metalness: 0.3, envMap: env, envMapIntensity: 1 });
    const lights = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.2, 0.15), toneMapped: false });
    photoSurface(solid, { ...METAL_PLATE, scale: 2.5, k: 1, con: 1.8, key: 'msolid' });
    photoSurface(load, { ...METAL_PLATE, scale: 3, k: 1, con: 1.8, key: 'mload' });
    const T: THREE.BufferGeometry[] = [], S: THREE.BufferGeometry[] = [], Ld: THREE.BufferGeometry[] = [], Lt: THREE.BufferGeometry[] = [];
    const put = (geo: THREE.BufferGeometry, x: number, y: number, z: number, yaw: number) => {
      geo.rotateY(yaw);
      geo.translate(x, y, z);
      return geo;
    };
    for (const sp of spots) {
      const top = sp.y + 90 + r() * 110;
      const H = top - floorY;
      const yaw = r() * Math.PI * 2;
      const W = 5;
      const jib = 90 + r() * 70;
      const cj = jib * 0.32;
      // mast
      T.push(put(boxUv(W, H, W, 3.2), sp.x, floorY + H / 2, sp.z, yaw));
      // utliggare och motviktsarm
      const jx = (jib - cj) / 2;
      const jg = boxUv(jib + cj, 4, 4, 3.2).translate(jx, 0, 0);
      T.push(put(jg, sp.x, top + 2, sp.z, yaw));
      // toppspira
      T.push(put(boxUv(3, 16, 3, 3.2).translate(0, 8, 0), sp.x, top + 4, sp.z, yaw));
      // förarhytt och motvikt
      S.push(put(new THREE.BoxGeometry(7, 6, 6).translate(3, -3, 0).toNonIndexed(), sp.x, top, sp.z, yaw));
      S.push(put(new THREE.BoxGeometry(12, 8, 7).translate(-cj + 6, -4, 0).toNonIndexed(), sp.x, top + 2, sp.z, yaw));
      // vagn, vajer och last (en containerliknande del eller en robotarm)
      const tro = jib * (0.45 + r() * 0.5);
      const drop = 30 + r() * Math.min(120, top - sp.y + 40);
      S.push(put(new THREE.BoxGeometry(5, 2, 5).translate(tro, -1, 0).toNonIndexed(), sp.x, top, sp.z, yaw));
      S.push(put(new THREE.BoxGeometry(0.3, drop, 0.3).translate(tro, -drop / 2, 0).toNonIndexed(), sp.x, top, sp.z, yaw));
      const lw = 8 + r() * 8, lh = 5 + r() * 6;
      Ld.push(put(new THREE.BoxGeometry(lw, lh, lw * 0.6).translate(tro, -drop - lh / 2, 0).toNonIndexed(), sp.x, top, sp.z, yaw));
      // varningsljus: toppen, utliggarens spets och motvikten
      for (const [lx, ly] of [[0, 20], [jib, 1], [-cj, 2]] as [number, number][]) {
        Lt.push(put(new THREE.SphereGeometry(0.9, 8, 6).translate(lx, ly, 0).toNonIndexed(), sp.x, top + 2, sp.z, yaw));
      }
    }
    const add = (list: THREE.BufferGeometry[], mat: THREE.Material) => {
      if (!list.length) return;
      for (const gg of list) {
        for (const k of Object.keys(gg.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') gg.deleteAttribute(k);
        if (!gg.getAttribute('uv')) gg.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(gg.getAttribute('position').count * 2), 2));
      }
      const geo = mergeGeometries(list)!;
      for (const gg of list) gg.dispose();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.keep(mat, geo);
    };
    add(T, truss);
    add(S, solid);
    add(Ld, load);
    add(Lt, lights);
    this.keep(truss);
    tex.dispose();
    return lights;
  }

  /** Smältugnar: grova cylindrar med glödande mynning och en stråle smält metall ner i en kanal. */
  private buildFurnaces(spots: { x: number; z: number; y: number }[], floorY: number, env: THREE.Texture | null): void {
    const body = new THREE.MeshStandardMaterial({ color: 0x2a2624, roughness: 0.6, metalness: 0.6, envMap: env, envMapIntensity: 0.6 });
    body.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vFuW;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvFuW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vFuW;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
// värmen lyser upp ugnens överdel och ringarna
float band = step(0.82, fract(vFuW.y / 9.0));
totalEmissiveRadiance += vec3(1.0, 0.35, 0.06) * band * 0.5;`);
    };
    body.customProgramCacheKey = () => 'mcfurnace';
    const pourMat = new THREE.ShaderMaterial({
      uniforms: { t: emberTime },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float t; varying vec2 vUv;
        void main() {
          float flow = 0.6 + 0.4 * sin(vUv.y * 40.0 + t * 14.0 + sin(vUv.x * 6.28) * 2.0);
          vec3 c = mix(vec3(1.0, 0.3, 0.04), vec3(1.0, 0.85, 0.4), flow);
          gl_FragColor = vec4(c * 2.2, 1.0);
        }`,
      toneMapped: false,
    });
    const glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.9, 0.2), toneMapped: false });
    const B: THREE.BufferGeometry[] = [], P: THREE.BufferGeometry[] = [], G: THREE.BufferGeometry[] = [];
    for (const sp of spots) {
      const H = sp.y - floorY + 40 + Math.random() * 60;
      const R = 18 + Math.random() * 10;
      B.push(new THREE.CylinderGeometry(R * 0.8, R, H, 16, 1).translate(sp.x, floorY + H / 2, sp.z));
      // skorsten
      B.push(new THREE.CylinderGeometry(4, 5, 60, 10, 1).translate(sp.x + R * 0.4, floorY + H + 30, sp.z));
      // glödande mynning högst upp
      G.push(new THREE.CylinderGeometry(R * 0.62, R * 0.62, 1.2, 16, 1).translate(sp.x, floorY + H + 0.4, sp.z));
      // pip och stråle ner på golvet
      const a = Math.random() * Math.PI * 2;
      const px = sp.x + Math.cos(a) * (R + 6), pz = sp.z + Math.sin(a) * (R + 6);
      const py = floorY + H * 0.6;
      const spout = new THREE.BoxGeometry(R + 8, 3, 4).translate((R + 8) / 2, 0, 0).rotateY(-a).translate(sp.x, py, sp.z);
      B.push(spout);
      P.push(new THREE.CylinderGeometry(1.4, 2.2, py - floorY, 10, 1, true).translate(px, floorY + (py - floorY) / 2, pz));
      G.push(new THREE.CylinderGeometry(9, 9, 0.6, 16, 1).translate(px, floorY + 0.3, pz));
    }
    const add = (list: THREE.BufferGeometry[], mat: THREE.Material) => {
      if (!list.length) return;
      const geo = mergeGeometries(list.map((x) => x.toNonIndexed()))!;
      for (const gg of list) gg.dispose();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.keep(mat, geo);
    };
    add(B, body);
    add(P, pourMat);
    add(G, glowMat);
  }

  /** Gnistregn från kranarnas laster, ugnarnas pipar och robotarnas axlar (GPU-partiklar i båge). */
  private buildSparks(cranes: { x: number; z: number; y: number }[], furn: { x: number; z: number; y: number }[], robots: { x: number; z: number }[], floorY: number, per: number): void {
    const emit: { p: THREE.Vector3; drop: number }[] = [];
    for (const c of cranes) emit.push({ p: new THREE.Vector3(c.x, c.y + 40, c.z), drop: c.y + 40 - floorY });
    for (const f of furn) emit.push({ p: new THREE.Vector3(f.x, f.y + 10, f.z), drop: f.y + 10 - floorY });
    // svetsstationer nära vägen: på pelare ett stycke vid sidan
    const t = this.track;
    const r = rng(99);
    for (let k = 0; k < 14; k++) {
      const i = Math.floor(r() * t.n);
      const side = r() < 0.5 ? -1 : 1;
      const d = t.half[i] + 22 + r() * 40;
      emit.push({ p: new THREE.Vector3(t.pos[i * 3] + t.right[i * 3] * side * d, t.pos[i * 3 + 1] + 14 + r() * 20, t.pos[i * 3 + 2] + t.right[i * 3 + 2] * side * d), drop: 80 });
    }
    for (const rb of robots) emit.push({ p: new THREE.Vector3(rb.x + 20, t.pos[1] + 120, rb.z), drop: 200 });
    const n = emit.length * per;
    const pos = new Float32Array(n * 3), vel = new Float32Array(n * 3), prm = new Float32Array(n * 2);
    let o = 0;
    for (const e of emit) {
      for (let k = 0; k < per; k++, o++) {
        pos.set([e.p.x, e.p.y, e.p.z], o * 3);
        const a = r() * Math.PI * 2, sp = 6 + r() * 16;
        vel.set([Math.cos(a) * sp, 4 + r() * 10, Math.sin(a) * sp], o * 3);
        prm.set([r(), 1.2 + r() * 1.8], o * 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('vel', new THREE.BufferAttribute(vel, 3));
    g.setAttribute('prm', new THREE.BufferAttribute(prm, 2));
    const mat = new THREE.ShaderMaterial({
      uniforms: { t: emberTime, px: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute vec3 vel; attribute vec2 prm;
        uniform float t; uniform float px;
        varying float vLife;
        void main() {
          // skurar: varje utsläppspunkt sprutar i stötar
          float cyc = fract(t / prm.y + prm.x);
          float age = cyc * prm.y;
          vec3 p = position + vel * age + vec3(0.0, -24.0, 0.0) * age * age;
          vLife = 1.0 - cyc;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          float d = -mv.z;
          gl_PointSize = clamp(px * 70.0 / max(d, 1.0), 1.0, 5.0 * px) * (0.5 + vLife);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying float vLife;
        void main() {
          float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
          vec3 c = mix(vec3(1.0, 0.25, 0.03), vec3(1.0, 0.9, 0.6), vLife * vLife);
          gl_FragColor = vec4(c * a * (0.4 + 2.2 * vLife), 1.0);
        }`,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const pts = new THREE.Points(g, mat);
    pts.frustumCulled = false;
    this.group.add(pts);
    this.keep(mat, g);
    this.sparkMat = mat;
  }
  private sparkMat: THREE.ShaderMaterial | null = null;
  cranePos: { x: number; z: number; y: number }[] = [];

  update(dt: number, camPos: THREE.Vector3, pixelRatio: number): void {
    this.t += dt;
    this.floor.position.set(Math.round(camPos.x / 120) * 120, this.floor.position.y, Math.round(camPos.z / 120) * 120);
    // blinkande varningsljus
    const on = Math.sin(this.t * 3.2) > 0.2 ? 3 : 0.25;
    this.lights.color.setRGB(on, on * 0.07, on * 0.05);
    if (this.sparkMat) this.sparkMat.uniforms.px.value = pixelRatio;
  }

  dispose(): void {
    for (const m of this.mats) m.dispose();
    for (const g of this.geos) g.dispose();
  }
}
