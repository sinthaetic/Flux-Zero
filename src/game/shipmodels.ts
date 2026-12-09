import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export type ShipId = 'vektor' | 'kestrel' | 'bastion' | 'shard' | 'corvid' | 'mammoth' | 'helix' | 'ember';

/** Värden 1–10. Summan är ungefär lika för alla skepp så ingen är bäst överallt. */
export interface ShipStats {
  speed: number; // topfart
  accel: number; // acceleration
  handling: number; // styrning/grepp
  shield: number; // tyngd: tål knuffar, svårare att prejas av banan
}

export interface ShipDef {
  id: ShipId;
  nameKey: 'shipVektor' | 'shipKestrel' | 'shipBastion' | 'shipShard' | 'shipCorvid' | 'shipMammoth' | 'shipHelix' | 'shipEmber';
  roleKey: 'roleVektor' | 'roleKestrel' | 'roleBastion' | 'roleShard' | 'roleCorvid' | 'roleMammoth' | 'roleHelix' | 'roleEmber';
  stats: ShipStats;
  base: string; // skrovfärg
  stripe: string;
  stripe2: string;
  dark: string;
  accent: number; // lysande detaljer
  glow: number; // motorfärg
  number: string;
  fuseW: number; // skrovbredd
  podX: number; // avstånd från mitten till motorpodd
  podW: number;
  podLen: number;
  fin: number;
  scale: number;
  noseLen?: number; // nosens längd (1 = normal)
  podZ?: number; // pods förskjutning i längdled (− = framåt)
  rearWing?: number; // bakvingens halva spännvidd (0 = ingen)
  canard?: number; // främre små vingar (0 = inga)
  delta?: number; // svepande huvudvinge, halv spännvidd
  heavy?: boolean; // pansarplåtar och stötfångare
  centerEngine?: boolean; // tredje motor i mitten
  tail?: 'pods' | 'center' | 'v' | 'none'; // stjärtfenor
  nose?: 'point' | 'blunt' | 'fork'; // nosform
  sweep?: number; // armvingens pilning (− = framåtpilad)
  wingT?: number; // armvingens tjocklek
  canopyZ?: number; // cockpitens läge i längdled
  canopyS?: number; // cockpitens storlek
  livery?: 'chevron' | 'racing' | 'bands' | 'split' | 'flame' | 'stealth'; // lackeringsmönster
}

export const SHIPS: ShipDef[] = [
  { id: 'vektor', nameKey: 'shipVektor', roleKey: 'roleVektor', stats: { speed: 6, accel: 6, handling: 6, shield: 6 }, base: '#d9d7cf', stripe: '#19e6ff', stripe2: '#8a9099', dark: '#1a2140', accent: 0xff2bd6, glow: 0x19e6ff, number: '07', fuseW: 1, podX: 1.25, podW: 0.34, podLen: 1, fin: 1, scale: 1.5, livery: 'chevron' },
  { id: 'kestrel', nameKey: 'shipKestrel', roleKey: 'roleKestrel', stats: { speed: 9, accel: 6, handling: 5, shield: 3 }, base: '#aaa596', stripe: '#ff7a1a', stripe2: '#3a3d44', dark: '#2a1a10', accent: 0xff6a00, glow: 0xff9a1f, number: '23', fuseW: 0.75, podX: 1.5, podW: 0.26, podLen: 1.15, fin: 1.4, scale: 1.5, noseLen: 1.3, podZ: 0.35, canard: 0.6, tail: 'center', sweep: -0.9, wingT: 0.08, canopyZ: 0.35, livery: 'racing' },
  { id: 'bastion', nameKey: 'shipBastion', roleKey: 'roleBastion', stats: { speed: 4, accel: 5, handling: 7, shield: 9 }, base: '#6f7a5a', stripe: '#d9d7cf', stripe2: '#9ad12a', dark: '#0f2a22', accent: 0xb6ff2a, glow: 0x7dffb0, number: '88', fuseW: 1.25, podX: 1.1, podW: 0.46, podLen: 0.88, fin: 0.7, scale: 1.45, noseLen: 0.85, rearWing: 1.9, nose: 'blunt', tail: 'v', sweep: 0.3, wingT: 0.18, canopyS: 1.15, livery: 'bands' },
  { id: 'shard', nameKey: 'shipShard', roleKey: 'roleShard', stats: { speed: 5, accel: 9, handling: 8, shield: 3 }, base: '#3b3f4a', stripe: '#ff2bd6', stripe2: '#c9ccd4', dark: '#0d0820', accent: 0x19e6ff, glow: 0xff5ae0, number: '13', fuseW: 0.9, podX: 1.75, podW: 0.3, podLen: 0.85, fin: 0.5, scale: 1.5, noseLen: 1.1, podZ: -0.3, canard: 1.3, rearWing: 1.2, nose: 'fork', tail: 'v', sweep: -0.3, livery: 'split' },
  { id: 'corvid', nameKey: 'shipCorvid', roleKey: 'roleCorvid', stats: { speed: 7, accel: 6, handling: 6, shield: 5 }, base: '#25272e', stripe: '#ff3b2e', stripe2: '#8a8f99', dark: '#0b0d12', accent: 0xff3b2e, glow: 0xff6a3a, number: '44', fuseW: 1.1, podX: 1.0, podW: 0.3, podLen: 0.9, fin: 0.4, scale: 1.5, noseLen: 1.2, delta: 2.3, tail: 'none', wingT: 0.05, livery: 'stealth' },
  { id: 'mammoth', nameKey: 'shipMammoth', roleKey: 'roleMammoth', stats: { speed: 3, accel: 4, handling: 7, shield: 10 }, base: '#9b9a92', stripe: '#ffb21f', stripe2: '#2a2c31', dark: '#23262c', accent: 0xffa000, glow: 0xffb040, number: '99', fuseW: 1.5, podX: 1.25, podW: 0.55, podLen: 0.8, fin: 0.5, scale: 1.45, noseLen: 0.7, rearWing: 2.2, heavy: true, nose: 'blunt', tail: 'none', wingT: 0.22, canopyS: 1.2, canopyZ: -0.3, livery: 'bands' },
  { id: 'helix', nameKey: 'shipHelix', roleKey: 'roleHelix', stats: { speed: 8, accel: 7, handling: 6, shield: 3 }, base: '#e3e6e8', stripe: '#00c2a8', stripe2: '#8a9099', dark: '#12202e', accent: 0x00ffd5, glow: 0x5affea, number: '31', fuseW: 0.8, podX: 1.35, podW: 0.28, podLen: 1.2, fin: 1.0, scale: 1.5, noseLen: 1.5, canard: 0.9, centerEngine: true, tail: 'center', sweep: 0.8, wingT: 0.07, canopyZ: 0.2, livery: 'racing' },
  { id: 'ember', nameKey: 'shipEmber', roleKey: 'roleEmber', stats: { speed: 6, accel: 8, handling: 5, shield: 5 }, base: '#b45620', stripe: '#2a2c31', stripe2: '#d9d7cf', dark: '#1a0608', accent: 0xffd400, glow: 0xff4020, number: '66', fuseW: 1.15, podX: 1.5, podW: 0.42, podLen: 1.0, fin: 1.2, scale: 1.5, noseLen: 0.9, rearWing: 1.6, canard: 0.5, nose: 'blunt', tail: 'none', canopyZ: 0.95, canopyS: 1.1, wingT: 0.14, livery: 'flame' },
];

