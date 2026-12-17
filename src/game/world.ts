import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { isTV } from '../env';
import { CityLife, type CitySpot } from './citylife';
import { emberTime, photoSurface, METAL_PLATE } from './preview';
import { cityClouds, cloudTime } from './clouds';
import { Track, TRACK_WIDTH, SKIP_X, makeFrame, isNight, type Theme, type Fork } from './track';

export const WALL_H = 2.6;
export const FOG_COLOR = 0x050818;

export interface ThemeCfg {
  fog: number;
  near: number;
  far: number;
  hemiSky: number;
  hemiGround: number;
  hemiI: number;
  sun: number;
  sunI: number;
  sunPos: [number, number, number];
}
export const THEMES: Record<Theme, ThemeCfg> = {
  night: { fog: FOG_COLOR, near: 60, far: 950, hemiSky: 0x8aa8ff, hemiGround: 0x301050, hemiI: 1.6, sun: 0xff7ad9, sunI: 1.4, sunPos: [-0.4, 0.8, 0.5] },
  tokyo: { fog: 0x0c0418, near: 220, far: 2200, hemiSky: 0x8a90ff, hemiGround: 0x1a0828, hemiI: 1.0, sun: 0xc0b0ff, sunI: 0.8, sunPos: [-0.4, 0.7, 0.5] },
  mecha: { fog: 0x14100e, near: 70, far: 1050, hemiSky: 0xb0c4d8, hemiGround: 0x3a1a10, hemiI: 1.5, sun: 0xffa060, sunI: 1.5, sunPos: [-0.5, 0.55, 0.45] },
  cyber: { fog: 0x07181e, near: 60, far: 1000, hemiSky: 0x5ad8c8, hemiGround: 0x2a0e18, hemiI: 1.6, sun: 0xff9a3a, sunI: 1.5, sunPos: [-0.5, 0.6, 0.4] },
  water: { fog: 0x04243a, near: 50, far: 900, hemiSky: 0x4ad0ff, hemiGround: 0x0a2a40, hemiI: 1.7, sun: 0x7affe8, sunI: 1.4, sunPos: [-0.3, 0.9, 0.3] },
  ice: { fog: 0x0e2040, near: 90, far: 1400, hemiSky: 0xa8d0f8, hemiGround: 0x2a4468, hemiI: 1.35, sun: 0xcfe8ff, sunI: 1.15, sunPos: [-0.4, 0.5, 0.5] },
  dusk: { fog: 0x9a4458, near: 140, far: 1800, hemiSky: 0xffb48a, hemiGround: 0x502040, hemiI: 1.6, sun: 0xffa050, sunI: 1.7, sunPos: [-0.6, 0.28, 0.4] },
  day: { fog: 0xbcdcf4, near: 160, far: 2100, hemiSky: 0xd8ecff, hemiGround: 0x9a7a55, hemiI: 1.9, sun: 0xfff0d0, sunI: 2.1, sunPos: [-0.5, 0.7, 0.45] },
};
const HALF = TRACK_WIDTH / 2;

export interface Pad {
  s: number;
  x: number;
}

const PAD_SPEC: Array<[number, number]> = [
  [0.05, 0],
  [0.15, -6],
  [0.25, 6],
  [0.35, 0],
  [0.45, -6],
  [0.55, 6],
  [0.66, 0],
  [0.77, -6],
  [0.88, 6],
];

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, srgb = true): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const tex = new THREE.CanvasTexture(c);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function roadTexture(): THREE.CanvasTexture {
  return canvasTex(512, 512, (g) => {
    const bg = g.createLinearGradient(0, 0, 512, 0);
    bg.addColorStop(0, '#0b0a22');
    bg.addColorStop(0.5, '#070b22');
    bg.addColorStop(1, '#06102a');
    g.fillStyle = bg;
    g.fillRect(0, 0, 512, 512);
    // rutnät
    g.strokeStyle = 'rgba(40,90,200,0.35)';
    g.lineWidth = 2;
    for (let i = 1; i < 8; i++) {
      g.beginPath();
      g.moveTo(i * 64, 0);
      g.lineTo(i * 64, 512);
      g.stroke();
    }
    g.strokeStyle = 'rgba(60,130,255,0.5)';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, 2);
    g.lineTo(512, 2);
    g.stroke();
    // mittstreck
    g.fillStyle = 'rgba(120,230,255,0.75)';
    for (let y = 0; y < 512; y += 128) g.fillRect(250, y + 16, 12, 64);
    // filmarkörer
    g.fillStyle = 'rgba(255,120,220,0.25)';
    for (let y = 0; y < 512; y += 64) {
      g.fillRect(128 - 3, y + 8, 6, 24);
      g.fillRect(384 - 3, y + 8, 6, 24);
    }
    // kantljus (vänster magenta, höger cyan)
    const l = g.createLinearGradient(0, 0, 56, 0);
    l.addColorStop(0, 'rgba(255,43,214,1)');
    l.addColorStop(0.18, 'rgba(255,43,214,0.85)');
    l.addColorStop(1, 'rgba(255,43,214,0)');
    g.fillStyle = l;
    g.fillRect(0, 0, 56, 512);
    const r = g.createLinearGradient(512, 0, 456, 0);
    r.addColorStop(0, 'rgba(25,230,255,1)');
    r.addColorStop(0.18, 'rgba(25,230,255,0.85)');
    r.addColorStop(1, 'rgba(25,230,255,0)');
    g.fillStyle = r;
    g.fillRect(456, 0, 56, 512);
    // korn
    for (let i = 0; i < 700; i++) {
      g.fillStyle = `rgba(120,160,255,${Math.random() * 0.08})`;
      g.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
    }
  });
}

/** Asfalt/betong: skiftande rutor, fogar, hjulspår, oljefläckar och korn. Returnerar färg, råhet och relief. */
function asphaltSet(theme: Theme): { map: THREE.CanvasTexture; rough: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const night = isNight(theme);
  const base = theme === 'ice' ? [112, 144, 178] : theme === 'water' ? [20, 46, 62] : theme === 'mecha' ? [44, 44, 50] : theme === 'cyber' ? [22, 36, 42] : night ? [26, 30, 52] : theme === 'dusk' ? [70, 56, 66] : [78, 82, 96];
  let seed = theme === 'cyber' ? 17 : night ? 11 : 23;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const draw = (kind: 'map' | 'rough' | 'bump') => (g: CanvasRenderingContext2D) => {
    const W = 512;
    seed = theme === 'cyber' ? 17 : night ? 11 : 23;
    // helyta
    g.fillStyle = kind === 'map' ? `rgb(${base[0]},${base[1]},${base[2]})` : kind === 'rough' ? 'rgb(150,150,150)' : 'rgb(128,128,128)';
    g.fillRect(0, 0, W, W);
    // plattor med egen nyans
    for (let y = 0; y < W; y += 128) {
      for (let x = 0; x < W; x += 128) {
        const v = (rnd() - 0.5) * 14;
        g.fillStyle = kind === 'map' ? `rgba(${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${Math.abs(v) / 90})` : 'rgba(0,0,0,0)';
        g.fillRect(x, y, 128, 128);
      }
    }
    // hjulspår: polerade (låg råhet), mörkare
    for (const cx of [128, 384]) {
      for (const dx of [-26, 26]) {
        const gr = g.createLinearGradient(cx + dx - 18, 0, cx + dx + 18, 0);
        const a = kind === 'map' ? 'rgba(0,0,0,' : kind === 'rough' ? 'rgba(20,20,20,' : 'rgba(128,128,128,';
        gr.addColorStop(0, a + '0)');
        gr.addColorStop(0.5, a + (kind === 'rough' ? '0.75)' : '0.32)'));
        gr.addColorStop(1, a + '0)');
        g.fillStyle = gr;
        g.fillRect(cx + dx - 18, 0, 36, W);
      }
    }
    // fogar (tvärgående) med reparationssträngar
    for (let y = 0; y < W; y += 128) {
      g.fillStyle = kind === 'map' ? 'rgba(0,0,0,0.55)' : kind === 'rough' ? 'rgb(235,235,235)' : 'rgb(30,30,30)';
      g.fillRect(0, y, W, 3);
      if (kind === 'bump') {
        g.fillStyle = 'rgb(200,200,200)';
        g.fillRect(0, y + 3, W, 2);
      }
    }
    // oljefläckar och lagningar
    for (let i = 0; i < 9; i++) {
      const x = rnd() * W, y = rnd() * W, r = 10 + rnd() * 30;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, kind === 'rough' ? 'rgba(10,10,10,0.8)' : kind === 'map' ? 'rgba(0,0,0,0.45)' : 'rgba(128,128,128,0.2)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let i = 0; i < 3; i++) {
      const x = rnd() * (W - 90), y = rnd() * (W - 60);
      g.fillStyle = kind === 'map' ? 'rgba(0,0,0,0.25)' : kind === 'bump' ? 'rgb(150,150,150)' : 'rgb(190,190,190)';
      g.fillRect(x, y, 70 + rnd() * 20, 40 + rnd() * 20);
    }
    // korn
    for (let i = 0; i < 5200; i++) {
      const x = rnd() * W, y = rnd() * W, v = Math.floor(rnd() * 255);
      g.fillStyle = kind === 'map' ? `rgba(${v},${v},${v},${rnd() * 0.07})` : `rgba(${v},${v},${v},${0.25 + rnd() * 0.4})`;
      g.fillRect(x, y, 1.5, 1.5);
    }
  };
  return {
    map: canvasTex(512, 512, draw('map')),
    rough: canvasTex(512, 512, draw('rough'), false),
    bump: canvasTex(512, 512, draw('bump'), false),
  };
}

/** Skyddsbarriär: fogar, nitar och varningsränder. */
function barrierSet(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const draw = (bumpK: boolean) => (g: CanvasRenderingContext2D) => {
    const W = 256;
    g.fillStyle = bumpK ? 'rgb(128,128,128)' : '#8d929c';
    g.fillRect(0, 0, W, W);
    // varningsband (v 0.38–0.7 från toppen i texturen)
    g.save();
    g.beginPath();
    g.rect(0, 84, W, 70);
    g.clip();
    g.fillStyle = bumpK ? 'rgb(120,120,120)' : '#14161c';
    g.fillRect(0, 84, W, 70);
    g.fillStyle = bumpK ? 'rgb(150,150,150)' : '#ffc21a';
    for (let x = -80; x < W + 80; x += 44) {
      g.beginPath();
      g.moveTo(x, 154);
      g.lineTo(x + 22, 154);
      g.lineTo(x + 22 + 50, 84);
      g.lineTo(x + 50, 84);
      g.closePath();
      g.fill();
    }
    g.restore();
    // fogar och nitar
    g.fillStyle = bumpK ? 'rgb(35,35,35)' : 'rgba(0,0,0,0.6)';
    g.fillRect(0, 0, 4, W);
    g.fillRect(W / 2, 0, 3, W);
    g.fillRect(0, 160, W, 3);
    g.fillRect(0, 78, W, 3);
    for (let x = 12; x < W; x += 32) for (const y of [20, 60, 180, 230]) {
      g.fillStyle = bumpK ? 'rgb(215,215,215)' : 'rgba(255,255,255,0.35)';
      g.fillRect(x, y, 4, 4);
    }
    // slitage
    for (let i = 0; i < 700; i++) {
      const v = Math.floor(Math.random() * 255);
      g.fillStyle = bumpK ? `rgba(${v},${v},${v},0.3)` : `rgba(${v > 128 ? 255 : 0},${v > 128 ? 255 : 0},${v > 128 ? 255 : 0},${Math.random() * 0.06})`;
      g.fillRect(Math.random() * W, Math.random() * W, 2, 2);
    }
    const sm = g.createLinearGradient(0, 0, 0, W);
    sm.addColorStop(0, 'rgba(0,0,0,0)');
    sm.addColorStop(1, bumpK ? 'rgba(128,128,128,0)' : 'rgba(0,0,0,0.5)');
    g.fillStyle = sm;
    g.fillRect(0, 0, W, W);
  };
  return { map: canvasTex(256, 256, draw(false)), bump: canvasTex(256, 256, draw(true), false) };
}

interface Pal {
  sky: Array<[number, string]>;
  sea: string;
  seaLine: string;
  rock: number[];
  cap: number;
  hill: [number, number];
  cloud: number;
  sunCol: number;
  barL: number;
  barR: number;
  arch: number[];
  accent: number;
}
const PAL: Record<'day' | 'dusk', Pal> = {
  day: {
    sky: [[0, '#2a6fd0'], [0.3, '#5aa0ea'], [0.46, '#a9d2f5'], [0.5, '#eaf5ff'], [0.505, '#bcdcf4'], [1, '#9ec8e8']],
    sea: '#1b86b8', seaLine: '255,255,255',
    rock: [0xd9a066, 0xc4764a, 0xb98a5c, 0xe0b27a], cap: 0x58a05a, hill: [0x86a9c8, 0xbcdcf4], cloud: 0xffffff, sunCol: 0xffe2a0,
    barL: 0xff6a2a, barR: 0x10b8c8, arch: [0xffffff, 0xff6a2a, 0xffffff, 0x10b8c8], accent: 0xffb020,
  },
  dusk: {
    sky: [[0, '#1a0f3c'], [0.3, '#5a2570'], [0.44, '#c4406a'], [0.49, '#ff8a4a'], [0.5, '#ffd08a'], [0.505, '#7a3050'], [1, '#4a2040']],
    sea: '#3a1624', seaLine: '255,150,70',
    rock: [0x5a2a22, 0x7a3a2a, 0x3a2020, 0x8a4a30], cap: 0x3b2a2a, hill: [0x4a2250, 0x9a4060], cloud: 0xff9a70, sunCol: 0xff9a50,
    barL: 0xff3a6a, barR: 0xffb020, arch: [0xffd0a0, 0xff3a6a, 0xffb020, 0xffffff], accent: 0xff9a1f,
  },
};

function roadTextureDay(): THREE.CanvasTexture {
  return canvasTex(512, 512, (g) => {
    g.fillStyle = '#323646';
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 2600; i++) {
      const b = 40 + Math.random() * 50;
      g.fillStyle = `rgba(${b},${b},${b + 10},${Math.random() * 0.35})`;
      g.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
    }
    // sidostreck + kantsten (röd/vit)
    g.fillStyle = '#f4f4f4';
    g.fillRect(36, 0, 8, 512);
    g.fillRect(468, 0, 8, 512);
    for (let y = 0; y < 512; y += 64) {
      g.fillStyle = (y / 64) % 2 ? '#ffffff' : '#ff5a3a';
      g.fillRect(0, y, 22, 64);
      g.fillRect(490, y, 22, 64);
    }
    // mittstreck och körfält
    g.fillStyle = '#ffd23a';
    for (let y = 0; y < 512; y += 128) g.fillRect(250, y + 16, 12, 64);
    g.fillStyle = 'rgba(255,255,255,0.35)';
    for (let y = 0; y < 512; y += 96) {
      g.fillRect(128 - 3, y + 8, 6, 36);
      g.fillRect(384 - 3, y + 8, 6, 36);
    }
  });
}

function skyTextureDay(pal: Pal): THREE.CanvasTexture {
  return canvasTex(8, 512, (g) => {
    const grad = g.createLinearGradient(0, 0, 0, 512);
    for (const [o, c] of pal.sky) grad.addColorStop(o, c);
    g.fillStyle = grad;
    g.fillRect(0, 0, 8, 512);
  });
}

function seaTexture(pal: Pal): THREE.CanvasTexture {
  return canvasTex(256, 256, (g) => {
    g.fillStyle = pal.sea;
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 140; i++) {
      g.strokeStyle = `rgba(${pal.seaLine},${0.05 + Math.random() * 0.18})`;
      g.lineWidth = 1 + Math.random() * 2;
      const x = Math.random() * 256, y = Math.random() * 256, l = 8 + Math.random() * 26;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + l, y + (Math.random() - 0.5) * 3);
      g.stroke();
    }
    g.fillStyle = 'rgba(10,70,120,0.25)';
    for (let i = 0; i < 20; i++) g.fillRect(Math.random() * 256, Math.random() * 256, 30 + Math.random() * 40, 10 + Math.random() * 14);
  });
}

function dashTexture(): THREE.CanvasTexture {
  return canvasTex(8, 64, (g) => {
    g.clearRect(0, 0, 8, 64);
    g.fillStyle = '#fff';
    g.fillRect(0, 6, 8, 36);
  });
}

function wallTexture(): THREE.CanvasTexture {
  return canvasTex(128, 128, (g) => {
    g.clearRect(0, 0, 128, 128);
    const v = g.createLinearGradient(0, 128, 0, 0); // y=128 nederkant (v=0)
    v.addColorStop(0, 'rgba(255,255,255,0.75)');
    v.addColorStop(0.45, 'rgba(255,255,255,0.12)');
    v.addColorStop(0.88, 'rgba(255,255,255,0.18)');
    v.addColorStop(1, 'rgba(255,255,255,1)');
    g.fillStyle = v;
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = 'rgba(0,0,0,0.55)';
    for (let x = 0; x < 128; x += 64) g.fillRect(x, 0, 4, 128);
    g.fillStyle = 'rgba(255,255,255,1)';
    g.fillRect(0, 0, 128, 6);
  });
}

function chevronTexture(flip: boolean): THREE.CanvasTexture {
  return canvasTex(256, 128, (g) => {
    g.clearRect(0, 0, 256, 128);
    g.translate(128, 64);
    if (flip) g.scale(-1, 1);
    g.translate(-128, -64);
    g.lineJoin = 'miter';
    for (let i = 0; i < 3; i++) {
      const x = 40 + i * 62;
      g.strokeStyle = `rgba(255,${150 + i * 30},40,${0.55 + i * 0.22})`;
      g.shadowColor = 'rgba(255,140,30,0.9)';
      g.shadowBlur = 10;
      g.lineWidth = 14;
      g.beginPath();
      g.moveTo(x, 14);
      g.lineTo(x + 48, 64);
      g.lineTo(x, 114);
      g.stroke();
    }
  });
}

function padTexture(): THREE.CanvasTexture {
  return canvasTex(128, 256, (g) => {
    g.clearRect(0, 0, 128, 256);
    const grad = g.createLinearGradient(0, 0, 128, 0);
    grad.addColorStop(0, 'rgba(255,170,30,0)');
    grad.addColorStop(0.5, 'rgba(255,170,30,0.28)');
    grad.addColorStop(1, 'rgba(255,170,30,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 256);
    g.lineWidth = 12;
    g.lineJoin = 'miter';
    for (let i = 0; i < 2; i++) {
      const y = 40 + i * 110;
      g.strokeStyle = i ? 'rgba(255,230,120,1)' : 'rgba(255,170,40,0.95)';
      g.beginPath();
      g.moveTo(14, y + 56);
      g.lineTo(64, y);
      g.lineTo(114, y + 56);
      g.stroke();
    }
    g.strokeStyle = 'rgba(255,200,80,0.9)';
    g.lineWidth = 5;
    g.strokeRect(3, 3, 122, 250);
  });
}

function windowTexture(): THREE.CanvasTexture {
  const r = rng(7);
  // Tunna ljusband per våning med avbrott, i stället för stora rutor → mjukare, mindre "voxel"
  return canvasTex(256, 256, (g) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, 256, 256);
    const floors = 16;
    for (let f = 0; f < floors; f++) {
      const y = f * 16 + 5;
      let x = 0;
      while (x < 256) {
        const len = 12 + Math.floor(r() * 70);
        if (r() < 0.62) {
          const b = 70 + Math.floor(r() * 150);
          g.fillStyle = `rgb(${b},${b},${b})`;
          g.fillRect(x, y, Math.min(len, 256 - x), 3 + (r() < 0.2 ? 2 : 0));
        }
        x += len + 4 + Math.floor(r() * 20);
      }
    }
    // lodräta ljuslister (hörn/pelare)
    for (let i = 0; i < 4; i++) {
      g.fillStyle = 'rgba(255,255,255,0.35)';
      g.fillRect(Math.floor(r() * 250), 0, 2, 256);
    }
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.fillRect(0, 0, 3, 256); // hörnlist (tilear)
  });
}

