import * as THREE from 'three';
import type { Theme } from './track';

interface EnvPal {
  top: number;
  mid: number;
  hor: number;
  bot: number;
  panels: number[];
  sun: number | null;
  k: number; // ljusstyrka på lampor
}

const PALS: Record<Theme, EnvPal> = {
  night: { top: 0x070320, mid: 0x2a0c58, hor: 0xff2bd6, bot: 0x04020c, panels: [0x19e6ff, 0xff2bd6, 0xb6ff2a], sun: null, k: 5 },
  tokyo: { top: 0x0a0322, mid: 0x3a0e5a, hor: 0xff3aa8, bot: 0x05020e, panels: [0xff4fd8, 0x29e8ff, 0xc6ff3a], sun: null, k: 5 },
  cyber: { top: 0x02080e, mid: 0x0c3a44, hor: 0xff7a2a, bot: 0x03060a, panels: [0xff9a1f, 0x2affd0, 0xff2bd6], sun: null, k: 5 },
  mecha: { top: 0x0a0c10, mid: 0x2a2f38, hor: 0xff6a1a, bot: 0x050506, panels: [0xffffff, 0xff6a1a, 0x7ad0ff], sun: null, k: 5 },
  water: { top: 0x021428, mid: 0x06507a, hor: 0x2affd0, bot: 0x01060e, panels: [0x2affd0, 0xff2bd6, 0x19e6ff], sun: null, k: 5 },
  ice: { top: 0x0a1a3a, mid: 0x2a6aa8, hor: 0xaaf0ff, bot: 0x0a1830, panels: [0x19e6ff, 0xff2bd6, 0xffffff], sun: null, k: 5 },
  day: { top: 0x2f78d8, mid: 0x8cc8ff, hor: 0xe8f4ff, bot: 0x1f6a98, panels: [0xffffff, 0xcfe8ff], sun: 0xfff0c0, k: 6 },
  dusk: { top: 0x1c0d42, mid: 0xb33468, hor: 0xffa24a, bot: 0x160a14, panels: [0xffb060, 0xffe0b0, 0xff4a8a], sun: 0xffc070, k: 5 },
};

/** Förhandsversionen: fotograferad nattstad (Poly Haven "shanghai_bund", CC0) som reflektion på stadsbanorna.
 *  Lagrad som värde / 8 i sRGB (1024×512). Färgas mot banans egen ton; ljuspanelerna ligger kvar, svagare. */
const PHOTO_THEMES: Theme[] = ['night', 'water', 'cyber', 'mecha', 'ice'];
// ljusa teman (is, fabrikens glöd) bländade vägen i motljus: svagare foto där
const PHOTO_GAIN: Partial<Record<Theme, number>> = { ice: 0.45, mecha: 0.75, water: 0.6 };
let cityPhoto: THREE.Texture | null = null;
let cityPhotoP: Promise<THREE.Texture | null> | null = null;
// hämtas direkt när modulen laddas, så att bilden normalt finns innan första banan byggs
export function loadCityEnvPhoto(): Promise<THREE.Texture | null> {
  if (!cityPhotoP) cityPhotoP = new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}models/city_env.webp`).then((t) => {
    t.colorSpace = THREE.SRGBColorSpace;
    t.generateMipmaps = false;
    t.minFilter = THREE.LinearFilter;
    cityPhoto = t;
    return t;
  }).catch(() => null);
  return cityPhotoP;
}
export const envUsesPhoto = (theme: Theme): boolean => !!cityPhoto && PHOTO_THEMES.includes(theme);

/** Liten procedurell studiomiljö (himmelsgradient + ljuspaneler) → PMREM för reflektioner i skeppens lack och metall. */
export function buildEnv(renderer: THREE.WebGLRenderer, theme: Theme): THREE.Texture {
  const p = PALS[theme];
  const sc = new THREE.Scene();
  const photo = envUsesPhoto(theme) ? cityPhoto : null;
  const geo = new THREE.SphereGeometry(50, 32, 20);
  const pos = geo.getAttribute('position');
  const col = new Float32Array(pos.count * 3);
  const cBot = new THREE.Color(p.bot), cHor = new THREE.Color(p.hor), cMid = new THREE.Color(p.mid), cTop = new THREE.Color(p.top);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 50;
    if (y < 0) c.copy(cHor).lerp(cBot, Math.min(1, -y * 2.2));
    else if (y < 0.35) c.copy(cHor).lerp(cMid, y / 0.35);
    else c.copy(cMid).lerp(cTop, Math.min(1, (y - 0.35) / 0.65));
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (photo) {
    sc.add(new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: { tP: { value: photo }, tint: { value: new THREE.Color(p.hor) }, gain: { value: PHOTO_GAIN[theme] ?? 1 } },
      vertexShader: /* glsl */ `
        attribute vec3 color; varying vec3 vC; varying vec3 vD;
        void main() { vC = color; vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D tP; uniform vec3 tint; uniform float gain; varying vec3 vC; varying vec3 vD;
        void main() {
          vec3 d = normalize(vD);
          vec2 uv = vec2(atan(d.z, d.x) / 6.2831853 + 0.5, asin(clamp(d.y, -1.0, 1.0)) / 3.1415927 + 0.5);
          vec3 c = min(texture2D(tP, uv).rgb * 8.0 * 1.2, vec3(2.5));
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          // stadens ljus i fotot, dragna mot banans färg; himlens gradient svagt under
          c = (mix(c, l * tint * 1.6, 0.45) + vC * 0.3) * gain;
          gl_FragColor = vec4(c, 1.0);
        }`,
      side: THREE.BackSide,
    })));
  } else sc.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  // långa ljuspaneler (softboxar) som ger de karaktäristiska ljusa reflexerna längs skrovet
  const lamp = (w: number, h: number, color: number, k: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    sc.add(m);
  };
  const pk = photo ? 0.7 : 1;
  p.panels.forEach((pc, i) => {
    const a = (i / p.panels.length) * Math.PI * 2 + 0.6;
    lamp(34, 5, pc, p.k * pk, Math.cos(a) * 30, 22, Math.sin(a) * 30);
    lamp(5, 26, pc, p.k * 0.8 * pk, Math.cos(a + 2.2) * 36, 8, Math.sin(a + 2.2) * 36);
  });
  lamp(40, 40, 0xffffff, p.k * 0.5 * pk, 0, 46, 0);
  if (p.sun) lamp(7, 7, p.sun, p.k * 6, 28, 18, -30);
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(sc, 0.03);
  pm.dispose();
  sc.traverse((o) => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose?.();
    (m.material as THREE.Material | undefined)?.dispose?.();
  });
  return rt.texture;
}

// (laddas från game.ts i förhandsversionen)
