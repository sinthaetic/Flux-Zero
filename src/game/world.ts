import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Track, TRACK_WIDTH, makeFrame } from './track';

export const WALL_H = 2.6;
export const FOG_COLOR = 0x050818;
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

function skyTexture(): THREE.CanvasTexture {
  return canvasTex(8, 512, (g) => {
    const grad = g.createLinearGradient(0, 0, 0, 512);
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
export class World {
  readonly group = new THREE.Group();
  readonly pads: Pad[] = [];
  private sky: THREE.Mesh;
  private beacons!: THREE.Points;
  private t = 0;
  private stars: THREE.Points;
  private padTex: THREE.CanvasTexture;
  private wallTexL: THREE.CanvasTexture;
  private wallTexR: THREE.CanvasTexture;

  constructor(readonly track: Track, quality: 'high' | 'low') {
    const g = this.group;
    const L = track.length;
    const n = track.n;
    const f = makeFrame();

    // --- väg + väggar ---
    const roadPos: number[] = [];
    const roadUv: number[] = [];
    const wallL: number[] = [];
    const wallR: number[] = [];
    const wallUv: number[] = [];
    const idx: number[] = [];
    const widx: number[] = [];
    const rt = (i: number) => i * 3;
    const SEG = n; // sluten slinga: sista segmentet binder ihop med första
    for (let i = 0; i <= SEG; i++) {
      const k = i % n;
      const px = track.pos[rt(k)], py = track.pos[rt(k) + 1], pz = track.pos[rt(k) + 2];
      const rx = track.right[rt(k)], ry = track.right[rt(k) + 1], rz = track.right[rt(k) + 2];
      const ux = track.up[rt(k)], uy = track.up[rt(k) + 1], uz = track.up[rt(k) + 2];
      const lx = px - rx * HALF, ly = py - ry * HALF, lz = pz - rz * HALF;
      const qx = px + rx * HALF, qy = py + ry * HALF, qz = pz + rz * HALF;
      roadPos.push(lx, ly, lz, qx, qy, qz);
      const v = (i * track.ds) / (TRACK_WIDTH * 1.0);
      roadUv.push(0, v, 1, v);
      // väggar: [nederkant, överkant] per sida
      wallL.push(lx, ly, lz, lx + ux * WALL_H, ly + uy * WALL_H, lz + uz * WALL_H);
      wallR.push(qx, qy, qz, qx + ux * WALL_H, qy + uy * WALL_H, qz + uz * WALL_H);
      const wv = (i * track.ds) / 10;
      wallUv.push(wv, 0, wv, 1);
      if (i < SEG) {
        const a = i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        widx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const roadGeo = new THREE.BufferGeometry();
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadPos, 3));
    roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUv, 2));
    roadGeo.setIndex(idx);
    const roadTex = roadTexture();
    roadTex.anisotropy = quality === 'high' ? 8 : 4;
    const road = new THREE.Mesh(roadGeo, new THREE.MeshBasicMaterial({ map: roadTex }));
    road.frustumCulled = false;
    g.add(road);

    const mkWall = (arr: number[], color: number, tex: THREE.CanvasTexture) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(wallUv, 2));
      geo.setIndex(widx);
      const m = new THREE.Mesh(
        geo,
        new THREE.MeshBasicMaterial({
          map: tex,
          color,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      m.frustumCulled = false;
      g.add(m);
    };
    this.wallTexL = wallTexture();
    this.wallTexR = wallTexture();
    mkWall(wallL, 0xff2bd6, this.wallTexL);
    mkWall(wallR, 0x19e6ff, this.wallTexR);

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
    const palette = [0x19e6ff, 0xff2bd6, 0xff9a1f, 0xb6ff2a].map((c) => new THREE.Color(c));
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

    // start/mål
    track.frameAt(0, f);
    const gate = new THREE.Mesh(archGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }));
    gate.matrixAutoUpdate = false;
    gate.matrix.makeBasis(f.right, f.up, f.tan.clone().negate()).setPosition(f.pos);
    g.add(gate);
    const checker = new THREE.Mesh(
      new THREE.PlaneGeometry(TRACK_WIDTH, 4),
      new THREE.MeshBasicMaterial({ map: checkerTexture(), polygonOffset: true, polygonOffsetFactor: -2 }),
    );
    checker.matrixAutoUpdate = false;
    const flat = new THREE.Matrix4().makeBasis(f.right, f.tan, f.up).setPosition(f.pos.clone().addScaledVector(f.up, 0.05));
    checker.matrix.copy(flat);
    g.add(checker);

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
    for (const [frac, x] of PAD_SPEC) {
      const s = frac * L;
      this.pads.push({ s, x });
      track.frameAt(s, f);
      const mesh = new THREE.Mesh(padGeo, padMat);
      mesh.matrixAutoUpdate = false;
      mesh.matrix
        .makeBasis(f.right, f.tan, f.up)
        .setPosition(f.pos.clone().addScaledVector(f.right, x).addScaledVector(f.up, 0.08));
      g.add(mesh);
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
        const p = f.pos.clone().addScaledVector(f.right, -(HALF + 0.2)).addScaledVector(f.up, WALL_H + 2.6);
        mat.makeBasis(f.tan, f.up, f.right).setPosition(p);
        rightMats.push(mat);
      } else {
        const p = f.pos.clone().addScaledVector(f.right, HALF + 0.2).addScaledVector(f.up, WALL_H + 2.6);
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

    // --- stad ---
    g.add(this.buildCity(track, quality === 'high' ? 560 : 320));

    // --- himmel ---
    const skyMat = new THREE.MeshBasicMaterial({ map: skyTexture(), side: THREE.BackSide, fog: false, depthWrite: false });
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
    g.add(this.stars);
  }

  private buildCity(track: Track, count: number): THREE.Mesh {
    const r = rng(1234);
    const parts: THREE.BufferGeometry[] = [];
    const tint = [0x19e6ff, 0xff2bd6, 0xff9a1f, 0x7a5cff, 0xb6ff2a, 0x3a7bff].map((c) => new THREE.Color(c));
    const beacons: number[] = [];
    const sx: number[] = [], sz: number[] = [], sy: number[] = [];
    for (let i = 0; i < track.n; i += 3) {
      sx.push(track.pos[i * 3]);
      sy.push(track.pos[i * 3 + 1]);
      sz.push(track.pos[i * 3 + 2]);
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
      const h = 80 + Math.pow(r(), 2.2) * 620;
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
      if (h > 330) beacons.push(x, base + h + 2, z);
      placed++;
    }
    const merged = mergeGeometries(parts)!;
    parts.forEach((p) => p.dispose());
    const mesh = new THREE.Mesh(merged, new THREE.MeshBasicMaterial({ map: windowTexture(), vertexColors: true }));
    mesh.frustumCulled = false;
    this.beacons = new THREE.Points(
      new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(beacons, 3)),
      new THREE.PointsMaterial({ color: 0xff3b5c, size: 7, sizeAttenuation: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, map: beaconTexture() }),
    );
    this.beacons.frustumCulled = false;
    this.group.add(this.beacons);
    return mesh;
  }

  update(dt: number, camPos: THREE.Vector3): void {
    this.sky.position.copy(camPos);
    this.stars.position.copy(camPos);
    this.padTex.offset.y -= dt * 0.9;
    this.wallTexL.offset.x += dt * 0.6;
    this.wallTexR.offset.x -= dt * 0.6;
    (this.beacons.material as THREE.PointsMaterial).opacity = 0.55 + 0.45 * Math.sin(this.t * 3);
    this.t += dt;
  }
}