function beaconTexture(): THREE.CanvasTexture {
  return canvasTex(64, 64, (g) => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.25, 'rgba(255,255,255,0.5)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
  });
}

function checkerTexture(): THREE.CanvasTexture {
  return canvasTex(256, 64, (g) => {
    for (let y = 0; y < 2; y++)
      for (let x = 0; x < 8; x++) {
        g.fillStyle = (x + y) % 2 ? '#05060f' : '#f2f6ff';
        g.fillRect(x * 32, y * 32, 32, 32);
      }
  });
}

function skyTexture(cy = false, mc = false, wt = false, ic = false): THREE.CanvasTexture {
  return canvasTex(8, 512, (g) => {
    const grad = g.createLinearGradient(0, 0, 0, 512);
    if (wt) {
      grad.addColorStop(0, '#010a14');
      grad.addColorStop(0.35, '#03243a');
      grad.addColorStop(0.46, '#0a6a86');
      grad.addColorStop(0.495, '#2affd0');
      grad.addColorStop(0.5, '#c8fff4');
      grad.addColorStop(0.505, '#04283a');
      grad.addColorStop(0.6, '#021a28');
      grad.addColorStop(1, '#010a12');
      g.fillStyle = grad;
      g.fillRect(0, 0, 8, 512);
      return;
    }
    if (ic) {
      grad.addColorStop(0, '#040a1e');
      grad.addColorStop(0.3, '#0c2a4e');
      grad.addColorStop(0.44, '#2a7a9a');
      grad.addColorStop(0.495, '#9ee8ff');
      grad.addColorStop(0.5, '#f0fbff');
      grad.addColorStop(0.505, '#16305a');
      grad.addColorStop(0.6, '#0a1a38');
      grad.addColorStop(1, '#050c20');
      g.fillStyle = grad;
      g.fillRect(0, 0, 8, 512);
      return;
    }
    if (mc) {
      grad.addColorStop(0, '#05070a');
      grad.addColorStop(0.35, '#12161c');
      grad.addColorStop(0.46, '#3a3036');
      grad.addColorStop(0.495, '#a8501c');
      grad.addColorStop(0.5, '#ffa04a');
      grad.addColorStop(0.505, '#1a1412');
      grad.addColorStop(0.6, '#0c0a09');
      grad.addColorStop(1, '#050505');
      g.fillStyle = grad;
      g.fillRect(0, 0, 8, 512);
      return;
    }
    if (cy) {
      grad.addColorStop(0, '#010609');
      grad.addColorStop(0.35, '#04141c');
      grad.addColorStop(0.46, '#0c3844');
      grad.addColorStop(0.495, '#8a4a22');
      grad.addColorStop(0.5, '#ffa030');
      grad.addColorStop(0.505, '#0a1a1c');
      grad.addColorStop(0.6, '#04100f');
      grad.addColorStop(1, '#02080a');
      g.fillStyle = grad;
      g.fillRect(0, 0, 8, 512);
      return;
    }
    grad.addColorStop(0, '#01020a');
    grad.addColorStop(0.35, '#060a24');
    grad.addColorStop(0.46, '#1a1048');
    grad.addColorStop(0.495, '#7a1a8c');
    grad.addColorStop(0.5, '#ff2bb0');
    grad.addColorStop(0.505, '#1a0a30');
    grad.addColorStop(0.6, '#050818');
    grad.addColorStop(1, '#030512');
    g.fillStyle = grad;
    g.fillRect(0, 0, 8, 512);
  });
}

/** Hela scenen utom skeppet. */
let asphT: THREE.Texture | null = null;
/** Fotograferad asfalt (Poly Haven "asphalt_02", CC0): R/B = ljushet kring 0,5, G = råhet. */
function asphaltTex(): THREE.Texture {
  if (!asphT) {
    asphT = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}models/asphalt_dr.webp`);
    asphT.wrapS = asphT.wrapT = THREE.RepeatWrapping;
    asphT.colorSpace = THREE.NoColorSpace;
    asphT.anisotropy = 8;
  }
  return asphT;
}

/** Skum vid klippornas vattenlinje: tätt intill klippan, glesnar utåt i brusiga flak, med svaga ringar som
 *  vandrar utåt (vågor som slår mot klippan). Genomskinligt och belyst, så det följer kvällsljuset. */
function foamMaterial(): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.pvT = emberTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aFoam;\nvarying float vFoam;\nvarying vec2 vFoamW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvFoam = aFoam;\nvFoamW = (modelMatrix * vec4(transformed, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float pvT;
        varying float vFoam;
        varying vec2 vFoamW;
        float fH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float fN(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(fH(i), fH(i + vec2(1.0, 0.0)), f.x), mix(fH(i + vec2(0.0, 1.0)), fH(i + 1.0), f.x), f.y);
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float b = vFoam;
          vec2 q = vFoamW * 0.22;
          float n = fN(q + vec2(pvT * 0.05, 0.0)) * 0.6 + fN(q * 2.7 - vec2(0.0, pvT * 0.08)) * 0.4;
          // tät kant vid klippan som glesnar utåt
          float a = (1.0 - smoothstep(0.0, 0.75, b + (n - 0.5) * 0.5));
          // flak och hål i skummet
          a *= smoothstep(0.3, 0.62, n + (1.0 - b) * 0.25);
          // vågringar som går utåt och tonar bort
          float w = fract(b * 2.2 - pvT * 0.18);
          a += smoothstep(0.82, 1.0, w) * (1.0 - b) * 0.45 * smoothstep(0.35, 0.6, n);
          diffuseColor.a *= clamp(a, 0.0, 0.92);
        }`);
  };
  m.customProgramCacheKey = () => 'coastfoam';
  return m;
}

export class World {
  readonly group = new THREE.Group();
  readonly pads: Pad[] = [];
  /** Boostplattor på sidovägar. */
  readonly branchPads = new Map<Fork, Pad[]>();
  private sky: THREE.Mesh;
  private beacons!: THREE.Points;
  private t = 0;
  private stars: THREE.Points;
  private padTex: THREE.CanvasTexture;
  private padMat: THREE.MeshBasicMaterial | null = null;

  readonly theme: Theme;
  private skyFollow: THREE.Object3D[] = [];
  private sea: THREE.Mesh | null = null;
  /** Vattenyta (Djuphavet): y-nivå i världen, annars null. */
  waterY: number | null = null;
  private waterTex: THREE.CanvasTexture | null = null;
  private waterMesh: THREE.Mesh | null = null;
  private beams: THREE.Mesh[] = [];
  private pbr: THREE.MeshStandardMaterial[] = [];
  private roadMats: THREE.MeshStandardMaterial[] = [];
  private wallTex: Array<[THREE.CanvasTexture, THREE.CanvasTexture]> = [];
  private roadBase = { rough: 0.85, env: 0.5 };
  private skyBase = new THREE.Color(0xffffff);
  /** Kustbanor: var klipporna står (för att kunna byta till Blender-klippor i förhandsversionen). */
  private rockSpots: Array<{ x: number; z: number; rad: number; h: number; baseY: number; seaY: number }> = [];
  private coastRocks: THREE.Mesh | null = null;
  private pillarsMesh: THREE.InstancedMesh | null = null;
  private pillarYaw: number[] = [];
  private barrierMats: THREE.MeshStandardMaterial[] = [];
  private finishBeams: THREE.Mesh[] = [];
  private archMesh: THREE.InstancedMesh | null = null;
  private startArch: THREE.Mesh | null = null;
  private warnArches: THREE.Mesh[] = [];
  private tunnelMats: THREE.MeshBasicMaterial[] = [];
  private tunnelPortals: THREE.Mesh[] = [];
  private finishBanner: THREE.Mesh | null = null;
  private startLights: { lit: { value: number }; go: { value: number } } | null = null;
  private pillarSeaY = 0;
  private citySpots: CitySpot[] = [];
  private cityLife: CityLife | null = null;
  private spireBody: THREE.Mesh | null = null;
  private hillsMesh: THREE.Mesh | null = null;
  private mechMats: THREE.Matrix4[] = [];
  private mechMeshes: THREE.Mesh[] = [];
  private cityMesh: THREE.Mesh | null = null;

  /** Förhandsversion: byt de kantiga klipporna mot Blender-klippor (instansierade, slumpvis vridna). */
  previewRocks(rocks: Map<string, THREE.Mesh[]>): void {
    if (!this.coastRocks || this.group.userData.pvRocks) return;
    this.group.userData.pvRocks = true;
    this.coastRocks.visible = false;
    const stacks = [...rocks.keys()].filter((k) => k.startsWith('stack'));
    const head = [...rocks.keys()].find((k) => k.startsWith('headland'));
    const r = rng(9191);
    const assign = new Map<string, THREE.Matrix4[]>();
    const q = new THREE.Quaternion();
    const yAxis = new THREE.Vector3(0, 1, 0);
    for (const sp of this.rockSpots) {
      const big = head && sp.rad > 105 && sp.h < 120;
      const key = big ? head! : stacks[Math.floor(r() * stacks.length)];
      const ms = rocks.get(key)!;
      const bb = new THREE.Box3();
      for (const m of ms) bb.union(m.geometry.boundingBox!);
      const sz = bb.getSize(new THREE.Vector3());
      const wid = Math.max(sz.x, sz.z);
      const sxz = (2 * sp.rad * (big ? 1.1 : 0.85)) / wid;
      // klipporna (tools/blender rocks2.py) har vattenytan 5 m över nederkanten
      const WL = 5;
      const vis = Math.max(5, sz.y - WL);
      const sy = Math.min(sxz * 1.6, Math.max(sxz * 0.65, sp.h / vis));
      q.setFromAxisAngle(yAxis, r() * Math.PI * 2);
      const y = sp.seaY - WL * sy;
      const m4 = new THREE.Matrix4().compose(new THREE.Vector3(sp.x, y, sp.z), q, new THREE.Vector3(sxz, sy, sxz));
      if (!assign.has(key)) assign.set(key, []);
      assign.get(key)!.push(m4);
    }
    // uppdelat i rutor om 700 m så att klippor utanför bild inte ritas
    const CELL = 700;
    const pos = new THREE.Vector3();
    for (const [key, mats] of assign) {
      const cells = new Map<string, THREE.Matrix4[]>();
      for (const m4 of mats) {
        pos.setFromMatrixPosition(m4);
        const ck = `${Math.floor(pos.x / CELL)},${Math.floor(pos.z / CELL)}`;
        if (!cells.has(ck)) cells.set(ck, []);
        cells.get(ck)!.push(m4);
      }
      for (const list of cells.values()) {
        for (const src of rocks.get(key)!) {
          const im = new THREE.InstancedMesh(src.geometry, src.material, list.length);
          list.forEach((m4, i) => im.setMatrixAt(i, m4));
          im.computeBoundingSphere();
          im.receiveShadow = true;
          this.group.add(im);
        }
      }
    }
  }

