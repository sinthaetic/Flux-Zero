import * as THREE from 'three';
import type { Track } from './track';
import { emberTime } from './preview';

/**
 * The Deep: den översvämmade neonstaden. Ovanför ytan en blank, vågig vattenyta; under ytan
 * ljusstrålar genom vattnet, kaustikljus på väg och hus, glastunnel runt vägen, kelpskog,
 * glödande maneter, havsbotten och kupolhabitat. Allt instansierat och billigt.
 */

/** Delad tid + vattenytans höjd för kaustikskuggningen. */
export const deepU = {
  t: emberTime,
  waterY: { value: -1e6 },
  cauK: { value: 0 },
};

/** Kaustikmönster (ljusnät från vågor ovanför). Klassisk iterativ variant, tilar var ~22:e meter. */
const CAUSTIC_GLSL = /* glsl */ `
uniform float dpT;
uniform float dpWaterY;
uniform float dpCauK;
float dpCaustic(vec2 w, float t) {
  vec2 p = mod(w * 0.045 * 6.28318, 6.28318) - 250.0;
  vec2 i = p;
  float c = 1.0;
  for (int n = 0; n < 4; n++) {
    float tt = t * 0.45 * (1.0 - (3.5 / float(n + 1)));
    i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / 0.005), p.y / (cos(i.y + tt) / 0.005)));
  }
  c /= 4.0;
  c = 1.17 - pow(c, 1.4);
  return clamp(pow(abs(c), 8.0), 0.0, 2.0);
}
`;

/**
 * Lägg kaustikljus på ett standardmaterial: bara under vattenytan, starkast nära ytan och på
 * uppåtvända ytor. Kedjar på materialets egna onBeforeCompile.
 */
