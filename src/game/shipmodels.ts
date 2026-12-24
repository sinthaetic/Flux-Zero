import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export type ShipId = 'vektor' | 'kestrel' | 'bastion' | 'shard' | 'corvid' | 'mammoth' | 'helix' | 'ember';

/** Värden 1–10. Summan är ungefär lika för alla skepp så ingen är bäst överallt. */
export interface ShipStats {
  speed: number; // topfart
  accel: number; // acceleration
  handling: number; // styrning/grepp
  shield: number; // tyngd: tål knuffar, svårare att prejas av banan
}

/** Egenskaper utöver siffrorna: belönar olika sätt att köra. 1 = normalt. */
export interface ShipTraits {
  boostDrain: number; // energiåtgång vid boost
  boostRegen: number; // energiladdning utan boost
  boostTop: number; // toppfart under boost
  boostAcc: number; // acceleration under boost
  padEnergy: number; // energi från boostplattor
  wallLoss: number; // fartförlust vid väggkontakt
  cruiseAcc: number; // acceleration nära toppfart (utan boost)
  airGrav: number; // tyngdkraft i frifall (lägre = svävar längre)
  airSteer: number; // styrning i luften
  gapMin: number; // minsta fart för att klara hopp (× GAP_MIN)
  landLoss: number; // fartförlust vid landning efter krön
}
export const DEFAULT_TRAITS: ShipTraits = { boostDrain: 1, boostRegen: 1, boostTop: 1, boostAcc: 1, padEnergy: 1, wallLoss: 1, airGrav: 1, airSteer: 1, gapMin: 1, landLoss: 1, cruiseAcc: 1 };

export interface ShipDef {
  id: ShipId;
  nameKey: 'shipVektor' | 'shipKestrel' | 'shipBastion' | 'shipShard' | 'shipCorvid' | 'shipMammoth' | 'shipHelix' | 'shipEmber';
  roleKey: 'roleVektor' | 'roleKestrel' | 'roleBastion' | 'roleShard' | 'roleCorvid' | 'roleMammoth' | 'roleHelix' | 'roleEmber';
  stats: ShipStats;
  traits?: Partial<ShipTraits>;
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
  wear?: number; // slitage 0–1: repor, rostränder, kablar
  livery?: 'chevron' | 'racing' | 'bands' | 'split' | 'flame' | 'stealth'; // lackeringsmönster
}