export interface ShipModel {
  group: THREE.Group;
  engines: THREE.Vector3[]; // bakre motorpositioner (modellkoordinater)
}

const UV_W = 4.4;
const UV_L = 6.6;

function planarUV(g: THREE.BufferGeometry): void {
  const p = g.getAttribute('position');
  const uv = new Float32Array(p.count * 2);
  const nr = g.getAttribute('normal');
  for (let i = 0; i < p.count; i++) {
    const vz = 1 - (p.getZ(i) + UV_L / 2) / UV_L; // nos (−z) överst i texturen
    if (nr && Math.abs(nr.getY(i)) < 0.55) {
      // sidoytor: sampla den smala kantremsan längst till vänster (bas + en tvärgående stripe) så ränderna inte smetas ut
      uv[i * 2] = 0.03 + Math.min(1, Math.max(0, (p.getY(i) + 0.4) / 1.4)) * 0.08;
      uv[i * 2 + 1] = vz;
    } else {
      uv[i * 2] = (p.getX(i) + UV_W / 2) / UV_W;
      uv[i * 2 + 1] = vz;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** Platt polygon (x,z) extruderad uppåt. */
function prism(pts: Array<[number, number]>, depth: number, y0 = 0, bevel = 0.09): THREE.BufferGeometry {
  const shape = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: bevel > 0.03 ? 4 : 2, steps: 1 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0, 0);
  planarUV(g);
  return g;
}

/** Loftad kropp: ringar [z, halvbredd, halvhöjd, centrumhöjd] med avrundad (superellips) sektion. */
function loft(rings: Array<[number, number, number, number]>, cx = 0, seg = 18, e = 2.7): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const sgn = (v: number) => (v < 0 ? -1 : 1);
  for (const [z, hw, hh, cy] of rings) {
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      const c = Math.cos(a), sn = Math.sin(a);
      pos.push(cx + hw * sgn(c) * Math.pow(Math.abs(c), 2 / e), cy + hh * sgn(sn) * Math.pow(Math.abs(sn), 2 / e), z);
    }
  }
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < seg; j++) {
      const a = i * seg + j, b = (i + 1) * seg + j, c = i * seg + ((j + 1) % seg), d = (i + 1) * seg + ((j + 1) % seg);
      idx.push(a, c, b, c, d, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  planarUV(g);
  return g;
}

/** Tillverkad/använd-känsla: platttoner, fogar, nitar, varningsränder, ventilprickar, stencilmärkning och slitage. */
function techOverlay(g: CanvasRenderingContext2D, d: ShipDef, W: number, H: number): void {
  let seed = d.number.charCodeAt(0) * 131 + d.number.charCodeAt(1) * 17 + 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // dämpa de stora mönstren så accentfärgen blir en detalj i stället för hela skrovet
  g.globalAlpha = 0.5;
  g.fillStyle = d.base;
  g.fillRect(0, 0, W, H);
  g.globalAlpha = 1;
  // plåtar med egen nyans
  const rows = [0, 90, 170, 270, 380, 480, 560, 660, H];
  for (let r = 0; r < rows.length - 1; r++) {
    let x = 0;
    while (x < W) {
      const w = 90 + rnd() * 170;
      const k = rnd();
      g.fillStyle = k < 0.33 ? 'rgba(255,255,255,0.09)' : k < 0.66 ? 'rgba(0,0,0,0.09)' : 'rgba(0,0,0,0)';
      g.fillRect(x, rows[r], w, rows[r + 1] - rows[r]);
      // fog
      g.fillStyle = 'rgba(8,8,14,0.55)';
      g.fillRect(x, rows[r], 3, rows[r + 1] - rows[r]);
      g.fillStyle = 'rgba(255,255,255,0.18)';
      g.fillRect(x + 3, rows[r], 1.5, rows[r + 1] - rows[r]);
      // nitar
      for (let y = rows[r] + 12; y < rows[r + 1] - 8; y += 34) {
        g.fillStyle = 'rgba(10,10,16,0.5)';
        g.fillRect(x + 9, y, 3, 3);
      }
      x += w;
    }
    g.fillStyle = 'rgba(8,8,14,0.6)';
    g.fillRect(0, rows[r], W, 3);
    g.fillStyle = 'rgba(255,255,255,0.2)';
    g.fillRect(0, rows[r] + 3, W, 1.5);
  }
  // varningsfält med diagonala ränder
  const hazard = (x: number, y: number, w: number, h: number) => {
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.fillStyle = 'rgba(20,20,26,0.82)';
    g.fillRect(x, y, w, h);
    g.fillStyle = 'rgba(235,235,225,0.92)';
    for (let k = -h; k < w + h; k += 18) {
      g.beginPath();
      g.moveTo(x + k, y + h);
      g.lineTo(x + k + 8, y + h);
      g.lineTo(x + k + 8 + h, y);
      g.lineTo(x + k + h, y);
      g.closePath();
      g.fill();
    }
    g.restore();
  };
  hazard(W * 0.06, H * 0.32, 120, 34);
  hazard(W - 190, H * 0.5, 130, 34);
  hazard(W * 0.28, H * 0.9, 150, 28);
  // ventilprickar
  const dots = (x: number, y: number, cols: number, rws: number) => {
    for (let i = 0; i < cols; i++)
      for (let j = 0; j < rws; j++) {
        g.fillStyle = 'rgba(8,8,12,0.85)';
        g.beginPath();
        g.arc(x + i * 11, y + j * 11, 3.2, 0, Math.PI * 2);
        g.fill();
      }
  };
  dots(W * 0.12, H * 0.56, 7, 4);
  dots(W - 120, H * 0.2, 6, 3);
  dots(W * 0.4, H * 0.76, 8, 3);
  // små textrader och varningsmärken
  g.fillStyle = 'rgba(14,14,22,0.82)';
  g.font = '700 13px "Courier New", monospace';
  g.textAlign = 'left';
  g.fillText('FZ//RACING DIV.', 20, H * 0.12);
  g.fillText('MODEL ' + d.number + '-' + d.id.slice(0, 3).toUpperCase(), W - 190, H * 0.38);
  g.font = '700 10px "Courier New", monospace';
  g.fillText('NO STEP · CAUTION: EXHAUST', 24, H * 0.46);
  g.fillText('HEAT SHIELD // DO NOT TOUCH', W - 230, H * 0.74);
  g.fillRect(W * 0.55, H * 0.7, 80, 3);
  g.fillRect(W * 0.55, H * 0.7 + 8, 56, 3);
  // varningstriangel
  g.beginPath();
  g.moveTo(W - 60, H * 0.1);
  g.lineTo(W - 36, H * 0.1 + 42);
  g.lineTo(W - 84, H * 0.1 + 42);
  g.closePath();
  g.fillStyle = 'rgba(255,196,20,0.92)';
  g.fill();
  g.fillStyle = 'rgba(14,14,22,0.9)';
  g.fillRect(W - 62, H * 0.1 + 14, 4, 16);
  g.fillRect(W - 62, H * 0.1 + 34, 4, 4);
  // stor stencilsiffra (skuggad) i skrovets färg
  g.save();
  g.translate(W * 0.2, H * 0.68);
  g.rotate(-Math.PI / 2);
  g.font = '900 96px Orbitron, sans-serif';
  g.fillStyle = 'rgba(14,14,22,0.7)';
  g.textAlign = 'center';
  g.fillText(d.number, 0, 0);
  g.restore();
  // kantslitage: rost, repor och sot
  for (let i = 0; i < 520; i++) {
    const edge = rnd() < 0.5 ? rnd() * 34 : W - rnd() * 34;
    const y = rnd() * H;
    const k = rnd();
    g.fillStyle = k < 0.5 ? `rgba(${120 + rnd() * 50},${60 + rnd() * 30},30,${0.25 + rnd() * 0.4})` : `rgba(235,235,225,${0.2 + rnd() * 0.3})`;
    g.fillRect(edge, y, 1 + rnd() * 4, 1 + rnd() * 3);
  }
  for (let i = 0; i < 60; i++) {
    const x = rnd() * W, y = rnd() * H;
    g.strokeStyle = rnd() < 0.5 ? 'rgba(235,235,230,0.35)' : 'rgba(10,10,14,0.35)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (rnd() - 0.5) * 50, y + (rnd() - 0.5) * 18);
    g.stroke();
  }
  const soot = g.createLinearGradient(0, H * 0.6, 0, H);
  soot.addColorStop(0, 'rgba(10,8,8,0)');
  soot.addColorStop(1, 'rgba(10,8,8,0.55)');
  g.fillStyle = soot;
  g.fillRect(0, H * 0.6, W, H * 0.4);
}

function liveryTexture(d: ShipDef): THREE.CanvasTexture {
  const W = 512;
  const H = Math.round((W * UV_L) / UV_W);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = d.base;
  g.fillRect(0, 0, W, H);
  // paneler: mörkare plattor och fina linjer
  g.fillStyle = 'rgba(0,0,0,0.08)';
  for (let y = 0; y < H; y += 120) g.fillRect(0, y, W, 60);
  g.strokeStyle = 'rgba(0,0,0,0.35)';
  g.lineWidth = 2;
  for (let y = 40; y < H; y += 90) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(W, y);
    g.stroke();
  }
  // mittstråk
  g.fillStyle = d.stripe;
  g.fillRect(W / 2 - 26, 0, 52, H);
  g.fillStyle = d.dark;
  g.fillRect(W / 2 - 6, 0, 12, H);
  const pat = d.livery ?? 'chevron';
  if (pat === 'chevron') {
  g.fillStyle = d.stripe2;
  for (let i = 0; i < 4; i++) {
    const y = 90 + i * 48;
    g.beginPath();
    g.moveTo(W / 2, y);
    g.lineTo(W / 2 + 150, y + 90);
    g.lineTo(W / 2 + 150, y + 112);
    g.lineTo(W / 2, y + 22);
    g.lineTo(W / 2 - 150, y + 112);
    g.lineTo(W / 2 - 150, y + 90);
    g.closePath();
    g.globalAlpha = 0.9 - i * 0.18;
    g.fill();
  }
  g.globalAlpha = 1;
  } else if (pat === 'racing') {
    // två långa racingränder med kantlinjer
    for (const k of [-1, 1]) {
      g.fillStyle = d.stripe2;
      g.fillRect(W / 2 + k * 92 - 17, 0, 34, H);
      g.fillStyle = d.dark;
      g.fillRect(W / 2 + k * 92 - 3, 0, 6, H);
      g.fillStyle = d.stripe;
      g.fillRect(W / 2 + k * 128 - 5, 0, 10, H);
    }
  } else if (pat === 'bands') {
    // breda tvärband (industriellt)
    for (let i = 0; i < 4; i++) {
      const y = 60 + i * 150;
      g.fillStyle = i % 2 ? d.stripe2 : d.stripe;
      g.fillRect(0, y, W, 46);
      g.fillStyle = d.dark;
      g.fillRect(0, y + 46, W, 5);
    }
  } else if (pat === 'split') {
    // diagonal tvåfärgsdelning
    g.fillStyle = d.stripe;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(W, 0);
    g.lineTo(W, H * 0.42);
    g.lineTo(0, H * 0.62);
    g.closePath();
    g.fill();
    g.fillStyle = d.stripe2;
    g.beginPath();
    g.moveTo(0, H * 0.62);
    g.lineTo(W, H * 0.42);
    g.lineTo(W, H * 0.47);
    g.lineTo(0, H * 0.67);
    g.closePath();
    g.fill();
  } else if (pat === 'flame') {
    // lågor som sveper från bak mot nos
    g.fillStyle = d.stripe2;
    for (const k of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        g.beginPath();
        const x0 = W / 2 + k * (40 + i * 38);
        g.moveTo(x0, H);
        g.bezierCurveTo(x0 + k * 30, H * 0.8, x0 - k * 20, H * (0.7 - i * 0.07), x0 + k * 6, H * (0.5 - i * 0.07));
        g.bezierCurveTo(x0 + k * 34, H * 0.7, x0 + k * 44, H * 0.82, x0 + k * 40, H);
        g.closePath();
        g.fill();
      }
    }
    g.fillStyle = d.stripe;
    g.fillRect(W / 2 - 14, 0, 28, H);
  } else {
    // stealth: nästan enfärgad med tunna ljuslinjer
    g.fillStyle = d.stripe;
    g.fillRect(W / 2 - 3, 0, 6, H);
    g.fillRect(W / 2 - 150, H * 0.2, 300, 3);
    g.fillRect(W / 2 - 110, H * 0.28, 220, 3);
    g.fillStyle = d.stripe2;
    g.fillRect(W / 2 - 70, H * 0.6, 140, 8);
  }
  // pod-ränder (ytterkanter)
  g.fillStyle = d.stripe2;
  g.fillRect(0, H * 0.45, 70, 26);
  g.fillRect(W - 70, H * 0.45, 70, 26);
  g.fillStyle = d.stripe;
  g.fillRect(0, H * 0.45 + 40, 70, 8);
  g.fillRect(W - 70, H * 0.45 + 40, 70, 8);
  // startnummer och teknisk märkning
  g.fillStyle = d.dark;
  g.font = '900 120px Orbitron, sans-serif';
  g.textAlign = 'center';
  g.fillText(d.number, W / 2 + 120, H * 0.68);
  g.font = '700 18px Orbitron, sans-serif';
  g.fillText('FZ-' + d.number, W / 2 - 150, H * 0.82);
  g.fillRect(W / 2 - 220, H * 0.84, 120, 4);
  // varningsränder bak
  g.save();
  g.beginPath();
  g.rect(0, H - 90, W, 90);
  g.clip();
  g.fillStyle = d.dark;
  g.fillRect(0, H - 90, W, 90);
  g.fillStyle = d.stripe2;
  for (let x = -100; x < W + 100; x += 44) {
    g.beginPath();
    g.moveTo(x, H);
    g.lineTo(x + 22, H);
    g.lineTo(x + 62, H - 90);
    g.lineTo(x + 40, H - 90);
    g.closePath();
    g.fill();
  }
  g.restore();
  techOverlay(g, d, W, H);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Modeller byggda i Blender (tools/blender) som ersätter de kodade skeppen när de laddats. */
