import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import type { Track } from './track';
import { jsonToGlb, gltfLoader, dequantize } from './shipmodels';

/** Ny grafik (Blender-skepp, nya miljöer). Påslagen i spelet sedan dec 2026; den gamla finns kvar på grenen `klassisk`. */
export const PREVIEW = true;
/** Ljudpanel för att provlyssna effekterna: bara i förhandsbygget (VITE_SHIP_PREVIEW). */
export const SFX_PANEL = (!!import.meta.env.VITE_SHIP_PREVIEW) && /[?&#]sfx\b/.test(location.search + location.hash);

export interface PreviewSky {
  bg: THREE.Texture;
  /** bakgrundens intensitetsfaktor (4k-bilden är lagrad som värde / CAP) */
  bgK: number;
  env: THREE.Texture;
  sunDir: THREE.Vector3;
  horizon: THREE.Color;
}

let skyP: Promise<PreviewSky | null> | null = null;
/** Kvällshimmel (Poly Haven, CC0): låg, varm sol och spridda moln. */
const SKY_FILE = 'evening_1k.hdr.json';

/** Klippformationer byggda i Blender: tre havsstaplar och en udde (bakade texturer). Namn → delmeshar (en per material). */
export type PreviewRocks = Map<string, THREE.Mesh[]>;
let rocksP: Promise<PreviewRocks | null> | null = null;
async function loadKit(file: string, prep: (m: THREE.Mesh) => void): Promise<Map<string, THREE.Mesh[]> | null> {
  try {
    const base = import.meta.env.BASE_URL;
    const text = await (await fetch(`${base}models/${file}`)).text();
    const w = window as unknown as { createImageBitmap?: unknown };
    const cib = w.createImageBitmap;
    w.createImageBitmap = undefined;
    let gltf: { scene: THREE.Object3D };
    try {
      gltf = await new Promise((ok, no) => gltfLoader().parse(jsonToGlb(text), base, ok as never, no));
    } finally {
      w.createImageBitmap = cib;
    }
    dequantize(gltf.scene);
    gltf.scene.updateMatrixWorld(true);
    const res = new Map<string, THREE.Mesh[]>();
    for (const obj of gltf.scene.children) {
      const meshes: THREE.Mesh[] = [];
      obj.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.geometry.applyMatrix4(m.matrixWorld);
        m.geometry.computeBoundingBox();
        prep(m);
        meshes.push(m);
      });
      if (meshes.length) res.set(obj.name, meshes);
    }
    return res;
  } catch (e) {
    console.warn('preview kit', file, e);
    return null;
  }
}

let cliffTex: { col: THREE.Texture; nr: THREE.Texture } | null = null;
/** Fotograferad klippyta (Poly Haven "cliff_side", CC0) på kustklipporna: färg, relief och råhet,
 *  projicerad från tre håll (klipporna saknar UV) och i två skalor så att mönstret inte upprepas. */