export const SHIPS: ShipDef[] = [
  { id: 'vektor', nameKey: 'shipVektor', roleKey: 'roleVektor', stats: { speed: 6, accel: 6, handling: 6, shield: 6 }, base: '#dfe6f5', stripe: '#19e6ff', stripe2: '#ff2bd6', dark: '#1a2140', accent: 0xff2bd6, glow: 0x19e6ff, number: '07', fuseW: 1, podX: 1.25, podW: 0.34, podLen: 1, fin: 1, scale: 1.5, livery: 'chevron' },
  { id: 'kestrel', nameKey: 'shipKestrel', roleKey: 'roleKestrel', stats: { speed: 9, accel: 7, handling: 4, shield: 3 }, traits: { wallLoss: 1.25, cruiseAcc: 1.35 }, base: '#ffb21f', stripe: '#16181f', stripe2: '#ff3b2e', dark: '#2a1a10', accent: 0xff6a00, glow: 0xff9a1f, number: '23', fuseW: 0.75, podX: 1.5, podW: 0.26, podLen: 1.15, fin: 1.4, scale: 1.5, noseLen: 1.3, podZ: 0.35, canard: 0.6, tail: 'center', sweep: -0.9, wingT: 0.08, canopyZ: 0.35, livery: 'racing' },
  { id: 'bastion', nameKey: 'shipBastion', roleKey: 'roleBastion', stats: { speed: 5, accel: 5, handling: 6, shield: 9 }, traits: { wallLoss: 0.35, boostDrain: 1.2 }, base: '#2c8f6a', stripe: '#e8f0ff', stripe2: '#b6ff2a', dark: '#0f2a22', accent: 0xb6ff2a, glow: 0x7dffb0, number: '88', wear: 0.5, fuseW: 1.25, podX: 1.1, podW: 0.46, podLen: 0.88, fin: 0.7, scale: 1.45, noseLen: 0.85, rearWing: 1.9, nose: 'blunt', tail: 'v', sweep: 0.3, wingT: 0.18, canopyS: 1.15, livery: 'bands' },
  { id: 'shard', nameKey: 'shipShard', roleKey: 'roleShard', stats: { speed: 6, accel: 8, handling: 8, shield: 3 }, traits: { airSteer: 2.2, boostTop: 0.94 }, base: '#2a1650', stripe: '#ff2bd6', stripe2: '#19e6ff', dark: '#0d0820', accent: 0x19e6ff, glow: 0xff5ae0, number: '13', fuseW: 0.9, podX: 1.75, podW: 0.3, podLen: 0.85, fin: 0.5, scale: 1.5, noseLen: 1.1, podZ: -0.3, canard: 1.3, rearWing: 1.2, nose: 'fork', tail: 'v', sweep: -0.3, livery: 'split' },
  { id: 'corvid', nameKey: 'shipCorvid', roleKey: 'roleCorvid', stats: { speed: 7, accel: 6, handling: 6, shield: 5 }, traits: { airGrav: 0.65, landLoss: 0, gapMin: 0.85, boostRegen: 0.7 }, base: '#303541', stripe: '#ff3b2e', stripe2: '#ffb21f', dark: '#0b0d12', accent: 0xff3b2e, glow: 0xff6a3a, number: '44', fuseW: 1.1, podX: 1.0, podW: 0.3, podLen: 0.9, fin: 0.4, scale: 1.5, noseLen: 1.2, delta: 2.3, tail: 'none', wingT: 0.05, livery: 'stealth' },
  { id: 'mammoth', nameKey: 'shipMammoth', roleKey: 'roleMammoth', stats: { speed: 5, accel: 5, handling: 7, shield: 9 }, traits: { wallLoss: 0.25, gapMin: 1.1, boostAcc: 0.7 }, base: '#8d939c', stripe: '#ff7a00', stripe2: '#16181f', dark: '#23262c', accent: 0xffa000, glow: 0xffb040, number: '99', wear: 0.9, fuseW: 1.5, podX: 1.25, podW: 0.55, podLen: 0.8, fin: 0.5, scale: 1.45, noseLen: 0.7, rearWing: 2.2, heavy: true, nose: 'blunt', tail: 'none', wingT: 0.22, canopyS: 1.2, canopyZ: -0.3, livery: 'bands' },
  { id: 'helix', nameKey: 'shipHelix', roleKey: 'roleHelix', stats: { speed: 7, accel: 7, handling: 6, shield: 3 }, traits: { boostDrain: 0.7, padEnergy: 1.8, boostTop: 0.95 }, base: '#eef1f5', stripe: '#00c2a8', stripe2: '#0a2540', dark: '#12202e', accent: 0x00ffd5, glow: 0x5affea, number: '31', fuseW: 0.8, podX: 1.35, podW: 0.28, podLen: 1.2, fin: 1.0, scale: 1.5, noseLen: 1.5, canard: 0.9, centerEngine: true, tail: 'center', sweep: 0.8, wingT: 0.07, canopyZ: 0.2, livery: 'racing' },
  { id: 'ember', nameKey: 'shipEmber', roleKey: 'roleEmber', stats: { speed: 6, accel: 8, handling: 5, shield: 5 }, traits: { boostAcc: 1.7, boostTop: 1.06, boostDrain: 1.35, boostRegen: 0.8 }, base: '#b3121b', stripe: '#15090b', stripe2: '#ffd400', dark: '#1a0608', accent: 0xffd400, glow: 0xff4020, number: '66', fuseW: 1.15, podX: 1.5, podW: 0.42, podLen: 1.0, fin: 1.2, scale: 1.5, noseLen: 0.9, rearWing: 1.6, canard: 0.5, nose: 'blunt', tail: 'none', canopyZ: 0.95, canopyS: 1.1, wingT: 0.14, livery: 'flame' },
];