export function addCaustics(m: THREE.MeshStandardMaterial, strength = 1): void {
  if (m.userData.dpCau) return;
  m.userData.dpCau = true;
  const prev = m.onBeforeCompile;
  const prevKey = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (sh, r) => {
    prev.call(m, sh, r);
    sh.uniforms.dpT = deepU.t;
    sh.uniforms.dpWaterY = deepU.waterY;
    sh.uniforms.dpCauK = deepU.cauK;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDpW;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        {
          vec4 dpw = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            dpw = instanceMatrix * dpw;
          #endif
          vDpW = (modelMatrix * dpw).xyz;
        }`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vDpW;\n${CAUSTIC_GLSL}`)
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        if (dpCauK > 0.0 && vDpW.y < dpWaterY) {
          float dpD = dpWaterY - vDpW.y;
          vec3 dpN = (vec4(normal, 0.0) * viewMatrix).xyz;
          float up = 0.25 + 0.75 * clamp(dpN.y, 0.0, 1.0);
          float dpK = smoothstep(0.0, 3.0, dpD) * exp(-dpD / 85.0) * up;
          float fade = 1.0 - smoothstep(60.0, 220.0, length(vDpW - cameraPosition));
          float cz = dpCaustic(vDpW.xz + vec2(vDpW.y * 0.3), dpT);
          totalEmissiveRadiance += vec3(0.35, 1.0, 0.92) * cz * dpK * fade * dpCauK * ${strength.toFixed(2)};
        }`,
      );
  };
  m.customProgramCacheKey = () => prevKey() + '_dpcau';
  m.needsUpdate = true;
}

const rng = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

export class Deep {
  readonly group = new THREE.Group();
  /** bara synligt under ytan */
  private underGroup = new THREE.Group();
  private snow: THREE.Points;
  private snowMat: THREE.ShaderMaterial;
  private rayMat: THREE.ShaderMaterial;
  private mats: THREE.Material[] = [];
  private geos: THREE.BufferGeometry[] = [];
  private seabed: THREE.Mesh;
  private surface: THREE.Mesh | null = null;

  constructor(
    readonly track: Track,
    readonly waterY: number,
    quality: 'high' | 'low',
    env: THREE.Texture | null,
  ) {
    deepU.waterY.value = waterY;
    deepU.cauK.value = 1;
    const tracks = [track, ...track.forks.map((f) => f.track)];
    let minY = Infinity;
    for (const t of tracks) for (let i = 0; i < t.n; i++) minY = Math.min(minY, t.pos[i * 3 + 1]);
    const bedY = minY - 34;
    const hi = quality === 'high';

    // platser under ytan (för strålar, kelp, maneter)
    const under: { p: THREE.Vector3; r: THREE.Vector3; hw: number }[] = [];
    for (const t of tracks) {
      for (let i = 0; i < t.n; i += 2) {
        const y = t.pos[i * 3 + 1];
        if (y < waterY - 6) under.push({ p: new THREE.Vector3(t.pos[i * 3], y, t.pos[i * 3 + 2]), r: new THREE.Vector3(t.right[i * 3], t.right[i * 3 + 1], t.right[i * 3 + 2]), hw: t.half[i] });
      }
    }
    const r = rng(9031);
    const nearRoad = (p: THREE.Vector3, minD: number): boolean => {
      for (const t of tracks) {
        for (let i = 0; i < t.n; i += 3) {
          const dx = t.pos[i * 3] - p.x, dz = t.pos[i * 3 + 2] - p.z;
          if (dx * dx + dz * dz < minD * minD) {
            const dy = t.pos[i * 3 + 1] - p.y;
            if (Math.abs(dy) < 40) return true;
          }
        }
      }
      return false;
    };
    const spot = (minOff: number, maxOff: number): THREE.Vector3 | null => {
      if (!under.length) return null;
      const u = under[Math.floor(r() * under.length)];
      const side = r() < 0.5 ? -1 : 1;
      return u.p.clone().addScaledVector(u.r, side * (u.hw + minOff + r() * (maxOff - minOff)));
    };

    this.seabed = this.buildSeabed(bedY);
    this.group.add(this.seabed);
    this.surface = this.buildSurface(env);
    this.group.add(this.surface);
    this.buildTubes(tracks);
    this.rayMat = this.buildRays(spot, bedY, hi ? 46 : 26);
    this.buildKelp(spot, bedY, nearRoad, hi ? 420 : 200);
    this.buildJellies(spot, bedY, nearRoad, hi ? 90 : 45);
    this.buildDomes(under, bedY, r);
    const sm = this.buildSnow(hi ? 1400 : 700);
    this.snow = sm.pts;
    this.snowMat = sm.mat;
    this.underGroup.add(this.snow);
    this.group.add(this.underGroup);
  }

  private track2(m: THREE.Material, g?: THREE.BufferGeometry): void {
    this.mats.push(m);
    if (g) this.geos.push(g);
  }

  /** Mörk sandbotten med kaustik, följer kameran. */
  private buildSeabed(y: number): THREE.Mesh {
    const g = new THREE.PlaneGeometry(5200, 5200, 1, 1).rotateX(-Math.PI / 2);
    const m = new THREE.MeshStandardMaterial({ color: 0x0d2b30, roughness: 0.95, metalness: 0 });
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vBedW;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvBedW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec3 vBedW;
float bH(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float bN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(bH(i), bH(i + vec2(1, 0)), f.x), mix(bH(i + vec2(0, 1)), bH(i + vec2(1, 1)), f.x), f.y); }`)
        .replace('#include <map_fragment>', `#include <map_fragment>
{
  // sandrevlar och mörka fläckar
  float rip = 0.5 + 0.5 * sin(vBedW.x * 0.35 + bN(vBedW.xz * 0.05) * 9.0);
  float blot = bN(vBedW.xz * 0.012);
  diffuseColor.rgb *= 0.65 + 0.35 * rip * 0.6 + 0.4 * blot;
}`);
    };
    m.customProgramCacheKey = () => 'dpbed';
    addCaustics(m, 1.6);
    const mesh = new THREE.Mesh(g, m);
    mesh.position.y = y;
    mesh.frustumCulled = false;
    this.track2(m, g);
    return mesh;
  }

  /** Vattenytan: blank och vågig ovanifrån (speglar neonmiljön), ljusnät och "fönstret mot himlen" underifrån. */
  private buildSurface(env: THREE.Texture | null): THREE.Mesh {
    const g = new THREE.PlaneGeometry(9000, 9000, 1, 1).rotateX(-Math.PI / 2);
    const m = new THREE.MeshStandardMaterial({ color: 0x03161c, roughness: 0.16, metalness: 0.0, envMap: env, envMapIntensity: 1.2, transparent: true, opacity: 0.93, side: THREE.DoubleSide, depthWrite: false });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.dpT = deepU.t;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSfW;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvSfW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec3 vSfW;
${CAUSTIC_GLSL.replace('uniform float dpT;', '')}
uniform float dpT;
vec2 sfGrad(vec2 p, float fade) {
  vec2 g = vec2(0.0);
  float a = 1.0, f = 0.022;
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float an = fi * 2.39996 + 0.7;
    vec2 d = vec2(cos(an), sin(an));
    float ph = dot(d, p) * f + dpT * (0.8 + fi * 0.3) + fi * 1.3;
    g += d * cos(ph) * a * f * (i < 3 ? 1.0 : fade);
    a *= 0.72; f *= 1.55;
  }
  return g;
}`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
float sfDist = length(vSfW - cameraPosition);
float sfFade = 1.0 - smoothstep(60.0, 400.0, sfDist);
vec2 sfG = sfGrad(vSfW.xz, sfFade) * 3.2 * (0.35 + 0.65 * sfFade);
{
  vec3 nW = normalize(vec3(-sfG.x, 1.0, -sfG.y));
  if (!gl_FrontFacing) nW = -nW;
  normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);
}`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{
  vec3 vdir = normalize(cameraPosition - vSfW);
  float glance = 1.0 - clamp(abs(vdir.y), 0.0, 1.0);
  totalEmissiveRadiance += vec3(0.0, 0.07, 0.08) * (0.4 + glance);
}`)
        .replace('#include <opaque_fragment>', `#include <opaque_fragment>