function cliffPhoto(mat: THREE.MeshStandardMaterial): void {
  if (!cliffTex) {
    const ld = new THREE.TextureLoader();
    const mk = (f: string, srgb: boolean) => {
      const t = ld.load(`${import.meta.env.BASE_URL}models/${f}`);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.anisotropy = 4;
      return t;
    };
    cliffTex = { col: mk('cliff_col.webp', true), nr: mk('cliff_nr.webp', false) };
  }
  const U = { tpCol: { value: cliffTex.col }, tpNr: { value: cliffTex.nr } };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTpP;\nvarying vec3 vTpN;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        {
          vec4 tpW = vec4(transformed, 1.0);
          vec3 tpN = objectNormal;
          #ifdef USE_INSTANCING
            tpW = instanceMatrix * tpW;
            tpN = mat3(instanceMatrix) * tpN;
          #endif
          vTpP = (modelMatrix * tpW).xyz;
          vTpN = normalize(mat3(modelMatrix) * tpN);
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D tpCol, tpNr;
        varying vec3 vTpP;
        varying vec3 vTpN;
        vec3 tpWeights(vec3 n) { vec3 w = pow(abs(n), vec3(4.0)); return w / (w.x + w.y + w.z); }
        vec4 tpSample(sampler2D t, vec3 p, vec3 w, float k) {
          return texture2D(t, p.zy * k) * w.x + texture2D(t, p.xz * k) * w.y + texture2D(t, p.xy * k) * w.z;
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 tpw = tpWeights(normalize(vTpN));
        // nära: 9 m per bildruta, långt: 40 m (bryter upp upprepningen)
        vec3 tpC = tpSample(tpCol, vTpP, tpw, 1.0 / 9.0).rgb * 0.65 + tpSample(tpCol, vTpP, tpw, 1.0 / 40.0).rgb * 0.35;
        // texturens medelfärg (linjär) → behåll klippans egen färgton, lägg till fotots variation
        diffuseColor.rgb *= min(mix(vec3(1.0), tpC / vec3(0.19, 0.082, 0.03), 0.8), vec3(2.6));`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        vec4 tpNR = tpSample(tpNr, vTpP, tpw, 1.0 / 9.0);
        roughnessFactor = mix(roughnessFactor, tpNR.b, 0.6);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          // relief: tangentnormaler från de tre projektionerna, viktade och lagda på ytans normal
          vec2 nX = texture2D(tpNr, vTpP.zy / 9.0).xy * 2.0 - 1.0;
          vec2 nY = texture2D(tpNr, vTpP.xz / 9.0).xy * 2.0 - 1.0;
          vec2 nZ = texture2D(tpNr, vTpP.xy / 9.0).xy * 2.0 - 1.0;
          vec3 dW = vec3(0.0, nX.y, nX.x) * tpw.x + vec3(nY.x, 0.0, nY.y) * tpw.y + vec3(nZ.x, nZ.y, 0.0) * tpw.z;
          normal = normalize(normal + mat3(viewMatrix) * dW * 0.9);
        }`);
  };
  mat.customProgramCacheKey = () => 'pvrock_tp';
  mat.needsUpdate = true;
}

export function loadPreviewRocks(): Promise<PreviewRocks | null> {
  if (!rocksP) rocksP = loadKit('rocks.gltf.json', (m) => {
    const mat = m.material as THREE.MeshStandardMaterial;
    mat.envMapIntensity = 0.5;
    cliffPhoto(mat);
  });
  return rocksP;
}