export interface ShipModel {
  group: THREE.Group;
  engines: THREE.Vector3[]; // bakre motorpositioner (modellkoordinater)
  jetScale?: number[]; // lågornas storlek per motor (1 = vanlig)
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
  if (d.wear) {
    let seed = d.number.charCodeAt(0) * 131 + d.number.charCodeAt(1);
    const rnd = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    // slitna panelrutor
    for (let i = 0; i < 26 * d.wear; i++) {
      g.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.13)' : 'rgba(255,255,255,0.10)';
      g.fillRect(rnd() * W, rnd() * H, 30 + rnd() * 90, 14 + rnd() * 50);
    }
    // rostränder som rinner bakåt
    for (let i = 0; i < 14 * d.wear; i++) {
      const x = rnd() * W, y = rnd() * H * 0.8, l = 30 + rnd() * 110;
      const gr = g.createLinearGradient(0, y, 0, y + l);
      gr.addColorStop(0, 'rgba(120,60,20,0.35)');
      gr.addColorStop(1, 'rgba(120,60,20,0)');
      g.fillStyle = gr;
      g.fillRect(x, y, 3 + rnd() * 5, l);
    }
    // repor
    g.strokeStyle = 'rgba(15,15,20,0.45)';
    g.lineWidth = 1.5;
    for (let i = 0; i < 60 * d.wear; i++) {
      const x = rnd() * W, y = rnd() * H, l = 8 + rnd() * 26;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + l, y + (rnd() - 0.5) * 10);
      g.stroke();
    }
    // orange kablar längs skrovet
    g.strokeStyle = 'rgba(255,120,30,0.85)';
    g.lineWidth = 4;
    for (const k of [-1, 1]) {
      g.beginPath();
      g.moveTo(W / 2 + k * 60, H * 0.1);
      g.bezierCurveTo(W / 2 + k * 100, H * 0.3, W / 2 + k * 30, H * 0.45, W / 2 + k * 80, H * 0.62);
      g.stroke();
    }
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
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Modeller byggda i Blender (tools/blender) som ersätter de kodade skeppen när de laddats. */
const GLB_IDS: ShipId[] = []; // Blender-modeller avstängda tills en design godkänts
const glbScenes = new Map<string, THREE.Object3D>();
/** FÖRHANDSVERSION: Blender-skepp med bakade texturer (färg+AO, råhet, metall) som visas som de är. */
const BAKED: Partial<Record<ShipId, string>> = { vektor: 'lans2', mammoth: 'mammoth', kestrel: 'kestrel', bastion: 'bastion', shard: 'shard', corvid: 'corvid', helix: 'helix', ember: 'ember' };
const baked = new Map<string, THREE.Object3D>();
/**
 * Former: egen siluett för ett skepp, samma fart och samma hitbox. Modellen hämtas först när formen väljs.
 * `jets` = munstyckenas lägen i modellens koordinater (x, y, z, lågans storlek), `core` = skrovets sidled (skinnen fäster där).
 */
export const FORMS: Record<string, { ship: ShipId; file: string; jets: [number, number, number, number][]; core?: [number, number]; wheels?: { x: number; y: number; z: number; r: number; w: number }; shards?: { y: number; r: number; z: number; dirs: number[] }; feathers?: boolean; rotor?: { y: number; r: number; z: number }; size?: number; glow?: number; pipes?: [number, number, number][] }> = {
  utriggare: { ship: 'vektor', file: 'lans_ut', jets: [[-1.82, 0.2, 3.84, 0.6], [0.62, 0.42, 3.9, 1.2]], core: [-0.2, 1.5] },
  dyk: { ship: 'kestrel', file: 'kes_dyk', jets: [[0, 0.94, 3.5, 1.2]] },
  // hjulen (±x) skärs loss ur modellen och snurrar med farten
  hjul: { ship: 'mammoth', file: 'mam_hjul', jets: [[-0.45, 0.54, 3.55, 0.9], [0.45, 0.54, 3.55, 0.9]], core: [-1.1, 1.1], wheels: { x: 1.78, y: 0.85, z: 1.1, r: 1.22, w: 0.37 } },
  skal: { ship: 'bastion', file: 'bas_skal', jets: [[-0.74, 0.26, 3.35, 1], [0.74, 0.26, 3.35, 1]] },
  // skärvorna glider isär vid boost
  kluster: { ship: 'shard', file: 'sha_kluster', jets: [[0, 0.72, 2.5, 1.1]], core: [-0.62, 0.62], shards: { y: 0.72, r: 0.8, z: 0, dirs: [4, 176, 52, 128] } },
  // fjädrarna fälls ihop vid boost
  fjader: { ship: 'corvid', file: 'cor_fjader', jets: [[0, 0.56, 3.0, 1.15]], core: [-0.6, 0.6], feathers: true },
  // bladen snurrar runt skeppet, fortare vid boost
  turbin: { ship: 'helix', file: 'hel_turbin', jets: [[0, 0.95, 3.15, 0.4]], size: 0.8, glow: 0.4, core: [-0.5, 0.5], rotor: { y: 0.95, r: 0.5, z: 0 } },
  // nio avgasrör som sprutar eld vid boost; mynningarna räknas ut som i Blender-skriptet
  orgel: { ship: 'ember', file: 'emb_orgel', jets: [[0, 0.48, 3.0, 0.6]], glow: 0.55, core: [-0.75, 0.75], pipes: Array.from({ length: 9 }, (_, i) => {
    const t = i / 4 - 1, a = t * 1.25, r = 1.35 + 0.16 * Math.cos(a * 1.2);
    return [Math.sin(a) * 1.4 * r, 0.45 + Math.cos(a) * 0.78 * r, 3.02 - 0.3 * Math.abs(t)];
  }) },
};
const formOf = (d: ShipDef, form?: string): string | null => (form && FORMS[form]?.ship === d.id && baked.has(form) ? form : null);
const formLoads = new Map<string, Promise<boolean>>();
export const formReady = (form?: string): boolean => !form || !FORMS[form] || baked.has(form);
/** Hämtar formens modell (en gång). Tills den är klar visas skeppets vanliga form. */
export function loadForm(form: string): Promise<boolean> {
  let p = formLoads.get(form);
  if (!p) {
    p = loadModel(gltfLoader(), import.meta.env.BASE_URL, form, FORMS[form].file).catch((e) => {
      console.warn('formen kunde inte laddas', form, e);
      formLoads.delete(form); // nytt försök nästa gång den väljs
      return false;
    });
    formLoads.set(form, p);
  }
  return p;
}
/** GLTF-läsare som klarar meshoptimizer-komprimerade modeller (gltfpack -cc). */
export function gltfLoader(): GLTFLoader {
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
}

