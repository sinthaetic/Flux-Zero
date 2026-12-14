import * as THREE from 'three';

/** Förhandsversion: liv i Neonstaden – flygande trafik, dis mellan husen och holografiska skyltar. */
export interface CitySpot {
  x: number; z: number; base: number; w: number; d: number; h: number; c: THREE.Color;
  tx: number; ty: number; tz: number;
}

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function dotTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.25, 'rgba(255,255,255,0.8)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

function hazeTexture(): THREE.Texture {
  const N = 256;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  const r = rng(77);
  g.fillStyle = '#000';
  g.fillRect(0, 0, N, N);
  for (let i = 0; i < 90; i++) {
    const x = r() * N, y = r() * N, rad = 10 + r() * 50;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    const a = 0.12 + r() * 0.25;
    gr.addColorStop(0, `rgba(255,255,255,${a})`);
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    // sömlöst: rita även förskjutet
    for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) {
      g.save();
      g.translate(ox, oy);
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      g.restore();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Påhittade skyltar (inga riktiga varumärken). */
type Sign = { text: string; sub: string; col: string; vertical: boolean; cat?: 'face' | 'wave' | 'sleep'; tech?: boolean };
/** Kaiten Tokyo: egna, påhittade skyltar – neonkatter och japansk text (stående skyltar läses uppifrån och ned). */
const SIGNS_TOKYO: Sign[] = [
  { text: 'ネコ', sub: 'NEKO CAFÉ · 24H', col: '#ff4fd8', vertical: false, cat: 'face' },
  { text: 'カイテン', sub: 'KAITEN SUSHI', col: '#29e8ff', vertical: false, cat: 'wave' },
  { text: '光', sub: 'HIKARI ARCADE', col: '#c6ff3a', vertical: false, cat: 'sleep' },
  { text: 'ラーメン', sub: '麺', col: '#ffa22a', vertical: true },
  { text: '夜の街', sub: '夜', col: '#9a6bff', vertical: true },
  { text: 'ネオ東京', sub: '東', col: '#ff3a5a', vertical: true },
  // Techkvarteret: hyllning i techwear-anda (egen design, inga riktiga namn eller märken) –
  // svart/grafit med signalorange, tekniska etiketter, hörnmarkeringar och streckkod
  { text: 'GRAVITY SHELL', sub: 'SYS-03 · 3L · STORM / ZERO-G', col: '#ff5a1a', vertical: false, tech: true },
  { text: '重力', sub: 'GRV', col: '#ff5a1a', vertical: true, tech: true },
];

/** Teknisk etikett i techwear-stil: hörnmarkeringar, rutnätsstreck, pilar, streckkod och små koder. */
function drawTech(g: CanvasRenderingContext2D, x0: number, y0: number, w: number, h: number, s: Sign): void {
  g.save();
  g.lineWidth = 4;
  const m = 18, L = 34;
  // hörnmarkeringar i stället för hel ram
  for (const [cx, cy, sx, sy] of [[x0 + m, y0 + m, 1, 1], [x0 + w - m, y0 + m, -1, 1], [x0 + m, y0 + h - m, 1, -1], [x0 + w - m, y0 + h - m, -1, -1]]) {
    g.beginPath(); g.moveTo(cx, cy + sy * L); g.lineTo(cx, cy); g.lineTo(cx + sx * L, cy); g.stroke();
  }
  g.fillStyle = '#ffffff';
  const fs = Math.floor(Math.min(w, h) * 0.065);
  g.font = `700 ${fs}px Rajdhani, Arial, sans-serif`;
  g.textAlign = 'left';
  g.fillText('KT/01', x0 + m + 8, y0 + m + fs);
  if (!s.vertical) {
    g.textAlign = 'right';
    g.fillText('▲ N 35.66', x0 + w - m - 8, y0 + m + fs);
  }
  g.textAlign = 'center';
  g.fillStyle = s.col;
  if (!s.vertical) {
    // rubrik + tunn linje + undertext + streckkod
    g.font = `900 ${Math.floor(h * 0.17)}px Orbitron, Arial, sans-serif`;
    g.fillText(s.text, x0 + w / 2, y0 + h * 0.4, w - 60);
    g.fillRect(x0 + 40, y0 + h * 0.54, w - 80, 3);
    g.fillStyle = '#ffffff';
    g.font = `700 ${Math.floor(h * 0.075)}px Rajdhani, Arial, sans-serif`;
    g.fillText(s.sub, x0 + w / 2, y0 + h * 0.64, w - 60);
    g.fillStyle = s.col;
    let bx = x0 + 44;
    let k = 7;
    while (bx < x0 + w * 0.55) { k = (k * 31 + 11) % 97; const bw = 2 + (k % 4) * 2; g.fillRect(bx, y0 + h * 0.74, bw, h * 0.11); bx += bw + 3 + (k % 3) * 2; }
    g.font = `700 ${Math.floor(h * 0.07)}px Rajdhani, Arial, sans-serif`;
    g.textAlign = 'right';
    g.fillText('→ → →', x0 + w - 44, y0 + h * 0.8);
  } else {
    const letters = [...s.text];
    const step = (h * 0.55) / letters.length;
    g.font = `900 ${Math.floor(Math.min(step * 0.85, w * 0.55))}px "Hiragino Kaku Gothic ProN", "Noto Sans JP", "WenQuanYi Zen Hei", sans-serif`;
    letters.forEach((ch, i) => g.fillText(ch, x0 + w / 2, y0 + h * 0.12 + step * (i + 0.5)));
    g.fillRect(x0 + w / 2 - 2, y0 + h * 0.7, 4, h * 0.12);
    g.fillStyle = '#ffffff';
    g.font = `900 ${Math.floor(w * 0.16)}px Orbitron, Arial, sans-serif`;
    g.fillText(s.sub, x0 + w / 2, y0 + h * 0.88);
  }
  g.restore();
}

/** Söt neonkatt (egen design): rundat huvud, öron, ögon, ω-mun och morrhår. */
function drawCat(g: CanvasRenderingContext2D, cx: number, cy: number, R: number, kind: 'face' | 'wave' | 'sleep'): void {
  g.save();
  g.lineWidth = Math.max(4, R * 0.09);
  g.lineCap = g.lineJoin = 'round';
  // huvud + öron i ett drag
  g.beginPath();
  g.moveTo(cx - R * 0.95, cy + R * 0.1);
  g.quadraticCurveTo(cx - R, cy - R * 0.55, cx - R * 0.72, cy - R * 0.72);
  g.lineTo(cx - R * 0.78, cy - R * 1.28);
  g.lineTo(cx - R * 0.3, cy - R * 0.9);
  g.quadraticCurveTo(cx, cy - R * 0.98, cx + R * 0.3, cy - R * 0.9);
  g.lineTo(cx + R * 0.78, cy - R * 1.28);
  g.lineTo(cx + R * 0.72, cy - R * 0.72);
  g.quadraticCurveTo(cx + R, cy - R * 0.55, cx + R * 0.95, cy + R * 0.1);
  g.quadraticCurveTo(cx + R * 0.9, cy + R * 0.85, cx, cy + R * 0.88);
  g.quadraticCurveTo(cx - R * 0.9, cy + R * 0.85, cx - R * 0.95, cy + R * 0.1);
  g.stroke();
  // ögon
  const ey = cy - R * 0.12, ex = R * 0.4;
  if (kind === 'sleep') {
    for (const sx of [-1, 1]) { g.beginPath(); g.arc(cx + sx * ex, ey - R * 0.05, R * 0.16, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke(); }
  } else if (kind === 'wave') {
    for (const sx of [-1, 1]) { g.beginPath(); g.arc(cx + sx * ex, ey + R * 0.08, R * 0.16, 1.15 * Math.PI, 1.85 * Math.PI); g.stroke(); }
  } else {
    for (const sx of [-1, 1]) { g.beginPath(); g.ellipse(cx + sx * ex, ey, R * 0.11, R * 0.17, 0, 0, Math.PI * 2); g.fill(); }
  }
  // ω-mun och nos
  g.beginPath();
  g.arc(cx - R * 0.1, cy + R * 0.25, R * 0.1, 0, Math.PI);
  g.arc(cx + R * 0.1, cy + R * 0.25, R * 0.1, 0, Math.PI);
  g.stroke();
  // morrhår
  for (const sx of [-1, 1]) for (const k of [-1, 1]) {
    g.beginPath();
    g.moveTo(cx + sx * R * 0.55, cy + R * 0.2 + k * R * 0.08);
    g.lineTo(cx + sx * R * 1.15, cy + R * 0.12 + k * R * 0.2);
    g.stroke();
  }
  // vinkande tass / sovande z
  if (kind === 'wave') {
    g.beginPath();
    g.arc(cx + R * 1.25, cy - R * 0.45, R * 0.22, 0, Math.PI * 2);
    g.stroke();
  }
  if (kind === 'sleep') {
    g.font = `900 ${Math.floor(R * 0.45)}px Arial, sans-serif`;
    g.fillText('z', cx + R * 1.1, cy - R * 0.95);
    g.font = `900 ${Math.floor(R * 0.3)}px Arial, sans-serif`;
    g.fillText('z', cx + R * 1.4, cy - R * 1.3);
  }
  g.restore();
}

const SIGNS_DEFAULT: Sign[] = [
  { text: 'KUMO', sub: 'NUDLAR · 24H', col: '#ff2bd6', vertical: false },
  { text: 'NEXA', sub: 'SYNAPS-LÅN', col: '#19e6ff', vertical: false },
  { text: 'ZERO‑G', sub: 'GRAVBANA 7', col: '#b6ff2a', vertical: false },
  { text: 'VOLT', sub: 'LADDA FORT', col: '#ffb020', vertical: true },
  { text: 'ORBITA', sub: 'HOTELL', col: '#7a5cff', vertical: true },
  { text: 'SYNTH', sub: 'KLINIK', col: '#ff4060', vertical: true },
];

/** Atlas 1024x1024: översta raden tre liggande skyltar (341x256), resten tre stående (341x768) med staplade bokstäver. */
function signAtlas(SIGNS: Sign[]): { tex: THREE.Texture; cols: number } {
  const JP = `"Hiragino Kaku Gothic ProN", "Hiragino Sans", "Noto Sans JP", "Noto Sans CJK JP", "Yu Gothic", Meiryo, "WenQuanYi Zen Hei", sans-serif`;
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d')!;
  const cols = Math.max(3, SIGNS.filter((s) => s.vertical).length, SIGNS.filter((s) => !s.vertical).length);
  const cw = 1024 / cols;
  let land = 0, vert = 0;
  for (const s of SIGNS) {
    g.save();
    g.strokeStyle = s.col;
    g.fillStyle = s.col;
    g.shadowColor = s.col;
    g.shadowBlur = 14;
    g.lineWidth = 6;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if (s.tech) {
      if (s.vertical) drawTech(g, vert++ * cw, 256, cw, 768, s);
      else drawTech(g, land++ * cw, 0, cw, 256, s);
      g.restore();
      continue;
    }
    if (!s.vertical) {
      const x0 = land * cw, y0 = 0, w = cw, h = 256;
      land++;
      g.strokeRect(x0 + 10, y0 + 10, w - 20, h - 20);
      if (s.cat) {
        // katt till vänster, japansk text till höger
        // katt överst i mitten, japansk text och undertext under
        const R = Math.min(h * 0.2, w * 0.17);
        drawCat(g, x0 + w * 0.5, y0 + h * 0.4, R, s.cat);
        g.font = `900 ${Math.floor(h * 0.13)}px ${JP}`;
        g.fillText(s.text, x0 + w * 0.5, y0 + h * 0.72, w - 40);
        g.font = `700 ${Math.floor(h * 0.075)}px Rajdhani, Arial, sans-serif`;
        g.fillStyle = '#ffffff';
        g.fillText(s.sub, x0 + w * 0.5, y0 + h * 0.86, w - 40);
        g.restore();
        continue;
      }
      g.font = `900 ${Math.floor(h * 0.36)}px Orbitron, Arial, sans-serif`;
      g.fillText(s.text, x0 + w / 2, y0 + h * 0.42, w - 40);
      g.font = `700 ${Math.floor(h * 0.14)}px Rajdhani, Arial, sans-serif`;
      g.fillStyle = '#ffffff';
      g.fillText(s.sub, x0 + w / 2, y0 + h * 0.76, w - 40);
    } else {
      const x0 = vert * cw, y0 = 256, w = cw, h = 768;
      vert++;
      g.strokeRect(x0 + 40 * (3 / cols), y0 + 10, w - 80 * (3 / cols), h - 20);
      const letters = [...s.text];
      const step = (h - 120) / letters.length;
      g.font = `900 ${Math.floor(Math.min(step * 0.85, w * 0.6))}px ${/[^\x00-\x7f]/.test(s.text) ? JP : 'Orbitron, Arial, sans-serif'}`;
      letters.forEach((ch, k) => g.fillText(ch, x0 + w / 2, y0 + 40 + step * (k + 0.5)));
      g.font = `700 34px Rajdhani, ${JP}`;
      g.fillStyle = '#ffffff';
      g.fillText(s.sub.split(' ')[0], x0 + w / 2, y0 + h - 50, w - 30);
    }
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return { tex: t, cols };
}

export class CityLife {
  readonly group = new THREE.Group();
  private trafficMat: THREE.ShaderMaterial;
  private hazes: THREE.Mesh[] = [];
  private holoTime = { value: 0 };
  private holos: THREE.Mesh[] = [];

  constructor(spots: CitySpot[], quality: 'high' | 'low', theme = 'night', egg?: THREE.Vector3) {
    const r = rng(2026);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, ty = 0;
    for (const s of spots) {
      x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x);
      z0 = Math.min(z0, s.z); z1 = Math.max(z1, s.z);
      ty += s.ty;
    }
    ty /= Math.max(1, spots.length);

    // --- flygande trafik: filer av ljus som rör sig (beräknas i shadern) ---
    const lanes = quality === 'high' ? 40 : 24;
    const per = 44;
    const start: number[] = [], dir: number[] = [], prm: number[] = [], col: number[] = [];
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    for (let l = 0; l < lanes; l++) {
      const ang = r() * Math.PI;
      const dx = Math.cos(ang), dz = Math.sin(ang);
      // filerna korsar staden nära banan (genom en slumpad banpunkt, 40–160 m från den)
      const sp = spots[Math.floor(r() * spots.length)];
      const off = (r() < 0.5 ? -1 : 1) * (40 + r() * 120);
      const y = sp.ty + (r() < 0.4 ? -20 - r() * 70 : 12 + r() * 90);
      const len = 1600;
      const sx = sp.tx - dx * len / 2 - dz * off, sz = sp.tz - dz * len / 2 + dx * off;
      const speed = 28 + r() * 40;
      for (const side of [1, -1]) {
        const lx = sx - dz * 5 * side, lz = sz + dx * 5 * side;
        for (let k = 0; k < per; k++) {
          // två lampor per farkost (lite isär)
          const ph = r() * len;
          for (const e of [0, 1]) {
            start.push(lx + (e ? -dz * 1.2 : 0), y + (r() - 0.5) * 3, lz + (e ? dx * 1.2 : 0));
            dir.push(dx * side, 0, dz * side);
            prm.push(ph, speed * (0.9 + r() * 0.2), len);
            // framåt mot kameran syns vita strålkastare, åt andra hållet röda baklyktor
            if (side > 0) col.push(1.0, 0.95, 0.85);
            else col.push(1.0, 0.18, 0.22);
          }
        }
      }
    }
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.Float32BufferAttribute(start, 3));
    tg.setAttribute('dir', new THREE.Float32BufferAttribute(dir, 3));
    tg.setAttribute('prm', new THREE.Float32BufferAttribute(prm, 3));
    tg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    this.trafficMat = new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, map: { value: dotTexture() }, scale: { value: 600 } },
      vertexShader: `
        uniform float time; uniform float scale;
        attribute vec3 dir; attribute vec3 prm; attribute vec3 color;
        varying vec3 vCol; varying float vFade;
        void main() {
          float s = mod(prm.x + time * prm.y, prm.z);
          vec3 p = position + dir * s;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float d = -mv.z;
          gl_PointSize = clamp(1.8 * scale / d, 2.0, 6.0);
          vCol = color;
          vFade = (1.0 - smoothstep(900.0, 1500.0, d)) * smoothstep(0.0, 40.0, s) * (1.0 - smoothstep(prm.z - 40.0, prm.z, s));
        }`,
      fragmentShader: `
        uniform sampler2D map; varying vec3 vCol; varying float vFade;
        void main() {
          float a = texture2D(map, gl_PointCoord).a * vFade;
          gl_FragColor = vec4(vCol * 1.6 * a, a);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    if (theme === 'water') {
      // under ytan: uppstigande bubbelpelare i stället för lyktor (samma shader, rörelse uppåt)
      const bs: number[] = [], bd: number[] = [], bp: number[] = [], bc: number[] = [];
      const cols = quality === 'high' ? 70 : 40;
      for (let k = 0; k < cols; k++) {
        const sp = spots[Math.floor(r() * spots.length)];
        const a = r() * Math.PI * 2, dd = 30 + r() * 160;
        const x = sp.tx + Math.cos(a) * dd, z = sp.tz + Math.sin(a) * dd;
        const len = 260 + r() * 160;
        for (let q = 0; q < 26; q++) {
          bs.push(x + (r() - 0.5) * 4, sp.ty - 220, z + (r() - 0.5) * 4);
          bd.push((r() - 0.5) * 0.05, 1, (r() - 0.5) * 0.05);
          bp.push(r() * len, 6 + r() * 8, len);
          const w = 0.5 + r() * 0.4;
          bc.push(w * 0.7, w, w);
        }
      }
      tg.setAttribute('position', new THREE.Float32BufferAttribute(bs, 3));
      tg.setAttribute('dir', new THREE.Float32BufferAttribute(bd, 3));
      tg.setAttribute('prm', new THREE.Float32BufferAttribute(bp, 3));
      tg.setAttribute('color', new THREE.Float32BufferAttribute(bc, 3));
    }
    const traffic = new THREE.Points(tg, this.trafficMat);
    traffic.frustumCulled = false;
    this.group.add(traffic);

    // --- dis mellan husen: tunna, glödande lager under banan ---
    const ht = hazeTexture();
    const hz = theme === 'cyber' ? [0x2affd0, 0xff7a1a, 0x1a6aff]
      : theme === 'water' ? [0x2affd0, 0x19b6ff, 0x0a5a7a]
      : theme === 'ice' ? [0xbfe8ff, 0x7ad8ff, 0x9ab8ff]
      : theme === 'mecha' ? [0xff6a1a, 0xff3a2a, 0x7ad0ff]
      : [0xff2bd6, 0x5a3cff, 0x19b6ff];
    const layers = [
      { y: ty - 110, c: hz[0], o: theme === 'tokyo' ? 0.06 : 0.16 },
      { y: ty - 170, c: hz[1], o: theme === 'cyber' || theme === 'mecha' ? 0.14 : theme === 'ice' ? 0.12 : theme === 'tokyo' ? 0.08 : 0.22 },
      { y: ty - 230, c: hz[2], o: theme === 'tokyo' ? 0.07 : 0.18 },
    ];
    // The Deep: inga dislager (de syns som ringar under ytan; djupet har egen dimma)
    for (const L of theme === 'water' ? [] : layers) {
      const t = ht.clone();
      t.repeat.set(6, 6);
      t.needsUpdate = true;
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(5200, 5200),
        new THREE.MeshBasicMaterial({ map: t, color: L.c, transparent: true, opacity: L.o, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
      );
      m.rotation.x = -Math.PI / 2;
      m.position.set(cx, L.y, cz);
      m.renderOrder = -1;
      this.hazes.push(m);
      this.group.add(m);
    }

    // --- holografiska skyltar på fasader som vetter mot banan ---
    const tokyo = theme === 'tokyo';
    const SIGNS = tokyo ? SIGNS_TOKYO : SIGNS_DEFAULT;
    const { tex: atlas, cols } = signAtlas(SIGNS);
    const holoMat = new THREE.MeshBasicMaterial({ map: atlas, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    holoMat.color.setScalar(1.6);
    if (theme === 'tokyo') holoMat.color.setScalar(2.4);
    const ht2 = this.holoTime;
    holoMat.onBeforeCompile = (sh) => {
      sh.uniforms.pvTime = ht2;
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float pvTime;')
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>
          float scan = 0.78 + 0.22 * sin(vMapUv.y * 900.0 - pvTime * 7.0);
          float flick = 0.9 + 0.1 * step(0.97, fract(sin(floor(pvTime * 12.0) * 12.9898) * 43758.5453));
          gl_FragColor.rgb *= scan * flick;`);
    };
    holoMat.customProgramCacheKey = () => 'pvholo';
    const cand = spots
      .filter((s) => s.h > 140 && s.base + s.h > s.ty + 50)
      .map((s) => ({ s, d: Math.hypot(s.x - s.tx, s.z - s.tz) }))
      .filter((e) => e.d < 260)
      .sort((a, b) => a.d - b.d);
    const maxHolo = (quality === 'high' ? 34 : 18) * (tokyo ? 2 : 1);
    let n = 0;
    for (const { s } of cand) {
      if (n >= maxHolo) break;
      if (r() < (tokyo ? 0.1 : 0.35)) continue;
      // techskyltarna (påskägget) placeras bara på ett ställe, se nedan
      // kattskyltarna är stadens maskotar: tredubbel vikt, och de närmaste husen får alltid en katt
      const pool = SIGNS.flatMap((q, k) => (q.tech ? [] : q.cat ? [k, k, k] : [k]));
      const cats = SIGNS.map((_, k) => k).filter((k) => SIGNS[k].cat);
      const i = tokyo && n < 10 ? cats[n % cats.length] : pool[Math.floor(r() * pool.length)];
      const sg = SIGNS[i];
      // ansiktet som vetter mest mot banan
      const vx = s.tx - s.x, vz = s.tz - s.z;
      const ax = Math.abs(vx) / (s.w / 2) > Math.abs(vz) / (s.d / 2);
      const nx = ax ? Math.sign(vx) : 0, nz = ax ? 0 : Math.sign(vz);
      const face = ax ? s.d : s.w;
      const half = ax ? s.w / 2 : s.d / 2;
      const ww = Math.min(face * (sg.cat ? 0.95 : 0.85), (sg.vertical ? 16 : 40) * (tokyo ? (sg.cat ? 2.1 : 1.5) : 1));
      const hh = ww * (sg.vertical ? 768 : 256) / (1024 / cols);
      const geo = new THREE.PlaneGeometry(ww, hh);
      const slot = SIGNS.filter((q, k) => k < i && q.vertical === sg.vertical).length;
      const u0 = slot / cols, v0 = sg.vertical ? 0 : 0.75, vh = sg.vertical ? 0.75 : 0.25;
      const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, u0 + uv.getX(k) / cols, v0 + uv.getY(k) * vh);
      const m = new THREE.Mesh(geo, holoMat);
      // katterna hänger i ögonhöjd mot banan så man ser dem när man kör förbi
      const y = Math.min(s.base + s.h * 0.8, sg.cat ? s.ty + 18 + r() * 30 : s.ty + 25 + r() * 70);
      m.position.set(s.x + nx * (half + 2.5), y, s.z + nz * (half + 2.5));
      m.lookAt(m.position.x + nx, y, m.position.z + nz);
      this.holos.push(m);
      this.group.add(m);
      n++;
    }
    // påskägg (Kaiten Tokyo): de två techskyltarna sitter bara på husen närmast Techkvarterets bro
    if (tokyo && egg) {
      const used = new Set<CitySpot>();
      SIGNS.forEach((sg, i) => {
        if (!sg.tech) return;
        let best: CitySpot | null = null, bd = Infinity;
        for (const s of spots) {
          if (used.has(s) || s.base + s.h < egg.y + 20) continue;
          if ([...used].some((u) => Math.hypot(u.x - s.x, u.z - s.z) < 60)) continue;
          const d = Math.hypot(s.x - egg.x, s.z - egg.z) - Math.max(s.w, s.d) / 2;
          if (d < 14 || d > 140) continue;
          if (d < bd) { bd = d; best = s; }
        }
        if (!best) return;
        used.add(best);
        const s = best;
        const vx = egg.x - s.x, vz = egg.z - s.z;
        const ax = Math.abs(vx) / (s.w / 2) > Math.abs(vz) / (s.d / 2);
        const nx = ax ? Math.sign(vx) : 0, nz = ax ? 0 : Math.sign(vz);
        const face = ax ? s.d : s.w;
        const half = ax ? s.w / 2 : s.d / 2;
        const ww = Math.min(face * 0.7, sg.vertical ? 14 : 34);
        const hh = ww * (sg.vertical ? 768 : 256) / (1024 / cols);
        const geo = new THREE.PlaneGeometry(ww, hh);
        const slot = SIGNS.filter((q, k) => k < i && q.vertical === sg.vertical).length;
        const u0 = slot / cols, v0 = sg.vertical ? 0 : 0.75, vh = sg.vertical ? 0.75 : 0.25;
        const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
        for (let k = 0; k < uv.count; k++) uv.setXY(k, u0 + uv.getX(k) / cols, v0 + uv.getY(k) * vh);
        const m = new THREE.Mesh(geo, holoMat);
        const y = egg.y + (sg.vertical ? 14 : 6);
        m.position.set(s.x + nx * (half + 1.5), y, s.z + nz * (half + 1.5));
        m.lookAt(m.position.x + nx, y, m.position.z + nz);
        this.holos.push(m);
        this.group.add(m);
      });
    }
  }

  update(t: number, cam: THREE.Vector3): void {
    this.trafficMat.uniforms.time.value = t;
    this.holoTime.value = t;
    this.hazes.forEach((h, i) => {
      const P = 5200 / 6;
      h.position.x = Math.round(cam.x / P) * P;
      h.position.z = Math.round(cam.z / P) * P;
      const map = (h.material as THREE.MeshBasicMaterial).map!;
      map.offset.set(t * 0.002 * (i + 1), t * 0.0013 * (i % 2 ? -1 : 1));
    });
  }
}