const GLB_IDS: ShipId[] = ['vektor', 'kestrel', 'bastion', 'shard', 'corvid', 'mammoth', 'helix', 'ember'];
const glbScenes = new Map<string, THREE.Object3D>();
export async function loadShipGlbs(base: string): Promise<boolean> {
  const loader = new GLTFLoader();
  let any = false;
  await Promise.all(
    GLB_IDS.map(async (id) => {
      try {
        const gltf = await loader.loadAsync(`${base}models/${id}.glb`);
        glbScenes.set(id, gltf.scene);
        any = true;
      } catch {
        /* faller tillbaka på den kodade modellen */
      }
    }),
  );
  return any;
}

function fromGlb(d: ShipDef, mats: Record<string, THREE.Material>): ShipModel {
  const scene = glbScenes.get(d.id)!;
  scene.updateMatrixWorld(true);
  const buckets = new Map<string, THREE.BufferGeometry[]>();
  const engines: THREE.Vector3[] = [];
  scene.traverse((o) => {
    if (o.name.startsWith('engine_')) engines.push(o.getWorldPosition(new THREE.Vector3()));
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const name = (m.material as THREE.Material).name;
    let g = m.geometry.clone();
    g.applyMatrix4(m.matrixWorld);
    if (g.index) g = g.toNonIndexed();
    for (const n of Object.keys(g.attributes)) if (!['position', 'normal'].includes(n)) g.deleteAttribute(n);
    planarUV(g);
    const list = buckets.get(name) ?? [];
    list.push(g);
    buckets.set(name, list);
  });
  const group = new THREE.Group();
  for (const [name, list] of buckets) {
    const mat = mats[name] ?? mats.dark;
    group.add(new THREE.Mesh(mergeGeometries(list)!, mat));
    list.forEach((g) => g.dispose());
  }
  group.position.y = -0.2;
  engines.forEach((e) => (e.y -= 0.2));
  const wrap = new THREE.Group();
  wrap.add(group);
  return { group: wrap, engines };
}