/** Packade normaler (heltal) → vanliga flyttal, så att geometrin kan flyttas, slås ihop och ändras som förut. */
export function dequantize(root: THREE.Object3D): void {
  root.traverse((o) => {
    const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
    if (!g) return;
    for (const k of Object.keys(g.attributes)) {
      const a = g.attributes[k] as THREE.BufferAttribute;
      if (a.array instanceof Float32Array && !(a as unknown as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute) continue;
      const n = a.itemSize, f = new Float32Array(a.count * n);
      for (let i = 0; i < a.count; i++) {
        f[i * n] = a.getX(i);
        if (n > 1) f[i * n + 1] = a.getY(i);
        if (n > 2) f[i * n + 2] = a.getZ(i);
        if (n > 3) f[i * n + 3] = a.getW(i);
      }
      g.setAttribute(k, new THREE.BufferAttribute(f, n));
    }
  });
}

/** glTF-JSON med inbäddad buffert → GLB i minnet (artefaktvärden serverar inte .glb, och data:-hämtningar kan vara spärrade). */
export function jsonToGlb(text: string): ArrayBuffer {
  const j = JSON.parse(text);
  const uri: string = j.buffers[0].uri;
  const bin = Uint8Array.from(atob(uri.slice(uri.indexOf(',') + 1)), (ch) => ch.charCodeAt(0));
  delete j.buffers[0].uri;
  const js = new TextEncoder().encode(JSON.stringify(j));
  const jp = (4 - (js.length % 4)) % 4;
  const bp = (4 - (bin.length % 4)) % 4;
  const total = 12 + 8 + js.length + jp + 8 + bin.length + bp;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, js.length + jp, true); dv.setUint32(16, 0x4e4f534a, true);
  out.set(js, 20); out.fill(0x20, 20 + js.length, 20 + js.length + jp);
  const o = 20 + js.length + jp;
  dv.setUint32(o, bin.length + bp, true); dv.setUint32(o + 4, 0x004e4942, true); out.set(bin, o + 8);
  return out.buffer;
}
async function loadModel(loader: GLTFLoader, base: string, id: string, file: string): Promise<boolean> {
  const text = await (await fetch(`${base}models/${file}.gltf.json`)).text();
  // texturer via <img> (ImageBitmap från blob: kan vara spärrat i inbäddade sidor)
  const w = window as unknown as { createImageBitmap?: unknown };
  const cib = w.createImageBitmap;
  w.createImageBitmap = undefined;
  let gltf: { scene: THREE.Object3D };
  try {
    gltf = await new Promise((ok, no) => loader.parse(jsonToGlb(text), base, ok as never, no));
  } finally {
    if (cib) w.createImageBitmap = cib;
  }
  dequantize(gltf.scene);
  // glöden i modellen kan dämpas per form, annars drunknar formen i sitt eget sken
  const dim = FORMS[id]?.glow;
  if (dim) gltf.scene.traverse((o) => {
    const mt = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (!mt?.emissive || mt.emissive.getHex() === 0 || mt.userData.dim) return;
    mt.userData.dim = true;
    mt.emissiveIntensity *= dim;
  });
  // lysande kristaller: dämpas så att färgen syns i stället för att bränna ut till vitt
  gltf.scene.traverse((o) => {
    const mt = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (!mt?.name.includes('crystal') || mt.userData.dim) return;
    mt.userData.dim = true;
    mt.color.multiplyScalar(0.3);
    mt.emissiveIntensity = 0.75;
    mt.flatShading = true;
  });
  if (FORMS[id]?.wheels) splitWheels(gltf.scene, FORMS[id].wheels!);
  if (FORMS[id]?.shards) splitShards(gltf.scene, FORMS[id].shards!);
  if (FORMS[id]?.feathers) splitFeathers(gltf.scene);
  if (FORMS[id]?.rotor) splitRotor(gltf.scene, FORMS[id].rotor!);
  baked.set(id, gltf.scene);
  return true;
}
/** Skär loss rörliga delar till egna grupper. `pick` får triangelns mitt och mitten av den sammanhängande bit den hör till, och ger gruppens nummer (-1 = sitter fast). */
function splitParts(root: THREE.Object3D, pivots: THREE.Group[], pick: (tri: THREE.Vector3, piece: THREE.Vector3) => number): void {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
  for (const m of meshes) {
    const src = m.geometry;
    const pos = src.attributes.position;
    const mat = inv.clone().multiply(m.matrixWorld);
    const pts = Array.from({ length: pos.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(mat));
    const n = src.index ? src.index.count : pos.count;
    const at = (i: number) => (src.index ? src.index.getX(i) : i);
    // sammanhängande bitar: hörn på samma plats räknas som ett
    const up = pts.map((_, i) => i);
    const find = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
    const seen = new Map<string, number>();
    pts.forEach((p, i) => {
      const key = `${Math.round(p.x * 2000)},${Math.round(p.y * 2000)},${Math.round(p.z * 2000)}`;
      const q = seen.get(key);
      if (q === undefined) seen.set(key, i);
      else up[find(i)] = find(q);
    });
    for (let i = 0; i < n; i += 3) { up[find(at(i))] = find(at(i + 1)); up[find(at(i + 1))] = find(at(i + 2)); }
    const boxes = new Map<number, THREE.Box3>();
    pts.forEach((p, i) => { const r = find(i); let b = boxes.get(r); if (!b) boxes.set(r, (b = new THREE.Box3())); b.expandByPoint(p); });
    const parts: number[][] = [[], ...pivots.map(() => [] as number[])];
    const c = new THREE.Vector3(), pc = new THREE.Vector3();
    for (let i = 0; i < n; i += 3) {
      const tri = [at(i), at(i + 1), at(i + 2)];
      c.copy(pts[tri[0]]).add(pts[tri[1]]).add(pts[tri[2]]).divideScalar(3);
      parts[pick(c, boxes.get(find(tri[0]))!.getCenter(pc)) + 1].push(...tri);
    }
    if (parts.slice(1).every((p) => !p.length)) continue;
    const extract = (ids: number[]): THREE.BufferGeometry => {
      const map = new Map<number, number>();
      const idx = ids.map((k) => { let q = map.get(k); if (q === undefined) map.set(k, (q = map.size)); return q; });
      const g = new THREE.BufferGeometry();
      for (const name of Object.keys(src.attributes)) {
        const a = src.attributes[name];
        const out = new Float32Array(map.size * a.itemSize);
        for (const [from, to] of map) for (let j = 0; j < a.itemSize; j++) out[to * a.itemSize + j] = a.getComponent(from, j);
        g.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize));
      }
      g.setIndex(idx);
      return g;
    };
    pivots.forEach((p, i) => {
      if (!parts[i + 1].length) return;
      const w = new THREE.Mesh(extract(parts[i + 1]), m.material);
      w.name = m.name;
      new THREE.Matrix4().makeTranslation(-p.position.x, -p.position.y, -p.position.z).multiply(mat).decompose(w.position, w.quaternion, w.scale);
      p.add(w);
    });
    if (parts[0].length) m.geometry = extract(parts[0]);
    else m.removeFromParent();
  }
  root.add(...pivots);
}
const pivotAt = (name: string, x: number, y: number, z: number): THREE.Group => {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(x, y, z);
  return g;
};
/** Hjul: egna grupper ('spin') med axeln i mitten, så att de kan rotera. */
function splitWheels(root: THREE.Object3D, h: { x: number; y: number; z: number; r: number; w: number }): void {
  splitParts(root, [-1, 1].map((k) => pivotAt('spin', k * h.x, h.y, h.z)), (c) =>
    Math.abs(Math.abs(c.x) - h.x) < h.w && Math.hypot(c.y - h.y, c.z - h.z) < h.r ? (c.x < 0 ? 0 : 1) : -1);
}
/** Skärvor: egna grupper ('drift') som glider utåt i var sin riktning. */
function splitShards(root: THREE.Object3D, h: { y: number; r: number; z: number; dirs: number[] }): void {
  const ang = h.dirs.map((d) => (d * Math.PI) / 180);
  const piv = ang.map((a) => {
    const g = pivotAt('drift', 0, h.y, 0);
    g.userData.drift = [Math.cos(a), Math.sin(a), h.y];
    return g;
  });
  splitParts(root, piv, (_, p) => {
    if (p.z < h.z || Math.hypot(p.x, p.y - h.y) < h.r) return -1;
    const near = ang.map((a) => p.x * Math.cos(a) + (p.y - h.y) * Math.sin(a));
    return near.indexOf(Math.max(...near));
  });
}
/** Fjädrar: sju per sida, var och en en egen grupp med leden i skuldran. Måtten är desamma som i Blender-skriptet. */
function splitFeathers(root: THREE.Object3D): void {
  const f = [-1, 1].flatMap((s) => Array.from({ length: 7 }, (_, i) => {
    const t = i / 6, el = ((-14 + 62 * t) * Math.PI) / 180;
    return { s, el, ax: 0.42, ay: 0.46 + 0.1 * t, az: -0.2 + 0.3 * t };
  }));
  const piv = f.map((q) => {
    const g = pivotAt('drift', q.s * q.ax, q.ay, q.az);
    g.rotation.order = 'YXZ'; // först ihop mot mitten, sedan bakåt
    g.userData.fold = [q.s * 0.3, q.s * (0.2 - q.el) * 0.6];
    return g;
  });
  splitParts(root, piv, (_, p) => {
    if (Math.abs(p.x) < 0.58) return -1;
    let best = -1, d = Infinity;
    f.forEach((q, i) => {
      if (q.s * p.x < 0) return;
      const off = Math.abs((Math.abs(p.x) - q.ax) * Math.sin(q.el) - (p.y - q.ay) * Math.cos(q.el));
      if (off < d) { d = off; best = i; }
    });
    return best;
  });
}
/** Blad runt skeppets egen axel: en grupp ('rotor') som snurrar. */
function splitRotor(root: THREE.Object3D, h: { y: number; r: number; z: number }): void {
  splitParts(root, [pivotAt('rotor', 0, h.y, 0)], (_, p) => (p.z > h.z && Math.hypot(p.x, p.y - h.y) > h.r ? 0 : -1));
}
/** Elden ur avgasrören: en enda instansierad mesh, osynlig tills updatePipeFire tänder den. Läggs bredvid modellen (inte i den) så att skinnen inte mäter på lågorna. */
export function makePipeFire(model: THREE.Object3D, form?: string): THREE.InstancedMesh | null {
  const at = form ? FORMS[form]?.pipes : undefined;
  const s = model.children[0];
  if (!at || !model.userData.pipes || !s) return null;
  const g = new THREE.ConeGeometry(0.13, 1, 8, 4, true);
  g.rotateX(Math.PI / 2);
  g.translate(0, 0, 0.5);
  const pos = g.attributes.position;
  const hot = new THREE.Color(1, 0.75, 0.3), cold = new THREE.Color(0.7, 0.06, 0), c = new THREE.Color();
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) c.lerpColors(hot, cold, Math.min(1, pos.getZ(i) * 1.2)).toArray(col, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), at.length);
  m.name = 'fire';
  m.frustumCulled = false;
  m.visible = false;
  m.userData.at = at;
  s.updateMatrix();
  model.updateMatrix();
  m.matrix.multiplyMatrices(model.matrix, s.matrix).decompose(m.position, m.quaternion, m.scale);
  return m;
}
const fireM = new THREE.Matrix4();
/** open 0–1: rören tänds ett efter ett från vänster till höger. */
export function updatePipeFire(m: THREE.InstancedMesh, open: number, t: number): void {
  m.visible = open > 0.02;
  if (!m.visible) return;
  (m.userData.at as [number, number, number][]).forEach(([x, y, z], i) => {
    const on = Math.max(0, Math.min(1, open * 3 - i * 0.24));
    const w = on > 0 ? 0.8 + on * (0.6 + 0.15 * Math.sin(t * 43 + i * 3.1)) : 0;
    const len = on * (1.5 + 0.5 * Math.sin(t * 31 + i * 2.3) + 0.3 * Math.sin(t * 53 + i * 4.1));
    m.setMatrixAt(i, fireM.makeScale(w, w, Math.max(0.001, len)).setPosition(x, y, z));
  });
  m.instanceMatrix.needsUpdate = true;
}
/** Flyttar skärvorna (0 = hopfällda, 1 = helt isär) eller fäller fjädrarna (0 = utbredda, 1 = hopfällda). */
export function driftShards(shards: THREE.Object3D[], open: number, t: number): void {
  shards.forEach((s, i) => {
    const fold = s.userData.fold as number[] | undefined;
    if (fold) {
      s.rotation.set(0, -fold[0] * open, fold[1] * open + Math.sin(t * 1.4 + (i % 7) * 0.5) * 0.012 * (1 - open));
      return;
    }
    const [x, y, y0] = s.userData.drift as number[];
    const d = open * 0.42 + Math.sin(t * 1.7 + i * 1.9) * 0.025;
    s.position.set(x * d, y0 + y * d, open * 0.35);
  });
}
/** Rörliga delar i en modell: hjul ('spin'), skärvor och fjädrar ('drift') eller blad ('rotor'). */
export function movingParts(root: THREE.Object3D, name: 'spin' | 'drift' | 'rotor' | 'fire'): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  root.traverse((o) => { if (o.name === name) out.push(o); });
  return out;
}
async function loadBaked(base: string, first?: string, onFirst?: () => void): Promise<boolean> {
  const loader = gltfLoader();
  let any = false;
  // en fil i taget (samtidiga hämtningar delar på bandbredden), spelarens eget skepp först så att det byts in direkt
  const order = Object.entries(BAKED).sort(([a], [b]) => (a === first ? -1 : b === first ? 1 : 0));
  for (const [id, file] of order) {
    try {
      await loadModel(loader, base, id, file);
      any = true;
      if (id === first) onFirst?.();
    } catch (e) {
      console.warn('förhandsskepp kunde inte laddas', id, e);
    }
  }
  return any;
}