  /** Förhandsversion: Blender-skyskrapor på stadens platser i stället för lådorna. */
  previewCity(kit: Map<string, THREE.Mesh[]>, facade: THREE.Material, quality: 'high' | 'low' = 'high'): void {
    if (!this.cityMesh || this.group.userData.pvCity) return;
    this.group.userData.pvCity = true;
    this.cityMesh.visible = false;
    const r = rng(4242);
    const pick = (a: number): string => {
      if (a < 2.6) return 'bld_c';
      if (a > 9) return r() < 0.6 ? 'bld_b' : 'bld_e';
      const m = ['bld_a', 'bld_d', 'bld_e', 'bld_f', 'bld_a', 'bld_b'];
      return m[Math.floor(r() * m.length)];
    };
    const assign = new Map<string, { m: THREE.Matrix4; c: THREE.Color }[]>();
    const q = new THREE.Quaternion();
    const yAxis = new THREE.Vector3(0, 1, 0);
    const neonBoost = new THREE.Color();
    for (const sp of this.citySpots) {
      const key = pick(sp.h / Math.max(sp.w, sp.d));
      const ms = kit.get(key);
      if (!ms) continue;
      const bb = new THREE.Box3();
      for (const m of ms) bb.union(m.geometry.boundingBox!);
      const sz = bb.getSize(new THREE.Vector3());
      const rot = Math.floor(r() * 4);
      const [w, d] = rot % 2 ? [sp.d, sp.w] : [sp.w, sp.d];
      q.setFromAxisAngle(yAxis, (rot * Math.PI) / 2);
      // höjden räknas utan antenn/spira (~12 % av satsens höjd)
      const sy = sp.h / (sz.y * 0.88);
      const m4 = new THREE.Matrix4().compose(new THREE.Vector3(sp.x, sp.base, sp.z), q, new THREE.Vector3(w / sz.x, sy, d / sz.z));
      if (!assign.has(key)) assign.set(key, []);
      assign.get(key)!.push({ m: m4, c: sp.c });
    }
    const neonMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.2, 2.2) });
    for (const [key, list] of assign) {
      for (const src of kit.get(key)!) {
        const isNeon = (src.material as THREE.Material).name === 'neon';
        const im = new THREE.InstancedMesh(src.geometry, isNeon ? neonMat : facade, list.length);
        list.forEach((e, i) => {
          im.setMatrixAt(i, e.m);
          im.setColorAt(i, isNeon ? neonBoost.copy(e.c).multiplyScalar(1 / Math.max(e.c.r, e.c.g, e.c.b, 0.01)) : e.c);
        });
        im.frustumCulled = false;
        this.group.add(im);
      }
    }
    if (this.spireBody) this.spireBody.material = facade;
    // påskägget i Techkvarteret: mitt på den sidoväg som heter så
    const techFork = this.track.forks.find((f) => f.sideKey === 'routeTech');
    let egg: THREE.Vector3 | undefined;
    if (techFork) {
      const fr = makeFrame();
      techFork.track.frameAt(techFork.track.length / 2, fr);
      egg = fr.pos.clone();
    }
    this.cityLife = new CityLife(this.citySpots, quality, this.theme, egg);
    this.group.add(this.cityLife.group);
  }

  get roadMaterials(): THREE.MeshStandardMaterial[] {
    return this.roadMats;
  }

  /** Blöt väg: blankare, mer reflektion och mörkare asfalt. */
  setWet(w: number): void {
    for (const m of this.roadMats) {
      m.roughness = this.roadBase.rough * (1 - 0.72 * w);
      m.envMapIntensity = this.roadBase.env * (1 + 1.3 * w);
      m.color.setScalar(1 - 0.3 * w);
      m.metalness = Math.min(0.8, m.userData.metal + 0.3 * w);
    }
  }

  /** Mulen himmel under regn. */
  setOvercast(k: number): void {
    const m = (this.sky?.material as THREE.MeshBasicMaterial | undefined);
    m?.color.copy(this.skyBase).lerp(new THREE.Color(0x6b7488), k * 0.7);
  }

  /** Förhandsversion: tunnlar med paneler, fogar och lysande ringar där en ljuspuls rusar framåt. */
  previewTunnels(col: number): void {
    for (const m of this.tunnelMats) {
      if (m.userData.pv) continue;
      m.userData.pv = true;
      const U = { pvT: emberTime, pvTunCol: { value: new THREE.Color(col) } };
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, U);
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vTunUv;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvTunUv = uv;');
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', `#include <common>
varying vec2 vTunUv;
uniform float pvT;
uniform vec3 pvTunCol;
float tL(float d, float w) { float aa = fwidth(d) * 1.2 + 1e-4; return 1.0 - smoothstep(w - aa, w + aa, d); }`)
          .replace('#include <color_fragment>', `#include <color_fragment>
float tu = vTunUv.x * 14.0, tv = vTunUv.y;
float seamA = tL(abs(fract(tu + 0.5) - 0.5), 0.02);
float seamL = tL(abs(fract(tv / 4.0 + 0.5) - 0.5) * 4.0, 0.04);
float pid = fract(sin(dot(floor(vec2(tu, tv / 4.0)), vec2(12.9, 78.2))) * 43758.5);
diffuseColor.rgb *= (0.8 + 0.3 * pid) * (1.0 - 0.6 * max(seamA, seamL));
float ring = tL(abs(fract(tv / 16.0 + 0.5) - 0.5) * 16.0, 0.22);
float pulse = pow(fract(tv / 220.0 - pvT * 0.55), 14.0);
float far = 1.0 - smoothstep(0.3, 1.5, fwidth(tv));
diffuseColor.rgb += pvTunCol * ring * (0.9 + 3.5 * pulse) * far + pvTunCol * pulse * 0.25;`);
      };
      m.customProgramCacheKey = () => 'pvtunnel';
      m.needsUpdate = true;
    }
  }

  /** Förhandsversion: bågarna över banan – mörk metallram från Blender med neonlist i bågens färg. */
  previewArches(kit: Map<string, THREE.Mesh[]> | null): void {
    const parts = kit?.get('arch');
    const src = this.archMesh;
    if (!parts || !src || this.group.userData.pvArch) return;
    this.group.userData.pvArch = true;
    const mats: THREE.Matrix4[] = [], cols: THREE.Color[] = [];
    const m4 = new THREE.Matrix4(), c = new THREE.Color();
    for (let i = 0; i < src.count; i++) {
      src.getMatrixAt(i, m4);
      mats.push(m4.clone());
      if (src.instanceColor) src.getColorAt(i, c);
      cols.push(c.clone());
    }
    for (const w of this.warnArches) {
      mats.push(w.matrix.clone());
      cols.push((w.material as THREE.MeshBasicMaterial).color.clone());
      w.visible = false;
    }
    // tunnelportaler: samma båge, uppskalad så den ramar in tunnelmynningen
    const sc = new THREE.Matrix4().makeScale(1.13, 1.06, 1.8);
    for (const w of this.tunnelPortals) {
      mats.push(w.matrix.clone().multiply(sc));
      cols.push((w.material as THREE.MeshBasicMaterial).color.clone());
      w.visible = false;
    }
    src.visible = false;
    if (this.startArch) this.startArch.visible = false;
    const env = this.pbr.find((m) => m.envMap)?.envMap ?? null;
    const frame = new THREE.MeshStandardMaterial({ color: 0x1c2029, metalness: 0.8, roughness: 0.3, envMap: env });
    this.pbr.push(frame);
    const neon = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (const p of parts) {
      const isNeon = (p.material as THREE.Material).name === 'neon';
      const im = new THREE.InstancedMesh(p.geometry, isNeon ? neon : frame, mats.length);
      mats.forEach((mm, i) => {
        im.setMatrixAt(i, mm);
        if (isNeon) im.setColorAt(i, cols[i].clone().multiplyScalar(2.2));
      });
      im.castShadow = !isNeon;
      im.computeBoundingSphere();
      this.group.add(im);
    }
  }

  /** Förhandsversion: boostplattor som energifält – pilar som strömmar framåt, glödande ram och skanningslinje. */
  previewPads(col: number): void {
    const m = this.padMat;
    if (!m || m.userData.pv) return;
    m.userData.pv = true;
    m.map = null;
    m.color.set(col);
    const U = { pvT: emberTime };
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPadUv;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvPadUv = uv;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec2 vPadUv;
uniform float pvT;
float pL(float d, float w) { float aa = fwidth(d) * 1.2 + 1e-4; return 1.0 - smoothstep(w - aa, w + aa, d); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
// u tvärs (0..1, 8 m), v längs (0..1, 16 m) – v ökar framåt
float px = (vPadUv.x - 0.5) * 8.0, py = vPadUv.y * 16.0;
float ax = abs(px);
float frame = max(pL(abs(ax - 3.8), 0.08), pL(abs(py - 0.1), 0.08) + pL(abs(py - 15.9), 0.08));
float c = fract((py + ax * 0.75) / 3.2 - pvT * 1.6);
float chev = pL(abs(c - 0.5) * 3.2, 0.32) * step(ax, 3.4);
float trail = smoothstep(0.0, 0.5, c) * (1.0 - smoothstep(0.5, 0.55, c)) * step(ax, 3.4) * 0.35;
float fill = 0.12 + 0.08 * sin(py * 0.8 - pvT * 9.0);
float scan = pL(abs(fract(pvT * 0.7) * 16.0 - py), 0.25) * 0.8;
float a = clamp(frame * 1.2 + chev * 1.6 + trail + fill + scan, 0.0, 2.2);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), chev * 0.35) * a;`);
    };
    m.customProgramCacheKey = () => 'pvpad';
    m.needsUpdate = true;
  }

  /** Förhandsversion: start/mål-portal från Blender med displayfält och startljus. */
  previewGate(kit: Map<string, THREE.Mesh[]> | null, neon: number): void {
    const parts = kit?.get('gate');
    if (!parts || this.group.userData.pvGate) return;
    this.group.userData.pvGate = true;
    const f = makeFrame();
    this.track.frameAt(0, f);
    const basis = new THREE.Matrix4().makeBasis(f.right, f.up, f.tan.clone().negate()).setPosition(f.pos);
    for (const b of this.finishBeams) b.visible = false;
    const env = this.pbr.find((m) => m.envMap)?.envMap ?? null;
    const lit = { value: 0 }, go = { value: 0 };
    this.startLights = { lit, go };
    const look: Record<string, () => THREE.Material> = {
      frame: () => new THREE.MeshStandardMaterial({ color: 0x1a1e26, metalness: 0.8, roughness: 0.32, envMap: env }),
      armor: () => new THREE.MeshStandardMaterial({ color: 0xb8c0cc, metalness: 0.4, roughness: 0.35, envMap: env }),
      display: () => new THREE.MeshBasicMaterial({ color: 0x05060f }),
      neon: () => new THREE.MeshBasicMaterial({ color: new THREE.Color(neon).multiplyScalar(2.4) }),
      lamp: () => {
        const m = new THREE.MeshBasicMaterial({ color: 0xffffff });
        m.onBeforeCompile = (sh) => {
          sh.uniforms.pvLit = lit;
          sh.uniforms.pvGo = go;
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vLampX;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLampX = position.x;');
          sh.fragmentShader = sh.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying float vLampX;\nuniform float pvLit, pvGo;')
            .replace('#include <color_fragment>', `#include <color_fragment>
float li = floor(vLampX / 2.3 + 2.5);
vec3 lc = pvGo > 0.5 ? vec3(0.2, 3.0, 0.6) : (li < pvLit ? vec3(3.2, 0.12, 0.08) : vec3(0.08, 0.02, 0.02));
diffuseColor.rgb = lc;`);
        };
        m.customProgramCacheKey = () => 'pvstartlamp';
        return m;
      },
    };
    for (const src of parts) {
      const name = (src.material as THREE.Material).name;
      const mat = (look[name] ?? look.frame)();
      if ((mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) this.pbr.push(mat as THREE.MeshStandardMaterial);
      const m = new THREE.Mesh(src.geometry, mat);
      m.matrixAutoUpdate = false;
      m.matrix.copy(basis);
      m.castShadow = name === 'frame' || name === 'armor';
      this.group.add(m);
    }
    // skylten in i displayfältet framtill (bredd 25 m, höjd 2,6 m)
    const bn = this.finishBanner;
    if (bn) {
      const sc = new THREE.Matrix4().makeScale(25 / (TRACK_WIDTH + 2), 2.6 / 4.2, 1);
      const pos = f.pos.clone().addScaledVector(f.up, 17.6).addScaledVector(f.tan, -1.84);
      bn.matrix.makeBasis(f.right, f.up, f.tan.clone().negate()).setPosition(pos).multiply(sc);
    }
  }

  /** Startljusen: antal röda (0–5) eller grönt. */
  setStartLights(n: number, green: boolean): void {
    if (!this.startLights) return;
    this.startLights.lit.value = n;
    this.startLights.go.value = green ? 1 : 0;
  }

  /** Förhandsversion: räcken i mörk metall med neonlist på toppen och löpljus som jagar framåt. */
  previewBarriers(cols: [number, number]): void {
    for (const m of this.barrierMats) {
      if (m.userData.pvBar) continue;
      m.userData.pvBar = true;
      m.map = null;
      m.bumpMap = null;
      m.color.setHex(0xffffff);
      m.metalness = 0.75;
      m.roughness = 0.32;
      const col = new THREE.Color(m.userData.side === -1 ? cols[0] : cols[1]);
      const U = { pvBarCol: { value: col }, pvT: emberTime };
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, U);
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec2 vBarUv;')
          .replace('#include <uv_vertex>', '#include <uv_vertex>\nvBarUv = uv;');
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', `#include <common>
varying vec2 vBarUv;
uniform vec3 pvBarCol;
uniform float pvT;
float bLine(float d, float w) { float aa = fwidth(d) * 1.2 + 1e-4; return 1.0 - smoothstep(w - aa, w + aa, d); }`)
          .replace('#include <map_fragment>', `#include <map_fragment>
// u: meter/8 längs banan, v: 0..1 över profilen (0–.25 nedre lutning, .25–.5 övre, .5–.75 topp, .75–1 baksida)
float bu = vBarUv.x * 8.0, bv = vBarUv.y;
float seg = abs(fract(bu / 4.0 + 0.5) - 0.5) * 4.0;
float seamB = bLine(seg, 0.03);
float face = step(bv, 0.5);
diffuseColor.rgb *= vec3(0.16, 0.17, 0.2) * (1.0 - 0.6 * seamB) * (0.85 + 0.15 * face);
// neonlist längs toppen och en tunn glödlinje i fogen mellan lutningarna
float topStrip = bLine(abs(bv - 0.625), 0.06);
float midLine = bLine(abs(bv - 0.25), 0.012);
// löpljus: korta ljuspunkter var fjärde meter som tänds i en våg framåt
float lamp = bLine(length(vec2(seg * 1.0, (bv - 0.38) * 2.2)), 0.16);
float chase = pow(fract(bu / 48.0 - pvT * 1.4), 10.0);
float far = 1.0 - smoothstep(0.25, 1.0, fwidth(bu));
vec3 barGlow = pvBarCol * (topStrip * 2.4 + midLine * 0.9 * far) + mix(pvBarCol, vec3(1.0), 0.5) * lamp * (0.35 + 3.0 * chase) * far;`)
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += barGlow;');
      };
      m.customProgramCacheKey = () => 'pvbarrier';
      m.needsUpdate = true;
    }
  }

  /** Förhandsversion: futuristisk vägbana – kompositplattor med fogar, neonkanter, LED-stift och pilmarkering i mitten. */
  previewRoad(cols: [number, number], base: number, hex = false, trackLen = 8000, photo = 0): void {
    if (hex) return this.previewHexRoad(cols, base, trackLen);
    for (const m of this.roadMats) {
      if (m.userData.pvRoad) continue;
      m.userData.pvRoad = true;
      m.map = null;
      m.emissiveMap = null;
      m.emissive.setHex(0x000000);
      const prev = m.onBeforeCompile;
      const U = {
        pvRoadA: { value: new THREE.Color(cols[0]) },
        pvRoadB: { value: new THREE.Color(cols[1]) },
        pvRoadBase: { value: new THREE.Color(base) },
        pvT: emberTime,
        pvAsph: { value: photo ? asphaltTex() : null },
        pvAsphK: { value: photo },
      };
      m.onBeforeCompile = (sh, r) => {
        prev.call(m, sh, r);
        Object.assign(sh.uniforms, U);
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec2 vRoadUv;')
          .replace('#include <uv_vertex>', '#include <uv_vertex>\nvRoadUv = uv;');
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', `#include <common>
varying vec2 vRoadUv;
uniform vec3 pvRoadA, pvRoadB, pvRoadBase;
uniform float pvT;
uniform sampler2D pvAsph;
uniform float pvAsphK;
${photo ? '#define PV_ASPH' : ''}
float rH(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
// mjuk linje med kantutjämning: avstånd d, halv bredd w
float rLine(float d, float w) { float aa = fwidth(d) * 1.2 + 1e-4; return 1.0 - smoothstep(w - aa, w + aa, d); }`)
          .replace('#include <map_fragment>', `#include <map_fragment>
float rx = (vRoadUv.x - 0.5) * ${TRACK_WIDTH.toFixed(1)};
float ry = vRoadUv.y * ${TRACK_WIDTH.toFixed(1)};
float ax = abs(rx);
// plattor: två längsgående halvor, tvärfogar var 8:e meter, egen nyans per platta
vec2 pid = vec2(step(0.0, rx), floor(ry / 8.0));
float tint = 0.9 + 0.2 * rH(pid);
float seam = max(rLine(abs(fract(ry / 8.0 + 0.5) - 0.5) * 8.0, 0.035), rLine(ax, 0.03) * step(1.6, 99.0));
// tunna ytter-/inre kantlinjer och LED-stift mellan körfälten
float edgeL = rLine(abs(rx + 12.25), 0.22), edgeR = rLine(abs(rx - 12.25), 0.22);
float innerL = rLine(abs(rx + 11.55), 0.05) * step(0.35, fract(ry / 3.0));
float innerR = rLine(abs(rx - 11.55), 0.05) * step(0.35, fract(ry / 3.0));
vec2 sq = vec2(abs(ax - 6.4), abs(fract(ry / 4.0 + 0.5) - 0.5) * 4.0);
float stud = rLine(length(sq), 0.11);
// mitten: två tunna skenor + pilar som pekar framåt och vandrar långsamt
float rails = rLine(abs(ax - 0.95), 0.045);
float ch = fract((ry + ax * 0.9 - pvT * 3.0) / 7.0);
float chev = rLine(abs(ch - 0.04) * 7.0, 0.16) * (1.0 - smoothstep(0.7, 0.85, ax));
float aaFar = 1.0 - smoothstep(0.12, 0.6, fwidth(ry));
diffuseColor.rgb *= pvRoadBase * tint * (1.0 - 0.55 * seam);
vec3 roadGlow = pvRoadA * (edgeL * 2.2 + innerL * 1.2) + pvRoadB * (edgeR * 2.2 + innerR * 1.2)
  + vec3(0.85, 0.95, 1.0) * (rails * 0.9 + stud * 2.6 * aaFar)
  + mix(pvRoadA, pvRoadB, 0.5) * chev * 1.6 * aaFar;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02), clamp(edgeL + edgeR + rails + chev, 0.0, 1.0) * 0.6);
#ifdef PV_ASPH
// fotograferad asfalt (Poly Haven, CC0) i plattorna: korn, fläckar och råhet; två skalor mot upprepning
vec2 aUv = vec2(rx, ry) / 3.5;
vec4 asp = mix(texture2D(pvAsph, aUv), texture2D(pvAsph, aUv * 0.21 + 0.37), 0.35);
diffuseColor.rgb *= mix(1.0, asp.r * 2.0, 0.6);
#endif`)
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += roadGlow;')
          .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
#ifdef PV_ASPH
float pvMirRough = roughnessFactor; // spegeln får vägens jämna råhet, inte asfaltens korn (kornet gav glitter av himlen i motljus)
roughnessFactor = clamp(roughnessFactor * mix(1.0, 0.55 + 0.6 * asp.g, aaFar * pvAsphK), 0.1, 1.0);
#endif`)
          .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
#ifdef PV_ASPH
{
  // relief ur asfaltens ljushet (som bumpmap), tonas bort på avstånd där den bara skulle flimra
  // i flackt motljus blir reliefen pixelbrus som glittrar: tona bort den när blicken stryker längs vägen,
  // och längre bort blir den pixelbrus som glittrar i motljus: bara nära skeppet
  float graze = smoothstep(0.08, 0.4, abs(dot(normal, normalize(vViewPosition)))) * (1.0 - smoothstep(5.0, 16.0, length(vViewPosition)));
  vec2 dH = vec2(dFdx(asp.b), dFdy(asp.b)) * 0.35 * graze * aaFar * aaFar * max(pvAsphK * 2.0 - 1.0, 0.0);
  vec3 sX = dFdx(-vViewPosition), sY = dFdy(-vViewPosition);
  vec3 r1 = cross(sY, normal), r2 = cross(normal, sX);
  float det = dot(sX, r1) * faceDirection;
  normal = normalize(abs(det) * normal - sign(det) * (dH.x * r1 + dH.y * r2));
}
#endif`);
      };
      m.customProgramCacheKey = () => 'roadmirror_pvroad' + (photo ? '_asph2' : '');
      m.needsUpdate = true;
    }
  }

  /** Förhandsversion (Kaiten Tokyo): blank sexkantsväg vars fogar tänds av vandrande ljusstreck; färgen skiftar per del av banan. */
  previewHexRoad(cols: [number, number], base: number, trackLen: number): void {
    const SEC = [0xff3ab4, 0x29e8ff, 0x9a5cff, 0xffc23a, 0x5aff9a, 0xff5a3a];
    // ett helt antal färgdelar per varv, så att skarven vid mål inte syns
    const nSec = Math.max(4, Math.round(trackLen / 1400));
    for (const m of this.roadMats) {
      if (m.userData.pvRoad) continue;
      m.userData.pvRoad = true;
      m.map = null;
      m.emissiveMap = null;
      m.emissive.setHex(0x000000);
      m.roughness = 0.38;
      m.metalness = 0.25;
      this.roadBase = { rough: 0.38, env: 0.55 };
      m.envMapIntensity = this.roadBase.env;
      m.userData.metal = 0.25;
      const prev = m.onBeforeCompile;
      const U = {
        pvRoadA: { value: new THREE.Color(cols[0]) },
        pvRoadB: { value: new THREE.Color(cols[1]) },
        pvRoadBase: { value: new THREE.Color(base) },
        pvSec: { value: SEC.map((c) => new THREE.Color(c)) },
        pvSecN: { value: nSec },
        pvLen: { value: trackLen },
        pvT: emberTime,
        pvAsph: { value: asphaltTex() },
      };
      m.onBeforeCompile = (sh, r) => {
        prev.call(m, sh, r);
        Object.assign(sh.uniforms, U);
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec2 vRoadUv;')
          .replace('#include <uv_vertex>', '#include <uv_vertex>\nvRoadUv = uv;');
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', `#include <common>
varying vec2 vRoadUv;
uniform vec3 pvRoadA, pvRoadB, pvRoadBase;
uniform vec3 pvSec[6];
uniform float pvSecN, pvLen, pvT;
uniform sampler2D pvAsph;
float hH(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float hLine(float d, float w) { float aa = fwidth(d) * 1.2 + 1e-4; return 1.0 - smoothstep(w - aa, w + aa, d); }
vec3 secCol(float s) {
  float u = fract(s / pvLen) * pvSecN;
  float i = floor(u), f = smoothstep(0.82, 1.0, fract(u));
  int a = int(mod(i, 6.0)), b = int(mod(i + 1.0, 6.0));
  vec3 ca = pvSec[0], cb = pvSec[0];
  for (int k = 0; k < 6; k++) { if (k == a) ca = pvSec[k]; if (k == b) cb = pvSec[k]; }
  return mix(ca, cb, f);
}`)
          .replace('#include <map_fragment>', `#include <map_fragment>
float rx = (vRoadUv.x - 0.5) * ${TRACK_WIDTH.toFixed(1)};
float ry = vRoadUv.y * ${TRACK_WIDTH.toFixed(1)};
float ax = abs(rx);
// sexkantsrutnät (flat-topp), cellstorlek ≈ 2.6 m
vec2 hp = vec2(rx, ry) / 1.5;
const vec2 HS = vec2(1.0, 1.7320508);
vec2 ga = mod(hp, HS) - HS * 0.5;
vec2 gb = mod(hp - HS * 0.5, HS) - HS * 0.5;
vec2 gv = dot(ga, ga) < dot(gb, gb) ? ga : gb;
vec2 cid = hp - gv;
float hd = max(dot(abs(gv), normalize(HS)), abs(gv.x));
float edgeD = (0.5 - hd) * 1.5; // avstånd till fogen i meter
float seamW = hLine(edgeD, 0.045);
float rnd = hH(cid);
vec3 sc = secCol(ry);
// 1) löpare: korta ljuspulser som rusar framåt längs fogarna (snabbare än skeppen),
//    glest och slumpvis per fil; vissa glider snett åt sidan medan de springer
float lit = 0.0;
const float SG = 220.0, RV = 360.0;
float seg = floor(ry / SG), ly = ry - seg * SG;
float lane0 = floor(hp.x);
float seamR = hLine(edgeD, 0.06);
for (int k = -1; k <= 1; k++) {
  float ln = lane0 + float(k);
  float h0 = hH(vec2(ln, seg));
  float run = pvT * RV / SG + h0 * 7.0;
  float cyc = floor(run);
  float h1 = hH(vec2(ln + cyc * 3.1, seg - cyc * 1.7));
  float act = step(0.7, h1);
  float headY = fract(run) * SG * 1.25 - SG * 0.12;
  float d = headY - ly; // >0 bakom huvudet
  float trail = smoothstep(-0.6, 0.0, d) * exp(-max(d, 0.0) / 14.0);
  float dir = h1 > 0.91 ? 1.0 : (h1 > 0.82 ? -1.0 : 0.0); // ibland snett
  float cx = ln + 0.5 + dir * (ly / SG) * 1.6;
  float lm = 1.0 - smoothstep(0.35, 0.8, abs(hp.x - cx));
  lit += act * trail * lm * (1.0 + 2.5 * exp(-max(d, 0.0) / 4.0));
}
lit *= seamR * 5.0;
// 2) sällsynt svag våg framåt
float wave = exp(-pow((fract((ry - pvT * 300.0) / 900.0) - 0.5) * 18.0, 2.0)) * step(0.6, hH(vec2(floor((ry - pvT * 300.0) / 900.0), 3.0)));
// 3) nästan släckt grundglöd i fogarna
float edgeFade = smoothstep(4.0, 12.0, ax);
float aaFar = 1.0 - smoothstep(0.15, 0.7, fwidth(ry));
lit = (lit + seamW * (0.03 + 0.07 * edgeFade + 0.6 * wave * (0.3 + 0.7 * rnd))) * aaFar + seamW * 0.02;
// ytterkanter (läsbarhet) i spelets kantfärger
float edgeL = hLine(abs(rx + 12.25), 0.22), edgeR = hLine(abs(rx - 12.25), 0.22);
float tint = 0.85 + 0.3 * rnd;
diffuseColor.rgb *= pvRoadBase * tint * (1.0 - 0.6 * seamW);
// fotograferad asfalt i plattorna (korn och fläckar), utan relief så att neonet inte glittrar
vec2 aUv = vec2(rx, ry) / 3.5;
vec4 asp = mix(texture2D(pvAsph, aUv), texture2D(pvAsph, aUv * 0.21 + 0.37), 0.35);
diffuseColor.rgb *= mix(1.0, asp.r * 2.0, 0.6);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02), clamp(edgeL + edgeR, 0.0, 1.0) * 0.6);
vec3 roadGlow = sc * lit + pvRoadA * edgeL * 2.2 + pvRoadB * edgeR * 2.2;`)
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += roadGlow;');
      };
      m.customProgramCacheKey = () => 'roadmirror_pvhex2_asph';
      m.needsUpdate = true;
    }
  }

  /** Förhandsversion: Blender-roboten (hård yta) på robotarnas platser i Titanverket. */
  previewMecha(kit: Map<string, THREE.Mesh[]>, env: THREE.Texture | null): void {
    if (this.group.userData.pvMecha || !this.mechMats.length) return;
    const parts = kit.get('mech');
    if (!parts) return;
    this.group.userData.pvMecha = true;
    for (const m of this.mechMeshes) m.visible = false;
    const look: Record<string, { c: number; metal: number; rough: number; glow?: boolean }> = {
      armor_white: { c: 0xe6ebf2, metal: 0.25, rough: 0.38 },
      armor_orange: { c: 0xff8a30, metal: 0.3, rough: 0.4 },
      armor_grey: { c: 0x8d98a6, metal: 0.55, rough: 0.36 },
      steel: { c: 0x3a414c, metal: 0.85, rough: 0.3 },
      dark: { c: 0x15181d, metal: 0.6, rough: 0.5 },
      glow_cyan: { c: 0x9ae0ff, metal: 0, rough: 1, glow: true },
      glow_amber: { c: 0xff9a4a, metal: 0, rough: 1, glow: true },
    };
    for (const src of parts) {
      const name = (src.material as THREE.Material).name;
      const L = look[name] ?? look.armor_grey;
      const mat = L.glow
        ? new THREE.MeshBasicMaterial({ color: new THREE.Color(L.c).multiplyScalar(2.6) })
        : new THREE.MeshStandardMaterial({ color: L.c, metalness: L.metal, roughness: L.rough, envMap: env, envMapIntensity: 1.3, emissive: 0x262b36, emissiveIntensity: 1 });
      if (!L.glow) {
        // slitna stålplåtar i fotoformat; roboten är jättelik, så plåtarna skalas upp
        photoSurface(mat as THREE.MeshStandardMaterial, { ...METAL_PLATE, scale: 5, k: 1, con: 2.2, key: 'mech' });
        this.pbr.push(mat as THREE.MeshStandardMaterial);
        this.mechArmor.push({ mat: mat as THREE.MeshStandardMaterial, kind: name });
      }
      const im = new THREE.InstancedMesh(src.geometry, mat, this.mechMats.length);
      this.mechMats.forEach((m4, i) => im.setMatrixAt(i, m4));
      im.frustumCulled = false;
      this.group.add(im);
    }
  }

  /** Förhandsversion, Glödklyftan: taffelberg vid horisonten, glödklippor och neon i skymningsfärger. */
  previewDusk(rocks: Map<string, THREE.Mesh[]> | null): void {
    if (this.group.userData.pvDusk) return;
    this.group.userData.pvDusk = true;
    this.previewPillarNeon([0xff3a6a, 0xffb020]);
    if (rocks) this.previewRocks(rocks);
    if (!this.hillsMesh) return;
    this.hillsMesh.visible = false;
    const r = rng(5150);
    const rings = [
      { R: 2480, lo: 60, hi: 330, c0: 0x3a1838, c1: 0x8a3a58, k: 7 },
      { R: 2300, lo: 20, hi: 200, c0: 0x1e0c22, c1: 0x5a2238, k: 11 },
    ];
    const N = 720;
    for (const ring of rings) {
      const ph = Array.from({ length: 6 }, () => r() * Math.PI * 2);
      const pos: number[] = [], col: number[] = [], idx: number[] = [];
      const c0 = new THREE.Color(ring.c0), c1 = new THREE.Color(ring.c1);
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2;
        let n = 0;
        for (let k = 0; k < 6; k++) n += Math.sin(a * (ring.k + k * 3.7) + ph[k]) / (1 + k * 0.8);
        n = n * 0.35 + 0.5;
        // taffelberg: platta toppar, branta sidor, avsatser
        const step = (x: number, e: number): number => Math.min(1, Math.max(0, (x - e) / 0.035));
        const h = ring.lo + (ring.hi - ring.lo) * (0.55 * step(n, 0.5) + 0.3 * step(n, 0.62) + 0.15 * step(n, 0.72)) + 8 * Math.sin(a * 97 + ph[0]);
        const x = Math.cos(a) * ring.R, z = Math.sin(a) * ring.R;
        pos.push(x, -80, z, x, h, z);
        const top = c1.clone().lerp(c0, 0.35 * (1 - h / ring.hi));
        col.push(c0.r, c0.g, c0.b, top.r, top.g, top.b);
        if (i < N) {
          const b = i * 2;
          idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      geo.setIndex(idx);
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide, depthWrite: false }));
      m.frustumCulled = false;
      m.renderOrder = -5;
      m.userData.off = new THREE.Vector3(0, 0, 0);
      this.skyFollow.push(m);
      this.group.add(m);
    }
  }

  /** Förhandsversion: brostöttor från Blender (fundament + pelare + brohuvud) i stället för lådor. */
  private pvPillarKit: Map<string, THREE.Mesh[]> | null = null;
  setPillarKit(kit: Map<string, THREE.Mesh[]> | null): void {
    this.pvPillarKit = kit;
  }
  private previewPillars(cols: number[]): boolean {
    const p = this.pillarsMesh, kit = this.pvPillarKit;
    if (!p || !kit || p.userData.pv) return !!p?.userData.pv;
    const foot = kit.get('pil_foot'), shaft = kit.get('pil_shaft'), cap = kit.get('pil_cap');
    if (!foot || !shaft || !cap) return false;
    p.userData.pv = true;
    p.visible = false;
    const env = this.pbr.find((m) => m.envMap)?.envMap ?? null;
    const concrete = new THREE.MeshStandardMaterial({ color: 0x7d838c, roughness: 0.72, metalness: 0.05, envMap: env, envMapIntensity: 0.6 });
    const metal = new THREE.MeshStandardMaterial({ color: 0x2c3138, roughness: 0.38, metalness: 0.75, envMap: env, envMapIntensity: 1.1 });
    const neon = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    this.pbr.push(concrete, metal);
    const n = p.count, sea = this.pillarSeaY;
    const mats: Record<string, THREE.Matrix4[]> = { foot: [], shaft: [], cap: [] };
    const m = new THREE.Matrix4(), pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    const Y = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < n; i++) {
      p.getMatrixAt(i, m);
      m.decompose(pos, q, sc);
      const top = pos.y + sc.y / 2;
      const yaw = this.pillarYaw[i] ?? 0;
      const qq = new THREE.Quaternion().setFromAxisAngle(Y, yaw);
      const capH = Math.min(1, Math.max(0.3, (top - sea - 6) / 6.5));
      mats.foot.push(new THREE.Matrix4().compose(new THREE.Vector3(pos.x, sea - 1.2, pos.z), qq, new THREE.Vector3(1, 1, 1)));
      const s0 = sea + 2, s1 = top - 6.5 * capH + 0.3;
      if (s1 > s0) mats.shaft.push(new THREE.Matrix4().compose(new THREE.Vector3(pos.x, s0, pos.z), qq, new THREE.Vector3(1, s1 - s0, 1)));
      mats.cap.push(new THREE.Matrix4().compose(new THREE.Vector3(pos.x, top, pos.z), qq, new THREE.Vector3(1, capH, 1)));
    }
    const c0 = new THREE.Color(cols[0]).multiplyScalar(2.4), c1 = new THREE.Color(cols[1]).multiplyScalar(2.4);
    const add = (parts: THREE.Mesh[], list: THREE.Matrix4[]) => {
      for (const src of parts) {
        const name = (src.material as THREE.Material).name;
        const mat = name === 'neon' ? neon : name === 'metal' ? metal : concrete;
        const im = new THREE.InstancedMesh(src.geometry, mat, list.length);
        list.forEach((mm, i) => {
          im.setMatrixAt(i, mm);
          if (mat === neon) im.setColorAt(i, i % 2 ? c1 : c0);
        });
        im.castShadow = mat !== neon;
        im.receiveShadow = mat !== neon;
        im.computeBoundingSphere();
        this.group.add(im);
      }
    };
    add(foot, mats.foot);
    add(shaft, mats.shaft);
    add(cap, mats.cap);
    return true;
  }

  /** Förhandsversion: neonringar högst upp på pelarna under vägen. */
  private previewPillarNeon(cols = [0x19e6ff, 0xff2bd6]): void {
    if (this.previewPillars(cols)) return;
    const p = this.pillarsMesh;
    if (!p) return;
    const geo = new THREE.BoxGeometry(3.7, 0.35, 3.7);
    for (let c = 0; c < 2; c++) {
      const idx: number[] = [];
      for (let i = c; i < p.count; i += 2) idx.push(i);
      const im = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(cols[c]).multiplyScalar(2.4), fog: false }), idx.length);
      const m = new THREE.Matrix4(), pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
      idx.forEach((i, k) => {
        p.getMatrixAt(i, m);
        m.decompose(pos, q, sc);
        // två ringar: strax under vägen och en bit ner
        pos.y += sc.y / 2 - 2.2;
        im.setMatrixAt(k, new THREE.Matrix4().compose(pos, q, new THREE.Vector3(1, 1, 1)));
      });
      im.frustumCulled = false;
      this.group.add(im);
    }
  }

  /** Förhandsversion: dölj den målade himlen (HDR-himlen tar över), disa bergen mot horisonten och slå på skuggor. */
  previewLook(_horizon: THREE.Color, _sun: THREE.Vector3): void {
    if (this.group.userData.pvLook) return;
    this.group.userData.pvLook = true;
    this.previewPillarNeon();
    if (this.sky) this.sky.visible = false;
    for (const o of this.skyFollow) {
      // målade berg och moln: HDR-himlen har egen horisont
      o.visible = false;
    }
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || this.skyFollow.includes(m)) return;
      const mat = m.material as THREE.Material;
      if ((mat as THREE.MeshStandardMaterial).isMeshStandardMaterial || (mat as THREE.MeshLambertMaterial).isMeshLambertMaterial) m.receiveShadow = true;
      if ((m as THREE.InstancedMesh).isInstancedMesh && (mat as THREE.MeshLambertMaterial).isMeshLambertMaterial) m.castShadow = true;
      // klippor: lite dämpade i det starkare solljuset
      if ((mat as THREE.MeshLambertMaterial).isMeshLambertMaterial && (mat as THREE.MeshLambertMaterial).vertexColors) (mat as THREE.MeshLambertMaterial).color.setScalar(0.74);
    });
    this.previewSea(0x03141e, 0.11);
  }

  /** Förhandsversion: fotohimmel bakom de målade bergen. Den målade himlen, solen och molnen döljs. */
  previewSkyPhoto(): void {
    if (this.sky) this.sky.visible = false;
    for (const o of this.skyFollow) if ((o as THREE.Sprite).isSprite) o.visible = false;
  }

  /** Förhandsversion: riktigt hav – PBR-yta som speglar himlen, vågor i shadern, solglitter. */
  previewSea(deep: number, rough: number, env: THREE.Texture | null | false = null, tint = 0x05171a): void {
    const sea = this.sea;
    if (!sea || sea.userData.pv) return;
    sea.userData.pv = true;
    const mat = new THREE.MeshStandardMaterial({ color: deep, roughness: rough, metalness: 0, envMap: env === false ? null : env ?? this.pbr.find((m) => m.envMap)?.envMap ?? null, envMapIntensity: 0.65 });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.pvT = emberTime;
      sh.uniforms.pvSeaTint = { value: new THREE.Color(tint) };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSeaW;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvSeaW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec3 vSeaW;
uniform float pvT;
uniform vec3 pvSeaTint;
// summa av riktade vågor: lutning (dh/dx, dh/dz); korta vågor tonas ut på avstånd så de inte flimrar
vec2 seaGrad(vec2 p, float fade) {
  vec2 g = vec2(0.0);
  float a = 1.0, f = 0.035;
  for (int i = 0; i < 9; i++) {
    float fi = float(i);
    float an = fi * 2.39996 + 0.4 + sin(fi * 7.3) * 0.5;
    vec2 d = vec2(cos(an), sin(an));
    float ph = dot(d, p) * f + pvT * (0.9 + fi * 0.35) + fi * 1.7;
    float w = a * f * (i < 3 ? 1.0 : fade);
    // skarpare toppar: lutningen av en spetsigare våg
    float c = cos(ph), sn = sin(ph);
    g += d * c * w * (1.0 + 0.6 * sn);
    a *= 0.7; f *= 1.47;
  }
  return g;
}`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  float dist = length(vSeaW - cameraPosition);
  float fade = 1.0 - smoothstep(120.0, 900.0, dist);
  vec2 sg = seaGrad(vSeaW.xz, fade) * 6.5 * (0.35 + 0.65 * fade);
  vec3 nW = normalize(vec3(-sg.x, 1.0, -sg.y));
  normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);
}`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.24, smoothstep(150.0, 1100.0, length(vSeaW - cameraPosition)));`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{
  // ljuset som tränger in i vågtopparna: svag turkos ton när man ser snett mot vattnet
  vec3 vdir = normalize(cameraPosition - vSeaW);
  float glance = 1.0 - clamp(vdir.y, 0.0, 1.0);
  totalEmissiveRadiance += pvSeaTint * (0.3 + 0.7 * glance * glance);
}`);
    };
    mat.customProgramCacheKey = () => 'pvsea';
    (sea.material as THREE.Material).dispose();
    sea.material = mat;
    sea.receiveShadow = false;
    this.pbr.push(mat);
  }

  /** The Deep i förhandsversionen har en egen vattenyta. */
  hideWaterPlane(): void {
    if (this.waterMesh) this.waterMesh.visible = false;
  }

  /** Miljöreflektioner för vägen och barriärerna. */
  setEnv(tex: THREE.Texture): void {
    for (const m of this.pbr) {
      m.envMap = tex;
      m.needsUpdate = true;
    }
  }

  constructor(readonly track: Track, quality: 'high' | 'low') {
    const g = this.group;
    const theme = (this.theme = track.def.theme);
    const day = !isNight(theme);
    const cy = theme === 'cyber';
    const mc = theme === 'mecha';
    const wt = theme === 'water';
    const ic = theme === 'ice';
    const pal = PAL[theme === 'dusk' ? 'dusk' : 'day'];
    const L = track.length;
    const n = track.n;
    const f = makeFrame();

    const buildRoad = (track: Track): void => {
    const n = track.n;
    const roadPos: number[] = [];
    const roadUv: number[] = [];
    const roadNrm: number[] = [];
    const wallL: number[] = [];
    const wallR: number[] = [];
    const wallUv: number[] = [];
    const idx: number[] = [];
    const widx: number[] = [];
    const widxL: number[] = [];
    const widxR: number[] = [];
    /** räcket saknas här (hemliga vägens hologramvägg) */
    const wallOff = (i: number, side: -1 | 1) => track.wallGaps.some((w) => w.side === side && i * track.ds + track.ds > w.s0 && i * track.ds < w.s1);
    const rt = (i: number) => i * 3;
    const gapQuad = (i: number): boolean => track.gaps.some((g) => i >= Math.ceil(g.s0 / track.ds) && i < Math.floor(g.s1 / track.ds));
    /** −1: vänster halva saknas, +1: höger halva saknas, 0: hel. */
    const holeQuad = (i: number): number => {
      for (const h of track.holes) if (i >= Math.ceil(h.s0 / track.ds) && i < Math.floor(h.s1 / track.ds)) return h.side;
      return 0;
    };
    const SEG = track.open ? n - 1 : n; // sluten slinga: sista segmentet binder ihop med första
    for (let i = 0; i <= SEG; i++) {
      const k = i % n;
      const px = track.pos[rt(k)], py = track.pos[rt(k) + 1], pz = track.pos[rt(k) + 2];
      const rx = track.right[rt(k)], ry = track.right[rt(k) + 1], rz = track.right[rt(k) + 2];
      const ux = track.up[rt(k)], uy = track.up[rt(k) + 1], uz = track.up[rt(k) + 2];
      const hw = track.half[k];
      const lx = px - rx * hw, ly = py - ry * hw, lz = pz - rz * hw;
      const qx = px + rx * hw, qy = py + ry * hw, qz = pz + rz * hw;
      roadPos.push(lx, ly, lz, px, py, pz, qx, qy, qz);
      for (let q = 0; q < 3; q++) roadNrm.push(ux, uy, uz);
      const v = (i * track.ds) / (TRACK_WIDTH * 1.0);
      roadUv.push(0, v, 0.5, v, 1, v);
      // väggar: [nederkant, överkant] per sida
      wallL.push(lx, ly, lz, lx + ux * WALL_H, ly + uy * WALL_H, lz + uz * WALL_H);
      wallR.push(qx, qy, qz, qx + ux * WALL_H, qy + uy * WALL_H, qz + uz * WALL_H);
      const wv = (i * track.ds) / 10;
      wallUv.push(wv, 0, wv, 1);
      if (i < SEG) {
        const a = i * 3;
        const inGap = gapQuad(i);
        const hs = holeQuad(i);
        if (!inGap) {
          if (hs !== -1) idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); // vänster halva
          if (hs !== 1) idx.push(a + 1, a + 2, a + 4, a + 2, a + 5, a + 4); // höger halva
          const w = i * 2;
          widx.push(w, w + 1, w + 2, w + 1, w + 3, w + 2);
          if (!wallOff(i, -1)) widxL.push(w, w + 1, w + 2, w + 1, w + 3, w + 2);
          if (!wallOff(i, 1)) widxR.push(w, w + 1, w + 2, w + 1, w + 3, w + 2);
        }
      }
    }
    const roadGeo = new THREE.BufferGeometry();
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadPos, 3));
    roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUv, 2));
    roadGeo.setAttribute('normal', new THREE.Float32BufferAttribute(roadNrm, 3));
    roadGeo.setIndex(idx);
    const roadTex = day ? roadTextureDay() : roadTexture();
    roadTex.anisotropy = quality === 'high' ? 8 : 4;
    const asp = asphaltSet(theme);
    asp.map.anisotropy = asp.rough.anisotropy = asp.bump.anisotropy = roadTex.anisotropy;
    const roadMat = new THREE.MeshStandardMaterial(
      day
        ? { map: roadTex, roughnessMap: asp.rough, roughness: 0.9, metalness: 0.05, bumpMap: asp.bump, bumpScale: 1.6, envMapIntensity: 0.4 }
        : { map: asp.map, emissiveMap: roadTex, emissive: 0xffffff, emissiveIntensity: 1, roughnessMap: asp.rough, roughness: 0.85, metalness: 0.45, bumpMap: asp.bump, bumpScale: 1.6, envMapIntensity: 0.9 },
    );
    this.pbr.push(roadMat);
    this.roadMats.push(roadMat);
    this.roadBase = { rough: roadMat.roughness, env: roadMat.envMapIntensity };
    roadMat.userData.metal = roadMat.metalness;
    const road = new THREE.Mesh(roadGeo, roadMat);
    road.frustumCulled = false;
    g.add(road);

    const mkWall = (arr: number[], color: number, tex: THREE.CanvasTexture, wi: number[]) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(wallUv, 2));
      geo.setIndex(wi);
      const m = new THREE.Mesh(
        geo,
        new THREE.MeshBasicMaterial({
          map: tex,
          color,
          transparent: true,
          blending: day ? THREE.NormalBlending : THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      m.frustumCulled = false;
      g.add(m);
    };
    const wtl = wallTexture();
    const wtr = wallTexture();
    this.wallTex.push([wtl, wtr]);
    mkWall(wallL, day ? pal.barL : wt ? 0x2affd0 : ic ? 0x19e6ff : mc ? 0xff6a1a : cy ? 0xff7a1a : 0xff2bd6, wtl, widxL);
    mkWall(wallR, day ? pal.barR : wt ? 0xff2bd6 : ic ? 0xff5ae0 : mc ? 0xdfe9f4 : cy ? 0x2affd0 : 0x19e6ff, wtr, widxR);

    // --- solida skyddsbarriärer (jersey-profil) längs kanterna ---
    {
      const bs = barrierSet();
      bs.map.anisotropy = bs.bump.anisotropy = 4;
      const PROFILE: Array<[number, number]> = [
        [0.0, 0.0],
        [0.12, 0.55],
        [0.3, 1.05],
        [0.85, 1.05],
        [0.9, 0.0],
      ];
      const make = (side: -1 | 1) => {
        const parts: THREE.BufferGeometry[] = [];
        for (let k = 0; k < PROFILE.length - 1; k++) {
          const pos: number[] = [];
          const uv: number[] = [];
          const ix: number[] = [];
          let c = 0;
          for (let i = 0; i < (track.open ? n - 1 : n); i++) {
            const hw = track.half[i];
            const j = track.open ? i + 1 : (i + 1) % n;
            const hs = holeQuad(i);
            if (gapQuad(i) || hs === side || wallOff(i, side)) continue;
            const hj = track.half[j];
            for (const [ii, hh] of [[i, hw], [j, hj]] as const) {
              const b = ii * 3;
              for (const pr of [PROFILE[k], PROFILE[k + 1]]) {
                const o = hh + pr[0];
                pos.push(
                  track.pos[b] + track.right[b] * side * o + track.up[b] * pr[1],
                  track.pos[b + 1] + track.right[b + 1] * side * o + track.up[b + 1] * pr[1],
                  track.pos[b + 2] + track.right[b + 2] * side * o + track.up[b + 2] * pr[1],
                );
              }
            }
            const u0 = (i * track.ds) / 8, u1 = ((i + 1) * track.ds) / 8;
            const v0 = k / (PROFILE.length - 1), v1 = (k + 1) / (PROFILE.length - 1);
            uv.push(u0, v0, u0, v1, u1, v0, u1, v1);
            // vinkel så att framsidan pekar mot banan (in mot mitten)
            if (side === 1) ix.push(c, c + 2, c + 1, c + 1, c + 2, c + 3);
            else ix.push(c, c + 1, c + 2, c + 1, c + 3, c + 2);
            c += 4;
          }
          if (!c) continue;
          const geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
          geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
          geo.setIndex(ix);
          geo.computeVertexNormals();
          parts.push(geo);
        }
        if (!parts.length) return;
        const mat = new THREE.MeshStandardMaterial({
          map: bs.map,
          bumpMap: bs.bump,
          bumpScale: 1.4,
          roughness: 0.55,
          metalness: 0.6,
          color: day ? 0xffffff : side === -1 ? 0xe0b0ff : 0xb0ecff,
          side: THREE.DoubleSide,
          envMapIntensity: 0.9,
        });
        this.pbr.push(mat);
        mat.userData.side = side;
        this.barrierMats.push(mat);
        const m = new THREE.Mesh(mergeGeometries(parts)!, mat);
        m.frustumCulled = false;
        g.add(m);
      };
      make(-1);
      make(1);
    }
    };
    buildRoad(track);
    for (const fk of track.forks) buildRoad(fk.track);

    // --- bågar ---
    const archParts: THREE.BufferGeometry[] = [];
    const box = (w: number, h: number, d: number, x: number, y: number) => {
      const b = new THREE.BoxGeometry(w, h, d);
      b.translate(x, y, 0);
      archParts.push(b);
    };
    box(0.8, 11, 0.8, -(HALF + 1.4), 5.5);
    box(0.8, 11, 0.8, HALF + 1.4, 5.5);
    box(TRACK_WIDTH + 3.6, 0.9, 0.9, 0, 11);
    box(TRACK_WIDTH + 3.6, 0.35, 0.35, 0, 9.6);
    const archGeo = mergeGeometries(archParts)!;
    const ARCH_STEP = 60;
    const archCount = Math.floor(n / ARCH_STEP);
    const arches = new THREE.InstancedMesh(archGeo, new THREE.MeshBasicMaterial(), archCount);
    const palette = (day ? pal.arch : wt ? [0x2affd0, 0x19e6ff, 0xff2bd6, 0xffffff] : ic ? [0x19e6ff, 0xffffff, 0xff2bd6, 0x7a5cff] : mc ? [0xff6a1a, 0xffffff, 0x7ad0ff, 0xff3030] : cy ? [0x2affd0, 0xff7a1a, 0xff2bd6, 0xffd36a] : [0x19e6ff, 0xff2bd6, 0xff9a1f, 0xb6ff2a]).map((c) => new THREE.Color(c));
    const m4 = new THREE.Matrix4();
    for (let a = 0; a < archCount; a++) {
      const s = (a * ARCH_STEP + 30) * track.ds;
      track.frameAt(s, f);
      m4.makeBasis(f.right, f.up, f.tan.clone().negate()).setPosition(f.pos);
      arches.setMatrixAt(a, m4);
      arches.setColorAt(a, palette[a % palette.length]);
    }
    arches.frustumCulled = false;
    g.add(arches);
    this.archMesh = arches;

    // start/mål
    track.frameAt(0, f);
    const gate = new THREE.Mesh(archGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }));
    gate.matrixAutoUpdate = false;
    gate.matrix.makeBasis(f.right, f.up, f.tan.clone().negate()).setPosition(f.pos);
    g.add(gate);
    this.startArch = gate;
    // varningsportar före vridna partier (tre vita bågar som tätnar)
    for (const r of track.rolls) {
      const start = r.s0 - (Math.abs(r.angle) >= Math.PI * 2 - 0.01 ? 0 : r.ease);
      for (const d of [260, 170, 85]) {
        track.frameAt(start - d, f);
        const wg = new THREE.Mesh(archGeo, new THREE.MeshBasicMaterial({ color: d === 85 ? 0xff2bd6 : 0xffffff }));
        wg.matrixAutoUpdate = false;
        wg.matrix.makeBasis(f.right, f.up, f.tan.clone().negate()).setPosition(f.pos);
        g.add(wg);
        this.warnArches.push(wg);
      }
    }
    track.frameAt(0, f);
    const checker = new THREE.Mesh(
      new THREE.PlaneGeometry(TRACK_WIDTH, 4),
      new THREE.MeshBasicMaterial({ map: checkerTexture(), polygonOffset: true, polygonOffsetFactor: -2 }),
    );
    checker.matrixAutoUpdate = false;
    const flat = new THREE.Matrix4().makeBasis(f.right, f.tan, f.up).setPosition(f.pos.clone().addScaledVector(f.up, 0.05));
    checker.matrix.copy(flat);
    g.add(checker);
    // tydlig mållinje: lysande linje, ljusstolpar och en rutig banderoll högt ovanför vägen
    {
      this.finishMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
      const line = new THREE.Mesh(new THREE.PlaneGeometry(TRACK_WIDTH, 1.6), this.finishMat);
      line.matrixAutoUpdate = false;
      line.matrix.makeBasis(f.right, f.tan, f.up).setPosition(f.pos.clone().addScaledVector(f.up, 0.12));
      g.add(line);
      const beamMat = new THREE.MeshBasicMaterial({ color: day ? 0xffffff : 0x9af4ff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
      this.finishBeam = beamMat;
      for (const sx of [-1, 1]) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(1.3, 46, 1.3), beamMat);
        beam.matrixAutoUpdate = false;
        beam.matrix.makeBasis(f.right, f.up, f.tan).setPosition(f.pos.clone().addScaledVector(f.right, sx * (HALF + 0.9)).addScaledVector(f.up, 23));
        g.add(beam);
        this.finishBeams.push(beam);
      }
      const bannerTex = canvasTex(1024, 160, (c) => {
        c.fillStyle = '#05060f';
        c.fillRect(0, 0, 1024, 160);
        for (let i = 0; i < 64; i++) for (let r = 0; r < 2; r++) {
          c.fillStyle = (i + r) % 2 ? '#05060f' : '#f2f6ff';
          c.fillRect(i * 16, r * 16 + (r ? 128 : 0), 16, 16);
        }
        c.font = '900 84px system-ui, sans-serif';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.shadowColor = '#19e6ff';
        c.shadowBlur = 24;
        c.fillStyle = '#ffffff';
        c.fillText('START · FINISH', 512, 82);
      });
      const bn = new THREE.Mesh(new THREE.PlaneGeometry(TRACK_WIDTH + 2, 4.2), new THREE.MeshBasicMaterial({ map: bannerTex, side: THREE.DoubleSide }));
      bn.matrixAutoUpdate = false;
      bn.matrix.makeBasis(f.right, f.up, f.tan.clone().negate()).setPosition(f.pos.clone().addScaledVector(f.up, 14.5));
      g.add(bn);
      this.finishBanner = bn;
    }

    // brytpunkter: röda tavlor (3-2-1 streck) vid ytterkanten före skarpa kurvor
    {
      const boardTex = (n: number): THREE.CanvasTexture =>
        canvasTex(64, 128, (c) => {
          c.fillStyle = '#10080a';
          c.fillRect(0, 0, 64, 128);
          c.fillStyle = '#ff2b3a';
          c.fillRect(0, 0, 64, 8);
          c.fillRect(0, 120, 64, 8);
          for (let i = 0; i < n; i++) c.fillRect(10, 22 + i * 32, 44, 18);
        });
      const mats = [1, 2, 3].map((n) => new THREE.MeshBasicMaterial({ map: boardTex(n), side: THREE.DoubleSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      const geo = new THREE.PlaneGeometry(3.4, 6.8);
      let i = 0;
      const step = Math.max(1, Math.round(10 / track.ds));
      while (i < track.n) {
        if (Math.abs(track.curv[i]) > 0.0105 && !track.inLoop(i * track.ds, 40)) {
          const s0 = i * track.ds;
          const sign = Math.sign(track.curv[i]);
          for (let k = 0; k < 3; k++) {
            const s = s0 - 200 + k * 60;
            if (s < 0 || track.inLoop(s, 20) || track.gaps.some((gp) => s > gp.s0 - 60 && s < gp.s1 + 20)) continue;
            track.frameAt(s, f);
            const hw = track.halfAt(s);
            const m = new THREE.Mesh(geo, mats[2 - k]);
            m.matrixAutoUpdate = false;
            // planets normal = -tan (vänd mot bilen som kommer bakifrån)
            m.matrix.makeBasis(f.right, f.up, f.tan.clone().negate()).setPosition(f.pos.clone().addScaledVector(f.right, -sign * (hw + 3.2)).addScaledVector(f.up, 5));
            g.add(m);
          }
          // hoppa förbi hela kurvan
          while (i < track.n && Math.abs(track.curv[i]) > 0.006) i += step;
        } else i += step;
      }
    }

    // spärrar: varningsrandiga block med glödande topp
    const mvBars: THREE.Group[] = this.movingBarriers;
    {
      const tex = canvasTex(128, 64, (c) => {
        c.fillStyle = '#14080a';
        c.fillRect(0, 0, 128, 64);
        c.fillStyle = '#ffb21f';
        for (let i = -2; i < 8; i++) {
          c.beginPath();
          c.moveTo(i * 24, 64);
          c.lineTo(i * 24 + 14, 64);
          c.lineTo(i * 24 + 46, 0);
          c.lineTo(i * 24 + 32, 0);
          c.closePath();
          c.fill();
        }
      });
      const body = new THREE.MeshBasicMaterial({ map: tex });
      const railMat = new THREE.MeshBasicMaterial({ color: 0xff3b2e, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
      const glow = new THREE.MeshBasicMaterial({ color: 0xff2b3a });
      const geoB = new THREE.BoxGeometry(5, 2.4, 1.4);
      const geoT = new THREE.BoxGeometry(5.2, 0.35, 1.6);
      for (const br of track.barriers) {
        track.frameAt(br.s, f);
        const grp = new THREE.Group();
        grp.add(new THREE.Mesh(geoB, body));
        const top = new THREE.Mesh(geoT, glow);
        top.position.y = 1.3;
        grp.add(top);
        grp.matrixAutoUpdate = false;
        grp.matrix.makeBasis(f.right, f.up, f.tan.clone().negate()).setPosition(f.pos.clone().addScaledVector(f.right, br.x).addScaledVector(f.up, 1.3));
        grp.scale.x = br.w / 5;
        grp.userData.r = br.r;
        if (br.amp) {
          // glödande räls som visar blockets räckvidd
          const span = br.amp * 2 + br.w;
          const rail = new THREE.Mesh(new THREE.PlaneGeometry(span, 1.1), railMat);
          rail.matrixAutoUpdate = false;
          rail.matrix.makeBasis(f.right, f.tan.clone().negate(), f.up).setPosition(f.pos.clone().addScaledVector(f.up, 0.1));
          rail.userData.r = br.r;
          g.add(rail);
          this.barrierMeshes.push(rail as unknown as THREE.Group);
        }
        if (br.amp) {
          grp.userData.br = br;
          grp.userData.fr = { pos: f.pos.clone(), right: f.right.clone(), up: f.up.clone(), tan: f.tan.clone() };
          mvBars.push(grp);
        }
        g.add(grp);
        this.barrierMeshes.push(grp);
      }
    }

    // --- boostplattor ---
    this.padTex = padTexture();
    this.padTex.repeat.set(1, 1);
    const padMat = new THREE.MeshBasicMaterial({
      map: this.padTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    });
    const padGeo = new THREE.PlaneGeometry(8, 16);
    this.padMat = padMat;
    // ljus väg (is): additiv gul syns inte mot vitt/blått, så lägg en mörk botten under plattan
    const padUnder = ic
      ? new THREE.MeshBasicMaterial({ color: 0x0a1426, transparent: true, opacity: 0.78, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })
      : null;
    const addPad = (mesh: THREE.Mesh): void => {
      if (padUnder) {
        const u = new THREE.Mesh(padGeo, padUnder);
        u.matrixAutoUpdate = false;
        u.matrix.copy(mesh.matrix);
        u.renderOrder = 1;
        g.add(u);
        mesh.renderOrder = 2;
      }
      g.add(mesh);
    };
    const blocked = (s: number): boolean =>
      track.skips.some((k) => (s > k.s0 - 130 && s < k.s0 + 20) || (s > k.s1 - 20 && s < k.s1 + 40)) ||
      track.halfAt(s) < HALF - 0.5 || track.halfAt(s + 60) < HALF - 0.5 ||
      track.gaps.some((g) => s > g.s0 - 40 && s < g.s1 + 40) || track.holes.some((h) => s > h.s0 - 30 && s < h.s1 + 20);
    const padList: Array<[number, number]> = PAD_SPEC.map(([fr, x]) => [fr * L, x] as [number, number]).filter(([s]) => !blocked(s));
    // boostplattor strax före varje hopp (fart för att klara gapet)
    for (const gp of track.gaps) padList.push([gp.s0 - 95, 0], [gp.s0 - 150, -6], [gp.s0 - 150, 6]);
    // lågvägen (huvudbanan genom förgreningen) belönas med boostplattor
    for (const fk of track.forks) if (!fk.secret) padList.push([fk.sa + 200, 0], [fk.sb - 260, 0]);
    for (const [s, x] of padList) {
      this.pads.push({ s, x });
      track.frameAt(s, f);
      const mesh = new THREE.Mesh(padGeo, padMat);
      mesh.matrixAutoUpdate = false;
      mesh.matrix
        .makeBasis(f.right, f.tan, f.up)
        .setPosition(f.pos.clone().addScaledVector(f.right, x).addScaledVector(f.up, 0.08));
      addPad(mesh);
    }

    // skyltbryggor vid avfarten: vänster = dalen (orange, nedåt), höger = bron (cyan, uppåt)
    for (const fk of track.forks) {
      if (fk.secret) continue; // inga skyltar till den hemliga gränden
      const chev = (up: boolean, color: string): THREE.CanvasTexture => {
        const c = document.createElement('canvas');
        c.width = 256;
        c.height = 160;
        const x = c.getContext('2d')!;
        x.strokeStyle = color;
        x.lineWidth = 16;
        x.lineJoin = 'miter';
        x.shadowColor = color;
        x.shadowBlur = 22;
        for (let k = 0; k < 3; k++) {
          const y = (up ? 120 - k * 34 : 36 + k * 34);
          x.beginPath();
          x.moveTo(60, up ? y + 26 : y - 26);
          x.lineTo(128, y);
          x.lineTo(196, up ? y + 26 : y - 26);
          x.stroke();
        }
        return new THREE.CanvasTexture(c);
      };
      const signMat = (up: boolean, color: string) => new THREE.MeshBasicMaterial({ map: chev(up, color), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const lowMat = signMat(!fk.sideHigh, '#ff9a1f');
      const highMat = signMat(fk.sideHigh, '#19e6ff');
      const signGeo = new THREE.PlaneGeometry(10, 6.2);
      const mk = (sOff: number, left: THREE.Material, right: THREE.Material, color: number) => {
        track.frameAt(fk.sa + sOff, f);
        const basis = new THREE.Matrix4().makeBasis(f.right, f.up, f.tan.clone().negate()).setPosition(f.pos);
        const gate = new THREE.Mesh(archGeo, new THREE.MeshBasicMaterial({ color }));
        gate.matrixAutoUpdate = false;
        gate.matrix.copy(basis);
        g.add(gate);
        for (const [mat, x] of [[left, -6.5 * fk.side], [right, 6.5 * fk.side]] as Array<[THREE.Material, number]>) {
          const sg = new THREE.Mesh(signGeo, mat);
          sg.matrixAutoUpdate = false;
          sg.matrix.copy(basis).multiply(new THREE.Matrix4().makeTranslation(x, 7.8, 0.2));
          g.add(sg);
        }
      };
      mk(-90, lowMat, highMat, 0xffffff);
      mk(-260, lowMat, highMat, 0xff9a1f);
    }

    // boostplattor på sidovägar (före varje hopp)
    for (const fk of track.forks) {
      const bp: Pad[] = [];
      const lenB = fk.track.length;
      // plattor vid inkörningen och efter det smala partiet belönar den som tar bron rent
      const bridgePads: Array<[number, number]> = fk.pads ? fk.pads.map((f, i) => [lenB * f, i % 2 ? 4 : -4] as [number, number]) : [[90, 0], [lenB * 0.74, 0]];
      for (const gp of fk.track.gaps) bridgePads.push([gp.s0 - 95, 0], [gp.s0 - 150, -6], [gp.s0 - 150, 6]);
      {
        for (const [s, x] of bridgePads) {
          bp.push({ s, x });
          fk.track.frameAt(s, f);
          const mesh = new THREE.Mesh(padGeo, padMat);
          mesh.matrixAutoUpdate = false;
          mesh.matrix.makeBasis(f.right, f.tan, f.up).setPosition(f.pos.clone().addScaledVector(f.right, x).addScaledVector(f.up, 0.08));
          addPad(mesh);
        }
      }
      this.branchPads.set(fk, bp);
    }

    // --- varningsmarkörer: hoppkanter och hål ---
    const stripMat = new THREE.MeshBasicMaterial({ color: day ? pal.accent : wt ? 0x2affd0 : ic ? 0x19e6ff : mc ? 0xff6a1a : cy ? 0x2affd0 : 0xff9a1f, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
    const addStrip = (s: number, cx: number, w: number, d: number) => {
      track.frameAt(s, f);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), stripMat);
      m.matrixAutoUpdate = false;
      m.matrix.makeBasis(f.right, f.tan, f.up).setPosition(f.pos.clone().addScaledVector(f.right, cx).addScaledVector(f.up, 0.1));
      g.add(m);
    };
    for (const gp of track.gaps) {
      for (const s of [gp.s0 - 1, gp.s1 + 1]) {
        addStrip(s, 0, TRACK_WIDTH, 1.6);
        track.frameAt(s, f);
        const gate = new THREE.Mesh(archGeo, new THREE.MeshBasicMaterial({ color: day ? pal.accent : wt ? 0x2affd0 : ic ? 0x19e6ff : mc ? 0xff6a1a : cy ? 0x2affd0 : 0xff9a1f }));
        gate.matrixAutoUpdate = false;
        gate.matrix.makeBasis(f.right, f.up, f.tan.clone().negate()).setPosition(f.pos);
        g.add(gate);
      }
    }
    for (const h of track.holes) {
      addStrip(h.s0 - 2, (-h.side * HALF) / 2 * -1, HALF, 2.2); // varning över halvan som försvinner
      const len = h.s1 - h.s0;
      const mid = (h.s0 + h.s1) / 2;
      track.frameAt(mid, f);
      const edge = new THREE.Mesh(new THREE.PlaneGeometry(0.7, len), stripMat);
      edge.matrixAutoUpdate = false;
      edge.matrix.makeBasis(f.right, f.tan, f.up).setPosition(f.pos.clone().addScaledVector(f.up, 0.1));
      g.add(edge);
    }
    // varning före hål: pulserande pilar på halvan som försvinner (pekar åt säkra sidan) + röda varningsportar
    this.warnMat = new THREE.MeshBasicMaterial({ map: chevronTexture(false), transparent: true, blending: day ? THREE.NormalBlending : THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
    const redGate = new THREE.MeshBasicMaterial({ color: 0xff2020 });
    for (const h of track.holes) {
      if (h.fork) continue;
      for (let k = 0; k < 9; k++) {
        const s = h.s0 - 24 - k * 20;
        track.frameAt(s, f);
        const hw = track.halfAt(s);
        const dir = f.right.clone().multiplyScalar(-h.side);
        const yAxis = new THREE.Vector3().crossVectors(f.up, dir);
        const m = new THREE.Mesh(new THREE.PlaneGeometry(hw * 1.0, 6.2), this.warnMat);
        m.matrixAutoUpdate = false;
        m.matrix.makeBasis(dir, yAxis, f.up.clone()).setPosition(f.pos.clone().addScaledVector(f.right, h.side * hw * 0.5).addScaledVector(f.up, 0.14));
        g.add(m);
      }
      for (const d of [120, 80]) {
        track.frameAt(h.s0 - d, f);
        const wg = new THREE.Mesh(archGeo, redGate);
        wg.matrixAutoUpdate = false;
        wg.matrix.makeBasis(f.right, f.up, f.tan.clone().negate()).setPosition(f.pos);
        g.add(wg);
      }
    }

    // --- genvägar: ramp i högerfilen (start) och landningsplatta (slut) ---
    if (track.skips.length) {
      const skipMat = new THREE.MeshBasicMaterial({ color: 0xff2bd6, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
      const chevTex = chevronTexture(false);
      const chevMat = new THREE.MeshBasicMaterial({ map: chevTex, color: 0xff2bd6, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
      for (const sk of track.skips) {
        for (const [s, isStart] of [[sk.s0, true], [sk.s1, false]] as const) {
          const hw = track.halfAt(s);
          const w = hw - SKIP_X;
          const cx = (hw + SKIP_X) / 2;
          track.frameAt(s, f);
          const strip = new THREE.Mesh(new THREE.PlaneGeometry(w, 1.6), skipMat);
          strip.matrixAutoUpdate = false;
          strip.matrix.makeBasis(f.right, f.tan, f.up).setPosition(f.pos.clone().addScaledVector(f.right, cx).addScaledVector(f.up, 0.1));
          g.add(strip);
          const parts: THREE.BufferGeometry[] = [];
          const bx = (bw: number, bh: number, x: number, y: number) => {
            const b = new THREE.BoxGeometry(bw, bh, 0.7);
            b.translate(x, y, 0);
            parts.push(b);
          };
          bx(0.7, 9, SKIP_X, 4.5);
          bx(0.7, 9, hw - 0.4, 4.5);
          bx(w + 0.7, 0.8, cx, 9);
          const gate = new THREE.Mesh(mergeGeometries(parts)!, new THREE.MeshBasicMaterial({ color: 0xff2bd6 }));
          gate.matrixAutoUpdate = false;
          gate.matrix.makeBasis(f.right, f.up, f.tan.clone().negate()).setPosition(f.pos);
          g.add(gate);
          if (isStart) {
            for (let k = 1; k <= 4; k++) {
              track.frameAt(s - k * 28, f);
              const ch = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.5), chevMat);
              ch.matrixAutoUpdate = false;
              ch.matrix.makeBasis(f.tan, f.right.clone().negate(), f.up).setPosition(f.pos.clone().addScaledVector(f.right, cx).addScaledVector(f.up, 0.1));
              g.add(ch);
            }
          }
        }
      }
    }

    // --- svängpilar på ytterväggen ---
    const chevGeo = new THREE.PlaneGeometry(10, 5);
    const mkChevMat = (flip: boolean) =>
      new THREE.MeshBasicMaterial({
        map: chevronTexture(flip),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
    const rightMats: THREE.Matrix4[] = [];
    const leftMats: THREE.Matrix4[] = [];
    for (let i = 0; i < n; i += 9) {
      const k = track.curv[i];
      if (Math.abs(k) < 0.0036) continue;
      track.frameAt(i * track.ds, f);
      const mat = new THREE.Matrix4();
      if (k > 0) {
        // högersväng → panel på vänster vägg, tittar mot +right
        const p = f.pos.clone().addScaledVector(f.right, -(track.half[i] + 0.2)).addScaledVector(f.up, WALL_H + 2.6);
        mat.makeBasis(f.tan, f.up, f.right).setPosition(p);
        rightMats.push(mat);
      } else {
        const p = f.pos.clone().addScaledVector(f.right, track.half[i] + 0.2).addScaledVector(f.up, WALL_H + 2.6);
        mat.makeBasis(f.tan.clone().negate(), f.up, f.right.clone().negate()).setPosition(p);
        leftMats.push(mat);
      }
    }
    for (const [mats, flip] of [
      [rightMats, false],
      [leftMats, true],
    ] as const) {
      if (!mats.length) continue;
      const im = new THREE.InstancedMesh(chevGeo, mkChevMat(flip), mats.length);
      mats.forEach((mt, i) => im.setMatrixAt(i, mt));
      im.frustumCulled = false;
      g.add(im);
    }

    if (day) {
      this.buildCoast(track, quality, pal);
      if (track.tunnel) this.buildTunnel(track);
      const skyMat = new THREE.MeshBasicMaterial({ map: skyTextureDay(pal), side: THREE.BackSide, fog: false, depthWrite: false });
      this.sky = new THREE.Mesh(new THREE.SphereGeometry(2600, 24, 16), skyMat);
      this.sky.renderOrder = -10;
      this.sky.frustumCulled = false;
      g.add(this.sky);
      this.stars = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ size: 0 }));
      this.beacons = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ size: 0 }));
      return;
    }

    // --- stad ---
    if (theme === 'mecha') this.mechSpots = this.pickMechSpots(track);
    g.add(this.buildCity(track, quality === 'high' ? 560 : isTV ? 200 : 320, theme === 'mecha' ? 230 : 620));
    if (track.def.spire) this.buildSpire(track);
    this.buildBeams(track, quality);
    if (wt) this.buildWater(track);
    if ((wt || ic) && track.tunnel) this.buildTunnel(track);
    if (theme === 'mecha') this.buildMecha(track, quality === 'high' ? 9 : 5);

    // --- himmel ---
    const skyMat = new THREE.MeshBasicMaterial({ map: skyTexture(cy, mc, wt, ic), side: THREE.BackSide, fog: false, depthWrite: false });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(2600, 24, 16), skyMat);
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    g.add(this.sky);

    const r = rng(99);
    const sp = new Float32Array(500 * 3);
    for (let i = 0; i < 500; i++) {
      const th = r() * Math.PI * 2;
      const ph = Math.acos(0.05 + r() * 0.95);
      const R = 2400;
      sp[i * 3] = R * Math.sin(ph) * Math.cos(th);
      sp[i * 3 + 1] = R * Math.cos(ph);
      sp[i * 3 + 2] = R * Math.sin(ph) * Math.sin(th);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.stars = new THREE.Points(
      sg,
      new THREE.PointsMaterial({ color: 0xaac8ff, size: 2, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.8, depthWrite: false }),
    );
    this.stars.frustumCulled = false;
    this.stars.renderOrder = -9;
    g.add(this.stars);
    const clouds = cityClouds(theme);
    if (clouds) {
      this.skyFollow.push(clouds);
      g.add(clouds);
    }
    if (quality === 'low') this.mergeStatic();
  }

  /** Lätt värld (TV/Max flyt): slår ihop små statiska delar med samma material → färre ritanrop. */
  private mergeStatic(): void {
    const g = this.group;
    const skip = new Set<THREE.Object3D>([this.sky, ...this.skyFollow, ...this.beams, ...this.gears.map((x) => x.o)]);
    if (this.sea) skip.add(this.sea);
    if (this.waterMesh) skip.add(this.waterMesh);
    const buckets = new Map<string, { mat: THREE.Material; order: number; geos: THREE.BufferGeometry[]; src: THREE.Mesh[] }>();
    const ids = new Map<THREE.Material, number>();
    for (const o of g.children) {
      const m = o as THREE.Mesh;
      if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || skip.has(m) || !m.visible || Object.keys(m.userData).length) continue;
      const mat = m.material as THREE.Material;
      if (Array.isArray(mat) || (mat.transparent && mat.blending !== THREE.AdditiveBlending)) continue;
      const geo = m.geometry;
      const tris = geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3;
      if (tris > 800 || !geo.attributes.position || (geo.attributes.normal && !geo.attributes.uv && mat instanceof THREE.MeshBasicMaterial && (mat as THREE.MeshBasicMaterial).map)) continue;
      if (!ids.has(mat)) ids.set(mat, ids.size);
      const key = `${ids.get(mat)}|${m.renderOrder}|${!!geo.attributes.uv}|${!!geo.attributes.normal}`;
      const b = buckets.get(key) ?? { mat, order: m.renderOrder, geos: [], src: [] };
      if (m.matrixAutoUpdate) m.updateMatrix(); // meshar med egen matris (plattor, skyltar) har den redan satt
      let gg = geo.clone();
      gg.applyMatrix4(m.matrix);
      if (gg.index) gg = gg.toNonIndexed();
      for (const n of Object.keys(gg.attributes)) if (!['position', 'normal', 'uv'].includes(n)) gg.deleteAttribute(n);
      b.geos.push(gg);
      b.src.push(m);
      buckets.set(key, b);
    }
    for (const b of buckets.values()) {
      if (b.src.length < 2) {
        b.geos.forEach((x) => x.dispose());
        continue;
      }
      const merged = mergeGeometries(b.geos);
      b.geos.forEach((x) => x.dispose());
      if (!merged) continue;
      for (const m of b.src) {
        g.remove(m);
        m.geometry.dispose();
      }
      const mesh = new THREE.Mesh(merged, b.mat);
      mesh.renderOrder = b.order;
      mesh.frustumCulled = false;
      g.add(mesh);
    }
  }

  /** Volymetriska ljusstrålar (sökljus) som sveper över staden: additiva koner med tonad gradient. */
  private buildBeams(track: Track, quality: 'high' | 'low'): void {
    const tex = canvasTex(16, 128, (g) => {
      const gr = g.createLinearGradient(0, 128, 0, 0);
      gr.addColorStop(0, 'rgba(255,255,255,0.9)');
      gr.addColorStop(0.35, 'rgba(255,255,255,0.35)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, 16, 128);
    });
    const tints = this.theme === 'water' ? [0x30ffe0, 0x19e6ff, 0xff2bd6] : this.theme === 'ice' ? [0xbfe8ff, 0x7ad8ff, 0xff5ae0] : this.theme === 'mecha' ? [0xff6a1a, 0xff3a2a, 0x7ad0ff] : this.theme === 'cyber' ? [0x2affd0, 0xff7a1a, 0xff2bd6] : [0x19e6ff, 0xff2bd6, 0x7a5cff];
    const geo = new THREE.CylinderGeometry(30, 1.5, 760, 14, 1, true).translate(0, 380, 0);
    const r = rng(555);
    const n = quality === 'high' ? 14 : 6;
    const f = makeFrame();
    for (let i = 0; i < n; i++) {
      const s = ((i + 0.3 + r() * 0.4) / n) * track.length;
      track.frameAt(s, f);
      const side = r() < 0.5 ? -1 : 1;
      const off = 70 + r() * 110;
      const m = new THREE.Mesh(
        geo,
        new THREE.MeshBasicMaterial({ map: tex, color: tints[i % tints.length], transparent: true, opacity: 0.2 + r() * 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }),
      );
      m.position.copy(f.pos).addScaledVector(f.right, side * off);
      m.position.y = f.pos.y - 40;
      m.frustumCulled = false;
      m.userData = { ph: r() * 6.28, ax: (r() - 0.5) * 0.7, az: (r() - 0.5) * 0.7, sp: 0.25 + r() * 0.3 };
      this.beams.push(m);
      this.group.add(m);
    }
  }

  /** Djuphavet: genomskinlig vattenyta som banan dyker ner under. */
  private buildWater(track: Track): void {
    let minY = Infinity;
    for (let i = 0; i < track.n; i++) minY = Math.min(minY, track.pos[i * 3 + 1]);
    this.waterY = minY * 0.48;
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d')!;
    g.fillStyle = '#0c5a78';
    g.fillRect(0, 0, 256, 256);
    const r = rng(77);
    // ljusa kaustiklinjer + neonskimmer
    for (let i = 0; i < 90; i++) {
      const x = r() * 256, y = r() * 256, len = 20 + r() * 50, a = r() * Math.PI;
      g.strokeStyle = `rgba(${r() > 0.7 ? '255,120,230' : '120,255,235'},${0.06 + r() * 0.22})`;
      g.lineWidth = 1 + r() * 2;
      for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) {
        g.beginPath();
        g.moveTo(x + ox, y + oy);
        g.quadraticCurveTo(x + ox + Math.cos(a) * len * 0.5 + 8, y + oy + Math.sin(a) * len * 0.5 - 8, x + ox + Math.cos(a) * len, y + oy + Math.sin(a) * len);
        g.stroke();
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.repeat.set(70, 70);
    this.waterTex = tex;
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(14000, 14000).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: tex, color: 0x9affff, transparent: true, opacity: 0.62, side: THREE.DoubleSide, depthWrite: false }),
    );
    m.position.y = this.waterY;
    m.frustumCulled = false;
    m.renderOrder = 2;
    this.waterMesh = m;
    this.group.add(m);
  }

  /** Dagbana: hav, klippöar, pelare under vägen, moln, sol och berg i fjärran. */
  private buildCoast(track: Track, quality: 'high' | 'low', pal: Pal): void {
    const g = this.group;
    const r = rng(4242);
    let minY = Infinity;
    for (let i = 0; i < track.n; i++) minY = Math.min(minY, track.pos[i * 3 + 1]);
    const seaY = minY - 38;

    // hav (följer kameran, snäpps till texturrutor så mönstret inte "simmar")
    const tex = seaTexture(pal);
    tex.repeat.set(60, 60);
    this.sea = new THREE.Mesh(new THREE.PlaneGeometry(12000, 12000).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tex }));
    this.sea.position.y = seaY;
    this.sea.frustumCulled = false;
    g.add(this.sea);

    // alla vägar (huvudvägen + sidovägar) – pelare och klippor får inte stå i någon av dem
    const roads: Track[] = [track, ...track.forks.map((fk) => fk.track)];
    const rp: number[] = [];
    const ri: number[] = []; // index i huvudvägen (−1 för sidovägar)
    for (const rd of roads) for (let i = 0; i < rd.n; i += 2) { rp.push(rd.pos[i * 3], rd.pos[i * 3 + 1], rd.pos[i * 3 + 2]); ri.push(rd === track ? i : -1); }

    // pelare under vägen
    const f = makeFrame();
    const col = new THREE.BoxGeometry(3.4, 1, 3.4);
    const cols: THREE.Matrix4[] = [];
    for (let i = 0; i < track.n; i += 22) {
      track.frameAt(i * track.ds, f);
      // vridna partier: inga pelare där vägen lutar mycket/är upp och ner (de skulle gå rakt genom vägen eller skeppet)
      const roll = track.rollAt(i * track.ds);
      if (Math.cos(roll) < 0.75) continue;
      const h = f.pos.y - seaY - 1.5 - Math.abs(Math.sin(roll)) * (TRACK_WIDTH / 2 + 2);
      if (h < 4) continue;
      // står pelaren i en annan väg som går under den här (korsning, viadukt)? hoppa över den
      const top = seaY + h;
      const clear = (HALF + 3.5) ** 2;
      let blocked = false;
      for (let k = 0; k < ri.length && !blocked; k++) {
        if (ri[k] >= 0 && Math.min(Math.abs(ri[k] - i), track.n - Math.abs(ri[k] - i)) * track.ds < 60) continue;
        const dx = rp[k * 3] - f.pos.x, dz = rp[k * 3 + 2] - f.pos.z;
        if (dx * dx + dz * dz < clear && rp[k * 3 + 1] < top + 1) blocked = true;
      }
      if (blocked) continue;
      cols.push(new THREE.Matrix4().compose(new THREE.Vector3(f.pos.x, seaY + h / 2, f.pos.z), new THREE.Quaternion(), new THREE.Vector3(1, h, 1)));
      this.pillarYaw.push(Math.atan2(f.tan.x, f.tan.z));
      this.pillarSeaY = seaY;
    }
    const pillars = new THREE.InstancedMesh(col, new THREE.MeshLambertMaterial({ color: 0xe6dccb }), cols.length);
    this.pillarsMesh = pillars;
    cols.forEach((m, i) => pillars.setMatrixAt(i, m));
    pillars.frustumCulled = false;
    g.add(pillars);

    // klippöar
    const sx: number[] = [], sz: number[] = [];
    for (const rd of roads) for (let i = 0; i < rd.n; i += 4) {
      sx.push(rd.pos[i * 3]);
      sz.push(rd.pos[i * 3 + 2]);
    }
    const parts: THREE.BufferGeometry[] = [];
    const foamParts: THREE.BufferGeometry[] = [];
    let sink = parts;
    const rock = pal.rock.map((c) => new THREE.Color(c));
    const green = new THREE.Color(pal.cap);
    const count = quality === 'high' ? 110 : 60;
    let placed = 0;
    for (let tries = 0; tries < count * 30 && placed < count; tries++) {
      const i = Math.floor(r() * sx.length);
      const ang = r() * Math.PI * 2;
      const dist = 90 + r() * 900;
      const x = sx[i] + Math.cos(ang) * dist;
      const z = sz[i] + Math.sin(ang) * dist;
      const rad = 30 + r() * 110;
      let min = Infinity;
      for (let j = 0; j < sx.length; j++) {
        const dx = sx[j] - x, dz = sz[j] - z;
        const dd = dx * dx + dz * dz;
        if (dd < min) min = dd;
      }
      if (Math.sqrt(min) < 55 + rad * 0.9) continue;
      const h = 30 + r() * 150;
      const c = rock[Math.floor(r() * rock.length)];
      const baseY = seaY - 6;
      this.rockSpots.push({ x, z, rad, h, baseY, seaY });
      // deterministisk skakning av hörnen (samma position → samma förskjutning så ytan hänger ihop)
      const jit = (vx: number, vy: number, vz: number, k: number) => {
        const n = Math.sin(vx * 12.9898 + vy * 78.233 + vz * 37.719 + x * 0.013 + z * 0.017) * 43758.5453;
        return (n - Math.floor(n) - 0.5) * k;
      };
      const finish = (geo: THREE.BufferGeometry, colorOf: (y: number, face: number) => THREE.Color) => {
        const g2 = geo.index ? geo.toNonIndexed() : geo;
        g2.deleteAttribute('uv');
        g2.computeVertexNormals();
        const pos = g2.getAttribute('position');
        const colors = new Float32Array(pos.count * 3);
        for (let v = 0; v < pos.count; v += 3) {
          const face = 0.88 + r() * 0.24; // varje facett lite olik ljus → kantig, naturlig klippa
          const cy = (pos.getY(v) + pos.getY(v + 1) + pos.getY(v + 2)) / 3;
          const col = colorOf(cy, face);
          for (let q = 0; q < 3; q++) {
            colors[(v + q) * 3] = col.r; colors[(v + q) * 3 + 1] = col.g; colors[(v + q) * 3 + 2] = col.b;
          }
        }
        g2.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        sink.push(g2);
      };
      // klippkropp: avsmalnande, skrovlig, med mörkare bas och ljusare topp
      const body = new THREE.CylinderGeometry(rad * (0.55 + r() * 0.2), rad, h, 8, 3, true).toNonIndexed();
      body.rotateY(r() * 3);
      const bp = body.getAttribute('position');
      for (let v = 0; v < bp.count; v++) {
        const vx = bp.getX(v), vy = bp.getY(v), vz = bp.getZ(v);
        bp.setXYZ(v, vx + jit(vx, vy, vz, rad * 0.28), vy + jit(vz, vx, vy, h * 0.1), vz + jit(vy, vz, vx, rad * 0.28));
      }
      body.translate(x, baseY + h / 2, z);
      const dark = c.clone().multiplyScalar(0.55);
      const light = c.clone().multiplyScalar(1.15);
      finish(body, (y, f) => dark.clone().lerp(light, Math.max(0, Math.min(1, (y - baseY) / h))).multiplyScalar(f));
      // gräslock: låg, oregelbunden kupol – inga barrträd
      const topR = rad * 0.62;
      const cap = new THREE.SphereGeometry(topR, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2).toNonIndexed();
      const cp = cap.getAttribute('position');
      for (let v = 0; v < cp.count; v++) {
        const vx = cp.getX(v), vy = cp.getY(v), vz = cp.getZ(v);
        cp.setXYZ(v, vx + jit(vx, vy, vz, topR * 0.25), vy * 0.28 + jit(vz, vx, vy, 1.2), vz + jit(vy, vz, vx, topR * 0.25));
      }
      cap.translate(x, baseY + h - 1.5, z);
      finish(cap, (_y, f) => green.clone().multiplyScalar(0.8 * f));
      // träd på gräslocket: smala, oregelbundna tallar och några lövträd, olika storlek
      const nTrees = quality === 'high' ? 3 + Math.floor(r() * (rad / 12)) : 1 + Math.floor(r() * (rad / 25));
      for (let tI = 0; tI < Math.min(nTrees, 14); tI++) {
        const ta = r() * Math.PI * 2;
        const tr = Math.sqrt(r()) * topR * 0.78;
        const tx = x + Math.cos(ta) * tr, tz = z + Math.sin(ta) * tr;
        const ty = baseY + h - 1.5 + Math.sqrt(Math.max(0, 1 - (tr / topR) ** 2)) * topR * 0.28 - 0.3;
        const H = 7 + r() * 9 * (0.7 + rad / 180);
        const wT = H * (0.2 + r() * 0.08);
        const shade = 0.55 + r() * 0.35;
        const trunk = new THREE.CylinderGeometry(wT * 0.1, wT * 0.16, H * 0.35, 5, 1, false).toNonIndexed();
        trunk.translate(tx, ty + H * 0.17, tz);
        finish(trunk, (_y, f) => new THREE.Color(0x4a3526).multiplyScalar(f));
        const treeCol = green.clone().multiplyScalar(shade);
        treeCol.offsetHSL((r() - 0.5) * 0.04, 0, 0);
        if (r() < 0.72) {
          // tall: 4 överlappande, hängande våningar som smalnar av
          const tiers = 4;
          for (let k = 0; k < tiers; k++) {
            const t01 = k / tiers;
            const rk = wT * (1 - t01 * 0.62);
            const hk = H * 0.34;
            const y0 = ty + H * 0.16 + t01 * H * 0.68;
            const cone = new THREE.ConeGeometry(rk, hk, 7, 1, true).toNonIndexed();
            const pc = cone.getAttribute('position');
            for (let v = 0; v < pc.count; v++) {
              const vx = pc.getX(v), vy = pc.getY(v), vz = pc.getZ(v);
              const rim = vy < 0 ? 1 : 0; // nedre kant: ojämn och hängande
              pc.setXYZ(v, vx * (1 + jit(vx, vy, vz, 0.35) * rim), vy - rim * (0.1 + jit(vz, vx, vy, 0.25)) * hk, vz * (1 + jit(vy, vz, vx, 0.35) * rim));
            }
            cone.rotateY(r() * 3);
            cone.rotateZ((r() - 0.5) * 0.12);
            cone.translate(tx, y0 + hk / 2, tz);
            finish(cone, (y, f) => treeCol.clone().multiplyScalar((0.75 + 0.35 * Math.min(1, Math.max(0, (y - ty) / H))) * f));
          }
        } else {
          // lövträd: oregelbunden krona på kort stam
          const crown = new THREE.IcosahedronGeometry(wT * 1.25, 1).toNonIndexed();
          const pc = crown.getAttribute('position');
          for (let v = 0; v < pc.count; v++) {
            const vx = pc.getX(v), vy = pc.getY(v), vz = pc.getZ(v);
            pc.setXYZ(v, vx + jit(vx, vy, vz, wT * 0.5), vy * 0.85 + jit(vz, vx, vy, wT * 0.4), vz + jit(vy, vz, vx, wT * 0.5));
          }
          crown.translate(tx, ty + H * 0.62, tz);
          const broad = treeCol.clone().multiplyScalar(1.25);
          finish(crown, (y, f) => broad.clone().multiplyScalar((0.8 + 0.3 * Math.min(1, Math.max(0, (y - ty) / H))) * f));
        }
      }
      // skum vid vattenlinjen
      const foam = new THREE.RingGeometry(rad * 0.86, rad * 1.45, 28, 1).rotateX(-Math.PI / 2);
      foam.translate(x, seaY + 0.25, z);
      // 0 vid klippan, 1 ytterst (RingGeometry: första varvet hörn = inre radien)
      const fN = foam.getAttribute('position').count;
      foam.setAttribute('aFoam', new THREE.Float32BufferAttribute(Array.from({ length: fN }, (_, v) => (v < fN / 2 ? 0 : 1)), 1));
      const fp = foam.getAttribute('position');
      for (let v = 0; v < fp.count; v++) fp.setXYZ(v, fp.getX(v) + jit(fp.getX(v), 0, fp.getZ(v), rad * 0.18), fp.getY(v), fp.getZ(v) + jit(fp.getZ(v), 0, fp.getX(v), rad * 0.18));
      sink = foamParts;
      finish(foam, () => new THREE.Color(0xd8f0ee));
      sink = parts;
      placed++;
    }
    if (parts.length) {
      const merged = mergeGeometries(parts)!;
      parts.forEach((p) => p.dispose());
      const rocks = new THREE.Mesh(merged, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
      rocks.frustumCulled = false;
      g.add(rocks);
      this.coastRocks = rocks;
    }
    if (foamParts.length) {
      const fm = new THREE.Mesh(mergeGeometries(foamParts)!, foamMaterial());
      foamParts.forEach((p) => p.dispose());
      fm.frustumCulled = false;
      g.add(fm);
    }

    // sol, berg och moln fäst vid himlen (följer kameran)
    const sunTex = beaconTexture();
    const sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTex, color: pal.sunCol, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true }));
    sun.scale.setScalar(420);
    sun.position.set(-0.5 * 2300, (pal === PAL.dusk ? 0.1 : 0.45) * 2300, 0.55 * 2300);
    this.skyFollow.push(sun);
    const hills: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2 + r() * 0.2;
      const hh = 140 + r() * 260;
      const geo = new THREE.ConeGeometry(260 + r() * 260, hh, 5, 1).toNonIndexed();
      geo.translate(Math.cos(a) * 2350, -60 + hh / 2, Math.sin(a) * 2350);
      const c = new THREE.Color(pal.hill[0]).lerp(new THREE.Color(pal.hill[1]), r() * 0.5);
      const colors = new Float32Array(geo.getAttribute('position').count * 3);
      for (let v = 0; v < colors.length; v += 3) { colors[v] = c.r; colors[v + 1] = c.g; colors[v + 2] = c.b; }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.deleteAttribute('uv');
      hills.push(geo);
    }
    const mt = new THREE.Mesh(mergeGeometries(hills)!, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
    mt.frustumCulled = false;
    this.hillsMesh = mt;
    this.skyFollow.push(mt);
    const cloudMat = new THREE.SpriteMaterial({ map: beaconTexture(), color: pal.cloud, opacity: 0.8, depthWrite: false, fog: false, transparent: true });
    for (let i = 0; i < 26; i++) {
      const a = r() * Math.PI * 2;
      const el = 0.12 + r() * 0.3;
      const c = new THREE.Sprite(cloudMat);
      c.scale.set(500 + r() * 700, 120 + r() * 120, 1);
      c.position.set(Math.cos(a) * Math.cos(el) * 2200, Math.sin(el) * 2200, Math.sin(a) * Math.cos(el) * 2200);
      this.skyFollow.push(c);
    }
    for (const o of this.skyFollow) {
      o.userData.off = o.position.clone();
      g.add(o);
    }
  }

  /** Tunnel: valv av mörk betong med lysremsor och portaler. */
  /** Platser där en kolossal robot står bredbent över vägen: raka, jämna partier långt från loopar, hopp, hål och rullningar. */
  private pickMechSpots(track: Track): Array<{ s: number; x: number; z: number }> {
    const spots: Array<{ s: number; x: number; z: number }> = [];
    const L = track.length;
    const bad = (s: number): boolean => {
      for (const lp of track.loops) if (s > lp.s0 - 380 && s < lp.s1 + 380) return true;
      for (const gp of track.gaps) if (s > gp.s0 - 300 && s < gp.s1 + 300) return true;
      for (const h of track.holes) if (s > h.s0 - 300 && s < h.s1 + 200) return true;
      for (const r of track.rolls) if (s > r.s0 - r.ease - 300 && s < r.s1 + r.ease + 300) return true;
      for (const fk of track.forks) if (s > fk.sa - 300 && s < fk.sb + 300) return true;
      return false;
    };
    const f = makeFrame();
    for (let s = 150; s < L - 150; s += 30) {
      if (spots.length >= 3) break;
      if (spots.some((p) => Math.abs(p.s - s) < 2300)) continue;
      if (bad(s)) continue;
      let flat = true;
      for (const d of [-220, -110, 0, 110, 220]) {
        if (Math.abs(track.curvatureAt(s + d)) > 0.0008 || Math.abs(track.pitchAt(s + d)) > 0.12) flat = false;
      }
      if (!flat) continue;
      track.frameAt(s, f);
      spots.push({ s, x: f.pos.x, z: f.pos.z });
    }
    return spots;
  }

  /** Mecha-scenografi: kolossala robotar som står bredbent över vägen, jättar i fjärran och kugghjul i mitten av looparna. */
  private buildMecha(track: Track, count: number): void {
    const g = this.group;
    const r = rng(777);
    const body: THREE.BufferGeometry[] = [];
    const glow: THREE.BufferGeometry[] = [];
    const col = (geo: THREE.BufferGeometry, c: THREE.Color): THREE.BufferGeometry => {
      const n = geo.getAttribute('position').count;
      const a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
      geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
      return geo;
    };
    const white = new THREE.Color(0xdfe6ee);
    const grey = new THREE.Color(0x8d98a6);
    const steel = new THREE.Color(0x3a414c);
    const orange = new THREE.Color(0xff6a1a);
    const dark = new THREE.Color(0x15181d);
    const cyan = new THREE.Color(0x9ae0ff);
    const amber = new THREE.Color(0xff9a4a);
    // en robot: ursprung vid fötternas mitt, front mot +z, höjd ≈ 145 enheter
    // kollisionsproxy: klot i världskoordinater för varje del (fylls vid torrkörning, används för att inte placera en robot genom vägen)
    let probe: Array<[number, number, number, number]> | null = null;
    const vtmp = new THREE.Vector3();
    const dtmp = new THREE.Vector3();
    const prox = (m: THREE.Matrix4, px: number, py: number, pz: number, rad: number): void => {
      if (!probe) return;
      vtmp.set(px, py, pz).applyMatrix4(m);
      probe.push([vtmp.x, vtmp.y, vtmp.z, rad * m.getMaxScaleOnAxis()]);
    };
    const AX_X = new THREE.Vector3(1, 0, 0);
    const AX_Z = new THREE.Vector3(0, 0, 1);
    const mech = (m: THREE.Matrix4, dry = false): void => {
      const fin = (list: THREE.BufferGeometry[], b: THREE.BufferGeometry, px: number, py: number, pz: number, c: THREE.Color): void => {
        if (dry) {
          b.dispose();
          return;
        }
        b.translate(px, py, pz);
        b.applyMatrix4(m);
        list.push(col(b, c));
      };
      // ellipsoid (rundad form): halvaxlar rx, ry, rz
      const ell = (list: THREE.BufferGeometry[], rx: number, ry: number, rz: number, px: number, py: number, pz: number, c: THREE.Color, rotZ = 0, rotX = 0): void => {
        if (list === body) prox(m, px, py, pz, Math.max(rx, ry, rz) * 0.97);
        const b = new THREE.SphereGeometry(1, 12, 8);
        b.scale(rx, ry, rz);
        if (rotX) b.rotateX(rotX);
        if (rotZ) b.rotateZ(rotZ);
        fin(list, b, px, py, pz, c);
      };
      // avsmalnande cylinder längs y (r0 överst, r1 nederst), valfri lutning
      const tcyl = (list: THREE.BufferGeometry[], r0: number, r1: number, len: number, px: number, py: number, pz: number, c: THREE.Color, rotX = 0, rotZ = 0): void => {
        if (probe) {
          dtmp.set(0, 1, 0).applyAxisAngle(AX_X, rotX).applyAxisAngle(AX_Z, rotZ);
          for (const k of [-0.33, 0, 0.33]) prox(m, px + dtmp.x * len * k, py + dtmp.y * len * k, pz + dtmp.z * len * k, Math.max(r0, r1) + len * 0.17);
        }
        const b = new THREE.CylinderGeometry(r0, r1, len, 9);
        if (rotX) b.rotateX(rotX);
        if (rotZ) b.rotateZ(rotZ);
        fin(list, b, px, py, pz, c);
      };
      const box = (list: THREE.BufferGeometry[], w: number, h: number, d: number, px: number, py: number, pz: number, c: THREE.Color, rotZ = 0, rotX = 0): void => {
        if (list === body) prox(m, px, py, pz, Math.hypot(w, h, d) * 0.45);
        const b = new THREE.BoxGeometry(w, h, d);
        if (rotX) b.rotateX(rotX);
        if (rotZ) b.rotateZ(rotZ);
        fin(list, b, px, py, pz, c);
      };
      const HP = Math.PI / 2;
      for (const sd of [-1, 1]) {
        const X = sd * 19;
        // ben: fot, ankel, underben, knä, lår med kolv, höftled
        ell(body, 12, 6, 22, X, 6, 9, dark);
        ell(body, 9, 4.5, 11, X, 9, 24, orange);
        ell(body, 7.5, 7.5, 7.5, X, 15, 0, steel);
        tcyl(body, 8, 11, 40, X, 36, -1, white, 0.08);
        box(glow, 2.4, 28, 1.2, X, 36, 10.5, cyan, 0, 0.08);
        ell(body, 12, 11, 11, X, 58, 5, orange);
        tcyl(body, 10.5, 8.5, 34, X, 76, 0, grey, -0.1);
        tcyl(body, 2.2, 2.2, 30, X, 72, -10, dark, -0.12);
        ell(body, 12.5, 12.5, 12.5, X, 94, 0, steel);
        // axelpansar (klot) med ring, överarm, armbåge, underarm, hand och kanon
        const SX = sd * 48;
        ell(body, 19, 17, 20, SX, 140, 0, white);
        ell(body, 21, 4, 22, SX, 150, 0, orange);
        box(glow, 16, 2.4, 1.4, SX, 134, 19, amber);
        tcyl(body, 9, 8, 30, SX + sd * 3, 112, 1, steel);
        ell(body, 9.5, 9.5, 9.5, SX + sd * 3, 94, 2, dark);
        tcyl(body, 11, 8, 36, SX + sd * 4, 72, 8, grey, -0.32);
        tcyl(body, 5, 5, 36, SX + sd * 4, 66, 28, dark, HP);
        ell(body, 6, 6, 6, SX + sd * 4, 66, 48, steel);
        ell(body, 3.6, 3.6, 2, SX + sd * 4, 66, 54, amber);
        // ryggraketer
        tcyl(body, 7, 8, 24, sd * 15, 124, -30, dark, HP);
        ell(glow, 6, 6, 2, sd * 15, 124, -43, cyan);
      }
      // bäcken, midja, bål
      ell(body, 33, 10, 19, 0, 98, 0, dark);
      box(body, 16, 10, 3, 0, 94, 19, orange);
      tcyl(body, 14, 16, 14, 0, 107, 0, steel);
      ell(body, 38, 24, 22, 0, 130, 0, white);
      ell(body, 18, 12, 11, -17, 137, 13, grey, 0.28);
      ell(body, 18, 12, 11, 17, 137, 13, grey, -0.28);
      box(glow, 12, 1.8, 1.2, -18, 136, 22, cyan, 0.28);
      box(glow, 12, 1.8, 1.2, 18, 136, 22, cyan, -0.28);
      ell(body, 25, 6, 14, 0, 115, 8, orange);
      // bröstreaktor: ljuspunkt + ring
      ell(glow, 8, 8, 3, 0, 127, 21, amber);
      const ring = new THREE.TorusGeometry(10, 1.6, 6, 20);
      fin(body, ring, 0, 127, 21, orange);
      // ryggsäck
      ell(body, 25, 21, 10, 0, 130, -22, dark);
      // nacke och huvud med hjälm, visir, kam och antenner
      tcyl(body, 5, 6, 8, 0, 152, 0, steel);
      ell(body, 13, 12.5, 14, 0, 163, 1, white);
      ell(body, 9, 7, 8, 0, 157, 10, dark);
      ell(glow, 12, 3.2, 2.2, 0, 165, 13, cyan);
      box(glow, 5, 1.5, 1.2, 0, 159, 15, amber);
      box(body, 3, 14, 18, 0, 176, -1, orange, 0, 0.35);
      for (const sd of [-1, 1]) {
        box(body, 2, 24, 3, sd * 9, 178, -5, white, sd * 0.5);
        ell(body, 4, 6, 5, sd * 13, 161, 0, steel);
      }
      tcyl(body, 0.6, 0.6, 20, 0, 190, -3, dark);
      ell(glow, 1.8, 1.8, 1.8, 0, 200, -3, cyan);
    };

    // provpunkter längs vägen (mitt, ±10 i sidled, 2 och 7 över vägen)
    const probePts: Array<[number, number, number, number]> = []; // x, y, z, s
    for (let i = 0; i < track.n; i += 2) {
      for (const lat of [-10, 0, 10]) {
        for (const h of [2, 7]) {
          probePts.push([
            track.pos[i * 3] + track.right[i * 3] * lat + track.up[i * 3] * h,
            track.pos[i * 3 + 1] + track.right[i * 3 + 1] * lat + track.up[i * 3 + 1] * h,
            track.pos[i * 3 + 2] + track.right[i * 3 + 2] * lat + track.up[i * 3 + 2] * h,
            i * track.ds,
          ]);
        }
      }
    }
    for (const fk of track.forks) {
      for (let i = 0; i < fk.track.n; i += 2) {
        for (const lat of [-8, 0, 8]) {
          probePts.push([fk.track.pos[i * 3] + fk.track.right[i * 3] * lat + fk.track.up[i * 3] * 3, fk.track.pos[i * 3 + 1] + fk.track.right[i * 3 + 1] * lat + fk.track.up[i * 3 + 1] * 3, fk.track.pos[i * 3 + 2] + fk.track.right[i * 3 + 2] * lat + fk.track.up[i * 3 + 2] * 3, -1e9]);
        }
      }
    }
    /** Placerar en robot om ingen del av den hamnar i någon väg (egen väg inom ±ownS undantagen). Returnerar om den placerades. */
    const place = (x: number, y: number, z: number, S: number, yaw: number, ownS = -1): boolean => {
      const m = new THREE.Matrix4().makeRotationY(yaw);
      m.setPosition(x, y, z);
      m.multiply(new THREE.Matrix4().makeScale(S, S, S));
      probe = [];
      mech(m, true);
      const pr = probe as Array<[number, number, number, number]>;
      probe = null;
      const L = track.length;
      for (const [px, py, pz, ps] of probePts) {
        if (ownS >= 0 && ps > -1e8) {
          const d = Math.abs(ps - ownS);
          if (Math.min(d, L - d) < 330) continue;
        }
        for (const [cx, cy, cz, cr] of pr) {
          const dx = px - cx, dy = py - cy, dz = pz - cz;
          const rr = cr + 6;
          if (dx * dx + dy * dy + dz * dz < rr * rr) return false;
        }
      }
      mech(m);
      this.mechMats.push(m.clone());
      return true;
    };

    // 1) kolosser som står bredbent över vägen – man åker under dem
    const f = makeFrame();
    for (const sp of this.mechSpots) {
      track.frameAt(sp.s, f);
      const yaw = Math.atan2(-f.tan.x, -f.tan.z);
      place(f.pos.x, f.pos.y - 34 * 6.4, f.pos.z, 6.4, yaw, sp.s);
    }

    // 2) jättar i fjärran
    const sx: number[] = [], sy: number[] = [], sz: number[] = [];
    for (let i = 0; i < track.n; i += 3) {
      sx.push(track.pos[i * 3]);
      sy.push(track.pos[i * 3 + 1]);
      sz.push(track.pos[i * 3 + 2]);
    }
    const placed: Array<[number, number]> = this.mechSpots.map((p) => [p.x, p.z]);
    let tries = 0;
    let far = 0;
    while (far < count && tries++ < 800) {
      const i = Math.floor(r() * sx.length);
      const ang = r() * Math.PI * 2;
      const dist = 330 + r() * 260;
      const x = sx[i] + Math.cos(ang) * dist;
      const z = sz[i] + Math.sin(ang) * dist;
      let min = Infinity;
      let near = 0;
      for (let j = 0; j < sx.length; j++) {
        const d = Math.hypot(sx[j] - x, sz[j] - z);
        if (d < min) { min = d; near = j; }
      }
      if (min < 280) continue;
      if (placed.some(([px, pz]) => Math.hypot(px - x, pz - z) < 420)) continue;
      const py = Math.min(...sy) - 250 - r() * 30;
      const sc = 6 + r() * 2.5;
      if (!place(x, py, z, sc, Math.atan2(sx[near] - x, sz[near] - z))) continue;
      placed.push([x, z]);
      far++;
    }
    if (body.length) {
      const mesh = new THREE.Mesh(mergeGeometries(body)!, new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.5, roughness: 0.38, emissive: 0x39414f, emissiveIntensity: 1, envMapIntensity: 1.4 }));
      mesh.frustumCulled = false;
      g.add(mesh);
      this.mechMeshes.push(mesh);
      const gm = new THREE.Mesh(mergeGeometries(glow)!, new THREE.MeshBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      gm.frustumCulled = false;
      g.add(gm);
      this.mechMeshes.push(gm);
    }
    // kugghjul i mitten av varje loop (snurrar sakta)
    for (const lp of track.loops) {
      track.frameAt(lp.s0, f);
      const p0 = f.pos.clone();
      const right = f.right.clone();
      const up0 = f.up.clone();
      const tan = f.tan.clone();
      let ymax = -Infinity;
      for (let s = lp.s0; s <= lp.s1; s += track.ds * 2) {
        track.frameAt(s, f);
        ymax = Math.max(ymax, f.pos.y);
      }
      const R = (ymax - p0.y) / 2;
      track.frameAt(lp.s1, f);
      const lat = f.pos.clone().sub(p0).dot(right);
      const center = p0.clone().addScaledVector(up0, R).addScaledVector(right, lat / 2);
      const gr = R * 0.62;
      const parts: THREE.BufferGeometry[] = [];
      const disc = new THREE.CylinderGeometry(gr, gr, 9, 28);
      disc.rotateX(Math.PI / 2);
      parts.push(col(disc, new THREE.Color(0x2a2f38)));
      const hub = new THREE.CylinderGeometry(gr * 0.3, gr * 0.3, 12, 16);
      hub.rotateX(Math.PI / 2);
      parts.push(col(hub, orange));
      const teeth = 14;
      for (let k = 0; k < teeth; k++) {
        const a = (k / teeth) * Math.PI * 2;
        const t = new THREE.BoxGeometry(gr * 0.34, gr * 0.3, 9);
        t.translate(0, gr * 1.04, 0);
        t.rotateZ(a);
        parts.push(col(t, k % 2 ? orange : white));
      }
      const gmesh = new THREE.Mesh(mergeGeometries(parts)!, new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.6, roughness: 0.5 }));
      const holder = new THREE.Object3D();
      holder.matrixAutoUpdate = true;
      holder.position.copy(center);
      holder.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(tan, up0, right));
      holder.add(gmesh);
      g.add(holder);
      this.gears.push({ o: gmesh, w: (this.gears.length % 2 ? -1 : 1) * 0.45 });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(gr * 1.28, 0.7, 6, 48), new THREE.MeshBasicMaterial({ color: 0xff6a1a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      ring.position.copy(center);
      ring.quaternion.copy(holder.quaternion);
      g.add(ring);
    }
  }

  /** Spiraltornet: ett högt, ljusprydt torn mitt i korkskruven (banan varvar upp runt det). */
  private gears: Array<{ o: THREE.Object3D; w: number }> = [];
  private mechSpots: Array<{ s: number; x: number; z: number }> = [];
  /** robotarnas pansarmaterial (förhandsversionen lägger på paneldetaljer) */
  mechArmor: { mat: THREE.MeshStandardMaterial; kind: string }[] = [];
  /** lägsta fotpunkt bland robotarna (golvhöjd) */
  get mechFloor(): number | null {
    if (!this.mechMats.length) return null;
    return Math.min(...this.mechMats.map((m) => m.elements[13]));
  }
  get mechPlaces(): Array<{ s: number; x: number; z: number }> {
    return this.mechSpots;
  }
  private spireLamp?: THREE.Mesh;
  private finishMat?: THREE.MeshBasicMaterial;
  private finishBeam?: THREE.MeshBasicMaterial;
  private warnMat?: THREE.MeshBasicMaterial;
  private barrierMeshes: THREE.Group[] = [];
  movingBarriers: THREE.Group[] = [];
  private tmpV = new THREE.Vector3();
  setBarrierLevel(l: number): void {
    for (const m of this.barrierMeshes) m.visible = m.userData.r < l;
  }
  private buildSpire(track: Track): void {
    const [a, b] = track.def.spire!;
    const sc = track.def.scale;
    const pts = track.def.control.slice(a, b + 1);
    const cx = (pts.reduce((m, p) => m + p[0], 0) / pts.length) * sc;
    const cz = (pts.reduce((m, p) => m + p[2], 0) / pts.length) * sc;
    const y0 = Math.min(...pts.map((p) => p[1])) * sc;
    const y1 = Math.max(...pts.map((p) => p[1])) * sc;
    const bottom = y0 - 420;
    const top = y1 + 150;
    const H = top - bottom;
    const g = this.group;
    const rBot = 46, rTop = 24;
    // fri radie: närmaste vägkant runt spiran
    let rFree = Infinity;
    for (let i = 0; i < track.n; i++) {
      const y = track.pos[i * 3 + 1];
      if (y < y0 - 40 || y > y1 + 40) continue;
      rFree = Math.min(rFree, Math.hypot(track.pos[i * 3] - cx, track.pos[i * 3 + 2] - cz) - track.half[i]);
    }
    this.spireInfo = { cx, cz, bottom, top, rFree };
    const spireStart = g.children.length;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, H, 14, 1, true), new THREE.MeshBasicMaterial({ color: 0x07161a }));
    body.position.set(cx, bottom + H / 2, cz);
    g.add(body);
    this.spireBody = body;
    const rAt = (y: number) => rBot + (rTop - rBot) * ((y - bottom) / H);
    const teal = new THREE.MeshBasicMaterial({ color: 0x2affd0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    const amber = new THREE.MeshBasicMaterial({ color: 0xff7a1a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    const mag = new THREE.MeshBasicMaterial({ color: 0xff2bd6, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    let k = 0;
    for (let y = bottom + 30; y < top; y += 38, k++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(rAt(y) + 0.8, 0.9, 6, 40), k % 4 === 0 ? amber : teal);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(cx, y, cz);
      g.add(ring);
    }
    // lodräta ljusband
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + 0.3;
      const strip = new THREE.Mesh(new THREE.BoxGeometry(1.4, H, 1.4), i % 2 ? mag : teal);
      const rm = rAt(bottom + H / 2);
      strip.position.set(cx + Math.cos(ang) * (rm + 0.4), bottom + H / 2, cz + Math.sin(ang) * (rm + 0.4));
      g.add(strip);
    }
    // antenn med varningsljus
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1.6, 150, 6), new THREE.MeshBasicMaterial({ color: 0x1a2a2e }));
    ant.position.set(cx, top + 75, cz);
    g.add(ant);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(4.5, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff2b3a }));
    lamp.position.set(cx, top + 152, cz);
    g.add(lamp);
    this.spireLamp = lamp;
    this.spireParts = g.children.slice(spireStart);
  }
  /** spirans mått (för förhandsversionens kromspira) */
  spireInfo: { cx: number; cz: number; bottom: number; top: number; rFree: number } | null = null;
  private spireParts: THREE.Object3D[] = [];
  hideSpire(): void {
    for (const o of this.spireParts) o.visible = false;
    this.spireBody = null;
    this.spireLamp = undefined;
  }

  private buildTunnel(track: Track): void {
    const [s0, s1] = track.tunnel!;
    const g = this.group;
    const f = makeFrame();
    const A = 16;
    const B = 10.5;
    const K = 16;
    const i0 = Math.floor(s0 / track.ds);
    const i1 = Math.ceil(s1 / track.ds);
    const pos: number[] = [];
    const col: number[] = [];
    const tuv: number[] = [];
    const idx: number[] = [];
    const lp: number[][] = [[], []];
    const luv: number[] = [];
    const lidx: number[] = [];
    const wtn = this.theme === 'water', itn = this.theme === 'ice';
    const c0 = new THREE.Color(wtn ? 0x06384a : itn ? 0x5f86b0 : 0x151a26);
    const c1 = new THREE.Color(wtn ? 0x0f8aa8 : itn ? 0xcfe8ff : 0x2a3347);
    const rib = new THREE.Color(wtn ? 0x30ffe0 : 0xffffff);
    const ribPink = new THREE.Color(0xff3ad8);
    const tmp = new THREE.Vector3();
    const stripAt = (phi: number, side: number, off: number) => {
      tmp.copy(f.pos).addScaledVector(f.right, Math.cos(phi) * (A - 0.3) * 1).addScaledVector(f.up, Math.sin(phi) * (B - 0.3) + off);
      lp[side].push(tmp.x, tmp.y, tmp.z);
    };
    for (let i = i0; i <= i1; i++) {
      track.frameAt(i * track.ds, f);
      for (let k = 0; k <= K; k++) {
        const phi = (Math.PI * k) / K;
        tmp.copy(f.pos).addScaledVector(f.right, Math.cos(phi) * A).addScaledVector(f.up, Math.sin(phi) * B);
        pos.push(tmp.x, tmp.y, tmp.z);
        tuv.push(k / K, i * track.ds);
        const c = c0.clone().lerp(c1, Math.sin(phi) * 0.8 + (((i >> 1) & 1) ? 0.08 : 0));
        if (wtn) {
          // glastunnel: lysande ribbor var 8:e tvärsnitt, rosa ribba var 32:a
          if (i % 8 === 0) c.lerp(i % 32 === 0 ? ribPink : rib, 0.9).multiplyScalar(1.5);
        } else if (itn) {
          // kristallis: ojämna, frostiga fläckar och blå sprickor
          const h = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
          const n = h - Math.floor(h);
          c.multiplyScalar(0.78 + n * 0.42);
          if (n > 0.93) c.lerp(rib, 0.7).multiplyScalar(1.25);
          if (i % 40 === 0) c.lerp(new THREE.Color(0x30e0ff), 0.7).multiplyScalar(1.3);
        }
        col.push(c.r, c.g, c.b);
      }
      if (i < i1) {
        const row = (i - i0) * (K + 1);
        for (let k = 0; k < K; k++) {
          const a = row + k, b = a + 1, c = a + K + 1, d = c + 1;
          idx.push(a, b, c, b, d, c);
        }
      }
      // två lysremsor i taket (vid 62° och 118°)
      for (let sd = 0; sd < 2; sd++) {
        const phi = sd ? (Math.PI * 118) / 180 : (Math.PI * 62) / 180;
        for (const w of [-0.35, 0.35]) stripAt(phi + w * 0.04, sd, 0);
        const v = ((i - i0) * track.ds) / 9;
        luv.push(0, v, 1, v);
      }
    }
    const shell = new THREE.BufferGeometry();
    shell.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    shell.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    shell.setAttribute('uv', new THREE.Float32BufferAttribute(tuv, 2));
    shell.setIndex(idx);
    const shellMesh = new THREE.Mesh(shell, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: wtn, opacity: wtn ? 0.5 : 1, depthWrite: !wtn }));
    shellMesh.frustumCulled = false;
    if (wtn) shellMesh.renderOrder = 3;
    g.add(shellMesh);
    if (!wtn) this.tunnelMats.push(shellMesh.material as THREE.MeshBasicMaterial);

    // lysremsor (varje sida: två punkter per tvärsnitt, interleavad i lp[sd])
    const rows = i1 - i0 + 1;
    const lposAll: number[] = [];
    const luvAll: number[] = [];
    for (let sd = 0; sd < 2; sd++) {
      for (let r = 0; r < rows; r++) {
        lposAll.push(lp[sd][r * 6], lp[sd][r * 6 + 1], lp[sd][r * 6 + 2], lp[sd][r * 6 + 3], lp[sd][r * 6 + 4], lp[sd][r * 6 + 5]);
        const v = (r * track.ds) / 9;
        luvAll.push(0, v, 1, v);
      }
      const base = sd * rows * 2;
      for (let r = 0; r < rows - 1; r++) {
        const a = base + r * 2;
        lidx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    void luv;
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(lposAll, 3));
    lg.setAttribute('uv', new THREE.Float32BufferAttribute(luvAll, 2));
    lg.setIndex(lidx);
    const dash = dashTexture();
    const lights = new THREE.Mesh(
      lg,
      new THREE.MeshBasicMaterial({ map: dash, color: wtn ? 0x40ffe8 : itn ? 0xb8e8ff : 0xffb45a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    );
    lights.frustumCulled = false;
    g.add(lights);

    // portaler
    const parts: THREE.BufferGeometry[] = [];
    const bx = (w: number, h: number, d: number, x: number, y: number) => {
      const b = new THREE.BoxGeometry(w, h, d);
      b.translate(x, y, 0);
      parts.push(b);
    };
    bx(2.6, B + 3, 2.2, -(A + 1.3), (B + 3) / 2);
    bx(2.6, B + 3, 2.2, A + 1.3, (B + 3) / 2);
    bx(2 * A + 5.2, 2.6, 2.2, 0, B + 2);
    bx(2 * A + 5.2, 0.5, 2.3, 0, B + 0.2);
    const portal = mergeGeometries(parts)!;
    const pm = new THREE.MeshBasicMaterial({ color: wtn ? 0x30ffe0 : itn ? 0xcfeaff : 0xff8a3a });
    for (const s of [s0, s1]) {
      track.frameAt(s, f);
      const m = new THREE.Mesh(portal, pm);
      m.matrixAutoUpdate = false;
      m.matrix.makeBasis(f.right, f.up, f.tan.clone().negate()).setPosition(f.pos);
      g.add(m);
      this.tunnelPortals.push(m);
    }
  }

  private buildCity(track: Track, count: number, hMax = 620): THREE.Mesh {
    const r = rng(1234);
    const parts: THREE.BufferGeometry[] = [];
    const tint = (this.theme === 'water' ? [0x2affd0, 0x19e6ff, 0xff2bd6, 0x3a7bff, 0x7affb0, 0xffffff] : this.theme === 'ice' ? [0xbfe8ff, 0x7ad8ff, 0xffffff, 0xff5ae0, 0x19e6ff, 0x9ab8ff] : this.theme === 'mecha' ? [0xff6a1a, 0x7ad0ff, 0xffffff, 0xff3a2a, 0x9aa8b8, 0xffb060] : this.theme === 'cyber' ? [0x2affd0, 0xff7a1a, 0xff2bd6, 0x19e6ff, 0xffd36a, 0x7a5cff] : [0x19e6ff, 0xff2bd6, 0xff9a1f, 0x7a5cff, 0xb6ff2a, 0x3a7bff]).map((c) => new THREE.Color(c));
    const beacons: number[] = [];
    const sx: number[] = [], sz: number[] = [], sy: number[] = [];
    for (let i = 0; i < track.n; i += 3) {
      sx.push(track.pos[i * 3]);
      sy.push(track.pos[i * 3 + 1]);
      sz.push(track.pos[i * 3 + 2]);
    }
    // sidovägar (broar) ska också hållas fria från byggnader
    for (const fk of track.forks) {
      for (let i = 0; i < fk.track.n; i += 3) {
        sx.push(fk.track.pos[i * 3]);
        sy.push(fk.track.pos[i * 3 + 1]);
        sz.push(fk.track.pos[i * 3 + 2]);
      }
    }
    let placed = 0;
    for (let tries = 0; tries < count * 40 && placed < count; tries++) {
      const i = Math.floor(r() * sx.length);
      const ang = r() * Math.PI * 2;
      const dist = 60 + r() * 380;
      const x = sx[i] + Math.cos(ang) * dist;
      const z = sz[i] + Math.sin(ang) * dist;
      const w = 14 + r() * 40;
      const d = 14 + r() * 40;
      let min = Infinity;
      for (let j = 0; j < sx.length; j++) {
        const dx = sx[j] - x, dz = sz[j] - z;
        const dd = dx * dx + dz * dz;
        if (dd < min) min = dd;
      }
      if (Math.sqrt(min) < 45 + Math.max(w, d) * 0.7) continue;
      if (this.mechSpots.some((p) => Math.hypot(p.x - x, p.z - z) < 230)) continue;
      const h = 80 + Math.pow(r(), 2.2) * hMax;
      const base = sy[i] - 260 - r() * 60;
      const geo = new THREE.BoxGeometry(w, h, d);
      const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
      for (let u = 0; u < uv.count; u++) uv.setXY(u, (uv.getX(u) * Math.max(w, d)) / 44, (uv.getY(u) * h) / 70);
      geo.translate(x, base + h / 2, z);
      const c = tint[Math.floor(r() * tint.length)].clone().multiplyScalar(0.55 + r() * 0.45);
      const colors = new Float32Array(geo.getAttribute('position').count * 3);
      for (let v = 0; v < colors.length; v += 3) {
        colors[v] = c.r; colors[v + 1] = c.g; colors[v + 2] = c.b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      parts.push(geo);
      this.citySpots.push({ x, z, base, w, d, h, c: c.clone(), tx: sx[i], ty: sy[i], tz: sz[i] });
      if (h > 330) beacons.push(x, base + h + 2, z);
      placed++;
    }
    const merged = mergeGeometries(parts)!;
    parts.forEach((p) => p.dispose());
    const mesh = new THREE.Mesh(merged, new THREE.MeshBasicMaterial({ map: windowTexture(), vertexColors: true }));
    mesh.frustumCulled = false;
    this.cityMesh = mesh;
    this.beacons = new THREE.Points(
      new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(beacons, 3)),
      new THREE.PointsMaterial({ color: 0xff3b5c, size: 7, sizeAttenuation: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, map: beaconTexture() }),
    );
    this.beacons.frustumCulled = false;
    this.group.add(this.beacons);
    return mesh;
  }

  update(dt: number, camPos: THREE.Vector3): void {
    for (const m of this.movingBarriers) {
      if (!m.visible) continue;
      const fr = m.userData.fr, br = m.userData.br;
      m.matrix.makeBasis(fr.right, fr.up, fr.tan.clone().negate()).setPosition(fr.pos.clone().addScaledVector(fr.right, this.track.barrierX(br)).addScaledVector(fr.up, 1.3));
      m.matrix.scale(this.tmpV.set(br.w / 5, 1, 1));
    }
    this.sky.position.copy(camPos);
    this.stars.position.copy(camPos);
    cloudTime.value += dt;
    for (const o of this.skyFollow) o.position.copy(camPos).add(o.userData.off as THREE.Vector3);
    if (this.sea) this.sea.position.set(Math.round(camPos.x / 200) * 200, this.sea.position.y, Math.round(camPos.z / 200) * 200);
    this.padTex.offset.y -= dt * 0.9;
    for (const m of this.beams) {
      const u = m.userData;
      m.rotation.x = u.ax + Math.sin(this.t * u.sp + u.ph) * 0.22;
      m.rotation.z = u.az + Math.cos(this.t * u.sp * 0.8 + u.ph) * 0.22;
    }
    if (this.waterMesh && this.waterTex) {
      this.waterMesh.position.set(Math.round(camPos.x / 200) * 200, this.waterMesh.position.y, Math.round(camPos.z / 200) * 200);
      this.waterTex.offset.x += dt * 0.004;
      this.waterTex.offset.y += dt * 0.0026;
    }
    for (const [l, r] of this.wallTex) {
      l.offset.x += dt * 0.6;
      r.offset.x -= dt * 0.6;
    }
    (this.beacons.material as THREE.PointsMaterial).opacity = 0.55 + 0.45 * Math.sin(this.t * 3);
    if (this.warnMat) this.warnMat.opacity = 0.6 + 0.4 * Math.abs(Math.sin(this.t * 6));
    if (this.finishMat) this.finishMat.opacity = 0.6 + 0.4 * Math.sin(this.t * 5);
    if (this.finishBeam) this.finishBeam.opacity = 0.4 + 0.25 * Math.sin(this.t * 3);
    if (this.spireLamp) (this.spireLamp.material as THREE.MeshBasicMaterial).color.setHex(Math.sin(this.t * 2.4) > 0.1 ? 0xff2b3a : 0x2a0508);
    for (const gr of this.gears) gr.o.rotation.z += dt * gr.w;
    this.cityLife?.update(this.t, camPos);
    emberTime.value = this.t;
    this.t += dt;
  }
}
