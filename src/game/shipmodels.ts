import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type ShipId = 'vektor' | 'kestrel' | 'bastion' | 'shard';

/** Värden 1–10. Summan är ungefär lika för alla skepp så ingen är bäst överallt. */
export interface ShipStats {
  speed: number; // topfart
  accel: number; // acceleration
  handling: number; // styrning/grepp
  shield: number; // tyngd: tål knuffar, svårare att prejas av banan
}

export interface ShipDef {
  id: ShipId;
  nameKey: 'shipVektor' | 'shipKestrel' | 'shipBastion' | 'shipShard';
  roleKey: 'roleVektor' | 'roleKestrel' | 'roleBastion' | 'roleShard';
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
}

export const SHIPS: ShipDef[] = [
  { id: 'vektor', nameKey: 'shipVektor', roleKey: 'roleVektor', stats: { speed: 6, accel: 6, handling: 6, shield: 6 }, base: '#dfe6f5', stripe: '#19e6ff', stripe2: '#ff2bd6', dark: '#1a2140', accent: 0xff2bd6, glow: 0x19e6ff, number: '07', fuseW: 1, podX: 1.25, podW: 0.34, podLen: 1, fin: 1, scale: 1.5 },
  { id: 'kestrel', nameKey: 'shipKestrel', roleKey: 'roleKestrel', stats: { speed: 9, accel: 6, handling: 5, shield: 3 }, base: '#ffb21f', stripe: '#16181f', stripe2: '#ff3b2e', dark: '#2a1a10', accent: 0xff6a00, glow: 0xff9a1f, number: '23', fuseW: 0.75, podX: 1.5, podW: 0.26, podLen: 1.15, fin: 1.4, scale: 1.5, noseLen: 1.3, podZ: 0.35, canard: 0.6 },
  { id: 'bastion', nameKey: 'shipBastion', roleKey: 'roleBastion', stats: { speed: 4, accel: 5, handling: 7, shield: 9 }, base: '#2c8f6a', stripe: '#e8f0ff', stripe2: '#b6ff2a', dark: '#0f2a22', accent: 0xb6ff2a, glow: 0x7dffb0, number: '88', fuseW: 1.25, podX: 1.1, podW: 0.46, podLen: 0.88, fin: 0.7, scale: 1.45, noseLen: 0.85, rearWing: 1.9 },
  { id: 'shard', nameKey: 'shipShard', roleKey: 'roleShard', stats: { speed: 5, accel: 9, handling: 8, shield: 3 }, base: '#2a1650', stripe: '#ff2bd6', stripe2: '#19e6ff', dark: '#0d0820', accent: 0x19e6ff, glow: 0xff5ae0, number: '13', fuseW: 0.9, podX: 1.75, podW: 0.3, podLen: 0.85, fin: 0.5, scale: 1.5, noseLen: 1.1, podZ: -0.3, canard: 1.3, rearWing: 1.2 },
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
  for (let i = 0; i < p.count; i++) {
    uv[i * 2] = (p.getX(i) + UV_W / 2) / UV_W;
    uv[i * 2 + 1] = 1 - (p.getZ(i) + UV_L / 2) / UV_L; // nos (−z) överst i texturen
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** Platt polygon (x,z) extruderad uppåt. */
function prism(pts: Array<[number, number]>, depth: number, y0 = 0, bevel = 0.04): THREE.BufferGeometry {
  const shape = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, steps: 1 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0, 0);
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
  // sneda ränder (chevrons) mot nosen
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
  const hull = new THREE.MeshLambertMaterial({ map: tex, flatShading: true });
  const dark = new THREE.MeshLambertMaterial({ color: new THREE.Color(d.dark), flatShading: true });
  const glass = new THREE.MeshBasicMaterial({ color: 0x0a1a2a });
  const accent = new THREE.MeshBasicMaterial({ color: d.accent });
  const w = d.fuseW;

  // skrov
  const fuse = prism(
    [
      [0, -3.0 * (d.noseLen ?? 1)],
      [0.32 * w, -2.2 * (d.noseLen ?? 1)],
      [0.52 * w, -0.7],
      [0.7 * w, 1.3],
      [0.5 * w, 2.3],
      [-0.5 * w, 2.3],
      [-0.7 * w, 1.3],
      [-0.52 * w, -0.7],
      [-0.32 * w, -2.2],
    ],
    0.4,
    0.0,
  );
  addMesh(new THREE.Mesh(fuse, hull));

  // motorpoddar + bärarmar
  const engines: THREE.Vector3[] = [];
  const L = d.podLen;
  const pz = d.podZ ?? 0;
  for (const s of [-1, 1]) {
    const px = s * d.podX;
    const pw = d.podW;
    const pod = prism(
      [
        [px, -1.9 * L + pz],
        [px + pw * 0.9, -1.2 * L + pz],
        [px + pw, 1.5 * L + pz],
        [px + pw * 0.6, 2.4 * L + pz],
        [px - pw * 0.6, 2.4 * L + pz],
        [px - pw, 1.5 * L + pz],
        [px - pw * 0.9, -1.2 * L + pz],
      ],
      0.6,
      -0.08,
    );
    addMesh(new THREE.Mesh(pod, hull));
    // underdel
    const under = prism(
      [
        [px, -1.7 * L + pz],
        [px + pw * 0.8, -1.0 * L + pz],
        [px + pw * 0.8, 1.4 * L + pz],
        [px - pw * 0.8, 1.4 * L + pz],
        [px - pw * 0.8, -1.0 * L + pz],
      ],
      0.14,
      -0.22,
      0.02,
    );
    addMesh(new THREE.Mesh(under, dark));
    // vinge/arm mellan skrov och podd
    const wing = prism(
      [
        [s * 0.55 * w, -0.4],
        [px - s * pw * 0.8, -0.9 * L + pz],
        [px - s * pw * 0.6, 1.8 * L + pz],
        [s * 0.6 * w, 1.9],
      ],
      0.1,
      0.12,
      0.02,
    );
    addMesh(new THREE.Mesh(wing, hull));
    // lysande kantlist längs poddens insida
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 2.6 * L), accent);
    strip.position.set(px - s * (pw + 0.01), 0.22, 0.25 * L + pz);
    addMesh(strip);
    // motor
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(pw * 0.85, pw * 0.7, 0.55, 10), dark);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.set(px, 0.24, 2.55 * L + pz);
    addMesh(nozzle);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(pw * 0.78, 0.04, 6, 14), accent);
    ring.position.set(px, 0.24, 2.83 * L + pz);
    addMesh(ring);
    engines.push(new THREE.Vector3(px, 0.24, 2.85 * L + pz));
    // fena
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
    addMesh(new THREE.Mesh(fin, new THREE.MeshLambertMaterial({ color: new THREE.Color(d.stripe2), flatShading: true })));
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

  // cockpit
  const canopy = prism(
    [
      [0, -1.55],
      [0.26 * w, -0.8],
      [0.3 * w, 0.4],
      [0.18 * w, 0.9],
      [-0.18 * w, 0.9],
      [-0.3 * w, 0.4],
      [-0.26 * w, -0.8],
    ],
    0.26,
    0.4,
    0.05,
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
    const merged = mergeGeometries(list)!;
    group.add(new THREE.Mesh(merged, mat));
    list.forEach((g) => g.dispose());
  }
  group.position.y = -0.2;
  const wrap = new THREE.Group();
  wrap.add(group);
  engines.forEach((e) => (e.y -= 0.2));
  return { group: wrap, engines };
}