export async function loadShipGlbs(base: string, first?: string, onFirst?: () => void): Promise<boolean> {
  if (Object.keys(BAKED).length) return loadBaked(base, first, onFirst);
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
const coatCache = new Map<THREE.Material, THREE.MeshPhysicalMaterial>();
/** Kantljus på skeppen i banans neonfärg (fresnel), så de lyfts mot omgivningen. Delas av alla skepp. */
export const shipRim = { c: { value: new THREE.Color(0x29e8ff) }, k: { value: 0 } };
export function setShipRim(hex: number, k: number): void {
  shipRim.c.value.setHex(hex);
  shipRim.k.value = k;
}
function addRim(mat: THREE.MeshStandardMaterial): void {
  if (mat.userData.fzRim) return;
  mat.userData.fzRim = true;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    sh.uniforms.shipRimC = shipRim.c;
    sh.uniforms.shipRimK = shipRim.k;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 shipRimC;\nuniform float shipRimK;')
      .replace(
        '#include <opaque_fragment>',
        `{ float fr = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 3.0);
           outgoingLight += shipRimC * fr * shipRimK; }
         #include <opaque_fragment>`,
      );
  };
  const key = mat.customProgramCacheKey?.bind(mat);
  mat.customProgramCacheKey = () => (key ? key() : '') + '|rim';
  mat.needsUpdate = true;
}
let shipEnv: THREE.Texture | null = null;
/** Miljöreflektioner för alla skeppsmaterial (byts vid banbyte). */
export function currentShipEnv(): THREE.Texture | null {
  return shipEnv;
}
/** Egna materialkopior (t.ex. lack) ska också få miljöreflexen. */
export function registerShipMat(m: THREE.MeshStandardMaterial): void {
  if (shipEnv) m.envMap = shipEnv;
  stdMats.add(m);
}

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
  o.fillStyle = 'rgb(255,92,70)';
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

