import * as THREE from 'three';
import type { Track } from './track';
import { emberTime, photoTex } from './preview';

/**
 * Ember Canyon: basaltväg med glödande värmesprickor, svävande glöd i luften,
 * skiktade klippor och en vulkan med rökplym vid horisonten.
 */

/** Värmesprickor i vägen (previewRoad måste ha körts först – återanvänder rx/ry/roadGlow därifrån). */
export function addEmberRoad(m: THREE.MeshStandardMaterial): void {
  if (m.userData.emRoad || !m.userData.pvRoad) return;
  m.userData.emRoad = true;
  const prev = m.onBeforeCompile;
  const prevKey = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (sh, r) => {
    prev.call(m, sh, r);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
vec2 emH2(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
// Voronoi: x = avstånd till kant mellan celler
float emCrack(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float d1 = 8.0, d2 = 8.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 o = emH2(i + g);
    float d = length(g + o - f);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
  }
  return d2 - d1;
}
float emN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(emH2(i).x, emH2(i + vec2(1, 0)).x, f.x), mix(emH2(i + vec2(0, 1)).x, emH2(i + vec2(1, 1)).x, f.x), f.y); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{
  vec2 cp = vec2(rx, ry) * vec2(0.42, 0.3);
  float e = emCrack(cp);
  float e2 = emCrack(cp * 2.3 + 11.0);
  // sprickorna finns i fläckar och tätast mot kanterna, inte i körspåren
  float zone = smoothstep(0.55, 0.8, emN(vec2(rx * 0.12, ry * 0.035))) + smoothstep(7.5, 11.5, abs(rx)) * 0.7;
  zone = clamp(zone, 0.0, 1.0) * smoothstep(0.35, 0.6, emN(cp * 1.7 + 5.0));
  float aaE = fwidth(e) * 1.3 + 1e-4;
  float crack = (1.0 - smoothstep(0.022 - aaE, 0.022 + aaE, e)) * zone;
  float fine = (1.0 - smoothstep(0.02 - aaE, 0.02 + aaE, e2)) * zone * 0.5;
  float aaC = 1.0 - smoothstep(0.1, 0.5, fwidth(ry));
  // glöden andas långsamt och vandrar längs vägen
  float heat = 0.6 + 0.4 * sin(pvT * 1.3 + ry * 0.05 + rx * 0.2);
  vec3 lava = mix(vec3(1.0, 0.18, 0.02), vec3(1.0, 0.55, 0.12), heat);
  roadGlow += lava * (crack * 1.6 + fine * 0.6) * heat * aaC;
  // basalt: mörkare och lite rödbrun, med en svag halo av värme runt sprickorna
  diffuseColor.rgb *= vec3(0.78, 0.7, 0.68);
  diffuseColor.rgb += vec3(0.08, 0.015, 0.0) * smoothstep(0.25, 0.0, e) * zone;
}`);
  };
  m.customProgramCacheKey = () => prevKey() + '_emroad';
  m.needsUpdate = true;
}

/** Klipporna: tydliga lagerskikt, kornig yta och mörkare sot nertill (bygger på glödklippornas egen shader). */
export function addEmberRock(m: THREE.MeshStandardMaterial): void {
  if (m.userData.emRock) return;
  m.userData.emRock = true;
  const prev = m.onBeforeCompile;
  const prevKey = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (sh, r) => {
    prev.call(m, sh, r);
    // fotograferad mörk sten (Poly Haven "dark_rock", CC0), triplanar eftersom klipporna saknar UV
    sh.uniforms.erCol = { value: photoTex('drock_col.webp', true) };
    sh.uniforms.erNr = { value: photoTex('drock_nr.webp', false) };
    sh.vertexShader = sh.vertexShader
      .replace('varying vec3 vEmPos;', 'varying vec3 vEmPos;\nvarying vec3 vEmN;')
      .replace('vEmPos = (modelMatrix * emW).xyz;', `vEmPos = (modelMatrix * emW).xyz;
          {
            vec3 eN = objectNormal;
            #ifdef USE_INSTANCING
              eN = mat3(instanceMatrix) * eN;
            #endif
            vEmN = normalize(mat3(modelMatrix) * eN);
          }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('varying vec3 vEmPos;', `varying vec3 vEmPos;
varying vec3 vEmN;
uniform sampler2D erCol, erNr;
vec3 erW(vec3 n) { vec3 w = pow(abs(n), vec3(4.0)); return w / (w.x + w.y + w.z); }
vec4 erTp(sampler2D t, vec3 p, vec3 w, float k) {
  return texture2D(t, p.zy * k) * w.x + texture2D(t, p.xz * k) * w.y + texture2D(t, p.xy * k) * w.z;
}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  vec3 w = erW(normalize(vEmN));
  vec2 nX = texture2D(erNr, vEmPos.zy / 10.0).xy * 2.0 - 1.0;
  vec2 nY = texture2D(erNr, vEmPos.xz / 10.0).xy * 2.0 - 1.0;
  vec2 nZ = texture2D(erNr, vEmPos.xy / 10.0).xy * 2.0 - 1.0;
  vec3 dW = vec3(0.0, nX.y, nX.x) * w.x + vec3(nY.x, 0.0, nY.y) * w.y + vec3(nZ.x, nZ.y, 0.0) * w.z;
  normal = normalize(normal + mat3(viewMatrix) * dW * 1.4);
}`)
      .replace('uniform float pvT;', `uniform float pvT;
float erH(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float erN(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(erH(i), erH(i + vec3(1,0,0)), f.x), mix(erH(i + vec3(0,1,0)), erH(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(erH(i + vec3(0,0,1)), erH(i + vec3(1,0,1)), f.x), mix(erH(i + vec3(0,1,1)), erH(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
{
  vec3 p = vEmPos;
  float warp = erN(p * 0.02) * 9.0 + erN(p * 0.07) * 2.5;
  float strata = sin((p.y + warp) * 0.55);
  float band = smoothstep(-0.2, 0.9, strata);
  float grain = erN(p * 0.9) * 0.6 + erN(p * 3.1) * 0.4;
  diffuseColor.rgb *= mix(0.72, 1.12, band) * (0.82 + 0.3 * grain);
  // varmare, rostiga skikt emellanåt
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.25, 0.82, 0.62), smoothstep(0.92, 1.0, strata) * 0.6);
  roughnessFactor = clamp(roughnessFactor * (0.85 + 0.3 * grain), 0.3, 1.0);
  // fotots struktur: nära 10 m per bildruta, långt 36 m; delat med bildens medelfärg så att bergets ton blir kvar
  vec3 w = erW(normalize(vEmN));
  vec3 pc = erTp(erCol, p, w, 1.0 / 10.0).rgb * 0.6 + erTp(erCol, p, w, 1.0 / 36.0).rgb * 0.4;
  // kontrasten förstärkt: annars drunknar stenens struktur i skymningsljuset
  diffuseColor.rgb *= min(pow(pc / vec3(0.0137, 0.0104, 0.0078), vec3(1.7)), vec3(4.0));
  roughnessFactor = mix(roughnessFactor, erTp(erNr, p, w, 1.0 / 10.0).b, 0.5);
}`);
  };
  m.customProgramCacheKey = () => prevKey() + '_emrock';
  m.needsUpdate = true;
}