const stdMats = new Set<THREE.MeshStandardMaterial>();
let shipEnv: THREE.Texture | null = null;
/** Miljöreflektioner för alla skeppsmaterial (byts vid banbyte). */
export function setShipEnv(tex: THREE.Texture): void {
  shipEnv = tex;
  for (const m of stdMats) {
    m.envMap = tex;
    m.needsUpdate = true;
  }
}
function std(p: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial(p);
  if (shipEnv) m.envMap = shipEnv;
  stdMats.add(m);
  return m;
}

const mapCache = new Map<string, { orm: THREE.CanvasTexture; bump: THREE.CanvasTexture }>();
/** Rough/metal (G/B) och relief (bump) för skrovet: panelfogar, nitar, ventiler och slitage. */
function detailMaps(d: ShipDef): { orm: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const key = d.id + d.base + d.stripe;
  const hit = mapCache.get(key);
  if (hit) return hit;
  const W = 256;
  const H = Math.round((W * UV_L) / UV_W);
  let seed = d.number.charCodeAt(0) * 97 + d.number.charCodeAt(1) * 13;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const mk = () => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    return c;
  };
  const co = mk(), cb = mk();
  const o = co.getContext('2d')!, b = cb.getContext('2d')!;
  // lack: halvblank, delvis metallisk
  o.fillStyle = 'rgb(255,128,64)';
  o.fillRect(0, 0, W, H);
  b.fillStyle = 'rgb(140,140,140)';
  b.fillRect(0, 0, W, H);
  // paneler med fogar (vågräta och lodräta)
  const rows = [20, 56, 98, 150, 205, 250, 300, 345];
  for (const y of rows) {
    b.fillStyle = 'rgb(40,40,40)';
    b.fillRect(0, y, W, 2);
    b.fillStyle = 'rgb(190,190,190)';
    b.fillRect(0, y + 2, W, 1);
    o.fillStyle = 'rgb(255,170,20)';
    o.fillRect(0, y - 1, W, 4);
    // nitar längs fogen
    for (let x = 6; x < W; x += 14) {
      b.fillStyle = 'rgb(210,210,210)';
      b.fillRect(x, y + 5, 2, 2);
    }
  }
  for (const x of [W * 0.25, W * 0.75, W * 0.5 - 30, W * 0.5 + 30]) {
    b.fillStyle = 'rgb(55,55,55)';
    b.fillRect(x, 0, 2, H);
  }
  // ventilgaller bak
  for (let i = 0; i < 9; i++) {
    const y = H * 0.55 + i * 6;
    b.fillStyle = 'rgb(50,50,50)';
    b.fillRect(W * 0.1, y, W * 0.22, 3);
    b.fillRect(W * 0.68, y, W * 0.22, 3);
    o.fillStyle = 'rgb(255,200,10)';
    o.fillRect(W * 0.1, y, W * 0.22, 3);
    o.fillRect(W * 0.68, y, W * 0.22, 3);
  }
  // slitage: ojämn lack, repor och sotstrimmor mot motorerna
  for (let i = 0; i < 260; i++) {
    const x = rnd() * W, y = rnd() * H, r = 1 + rnd() * 3;
    o.fillStyle = `rgba(255,${Math.floor(120 + rnd() * 120)},${rnd() < 0.3 ? 200 : 40},0.35)`;
    o.fillRect(x, y, r, r);
    b.fillStyle = `rgba(${rnd() < 0.5 ? 90 : 190},${rnd() < 0.5 ? 90 : 190},${rnd() < 0.5 ? 90 : 190},0.35)`;
    b.fillRect(x, y, r, r);
  }
  for (let i = 0; i < 14; i++) {
    const x = rnd() * W, y = H * (0.5 + rnd() * 0.5), len = 40 + rnd() * 90;
    const g = o.createLinearGradient(0, y, 0, y + len);
    g.addColorStop(0, 'rgba(255,230,10,0.0)');
    g.addColorStop(0.3, 'rgba(255,230,10,0.55)');
    g.addColorStop(1, 'rgba(255,230,10,0.0)');
    o.fillStyle = g;
    o.fillRect(x, y, 3 + rnd() * 6, len);
  }
  const make = (c: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(c);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  const res = { orm: make(co, false), bump: make(cb, false) };
  mapCache.set(key, res);
  return res;
}