let refBuild = false;
/** Blender-skeppet skalas och placeras så att det tar samma plats som det kodade (samma hitbox-känsla). */
function fromBaked(d: ShipDef, form: string | null = null): ShipModel {
  refBuild = true;
  const ref = buildShipModel(d);
  refBuild = false;
  const rb = new THREE.Box3().setFromObject(ref.group);
  const s = baked.get(form ?? d.id)!.clone(true);
  s.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(s);
  const rs = rb.getSize(new THREE.Vector3());
  const bs = b.getSize(new THREE.Vector3());
  const k = (rs.z / bs.z) * 1.05 * ((form && FORMS[form]?.size) || 1);
  s.scale.setScalar(k);
  const bc = b.getCenter(new THREE.Vector3());
  const rc = rb.getCenter(new THREE.Vector3());
  s.position.set(rc.x - bc.x * k, rb.min.y - b.min.y * k, rc.z - bc.z * k);
  s.updateMatrixWorld(true);
  // motorlågor: lysande ytor längst bak, en per sida
  const tb = new THREE.Box3().setFromObject(s);
  const rear = tb.max.z - (tb.max.z - tb.min.z) * 0.18;
  // mittzon: glöd där (mittmotor, bakljus, köl) ska inte dra sidomotorernas lågor inåt
  const tc = (tb.max.x + tb.min.x) / 2;
  const cw = (tb.max.x - tb.min.x) * 0.12;
  const side = [new THREE.Vector3(), new THREE.Vector3()];
  const cnt = [0, 0];
  const v = new THREE.Vector3();
  s.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    let mat = m.material as THREE.MeshStandardMaterial;
    m.castShadow = true;
    m.receiveShadow = true;
    // lackerade ytor (ej metall, ej glöd): klarlack – ett blankt skikt där neon och gatljus speglas ovanpå färgen
    if (mat.isMeshStandardMaterial && !(mat as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial && (mat.metalness < 0.5 || !!mat.metalnessMap) && (!mat.emissive || mat.emissive.getHex() === 0)) {
      let cc = coatCache.get(mat);
      if (!cc) {
        cc = new THREE.MeshPhysicalMaterial();
        THREE.MeshStandardMaterial.prototype.copy.call(cc, mat);
        cc.defines = { STANDARD: '', PHYSICAL: '' };
        cc.clearcoat = 1;
        cc.clearcoatRoughness = 0.07;
        coatCache.set(mat, cc);
      }
      m.material = mat = cc;
    }
    if (mat.isMeshStandardMaterial && !mat.userData.fzBaked) {
      // spelets ljussättning är starkare än Blender-studion: lite mörkare färg och svagare miljöreflex
      mat.userData.fzBaked = true;
      if (!mat.emissive || mat.emissive.getHex() === 0) mat.color.multiplyScalar(0.72);
      mat.envMapIntensity = 0.6;
      if (!mat.emissive || mat.emissive.getHex() === 0) addRim(mat);
    }
    if (mat.isMeshStandardMaterial) {
      stdMats.add(mat);
      if (shipEnv) mat.envMap = shipEnv;
    }
    if (!mat.emissive || mat.emissive.getHex() === 0) return;
    const pos = m.geometry.attributes.position;
    for (let i = 0; i < pos.count; i += 3) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      if (v.z < rear || Math.abs(v.x - tc) < cw) continue;
      const k2 = v.x < tc ? 0 : 1;
      side[k2].add(v);
      cnt[k2]++;
    }
  });
  const F = form ? FORMS[form] : null;
  const engines = F ? F.jets.map(([x, y, z]) => new THREE.Vector3(x, y, z).multiplyScalar(k).add(s.position)) : cnt.every((c) => c > 0) ? side.map((p, i) => p.divideScalar(cnt[i]).setZ(tb.max.z - 0.05)) : ref.engines;
  if (d.centerEngine && !F && engines !== ref.engines) engines.push(new THREE.Vector3(tc, (engines[0].y + engines[1].y) / 2, tb.max.z - 0.05));
  ref.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
  const wrap = new THREE.Group();
  wrap.add(s);
  if (F?.core) wrap.userData.core = F.core.map((x) => x * k + s.position.x);
  if (F?.pipes) wrap.userData.pipes = true;
  if (F?.wheels || F?.shards || F?.feathers || F?.rotor) wrap.userData.moving = true; // skinnen håller sig till det som sitter fast
  return { group: wrap, engines, jetScale: F?.jets.map((j) => j[3]) };
}

export function buildShipModel(d: ShipDef, form?: string): ShipModel {
  const fm = refBuild ? null : formOf(d, form);
  if (fm) return fromBaked(d, fm);
  if (!refBuild && baked.has(d.id)) return fromBaked(d);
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
  const finMat = std({ color: new THREE.Color(d.stripe2), metalness: 0.55, roughness: 0.4 });
  const accent = new THREE.MeshBasicMaterial({ color: d.accent });
  const glowMat = new THREE.MeshBasicMaterial({ color: d.glow, side: THREE.DoubleSide });
  const box = (wd: number, ht: number, dp: number, x: number, y: number, z: number, mat: THREE.Material) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(wd, ht, dp), mat);
    m.position.set(x, y, z);
    addMesh(m);
  };
  const w = d.fuseW;

  if (glbScenes.has(d.id)) {
    return fromGlb(d, { paint: hull, dark, trim, glass, accent, glow: glowMat });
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