/** Glödklyftans klippor: samma former, mörk sten; vertexfärgens alfa = glödmask (1 - glöd). */
export const emberTime = { value: 0 };
let emberP: Promise<PreviewRocks | null> | null = null;
export function loadPreviewEmberRocks(): Promise<PreviewRocks | null> {
  if (!emberP) emberP = loadKit('rocks_ember.gltf.json', (m) => {
    const mat = m.material as THREE.MeshStandardMaterial;
    mat.envMapIntensity = 0.4;
    mat.transparent = false;
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.pvT = emberTime;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vEmPos;')
        .replace('#include <project_vertex>', `#include <project_vertex>
          vec4 emW = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            emW = instanceMatrix * emW;
          #endif
          vEmPos = (modelMatrix * emW).xyz;`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float pvT;\nvarying vec3 vEmPos;')
        .replace('#include <color_fragment>', `
          #if defined( USE_COLOR_ALPHA )
            diffuseColor.rgb *= vColor.rgb;
          #elif defined( USE_COLOR )
            diffuseColor.rgb *= vColor;
          #endif`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          #if defined( USE_COLOR_ALPHA )
          {
            float em = 1.0 - vColor.a;
            // långsam pulsering som vandrar genom berget
            float pulse = 0.75 + 0.25 * sin(pvT * 1.7 + vEmPos.y * 0.15 + vEmPos.x * 0.03);
            totalEmissiveRadiance += vec3(1.0, 0.3, 0.05) * em * pulse * 5.5;
          }
          #endif`);
    };
    mat.customProgramCacheKey = () => 'pvember';
  });
  return emberP;
}

let mechP: Promise<Map<string, THREE.Mesh[]> | null> | null = null;
/** Titanverkets robot (Blender, hård yta): en nod 'mech', en delmesh per material. */
export function loadPreviewMech(): Promise<Map<string, THREE.Mesh[]> | null> {
  if (!mechP) mechP = loadKit('mech.gltf.json', () => {});
  return mechP;
}

let archP: Promise<Map<string, THREE.Mesh[]> | null> | null = null;
export function loadPreviewArch(): Promise<Map<string, THREE.Mesh[]> | null> {
  if (!archP) archP = loadKit('arch.gltf.json', () => {});
  return archP;
}
let crystalP: Promise<Map<string, THREE.Mesh[]> | null> | null = null;
/** Cryos iskristaller (Blender): tre varianter cr_a, cr_b, cr_c med fot vid y=0 och spets vid y≈1,45. */
export function loadPreviewCrystals(): Promise<Map<string, THREE.Mesh[]> | null> {
  if (!crystalP) crystalP = loadKit('crystals.gltf.json', () => {});
  return crystalP;
}
let cellP: Promise<Map<string, THREE.Mesh[]> | null> | null = null;
export function loadPreviewCell(): Promise<Map<string, THREE.Mesh[]> | null> {
  if (!cellP) cellP = loadKit('cell.gltf.json', () => {});
  return cellP;
}
let gateP: Promise<Map<string, THREE.Mesh[]> | null> | null = null;
export function loadPreviewGate(): Promise<Map<string, THREE.Mesh[]> | null> {
  if (!gateP) gateP = loadKit('gate.gltf.json', () => {});
  return gateP;
}
let pillarP: Promise<Map<string, THREE.Mesh[]> | null> | null = null;
export function loadPreviewPillars(): Promise<Map<string, THREE.Mesh[]> | null> {
  if (!pillarP) pillarP = loadKit('pillar.gltf.json', () => {});
  return pillarP;
}

/** Skyskrapssats (Blender) för Neonstaden: namn → delmeshar ('facade' / 'neon'). */
export type PreviewCity = Map<string, THREE.Mesh[]>;
let cityP: Promise<PreviewCity | null> | null = null;
export function loadPreviewCity(): Promise<PreviewCity | null> {
  if (!cityP) cityP = loadKit('city.gltf.json', () => {});
  return cityP;
}

/** Mörk glas/metallfasad där fönstren ritas utifrån världskoordinater (rätt skala oavsett byggnadens storlek). */
export const facadeSnow = { value: 0 };
export function facadeMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0x151a26, metalness: 0.6, roughness: 0.34, envMapIntensity: 0.9 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.pvSnow = facadeSnow;
    // fotograferade fasadplattor (Poly Haven "concrete_tile_facade", CC0, 2,09 m per bild) mellan fönstren
    sh.uniforms.fcCol = { value: photoTex('facade_col.webp', true) };
    sh.uniforms.fcNr = { value: photoTex('facade_nr.webp', false) };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPvPos;\nvarying vec3 vPvN;\nvarying float vPvId;\nvarying float vPvH;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 pvW = vec4(transformed, 1.0);
        mat3 pvM = mat3(modelMatrix);
        vPvId = 0.0;
        vPvH = transformed.y;
        #ifdef USE_INSTANCING
          pvW = instanceMatrix * pvW;
          pvM = pvM * mat3(instanceMatrix);
          vPvId = float(gl_InstanceID);
          vPvH = pvW.y - instanceMatrix[3][1];
        #endif
        vPvPos = (modelMatrix * pvW).xyz;
        vPvN = pvM * objectNormal;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vPvPos;
        varying vec3 vPvN;
        varying float vPvId;
        varying float vPvH;
        uniform float pvSnow;
        uniform sampler2D fcCol, fcNr;
        float pvHash(vec2 p) {
          vec3 p3 = fract(vec3(mod(p.xyx, 4096.0)) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }`)
      .replace('#include <color_fragment>', `
        vec3 fcN = normalize(vPvN);
        vec3 fcT = abs(fcN.y) < 0.6 ? normalize(cross(vec3(0.0, 1.0, 0.0), fcN)) : vec3(1.0, 0.0, 0.0);
        vec2 fcUv = (abs(fcN.y) < 0.6 ? vec2(dot(vPvPos, fcT), vPvPos.y) : vPvPos.xz) / 2.09;
        vec4 fcNR = texture2D(fcNr, fcUv);
        // fotots variation runt dess medelfärg, så att byggnadens egen ton blir kvar
        diffuseColor.rgb *= min(texture2D(fcCol, fcUv).rgb / vec3(0.031, 0.0325, 0.0377), vec3(2.5));
        float pvSnowK = pvSnow * smoothstep(0.5, 0.75, normalize(vPvN).y);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.88, 0.96), pvSnowK);`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n        metalnessFactor = mix(metalnessFactor, 0.0, pvSnowK);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n        roughnessFactor = mix(clamp(roughnessFactor * (0.5 + fcNR.b), 0.08, 1.0), 0.75, pvSnowK);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec2 fn = (fcNR.xy * 2.0 - 1.0) * (1.0 - pvSnowK);
          vec3 fcB = abs(fcN.y) < 0.6 ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 0.0, 1.0);
          normal = normalize(normal + mat3(viewMatrix) * (fcT * fn.x + fcB * fn.y) * 0.8);
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          vec3 pn = normalize(vPvN);
          if (abs(pn.y) < 0.6) {
            vec3 tg = normalize(cross(vec3(0.0, 1.0, 0.0), pn));
            vec2 q = vec2(dot(vPvPos, tg) / 3.4, vPvPos.y / 4.2);
            vec2 cell = floor(q);
            vec2 fq = fract(q);
            float win = smoothstep(0.1, 0.2, fq.x) * smoothstep(0.9, 0.8, fq.x) * smoothstep(0.16, 0.26, fq.y) * smoothstep(0.86, 0.76, fq.y);
            float seed = floor(vPvId + 0.5) * 7.31 + floor(dot(pn.xz, vec2(3.1, 5.7)) * 4.0 + 0.5);
            float h = pvHash(cell + seed);
            float floorOn = step(0.38, pvHash(vec2(cell.y * 0.37, seed)));
            float lit = step(0.6, h) * floorOn;
            vec3 tint = vec3(1.0);
            #ifdef USE_COLOR
              tint = vColor.rgb;
            #endif
            float kind = fract(h * 13.7);
            vec3 wc = kind < 0.62 ? vec3(1.0, 0.76, 0.48) : kind < 0.88 ? vec3(0.62, 0.84, 1.0) : tint * 1.1 + 0.1;
            wc *= 0.6 + 0.4 * fract(h * 31.3);
            // rummet bakom glaset: ljusare upptill (taklampor), persienner neddragna en bit i vissa, en mittpost
            float iy = clamp((fq.y - 0.26) / 0.5, 0.0, 1.0);
            float blind = step(0.45, fract(h * 7.13)) * fract(h * 5.31) * 0.8;
            float room = (0.8 + 0.5 * iy) * (1.0 - 0.72 * step(1.0 - blind, iy)) * (0.85 + 0.15 * step(0.5, fract(fq.x * 6.0 + h)));
            room *= 1.0 - 0.8 * (1.0 - smoothstep(0.008, 0.022, abs(fq.x - 0.5)));
            float aa = clamp(max(fwidth(q.x), fwidth(q.y)), 0.0, 1.0);
            room = mix(room, 0.8, smoothstep(0.03, 0.12, aa));
            float pat = mix(win * lit * room, 0.085, smoothstep(0.14, 0.45, aa));
            totalEmissiveRadiance += wc * pat * 1.1;
          }
        }`)
      .replace('#include <opaque_fragment>', `{
          // förbakad känsla: mörkare nertill (gatan är trång och skuggig), svagt neonsken från gatan på de nedersta våningarna
          float pvAo = 0.42 + 0.58 * smoothstep(0.0, 55.0, vPvH);
          float sd = pvHash(vec2(floor(vPvId + 0.5) * 3.7, 1.3));
          vec3 street = mix(vec3(1.0, 0.18, 0.68), vec3(0.1, 0.78, 1.0), step(0.5, sd));
          outgoingLight = outgoingLight * pvAo + street * exp(-max(vPvH, 0.0) / 9.0) * 0.16 * (1.0 - pvSnow);
        }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'pvfacade_ph';
  return m;
}

/** Riktig molnhimmel (Poly Haven, CC0) som bakgrund och reflektionsmiljö. Solens topp klipps så bloom inte exploderar. */
export function loadPreviewSky(renderer: THREE.WebGLRenderer): Promise<PreviewSky | null> {
  if (skyP) return skyP;
  skyP = (async () => {
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}models/${SKY_FILE}`);
      const b64 = ((await res.json()) as { hdr: string }).hdr;
      const bin = atob(b64);
      const buf = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
      const loader = new HDRLoader().setDataType(THREE.FloatType);
      const d = loader.parse(buf.buffer);
      const w = d.width!, h = d.height!;
      const px = d.data as Float32Array;
      // hitta solen (ljusaste pixeln) och klipp den
      let best = 0, bi = 0;
      for (let i = 0; i < w * h; i++) {
        const l = px[i * 4] * 0.2126 + px[i * 4 + 1] * 0.7152 + px[i * 4 + 2] * 0.0722;
        if (l > best) { best = l; bi = i; }
      }
      const CAP = 2.2;
      for (let i = 0; i < w * h * 4; i += 4) {
        const m = Math.max(px[i], px[i + 1], px[i + 2]);
        if (m > CAP) { const k = CAP / m; px[i] *= k; px[i + 1] *= k; px[i + 2] *= k; }
      }
      // rad 0 i datan = bildens överkant
      const x = bi % w, y = Math.floor(bi / w);
      const u = x / w, v = y / h;
      const el = (0.5 - v) * Math.PI;
      const az = (u - 0.5) * Math.PI * 2;
      // three.js ekvirektangulär: u = atan2(d.z, d.x)/2π + 0.5
      const sunDir = new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)).normalize();
      // horisontfärg (medel av ett band strax ovanför horisonten) → disets färg
      const horizon = new THREE.Color(0, 0, 0);
      let cnt = 0;
      for (let yy = Math.floor(h * 0.47); yy < Math.floor(h * 0.5); yy++) {
        for (let xx = 0; xx < w; xx += 2) {
          const i = (yy * w + xx) * 4;
          horizon.r += px[i]; horizon.g += px[i + 1]; horizon.b += px[i + 2];
          cnt++;
        }
      }
      horizon.multiplyScalar(1 / cnt);
      const bg = new THREE.DataTexture(px, w, h, THREE.RGBAFormat, THREE.FloatType);
      bg.colorSpace = THREE.LinearSRGBColorSpace;
      bg.mapping = THREE.EquirectangularReflectionMapping;
      bg.minFilter = THREE.LinearFilter;
      bg.magFilter = THREE.LinearFilter;
      bg.generateMipmaps = false;
      bg.flipY = true;
      bg.needsUpdate = true;
      const pm = new THREE.PMREMGenerator(renderer);
      const env = pm.fromEquirectangular(bg).texture;
      pm.dispose();
      // skarp bakgrund: samma himmel i 4k (8 bitar, värdena / CAP i sRGB) – 1k-HDR:en räcker för ljus och reflexer
      try {
        const hi = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}models/sky_bg_4k.webp`);
        hi.colorSpace = THREE.SRGBColorSpace;
        hi.mapping = THREE.EquirectangularReflectionMapping;
        hi.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        return { bg: hi, env, sunDir, horizon, bgK: CAP };
      } catch {
        return { bg, env, sunDir, horizon, bgK: 1 };
      }
    } catch (e) {
      console.warn('preview sky', e);
      return null;
    }
  })();
  return skyP;
}

const photoSkyP = new Map<string, Promise<PreviewSky | null>>();
/** Fotohimmel (4k-bild lagrad som värde / 2,2 i sRGB) som bakgrund. Reflexerna kommer från spelets egen miljö.
 *  Glödklyftan: Poly Haven "belfast_sunset_puresky", färgad mot magenta och glöd.
 *  Cryo Circuit: Poly Haven "qwantani_night_puresky", stjärnhimmel och Vintergatan, färgad blå. */
export function loadPhotoSky(renderer: THREE.WebGLRenderer, file: string, sunDir: THREE.Vector3, horizon: number): Promise<PreviewSky | null> {
  let p = photoSkyP.get(file);
  if (!p) {
    p = (async () => {
      try {
        const bg = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}models/${file}`);
        bg.colorSpace = THREE.SRGBColorSpace;
        bg.mapping = THREE.EquirectangularReflectionMapping;
        bg.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        return { bg, env: bg, bgK: 2.2, sunDir: sunDir.clone().normalize(), horizon: new THREE.Color(horizon) };
      } catch (e) {
        console.warn('photo sky', file, e);
        return null;
      }
    })();
    photoSkyP.set(file, p);
  }
  return p;
}
export const loadEmberSky = (r: THREE.WebGLRenderer) => loadPhotoSky(r, 'sky_ember_4k.webp', new THREE.Vector3(-0.5, 0.03, 0.55), 0x5a2a48);
export const loadCryoSky = (r: THREE.WebGLRenderer) => loadPhotoSky(r, 'sky_cryo_4k.webp', new THREE.Vector3(-0.4, 0.62, 0.5), 0x1c2c48);

