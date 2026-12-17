import * as THREE from 'three';
import { PREVIEW, photoTex } from './preview';

/**
 * Molntäcke över stadsbanorna: långsamt drivande moln som lyses upp underifrån av stadens neon
 * (som en riktig storstadshimmel en mulen natt). Ett halvklot runt kameran; molnen projiceras på ett
 * plan högt upp, så de krymper mot horisonten. Brus från en liten, upprepbar textur → billigt även på mobil.
 */
export const cloudTime = { value: 0 };

type CloudLook = { glow: number; top: number; cover: number; alpha: number };
const LOOKS: Record<string, CloudLook> = {
  night: { glow: 0xff3aa8, top: 0x1a1240, cover: 0.5, alpha: 0.75 },
  cyber: { glow: 0xff8a3a, top: 0x0a2a30, cover: 0.48, alpha: 0.7 },
  tokyo: { glow: 0xff4fd8, top: 0x1c0c3a, cover: 0.52, alpha: 0.75 },
  water: { glow: 0x19e6c8, top: 0x062430, cover: 0.56, alpha: 0.65 },
  mecha: { glow: 0xff7a2a, top: 0x1c1410, cover: 0.58, alpha: 0.8 },
  ice: { glow: 0x7ab8ff, top: 0x1c2c48, cover: PREVIEW ? 0.66 : 0.5, alpha: 0.6 },
};

let noiseTex: THREE.DataTexture | null = null;
/** Upprepbart värdebrus (64×64, bilinjärt utjämnat på GPU). */
function noise(): THREE.DataTexture {
  if (noiseTex) return noiseTex;
  const N = 64;
  const d = new Uint8Array(N * N * 4);
  let s = 1234567;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < N * N; i++) {
    const v = Math.floor(r() * 255);
    d[i * 4] = v;
    d[i * 4 + 1] = Math.floor(r() * 255);
    d[i * 4 + 2] = 0;
    d[i * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(d, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  noiseTex = t;
  return t;
}

export function cityClouds(theme: string): THREE.Mesh | null {
  const l = LOOKS[theme];
  if (!l || (theme === 'water' && !PREVIEW)) return null;
  // förhandsversionen: fotograferat molntäcke (Poly Haven "overcast_soil_puresky", CC0), gråskala, övre halvklotet
  const photo = PREVIEW ? photoTex('clouds_photo.webp', false) : null;
  if (photo) photo.wrapT = THREE.ClampToEdgeWrapping;
  const mat = new THREE.ShaderMaterial({
    defines: photo ? { PHOTO: '' } : {},
    uniforms: {
      tP: { value: photo },
      tN: { value: noise() },
      time: cloudTime,
      glow: { value: new THREE.Color(l.glow) },
      top: { value: new THREE.Color(l.top) },
      cover: { value: l.cover },
      alpha: { value: l.alpha },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww; // längst bort
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tN, tP; uniform float time; uniform vec3 glow; uniform vec3 top; uniform float cover; uniform float alpha;
      varying vec3 vDir;
      float fbm(vec2 p) {
        float a = texture2D(tN, p).r * 0.55;
        a += texture2D(tN, p * 2.13 + vec2(0.31, 0.17)).r * 0.28;
        a += texture2D(tN, p * 4.71 + vec2(0.11, 0.73)).g * 0.17;
        return a;
      }
      void main() {
        vec3 d = normalize(vDir);
        if (d.y < 0.0) discard;
        // moln på ett plan högt över staden: mindre och tätare mot horisonten
        vec2 uv = d.xz / (d.y + 0.08) * 0.11;
        vec2 drift = vec2(time * 0.0016, time * 0.0007);
      #ifdef PHOTO
        // ekvirektangulärt: u = väderstreck (driver långsamt), v = höjd (bildens överkant = zenit)
        float u = atan(d.z, d.x) / 6.2831853 + 0.5 + time * 0.0004;
        float pv = 1.0 - acos(clamp(d.y, 0.0, 1.0)) / 1.5707963;
        // sömmen där atan slår om: ta derivatan från en förskjuten kopia så mipnivån inte hoppar
        float uB = fract(u + 0.5);
        vec2 gx = vec2(dFdx(u), dFdx(pv)), gy = vec2(dFdy(u), dFdy(pv));
        if (abs(gx.x) > 0.25 || abs(gy.x) > 0.25) { gx.x = dFdx(uB); gy.x = dFdy(uB); }
        float n = textureGrad(tP, vec2(fract(u), pv), gx, gy).r;
        float dens = smoothstep(cover - 0.15, cover + 0.15, n);
      #else
        float n = fbm(uv + drift);
        float n2 = texture2D(tN, uv * 0.37 - drift * 0.6).g;
        float dens = smoothstep(cover - 0.12, cover + 0.22, n * 0.75 + n2 * 0.35);
      #endif
        // undersidan lyses upp av staden (starkast nära horisonten), toppen är mörk
        float hz = 1.0 - smoothstep(0.0, 0.55, d.y);
        float under = smoothstep(0.35, 0.75, n) ;
        vec3 col = mix(top, glow * 0.55, hz * 0.8 + (1.0 - under) * 0.25);
        col += glow * 0.25 * pow(hz, 3.0) * dens;
      #ifdef PHOTO
        // fotots ljusa molnkanter fångar stadens sken
        col += glow * 0.4 * smoothstep(0.45, 0.95, n) * dens;
      #endif
        // tona ut precis vid horisonten (dis tar över) och rakt upp
        float a = dens * alpha * smoothstep(0.0, 0.06, d.y) * (1.0 - smoothstep(0.75, 1.0, d.y) * 0.5);
        gl_FragColor = vec4(col, a);
      }`,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(2500, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat);
  m.renderOrder = -8;
  m.frustumCulled = false;
  m.userData.off = new THREE.Vector3(0, 0, 0);
  return m;
}