export class EmberCanyon {
  readonly group = new THREE.Group();
  private sky = new THREE.Group();
  private sparkMat: THREE.ShaderMaterial;
  private plumes: THREE.Mesh[] = [];
  private mats: THREE.Material[] = [];
  private geos: THREE.BufferGeometry[] = [];

  constructor(
    readonly track: Track,
    quality: 'high' | 'low',
    haze: THREE.Color,
  ) {
    const hi = quality === 'high';
    this.buildVolcano(haze);
    this.group.add(this.sky);
    this.sparkMat = this.buildSparks(hi ? 900 : 450);
  }

  private keep<T extends THREE.Material>(m: T, g?: THREE.BufferGeometry): T {
    this.mats.push(m);
    if (g) this.geos.push(g);
    return m;
  }

  /** Vulkan långt bort: mörk kon i diset, glödande krater och lavaflöden, rökplym som lyses upp underifrån. */
  private buildVolcano(haze: THREE.Color): void {
    const pts: THREE.Vector2[] = [];
    const H = 880, R = 1500, C = 150;
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      // konkav profil: bred fot, brant topp, kraterkant
      const r = C + (R - C) * Math.pow(1 - t, 2.2);
      pts.push(new THREE.Vector2(r, H * t));
    }
    pts.push(new THREE.Vector2(C * 0.7, H - 25));
    const geo = new THREE.LatheGeometry(pts, 96);
    const mat = this.keep(new THREE.ShaderMaterial({
      uniforms: { t: emberTime, haze: { value: haze.clone() }, H: { value: H } },
      vertexShader: /* glsl */ `
        varying vec3 vP; varying vec3 vW;
        void main() {
          vP = position;
          vec4 w = modelMatrix * vec4(position, 1.0);
          vW = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        uniform float t, H; uniform vec3 haze;
        varying vec3 vP; varying vec3 vW;
        float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        void main() {
          float a = atan(vP.z, vP.x);
          float y = vP.y / H;
          // åsar som löper nedför sidorna
          float ridge = n(vec2(a * 14.0, y * 3.0)) * 0.6 + n(vec2(a * 40.0, y * 8.0)) * 0.4;
          vec3 rock = vec3(0.07, 0.035, 0.04) * (0.6 + 0.8 * ridge);
          // lavaflöden: smala, slingrande rännor från kratern
          float wig = a * 9.0 + sin(y * 9.0 + a * 3.0) * 0.35 + n(vec2(a * 5.0, y * 4.0)) * 0.6;
          float river = pow(max(0.0, sin(wig * 3.14159)), 60.0) * step(0.5, h(vec2(floor(wig), 3.0)));
          float reach = smoothstep(0.15 + 0.55 * h(vec2(floor(wig), 7.0)), 1.0, y);
          float flow = 0.7 + 0.3 * sin(t * 1.5 - y * 30.0 + floor(wig));
          vec3 lava = vec3(1.0, 0.28, 0.04) * river * reach * flow * 2.2;
          // kraterglöd längst upp
          lava += vec3(1.0, 0.4, 0.08) * smoothstep(0.9, 1.0, y) * (0.8 + 0.2 * sin(t * 2.3)) * 1.8;
          // dis: foten försvinner i horisontens färg
          float fogK = 0.45 * (1.0 - smoothstep(0.0, 0.5, y)) + 0.12;
          vec3 c = mix(rock, haze, fogK) + lava * (1.0 - fogK * 0.6);
          gl_FragColor = vec4(c, 1.0);
        }`,
      fog: false,
    }), geo);
    const v = new THREE.Mesh(geo, mat);
    v.frustumCulled = false;
    // åt nordost, bort från den låga solen
    v.position.set(1500, -60, -2350);
    this.sky.add(v);
    // rökplym: några lager som vrids mot kameran
    const pg = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    this.geos.push(pg);
    const pm = this.keep(new THREE.ShaderMaterial({
      uniforms: { t: emberTime, haze: { value: haze.clone() } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float t; uniform vec3 haze;
        varying vec2 vUv;
        float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        void main() {
          vec2 p = vUv;
          // plymen vidgas uppåt och böjer av för vinden
          float cx = 0.5 + p.y * p.y * 0.25;
          float w = 0.05 + p.y * 0.38;
          vec2 q = vec2((p.x - cx) / w, p.y);
          float billow = n(vec2(q.x * 1.5, p.y * 4.0 - t * 0.12)) * 0.6 + n(vec2(q.x * 3.5, p.y * 9.0 - t * 0.2)) * 0.4;
          float body = smoothstep(1.0, 0.2, abs(q.x) + (billow - 0.5) * 0.9) * smoothstep(0.0, 0.05, p.y) * smoothstep(1.0, 0.55, p.y);
          vec3 smoke = mix(vec3(0.06, 0.03, 0.04), haze * 0.6, p.y * 0.7);
          smoke += vec3(1.0, 0.3, 0.06) * smoothstep(0.3, 0.0, p.y) * 0.9 * (0.8 + 0.2 * sin(t * 2.1));
          gl_FragColor = vec4(smoke, body * 0.85);
        }`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    }));
    for (let k = 0; k < 2; k++) {
      const pl = new THREE.Mesh(pg, pm);
      pl.scale.set(1500 - k * 350, 1900 - k * 450, 1);
      pl.position.set(1500 + k * 30, -60 + 850, -2350 + k * 20);
      pl.frustumCulled = false;
      pl.renderOrder = 1;
      this.sky.add(pl);
      this.plumes.push(pl);
    }
  }

  /** Glöd i luften: små gnistor som stiger, virvlar och flimrar runt kameran. */
  private buildSparks(n: number): THREE.ShaderMaterial {
    const g = new THREE.BufferGeometry();
    const P = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) P[i] = Math.random() * 140;
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    const mat = this.keep(new THREE.ShaderMaterial({
      uniforms: { t: emberTime, cam: { value: new THREE.Vector3() }, px: { value: 1 } },
      vertexShader: /* glsl */ `
        uniform float t; uniform vec3 cam; uniform float px;
        varying float vA; varying float vHot;
        void main() {
          float s = fract(sin(dot(position.xz, vec2(12.9898, 78.233))) * 43758.5453);
          vec3 p = position + vec3(sin(t * 0.7 + position.y * 0.2 + s * 6.0) * 4.0, t * (2.0 + s * 3.0), cos(t * 0.6 + position.x * 0.2) * 4.0);
          p = mod(p - cam + 70.0, 140.0) - 70.0 + cam;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          float d = -mv.z;
          float flick = 0.55 + 0.45 * sin(t * (5.0 + s * 9.0) + s * 40.0);
          vHot = s;
          vA = (1.0 - smoothstep(35.0, 70.0, d)) * smoothstep(1.5, 4.0, d) * flick;
          gl_PointSize = clamp(px * (10.0 + s * 10.0) / max(d, 0.5), 1.0, 6.0 * px);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying float vA; varying float vHot;
        void main() {
          float r = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.0, r) * vA;
          vec3 c = mix(vec3(1.0, 0.3, 0.04), vec3(1.0, 0.75, 0.3), vHot);
          gl_FragColor = vec4(c * a * 1.6, 1.0);
        }`,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }), g);
    const pts = new THREE.Points(g, mat);
    pts.frustumCulled = false;
    this.group.add(pts);
    return mat;
  }

  update(camPos: THREE.Vector3, pixelRatio: number): void {
    this.sky.position.set(camPos.x, 0, camPos.z);
    this.sparkMat.uniforms.cam.value.copy(camPos);
    this.sparkMat.uniforms.px.value = pixelRatio;
    // plymen vrids runt sin egen axel mot kameran
    for (const p of this.plumes) p.rotation.y = Math.atan2(-p.position.x, -p.position.z);
  }

  dispose(): void {
    for (const m of this.mats) m.dispose();
    for (const g of this.geos) g.dispose();
  }
}