/** Fototextur (upprepad, för triplanar-projektion). */
const photoCache = new Map<string, THREE.Texture>();
export function photoTex(file: string, srgb: boolean): THREE.Texture {
  let t = photoCache.get(file);
  if (!t) {
    t = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}models/${file}`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 4;
    photoCache.set(file, t);
  }
  return t;
}

/** Fotograferad yta (Poly Haven, CC0) projicerad från tre håll på ett material som saknar UV:
 *  färgvariation runt bildens medelfärg, råhet och relief. Läggs ovanpå materialets egen shader. */
export function photoSurface(mat: THREE.MeshStandardMaterial, o: { col: string; nr: string; mean: [number, number, number]; scale: number; k?: number; con?: number; key: string }): void {
  if (mat.userData.photoSurface) return;
  mat.userData.photoSurface = true;
  const k = o.k ?? 1;
  // con > 1 förstärker fotots kontrast (för jämna ytor där variationen annars försvinner)
  const con = o.con ?? 1;
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (sh, r) => {
    prev.call(mat, sh, r);
    sh.uniforms.psCol = { value: photoTex(o.col, true) };
    sh.uniforms.psNr = { value: photoTex(o.nr, false) };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPsP;\nvarying vec3 vPsN;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        {
          vec4 psW = vec4(transformed, 1.0);
          vec3 psN = objectNormal;
          #ifdef USE_INSTANCING
            psW = instanceMatrix * psW;
            psN = mat3(instanceMatrix) * psN;
          #endif
          vPsP = (modelMatrix * psW).xyz;
          vPsN = normalize(mat3(modelMatrix) * psN);
        }`);
    const f = (n: number) => n.toFixed(5);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D psCol, psNr;
        varying vec3 vPsP;
        varying vec3 vPsN;
        vec3 psW3(vec3 n) { vec3 w = pow(abs(n), vec3(4.0)); return w / (w.x + w.y + w.z); }
        vec4 psTp(sampler2D t, vec3 p, vec3 w) { return texture2D(t, p.zy) * w.x + texture2D(t, p.xz) * w.y + texture2D(t, p.xy) * w.z; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 psw = psW3(normalize(vPsN));
        vec3 psP = vPsP / ${f(o.scale)};
        vec3 psC = psTp(psCol, psP, psw).rgb;
        vec3 psR = mix(vec3(1.0), min(pow(psC / vec3(${f(o.mean[0])}, ${f(o.mean[1])}, ${f(o.mean[2])}), vec3(${f(con)})), vec3(3.0)), ${f(k)});
        diffuseColor.rgb *= psR;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        // även fyllnadsljuset (emissive) får fotots smuts, annars syns den inte i mörkret
        totalEmissiveRadiance *= psR;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor * mix(1.0, 0.45 + psTp(psNr, psP, psw).b, ${f(k)}), 0.05, 1.0);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec2 nX = texture2D(psNr, psP.zy).xy * 2.0 - 1.0;
          vec2 nY = texture2D(psNr, psP.xz).xy * 2.0 - 1.0;
          vec2 nZ = texture2D(psNr, psP.xy).xy * 2.0 - 1.0;
          vec3 dW = vec3(0.0, nX.y, nX.x) * psw.x + vec3(nY.x, 0.0, nY.y) * psw.y + vec3(nZ.x, nZ.y, 0.0) * psw.z;
          normal = normalize(normal + mat3(viewMatrix) * dW * ${f(0.8 * k)});
        }`);
  };
  mat.customProgramCacheKey = () => prevKey() + '_ps_' + o.key;
  mat.needsUpdate = true;
}

/** Slitna målade stålplåtar (Poly Haven "metal_plate_02", 2 m per bild). */
export const METAL_PLATE = { col: 'metal_col.webp', nr: 'metal_nr.webp', mean: [0.086, 0.064, 0.0464] as [number, number, number] };

/** Neonlister längs vägkanterna (cyberpunkprägel även i dagsljus). */
export function neonEdges(track: Track, colors: [number, number]): THREE.Group {
  const g = new THREE.Group();
  const W = 0.5;
  for (const [side, col] of [[-1, colors[0]], [1, colors[1]]] as const) {
    const pos: number[] = [];
    const idx: number[] = [];
    const n = track.n;
    const SEG = track.open ? n - 1 : n;
    const inGap = (i: number) => track.gaps.some((gp) => i * track.ds >= gp.s0 && i * track.ds < gp.s1);
    const inHole = (i: number) => track.holes.some((hl) => hl.side === side && i * track.ds >= hl.s0 && i * track.ds < hl.s1);
    for (let i = 0; i <= SEG; i++) {
      const k = i % n;
      const p = k * 3;
      const hw = track.half[k] - 0.7;
      const ux = track.up[p], uy = track.up[p + 1], uz = track.up[p + 2];
      const rx = track.right[p], ry = track.right[p + 1], rz = track.right[p + 2];
      for (const o of [hw - W / 2, hw + W / 2]) {
        const s = side * o;
        pos.push(track.pos[p] + rx * s + ux * 0.08, track.pos[p + 1] + ry * s + uy * 0.08, track.pos[p + 2] + rz * s + uz * 0.08);
      }
      if (i < SEG && !inGap(i) && !inHole(i)) {
        const a = i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    const m = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(2.6), side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, fog: false }),
    );
    m.frustumCulled = false;
    g.add(m);
  }
  return g;
}