export function buildShipModel(d: ShipDef): ShipModel {
  const group = new THREE.Group();
  // Slå ihop alla delar per material → några få ritanrop per skepp (viktigt med 8 skepp på mobil)
  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const addMesh = (m: THREE.Mesh): void => {
    m.updateMatrix();
    let g = m.geometry.clone();
    g.applyMatrix4(m.matrix);
    if (g.index) g = g.toNonIndexed();
    for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(n)) g.deleteAttribute(n);
    const mat = m.material as THREE.Material;
    const list = buckets.get(mat) ?? [];
    list.push(g);
    buckets.set(mat, list);
    m.geometry.dispose();
  };
  const tex = liveryTexture(d);
  const maps = detailMaps(d);
  const hull = std({ map: tex, roughnessMap: maps.orm, metalnessMap: maps.orm, roughness: 1, metalness: 1, bumpMap: maps.bump, bumpScale: 1.6, envMapIntensity: 1.7 });
  const dark = std({ color: new THREE.Color(d.dark), metalness: 0.75, roughness: 0.45, envMapIntensity: 1.5 });
  const trim = std({ color: 0xaeb8c8, metalness: 1, roughness: 0.27 });
  const glass = std({ color: 0x07162a, metalness: 1, roughness: 0.05, envMapIntensity: 1.9 });
  const finMat = std({ color: new THREE.Color(d.stripe), metalness: 0.35, roughness: 0.5 });
  const hoseDark = std({ color: 0x15161b, metalness: 0.2, roughness: 0.7 });
  const hoseAcc = std({ color: new THREE.Color(d.stripe2).lerp(new THREE.Color(0xff7a1a), 0.4), metalness: 0.1, roughness: 0.6 });
  const cloth = std({ color: new THREE.Color(d.base).lerp(new THREE.Color(0x8a7f68), 0.45), metalness: 0, roughness: 0.95, envMapIntensity: 0.5 });
  const accent = new THREE.MeshBasicMaterial({ color: d.accent });
  const glowMat = new THREE.MeshBasicMaterial({ color: d.glow, side: THREE.DoubleSide });
  const box = (wd: number, ht: number, dp: number, x: number, y: number, z: number, mat: THREE.Material) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(wd, ht, dp), mat);
    m.position.set(x, y, z);
    addMesh(m);
  };
  const w = d.fuseW;

  if (glbScenes.has(d.id)) {
    return fromGlb(d, { paint: hull, dark, trim, glass, accent, glow: glowMat, hose: hoseDark, hoseacc: hoseAcc, fin: finMat, cloth });
  }

  // skrov
  const N = d.noseLen ?? 1;
  const noseT = d.nose ?? 'point';
  const frontRings: Array<[number, number, number, number]> =
    noseT === 'point'
      ? [
          [-3.0 * N, 0.02, 0.03, 0.17],
          [-2.7 * N, 0.1 * w, 0.07, 0.18],
          [-2.2 * N, 0.22 * w, 0.12, 0.2],
        ]
      : [
          [-2.35 * N, 0.02, 0.03, 0.2],
          [-2.3 * N, 0.3 * w, 0.1, 0.2],
          [-2.1 * N, 0.36 * w, 0.14, 0.21],
        ];
  const fuse = loft(
    [
      ...frontRings,
      [-1.2, 0.42 * w, 0.18, 0.21],
      [0.0, 0.58 * w, 0.22, 0.22],
      [1.3, 0.7 * w, 0.23, 0.22],
      [2.1, 0.6 * w, 0.21, 0.22],
      [2.3, 0.5 * w, 0.18, 0.22],
      [2.34, 0.02, 0.02, 0.22],
    ],
    0,
    20,
  );
  addMesh(new THREE.Mesh(fuse, hull));
  if (noseT === 'fork') {
    for (const sd of [-1, 1]) {
      const prong = loft(
        [
          [-1.4, 0.1, 0.1, 0.2],
          [-2.4 * N, 0.085, 0.09, 0.2],
          [-3.35 * N, 0.02, 0.03, 0.2],
        ],
        sd * 0.3 * w,
        10,
      );
      addMesh(new THREE.Mesh(prong, hull));
      box(0.04, 0.05, 1.0, sd * 0.3 * w, 0.31, -2.3 * N, accent);
    }
  }

  // motorpoddar + bärarmar
  const engines: THREE.Vector3[] = [];
  const L = d.podLen;
  const pz = d.podZ ?? 0;
  for (const s of [-1, 1]) {
    const px = s * d.podX;
    const pw = d.podW;
    const pod = loft(
      [
        [-1.95 * L + pz, 0.03, 0.04, 0.2],
        [-1.7 * L + pz, 0.45 * pw, 0.15, 0.21],
        [-1.2 * L + pz, 0.8 * pw, 0.26, 0.23],
        [-0.4 * L + pz, 0.98 * pw, 0.33, 0.24],
        [1.2 * L + pz, pw, 0.35, 0.24],
        [2.0 * L + pz, 0.92 * pw, 0.32, 0.24],
        [2.45 * L + pz, 0.82 * pw, 0.29, 0.24],
        [2.5 * L + pz, 0.03, 0.03, 0.24],
      ],
      px,
      18,
    );
    addMesh(new THREE.Mesh(pod, hull));
    // vinge/arm mellan skrov och podd
    const sw = d.sweep ?? 0;
    const wing = prism(
      [
        [s * 0.55 * w, -0.4],
        [px - s * pw * 0.8, -0.9 * L + pz + sw],
        [px - s * pw * 0.6, 1.8 * L + pz + sw * 0.4],
        [s * 0.6 * w, 1.9],
      ],
      d.wingT ?? 0.1,
      0.12,
      0.02,
    );
    addMesh(new THREE.Mesh(wing, hull));
    // lysande kantlist längs poddens insida
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 2.6 * L), accent);
    strip.position.set(px - s * (pw + 0.01), 0.22, 0.25 * L + pz);
    addMesh(strip);
    // motor
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(pw * 0.88, pw * 0.72, 0.55, 16), trim);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.set(px, 0.24, 2.55 * L + pz);
    addMesh(nozzle);
    const inner = new THREE.Mesh(new THREE.CylinderGeometry(pw * 0.62, pw * 0.62, 0.3, 14), dark);
    inner.rotation.x = Math.PI / 2;
    inner.position.set(px, 0.24, 2.76 * L + pz);
    addMesh(inner);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(pw * 0.55, 16), glowMat);
    disc.position.set(px, 0.24, 2.9 * L + pz);
    addMesh(disc);
    // luftintag fram och ventilgaller bak på poddens ovansida
    for (let k = 0; k < 4; k++) {
      box(pw * 1.15, 0.025, 0.07, px, 0.6, (-1.1 + k * 0.17) * L + pz, dark);
      box(pw * 1.0, 0.025, 0.07, px, 0.6, (1.0 + k * 0.2) * L + pz, dark);
    }
    box(0.05, 0.09, 1.1 * L, px + s * pw * 0.98, 0.34, 0.2 * L + pz, trim);
    // positionsljus på poddens nos
    box(0.07, 0.07, 0.1, px, 0.3, -1.85 * L + pz, accent);
    // bränsletank längs poddens yttersida med metallband
    const tank = new THREE.CylinderGeometry(pw * 0.42, pw * 0.42, 1.2 * L, 14);
    tank.rotateX(Math.PI / 2);
    tank.translate(px + s * pw * 1.18, 0.36, 1.25 * L + pz);
    planarUV(tank);
    addMesh(new THREE.Mesh(tank, hull));
    for (const dz of [-0.55, 0.55]) {
      const band = new THREE.CylinderGeometry(pw * 0.46, pw * 0.46, 0.08, 14);
      band.rotateX(Math.PI / 2);
      band.translate(px + s * pw * 1.18, 0.36, (1.25 + dz) * L + pz);
      addMesh(new THREE.Mesh(band, trim));
    }
    // slangar från skrovet till poddens insida
    for (const zz of [0.15, 0.65]) {
      const x0 = s * 0.62 * w, x1 = px - s * pw * 0.92;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(x0, 0.32, zz),
        new THREE.Vector3((x0 + x1) / 2, 0.64, zz + 0.08),
        new THREE.Vector3(x1, 0.38, zz + 0.2),
      ]);
      addMesh(new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.038, 6), zz < 0.4 ? hoseAcc : hoseDark));
    }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(pw * 0.8, 0.04, 6, 18), accent);
    ring.position.set(px, 0.24, 2.83 * L + pz);
    addMesh(ring);
    engines.push(new THREE.Vector3(px, 0.24, 2.85 * L + pz));
    // fena (bara på poddarna för standardstjärt)
    if ((d.tail ?? 'pods') === 'pods') {
      const fs = d.fin;
      const finShape = new THREE.Shape([
        new THREE.Vector2(-0.9 * L, 0),
        new THREE.Vector2(-2.4 * L, 0),
        new THREE.Vector2(-2.5 * L, 0.55 * fs),
        new THREE.Vector2(-2.0 * L, 1.0 * fs),
      ]);
      const fin = new THREE.ExtrudeGeometry(finShape, { depth: 0.06, bevelEnabled: false });
      fin.rotateY(Math.PI / 2);
      fin.translate(px + s * pw * 0.3, 0.45, pz);
      addMesh(new THREE.Mesh(fin, finMat));
    }
  }

  // bakvinge och canards
  if (d.rearWing) {
    const ww = d.rearWing;
    addMesh(new THREE.Mesh(prism([[-ww, 1.9], [ww, 1.9], [ww * 0.9, 2.5], [-ww * 0.9, 2.5]], 0.07, 0.62, 0.015), hull));
    for (const s of [-1, 1]) {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.5, 0.7), dark);
      plate.position.set(s * ww, 0.7, 2.2);
      addMesh(plate);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.35, 0.3), dark);
      post.position.set(s * ww * 0.35, 0.5, 2.1);
      addMesh(post);
    }
  }
  if (d.canard) {
    const cw = d.canard;
    for (const s of [-1, 1]) {
      addMesh(new THREE.Mesh(prism([[s * 0.35 * w, -1.6], [s * (0.35 * w + cw), -1.1], [s * (0.35 * w + cw), -0.8], [s * 0.35 * w, -0.5]], 0.05, 0.2, 0.01), hull));
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.3), accent);
      tip.position.set(s * (0.35 * w + cw), 0.26, -0.95);
      addMesh(tip);
    }
  }

  // övriga stjärtar
  {
    const fs = d.fin;
    const mkFin = (h: number, len: number, x: number, rotZ: number) => {
      const shape = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(len, 0), new THREE.Vector2(len * 0.92, h * 0.5), new THREE.Vector2(len * 0.35, h)]);
      const g2 = new THREE.ExtrudeGeometry(shape, { depth: 0.07, bevelEnabled: false });
      g2.translate(0, 0, -0.035);
      g2.rotateY(Math.PI / 2); // längs z
      g2.rotateZ(rotZ);
      g2.translate(x, 0.38, 1.0);
      addMesh(new THREE.Mesh(g2, finMat));
    };
    if (d.tail === 'center') mkFin(1.15 * fs, 1.4, 0, 0);
    if (d.tail === 'v') for (const s of [-1, 1]) mkFin(0.95 * fs, 1.2, s * 0.35 * w, -s * 0.5);
  }
  if (d.delta) {
    const dw = d.delta;
    addMesh(new THREE.Mesh(prism([[0.5 * w, 0.0], [dw, 2.0], [dw * 0.92, 2.5], [-dw * 0.92, 2.5], [-dw, 2.0], [-0.5 * w, 0.0]], 0.07, 0.12, 0.02), hull));
    for (const s of [-1, 1]) {
      box(0.06, 0.06, 0.55, s * dw * 0.97, 0.2, 2.25, accent);
      box(0.9, 0.03, 0.05, s * dw * 0.55, 0.2, 1.35, dark);
    }
  }
  if (d.heavy) {
    for (const s of [-1, 1]) {
      box(d.podW * 1.2, 0.16, 1.5 * L, s * d.podX, 0.68, 0.4 * L + pz, dark);
      box(0.1, 0.5, 1.7 * L, s * (d.podX + d.podW * 1.05), 0.2, 0.3 * L + pz, trim);
    }
    box(1.7 * w, 0.2, 0.28, 0, 0.14, -2.0, trim);
    box(1.0 * w, 0.06, 0.2, 0, 0.26, -2.0, accent);
  }
  if (d.centerEngine) {
    const cz = 2.4;
    const cn = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.24, 0.6, 16), trim);
    cn.rotation.x = Math.PI / 2;
    cn.position.set(0, 0.2, cz + 0.2);
    addMesh(cn);
    const ci = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.3, 14), dark);
    ci.rotation.x = Math.PI / 2;
    ci.position.set(0, 0.2, cz + 0.42);
    addMesh(ci);
    const cd = new THREE.Mesh(new THREE.CircleGeometry(0.18, 16), glowMat);
    cd.position.set(0, 0.2, cz + 0.58);
    addMesh(cd);
    engines.push(new THREE.Vector3(0, 0.2, cz + 0.62));
  }
  // antenner och sensorspröt
  for (const [ax, az, h] of [[0.28 * w, 1.55, 0.95], [-0.2 * w, 1.75, 0.65]] as Array<[number, number, number]>) {
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.02, h, 6), trim);
    ant.position.set(ax, 0.55 + h / 2, az);
    addMesh(ant);
    box(0.05, 0.05, 0.05, ax, 0.55 + h, az, accent);
  }
  // ryggås och avgasrör
  box(0.1 * w, 0.1, 2.2, 0, 0.5, 0.35, dark);
  for (const s of [-1, 1]) {
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.32, 10), trim);
    stack.position.set(s * 0.16 * w, 0.62, 1.35);
    addMesh(stack);
    const tip = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.015, 5, 10), accent);
    tip.rotation.x = Math.PI / 2;
    tip.position.set(s * 0.16 * w, 0.79, 1.35);
    addMesh(tip);
    box(0.03, 0.05, 1.5, s * 0.3 * w, 0.46, -0.1, trim);
  }

  // cockpit
  const cz = d.canopyZ ?? 0;
  const cs = d.canopyS ?? 1;
  const canopy = loft(
    (
      [
        [-1.6, 0.02, 0.02, 0.38],
        [-1.2, 0.14 * w, 0.1, 0.4],
        [-0.5, 0.26 * w, 0.2, 0.43],
        [0.3, 0.28 * w, 0.22, 0.43],
        [0.85, 0.18 * w, 0.14, 0.41],
        [1.05, 0.02, 0.02, 0.4],
      ] as Array<[number, number, number, number]>
    ).map(([z, hw, hh, cy]) => [z * cs + cz, hw * cs, hh * cs, 0.38 + (cy - 0.38) * cs] as [number, number, number, number]),
    0,
    16,
    2.4,
  );
  addMesh(new THREE.Mesh(canopy, glass));
  // lysande kanter på skrovet
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 1.6), accent);
  nose.position.set(0, 0.43, -1.6);
  addMesh(nose);
  // luftintag
  for (const s of [-1, 1]) {
    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.22 * w, 0.1, 0.5), dark);
    intake.position.set(s * 0.36 * w, 0.42, 0.9);
    addMesh(intake);
  }

  for (const [mat, list] of buckets) {
    const merged = toCreasedNormals(mergeGeometries(list)!, 0.65);
    group.add(new THREE.Mesh(merged, mat));
    list.forEach((g) => g.dispose());
  }
  group.position.y = -0.2;
  const wrap = new THREE.Group();
  wrap.add(group);
  engines.forEach((e) => (e.y -= 0.2));
  return { group: wrap, engines };
}