if (!gl_FrontFacing) {
  // underifrån: ljust, rörligt ljusnät; snett uppåt speglas djupet (totalreflektion) och blir mörkt
  vec3 vd = normalize(vSfW - cameraPosition);
  float upLook = clamp(vd.y, 0.0, 1.0);
  float win = smoothstep(0.55, 0.85, upLook);
  float net = smoothstep(0.0, 1.4, dpCaustic(vSfW.xz * 0.35 + sfG * 20.0, dpT * 1.1)) * 0.55 * (0.15 + 0.85 * smoothstep(0.25, 0.75, upLook));
  vec3 under = mix(vec3(0.015, 0.11, 0.14), vec3(0.3, 0.85, 0.9), win) + vec3(0.45, 1.0, 0.92) * net * (0.25 + 0.5 * win) * (1.0 - smoothstep(40.0, 180.0, sfDist));
  float far = smoothstep(60.0, 420.0, sfDist);
  gl_FragColor = vec4(mix(under, vec3(0.015, 0.11, 0.14), far * 0.8), 0.95);
}`);
    };
    m.customProgramCacheKey = () => 'dpsurface';
    const mesh = new THREE.Mesh(g, m);
    mesh.position.y = this.waterY;
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    this.track2(m, g);
    return mesh;
  }

  /** Glastunnel med ljusringar runt vägen där den går under ytan. */
  private buildTubes(tracks: Track[]): void {
    const pos: number[] = [];
    const nrm: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const ribs: THREE.Matrix4[] = [];
    const SEG = 14;
    for (const t of tracks) {
      let run: number[] = [];
      const flush = () => {
        if (run.length > 3) {
          const base = pos.length / 3;
          run.forEach((i, k) => {
            const px = t.pos[i * 3], py = t.pos[i * 3 + 1], pz = t.pos[i * 3 + 2];
            const rx = t.right[i * 3], ry = t.right[i * 3 + 1], rz = t.right[i * 3 + 2];
            const ux = t.up[i * 3], uy = t.up[i * 3 + 1], uz = t.up[i * 3 + 2];
            const R = t.half[i] + 2.5;
            for (let j = 0; j <= SEG; j++) {
              const a = (j / SEG) * Math.PI;
              const c = Math.cos(a), s = Math.sin(a);
              // halvcirkel, lite tillplattad på höjden
              const ox = rx * c * R + ux * s * R * 0.62, oy = ry * c * R + uy * s * R * 0.62, oz = rz * c * R + uz * s * R * 0.62;
              pos.push(px + ox, py + oy - uy * 0.6, pz + oz);
              const l = Math.hypot(ox, oy, oz) || 1;
              nrm.push(ox / l, oy / l, oz / l);
              uv.push(j / SEG, (k * t.ds) / 6);
            }
            if (k > 0) {
              const a0 = base + (k - 1) * (SEG + 1), a1 = base + k * (SEG + 1);
              for (let j = 0; j < SEG; j++) idx.push(a0 + j, a1 + j, a0 + j + 1, a0 + j + 1, a1 + j, a1 + j + 1);
            }
            if (k % 4 === 0) {
              const m4 = new THREE.Matrix4().makeBasis(new THREE.Vector3(rx, ry, rz), new THREE.Vector3(ux, uy, uz), new THREE.Vector3(rx, ry, rz).cross(new THREE.Vector3(ux, uy, uz)));
              m4.scale(new THREE.Vector3(R, R * 0.62, 1));
              m4.setPosition(px - ux * 0.6, py - uy * 0.6, pz - uz * 0.6);
              ribs.push(m4);
            }
          });
        }
        run = [];
      };
      const inTunnel = (s: number) => !!t.tunnel && s > t.tunnel[0] - 10 && s < t.tunnel[1] + 10;
      for (let i = 0; i < t.n; i++) {
        const y = t.pos[i * 3 + 1];
        const s = i * t.ds;
        const gap = t.gaps.some((g) => s > g.s0 - 6 && s < g.s1 + 6);
        if (y < this.waterY - 4 && !gap && !inTunnel(s)) run.push(i);
        else flush();
      }
      flush();
    }
    if (!pos.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    const glass = new THREE.ShaderMaterial({
      uniforms: { t: deepU.t },
      vertexShader: /* glsl */ `
        varying vec3 vN; varying vec3 vV; varying vec2 vUv; varying float vD;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vN = normalize(mat3(modelMatrix) * normal);
          vV = normalize(cameraPosition - w.xyz);
          vD = length(cameraPosition - w.xyz);
          vUv = uv;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        uniform float t;
        varying vec3 vN; varying vec3 vV; varying vec2 vUv; varying float vD;
        void main() {
          float fr = pow(1.0 - abs(dot(vN, vV)), 3.0);
          // tunna längsgående lister + svagt skimmer som vandrar
          float strip = smoothstep(0.035, 0.0, abs(fract(vUv.x * 6.0) - 0.5) - 0.465);
          float sweep = pow(0.5 + 0.5 * sin(vUv.y * 0.9 - t * 2.2), 12.0);
          vec3 c = vec3(0.25, 0.95, 1.0) * (fr * 0.28 + strip * 0.12 + sweep * 0.08);
          // nära kameran (inne i tunneln) nästan osynligt glas, längre bort syns skalet
          c *= 0.15 + 0.85 * smoothstep(8.0, 60.0, vD);
          gl_FragColor = vec4(c, 1.0);
        }`,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const tube = new THREE.Mesh(g, glass);
    tube.frustumCulled = false;
    tube.renderOrder = 3;
    this.group.add(tube);
    this.track2(glass, g);
    // ljusringar
    const rg = new THREE.TorusGeometry(1, 0.03, 6, 28, Math.PI);
    const rm = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 2.2, 2.4), toneMapped: false });
    const im = new THREE.InstancedMesh(rg, rm, ribs.length);
    ribs.forEach((m4, i) => im.setMatrixAt(i, m4));
    im.frustumCulled = false;
    this.group.add(im);
    this.track2(rm, rg);
  }

  /** Ljusstrålar från ytan ner genom vattnet (öppna koner, additiva, svajar långsamt). */
  private buildRays(spot: (a: number, b: number) => THREE.Vector3 | null, bedY: number, count: number): THREE.ShaderMaterial {
    const H = this.waterY - bedY + 20;
    const g = new THREE.CylinderGeometry(5, 15, H, 14, 1, true).translate(0, -H / 2, 0);
    const mat = new THREE.ShaderMaterial({
      uniforms: { t: deepU.t, k: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec2 vUv; varying float vSeed; varying vec3 vN; varying vec3 vV;
        void main() {
          vUv = uv;
          vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vSeed = fract(instanceMatrix[3][0] * 0.0137 + instanceMatrix[3][2] * 0.0211);
          vN = normalize(mat3(modelMatrix * instanceMatrix) * normal);
          vV = normalize(cameraPosition - w.xyz);
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        uniform float t; uniform float k;
        varying vec2 vUv; varying float vSeed; varying vec3 vN; varying vec3 vV;
        void main() {
          float side = abs(dot(vN, vV));
          float streak = 0.55 + 0.45 * sin(vUv.x * 40.0 + sin(vUv.x * 13.0 + t * 0.4 + vSeed * 9.0) * 3.0);
          float fall = pow(vUv.y, 1.6);
          float flick = 0.75 + 0.25 * sin(t * (0.6 + vSeed) + vSeed * 20.0);
          float a = side * side * streak * fall * flick * k * 0.16;
          gl_FragColor = vec4(vec3(0.45, 1.0, 0.95) * a, 1.0);
        }`,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const im = new THREE.InstancedMesh(g, mat, count);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    let n = 0;
    for (let i = 0; i < count; i++) {
      const p = spot(-10, 160);
      if (!p) break;
      e.set((Math.random() - 0.5) * 0.35, Math.random() * Math.PI, 0.18 + Math.random() * 0.1);
      q.setFromEuler(e);
      const s = 0.7 + Math.random() * 1.1;
      m4.compose(new THREE.Vector3(p.x, this.waterY + 8, p.z), q, new THREE.Vector3(s, 1, s));
      im.setMatrixAt(n++, m4);
    }
    im.count = n;
    im.frustumCulled = false;
    im.renderOrder = 4;
    this.underGroup.add(im);
    this.track2(mat, g);
    return mat;
  }

  /** Kelpskog: svajande band med självlysande toppar. */
  private buildKelp(spot: (a: number, b: number) => THREE.Vector3 | null, bedY: number, near: (p: THREE.Vector3, d: number) => boolean, count: number): void {
    const g = new THREE.PlaneGeometry(1.6, 1, 1, 10).translate(0, 0.5, 0);
    const mat = new THREE.ShaderMaterial({
      uniforms: { t: deepU.t, fogC: { value: new THREE.Color(0x02303a) } },
      vertexShader: /* glsl */ `
        uniform float t;
        varying float vH; varying float vSeed; varying float vDist;
        void main() {
          vH = uv.y;
          vSeed = fract(instanceMatrix[3][0] * 0.0731 + instanceMatrix[3][2] * 0.0419);
          vec3 p = position;
          float sw = sin(t * 0.7 + vSeed * 6.28 + p.y * 2.2) * 0.9 + sin(t * 1.3 + vSeed * 3.0 + p.y * 4.0) * 0.3;
          vec4 w = modelMatrix * instanceMatrix * vec4(p, 1.0);
          w.x += sw * vH * vH * 3.5;
          w.z += cos(t * 0.6 + vSeed * 4.0 + p.y * 1.7) * vH * vH * 2.5;
          vDist = length(w.xyz - cameraPosition);
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 fogC;
        varying float vH; varying float vSeed; varying float vDist;
        void main() {
          vec3 base = mix(vec3(0.01, 0.06, 0.05), vec3(0.03, 0.2, 0.14), vH);
          // självlysande knoppar längs bladet
          float bud = pow(0.5 + 0.5 * sin(vH * 46.0 + vSeed * 30.0), 18.0) * smoothstep(0.3, 1.0, vH);
          vec3 glow = mix(vec3(0.2, 1.0, 0.7), vec3(1.0, 0.25, 0.85), step(0.72, vSeed)) * (bud * 2.4 + smoothstep(0.9, 1.0, vH) * 1.2);
          vec3 c = base + glow;
          float f = smoothstep(30.0, 260.0, vDist);
          gl_FragColor = vec4(mix(c, fogC, f), 1.0);
        }`,
      side: THREE.DoubleSide,
    });
    const im = new THREE.InstancedMesh(g, mat, count);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    let n = 0;
    for (let i = 0; i < count * 3 && n < count; i++) {
      const p = spot(6, 70);
      if (!p) break;
      p.y = bedY;
      const h = 55 + Math.random() * 90;
      // bara där den inte når upp i vägen
      if (near(new THREE.Vector3(p.x, bedY + h * 0.5, p.z), 22)) continue;
      // tuvor: 3–5 band nära varandra
      const tuft = 3 + Math.floor(Math.random() * 3);
      for (let k = 0; k < tuft && n < count; k++) {
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * Math.PI);
        m4.compose(new THREE.Vector3(p.x + (Math.random() - 0.5) * 6, bedY, p.z + (Math.random() - 0.5) * 6), q, new THREE.Vector3(1, h * (0.7 + Math.random() * 0.4), 1));
        im.setMatrixAt(n++, m4);
      }
    }
    im.count = n;
    im.frustumCulled = false;
    this.group.add(im);
    this.track2(mat, g);
    this.kelpFog = mat.uniforms.fogC.value;
  }
  private kelpFog: THREE.Color | null = null;
  private jellyFog: THREE.Color | null = null;

  /** Maneter: pulserande genomskinliga klockor med lysande tentakler. */
  private buildJellies(spot: (a: number, b: number) => THREE.Vector3 | null, bedY: number, near: (p: THREE.Vector3, d: number) => boolean, count: number): void {
    const bell = new THREE.SphereGeometry(1, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
    // tentakler: några smala band under klockan
    const tent = new THREE.BufferGeometry();
    {
      const P: number[] = [], U: number[] = [], I: number[] = [];
      const N = 7, SEGS = 8;
      for (let k = 0; k < N; k++) {
        const a = (k / N) * Math.PI * 2;
        const cx = Math.cos(a) * 0.55, cz = Math.sin(a) * 0.55;
        const tx = -Math.sin(a) * 0.06, tz = Math.cos(a) * 0.06;
        const b = P.length / 3;
        for (let j = 0; j <= SEGS; j++) {
          const y = -(j / SEGS) * 3.2;
          P.push(cx - tx, y, cz - tz, cx + tx, y, cz + tz);
          U.push(0, j / SEGS, 1, j / SEGS);
          if (j) {
            const a0 = b + (j - 1) * 2, a1 = b + j * 2;
            I.push(a0, a1, a0 + 1, a0 + 1, a1, a1 + 1);
          }
        }
      }
      tent.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      tent.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
      tent.setIndex(I);
    }
    const vsHead = /* glsl */ `
      uniform float t;
      varying float vSeed; varying float vDist;
      vec3 jellyMove(inout vec3 p, out float pulse) {
        vSeed = fract(instanceMatrix[3][0] * 0.0917 + instanceMatrix[3][2] * 0.0533 + instanceMatrix[3][1] * 0.031);
        float ph = t * (1.1 + vSeed * 0.6) + vSeed * 20.0;
        pulse = 0.5 + 0.5 * sin(ph);
        return vec3(sin(t * 0.2 + vSeed * 9.0) * 3.0, sin(ph - 1.2) * 0.6 + sin(t * 0.13 + vSeed * 5.0) * 4.0, cos(t * 0.17 + vSeed * 7.0) * 3.0);
      }`;
    const fogC = new THREE.Color(0x02303a);
    const bellMat = new THREE.ShaderMaterial({
      uniforms: { t: deepU.t, fogC: { value: fogC } },
      vertexShader: vsHead + /* glsl */ `
        varying vec3 vN; varying vec3 vV; varying float vY;
        void main() {
          vec3 p = position; float pulse;
          vec3 off = jellyMove(p, pulse);
          p.xz *= 1.0 + 0.16 * pulse; p.y *= 1.0 - 0.18 * pulse;
          vY = position.y;
          vec4 w = modelMatrix * instanceMatrix * vec4(p, 1.0); w.xyz += off;
          vN = normalize(mat3(modelMatrix * instanceMatrix) * normal);
          vV = normalize(cameraPosition - w.xyz);
          vDist = length(w.xyz - cameraPosition);
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 fogC; uniform float t;
        varying vec3 vN; varying vec3 vV; varying float vY; varying float vSeed; varying float vDist;
        void main() {
          float fr = pow(1.0 - abs(dot(vN, vV)), 2.2);
          vec3 col = mix(vec3(0.3, 1.0, 0.9), vec3(1.0, 0.3, 0.9), step(0.6, vSeed));
          float core = smoothstep(0.75, 1.0, vY);
          float rim = smoothstep(0.15, 0.0, vY);
          vec3 c = col * (0.25 + fr * 1.5 + core * 0.6 + rim * 1.2);
          c *= 1.0 - smoothstep(60.0, 300.0, vDist);
          gl_FragColor = vec4(c, 1.0);
        }`,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const tentMat = new THREE.ShaderMaterial({
      uniforms: { t: deepU.t },
      vertexShader: vsHead + /* glsl */ `
        varying float vV2;
        void main() {
          vec3 p = position; float pulse;
          vec3 off = jellyMove(p, pulse);
          float d = -p.y;
          p.xz *= 1.0 + 0.16 * pulse;
          p.x += sin(t * 1.6 + d * 1.3 + vSeed * 10.0) * 0.25 * d;
          p.z += cos(t * 1.3 + d * 1.1 + vSeed * 7.0) * 0.25 * d;
          vV2 = uv.y;
          vec4 w = modelMatrix * instanceMatrix * vec4(p, 1.0); w.xyz += off;
          vDist = length(w.xyz - cameraPosition);
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        varying float vV2; varying float vSeed; varying float vDist;
        void main() {
          vec3 col = mix(vec3(0.3, 1.0, 0.9), vec3(1.0, 0.3, 0.9), step(0.6, vSeed));
          float a = (1.0 - vV2) * 0.9;
          a *= 1.0 - smoothstep(60.0, 300.0, vDist);
          gl_FragColor = vec4(col * a, 1.0);
        }`,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const ib = new THREE.InstancedMesh(bell, bellMat, count);
    const it = new THREE.InstancedMesh(tent, tentMat, count);
    const m4 = new THREE.Matrix4();
    let n = 0;
    for (let i = 0; i < count * 4 && n < count; i++) {
      const p = spot(6, 90);
      if (!p) break;
      p.y = bedY + 15 + Math.random() * (this.waterY - bedY - 25);
      if (near(p, 16)) continue;
      const s = 1.2 + Math.random() * 2.6;
      m4.makeScale(s, s, s).setPosition(p);
      ib.setMatrixAt(n, m4);
      it.setMatrixAt(n, m4);
      n++;
    }
    ib.count = it.count = n;
    ib.frustumCulled = it.frustumCulled = false;
    ib.renderOrder = it.renderOrder = 4;
    this.underGroup.add(ib, it);
    this.track2(bellMat, bell);
    this.track2(tentMat, tent);
    this.jellyFog = fogC;
  }

  /** Kupolhabitat på botten och en jättekupol som sticker upp ur vattnet. */
  private buildDomes(under: { p: THREE.Vector3; r: THREE.Vector3; hw: number }[], bedY: number, r: () => number): void {
    const ico = new THREE.IcosahedronGeometry(1, 3).toNonIndexed();
    // barycentriska koordinater för kanter i shadern
    const bc: number[] = [];
    for (let i = 0; i < ico.attributes.position.count / 3; i++) bc.push(1, 0, 0, 0, 1, 0, 0, 0, 1);
    ico.setAttribute('bary', new THREE.Float32BufferAttribute(bc, 3));
    const mat = new THREE.ShaderMaterial({
      uniforms: { t: deepU.t, waterY: deepU.waterY },
      vertexShader: /* glsl */ `
        attribute vec3 bary;
        varying vec3 vB; varying vec3 vN; varying vec3 vV; varying vec3 vW;
        void main() {
          vB = bary;
          vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vW = w.xyz;
          vN = normalize(mat3(modelMatrix * instanceMatrix) * normal);
          vV = normalize(cameraPosition - w.xyz);
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        uniform float t; uniform float waterY;
        varying vec3 vB; varying vec3 vN; varying vec3 vV; varying vec3 vW;
        void main() {
          float e = min(min(vB.x, vB.y), vB.z);
          float aa = fwidth(e) * 1.5;
          float edge = 1.0 - smoothstep(0.0, 0.02 + aa, e);
          float fr = pow(1.0 - abs(dot(vN, vV)), 3.0);
          float wave = 0.6 + 0.4 * sin(vW.y * 0.05 - t * 1.4);
          vec3 c = vec3(0.3, 1.0, 0.95) * (edge * 1.6 * wave + fr * 0.35);
          // ovanför ytan: rosa neonkant mot natthimlen
          c = mix(c, vec3(1.0, 0.3, 0.85) * (edge * 1.8 + fr * 0.3), step(waterY, vW.y));
          float dist = length(vW - cameraPosition);
          c *= 1.0 - smoothstep(500.0, 2600.0, dist) * 0.7;
          gl_FragColor = vec4(c, 1.0);
        }`,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const list: THREE.Matrix4[] = [];
    // jättekupol: halvt under ytan, en bit från banan
    if (under.length) {
      let cx = 0, cz = 0;
      for (const u of under) { cx += u.p.x; cz += u.p.z; }
      cx /= under.length; cz /= under.length;
      // flytta ut från banans mittpunkt tills den inte krockar
      const tr = this.track;
      let best: THREE.Vector3 | null = null;
      for (let a = 0; a < 24 && !best; a++) {
        const an = (a / 24) * Math.PI * 2;
        for (let d = 500; d < 1600; d += 100) {
          const p = new THREE.Vector3(cx + Math.cos(an) * d, 0, cz + Math.sin(an) * d);
          let ok = true;
          for (let i = 0; i < tr.n && ok; i += 4) {
            const dx = tr.pos[i * 3] - p.x, dz = tr.pos[i * 3 + 2] - p.z;
            if (dx * dx + dz * dz < 330 * 330) ok = false;
          }
          if (ok) { best = p; break; }
        }
      }
      if (best) list.push(new THREE.Matrix4().makeScale(300, 300, 300).setPosition(best.x, this.waterY - 120, best.z));
    }
    // små habitat på botten nära undervattenssträckorna
    for (let i = 0; i < 10 && under.length; i++) {
      const u = under[Math.floor(r() * under.length)];
      const side = r() < 0.5 ? -1 : 1;
      const p = u.p.clone().addScaledVector(u.r, side * (u.hw + 60 + r() * 140));
      const s = 18 + r() * 26;
      list.push(new THREE.Matrix4().makeScale(s, s * 0.8, s).setPosition(p.x, bedY, p.z));
    }
    const im = new THREE.InstancedMesh(ico, mat, list.length);
    list.forEach((m4, i) => im.setMatrixAt(i, m4));
    im.frustumCulled = false;
    im.renderOrder = 3;
    this.group.add(im);
    this.track2(mat, ico);
  }

  /** Havssnö: små partiklar som driver runt kameran. */
  private buildSnow(n: number): { pts: THREE.Points; mat: THREE.ShaderMaterial } {
    const g = new THREE.BufferGeometry();
    const P = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) P[i] = Math.random() * 80;
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    const mat = new THREE.ShaderMaterial({
      uniforms: { t: deepU.t, cam: { value: new THREE.Vector3() }, k: { value: 0 }, px: { value: 1 } },
      vertexShader: /* glsl */ `
        uniform float t; uniform vec3 cam; uniform float px;
        varying float vA;
        void main() {
          vec3 p = position + vec3(sin(t * 0.3 + position.y) * 2.0, -t * 0.8, cos(t * 0.25 + position.x) * 2.0);
          p = mod(p - cam + 40.0, 80.0) - 40.0 + cam;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          float d = -mv.z;
          vA = (1.0 - smoothstep(10.0, 40.0, d)) * smoothstep(0.5, 2.0, d);
          gl_PointSize = clamp(px * 9.0 / max(d, 0.5), 1.0, 6.0 * px);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float k; varying float vA;
        void main() {
          vec2 q = gl_PointCoord - 0.5;
          float a = smoothstep(0.5, 0.0, length(q)) * vA * k;
          gl_FragColor = vec4(vec3(0.6, 1.0, 0.95) * a * 0.55, 1.0);
        }`,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const pts = new THREE.Points(g, mat);
    pts.frustumCulled = false;
    this.track2(mat, g);
    return { pts, mat };
  }

  /** `under` 0–1: hur mycket kameran är under ytan. `fog`: dimfärgen just nu. */
  update(camPos: THREE.Vector3, under: number, fog: THREE.Color, pixelRatio: number): void {
    this.seabed.position.set(Math.round(camPos.x / 100) * 100, this.seabed.position.y, Math.round(camPos.z / 100) * 100);
    if (this.surface) this.surface.position.set(Math.round(camPos.x / 100) * 100, this.waterY, Math.round(camPos.z / 100) * 100);
    this.underGroup.visible = under > 0.02;
    this.rayMat.uniforms.k.value = under;
    this.snowMat.uniforms.k.value = under;
    this.snowMat.uniforms.cam.value.copy(camPos);
    this.snowMat.uniforms.px.value = pixelRatio;
    this.kelpFog?.copy(fog);
    this.jellyFog?.copy(fog);
  }

  dispose(): void {
    deepU.cauK.value = 0;
    for (const m of this.mats) m.dispose();
    for (const g of this.geos) g.dispose();
  }
}
