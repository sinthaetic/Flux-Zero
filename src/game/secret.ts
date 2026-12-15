import * as THREE from 'three';
import { emberTime } from './preview';
import { SECRET_IN0, SECRET_IN1, type Track } from './track';

/**
 * Hemliga vägens hologramvägg: ser ut som räcket och väggljuset, men glitchar till med jämna mellanrum
 * och visar då gränden bakom. Man kan köra rakt igenom den.
 */
export function secretWalls(track: Track, color: number): THREE.Group {
  const g = new THREE.Group();
  for (const fk of track.forks) {
    if (!fk.secret) continue;
    const s0 = fk.sa + SECRET_IN0, s1 = fk.sa + SECRET_IN1;
    const N = Math.ceil((s1 - s0) / 2);
    const H = 2.6;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const p = new THREE.Vector3();
    for (let i = 0; i <= N; i++) {
      const s = s0 + ((s1 - s0) * i) / N;
      const k = Math.floor(s / track.ds) % track.n;
      const hw = track.half[k];
      for (const h of [0, H]) {
        p.set(track.pos[k * 3], track.pos[k * 3 + 1], track.pos[k * 3 + 2]);
        p.x += track.right[k * 3] * fk.side * hw + track.up[k * 3] * h;
        p.y += track.right[k * 3 + 1] * fk.side * hw + track.up[k * 3 + 1] * h;
        p.z += track.right[k * 3 + 2] * fk.side * hw + track.up[k * 3 + 2] * h;
        pos.push(p.x, p.y, p.z);
        uv.push(s - s0, h / H);
      }
      if (i < N) {
        const a = i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      uniforms: { t: emberTime, col: { value: new THREE.Color(color) }, len: { value: s1 - s0 } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float t; uniform vec3 col; uniform float len;
        varying vec2 vUv;
        float h1(float x) { return fract(sin(x * 91.7) * 43758.5453); }
        void main() {
          float x = vUv.x, y = vUv.y;
          // som räcket: mörk barriär nertill och ett lysande band upptill
          float barrier = step(y, 0.4);
          float band = smoothstep(0.55, 0.62, y) * (1.0 - smoothstep(0.9, 1.0, y));
          float lines = 0.75 + 0.25 * step(0.5, fract(x / 3.0));
          vec3 c = mix(col * band * 1.6 * lines, vec3(0.5, 0.36, 0.58), barrier);
          float a = barrier * 0.95 + band * 0.75;
          // glitch: ungefär var fjärde sekund flimrar väggen bort en kort stund
          float cyc = t / 3.7;
          float u = fract(cyc);
          float g = step(u, 0.11) * (0.6 + 0.4 * step(0.5, h1(floor(t * 22.0))));
          g = max(g, step(0.985, h1(floor(t * 9.0) + 3.0)) * 0.7); // enstaka korta ryck
          float row = floor(y * 9.0 + floor(t * 30.0));
          float tear = step(0.55, h1(row + floor(t * 17.0)));
          vec3 gc = mix(vec3(0.1, 1.0, 1.0), vec3(1.0, 0.2, 0.9), step(0.5, h1(row * 3.1)));
          c = mix(c, gc * (0.6 + 0.6 * tear), g * 0.8);
          a *= 1.0 - g * (0.55 + 0.45 * (1.0 - tear));
          // fina skanlinjer hela tiden – ett litet tecken för den som tittar noga
          a *= 0.9 + 0.1 * step(0.5, fract(y * 40.0 + t * 2.0));
          // tona in i ändarna så att den smälter in i det riktiga räcket
          a *= smoothstep(0.0, 1.5, x) * smoothstep(0.0, 1.5, len - x);
          gl_FragColor = vec4(c, a);
        }`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const m = new THREE.Mesh(geo, mat);
    m.frustumCulled = false;
    g.add(m);
  }
  return g;
}

/** Stämning i gränden: lyktslingor tvärs över, mörka balkar och en egen neonskylt (裏道 = bakgata). */
export function secretAlleyDeco(track: Track): THREE.Group {
  const g = new THREE.Group();
  for (const fk of track.forks) {
    if (!fk.secret) continue;
    const t = fk.track;
    const L = t.length;
    const f = { pos: new THREE.Vector3(), tan: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3() };
    const s0 = SECRET_IN1 + 10, s1 = L - 70;
    // lyktor: slingor var 16:e meter, 6 lyktor per slinga som hänger i en lätt båge
    const lanterns: THREE.Matrix4[] = [];
    const cols: THREE.Color[] = [];
    const palette = [0xff3a3a, 0xffa030, 0xff3a3a, 0xff2bd6];
    const cable: number[] = [];
    for (let s = s0, k = 0; s < s1; s += 16, k++) {
      t.frameAt(s, f);
      const hw = t.halfAt(s) + 0.6;
      const H = 6.2;
      let prev: THREE.Vector3 | null = null;
      for (let j = 0; j <= 8; j++) {
        const u = j / 8;
        const x = -hw + 2 * hw * u;
        const sag = 1.6 * Math.sin(Math.PI * u);
        const p = f.pos.clone().addScaledVector(f.right, x).addScaledVector(f.up, H - sag);
        if (prev) cable.push(prev.x, prev.y, prev.z, p.x, p.y, p.z);
        prev = p;
        if (j > 0 && j < 8 && j % 1 === 0 && (j + k) % 2 === 0) {
          const lp = p.clone().addScaledVector(f.up, -0.7);
          lanterns.push(new THREE.Matrix4().compose(lp, new THREE.Quaternion(), new THREE.Vector3(0.26, 0.36, 0.26)));
          cols.push(new THREE.Color(palette[(j + k) % palette.length]).multiplyScalar(1.4));
        }
      }
    }
    const lg = new THREE.SphereGeometry(1, 10, 8);
    const lm = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    const im = new THREE.InstancedMesh(lg, lm, lanterns.length);
    lanterns.forEach((m, i) => { im.setMatrixAt(i, m); im.setColorAt(i, cols[i]); });
    im.frustumCulled = false;
    g.add(im);
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.Float32BufferAttribute(cable, 3));
    const cl = new THREE.LineSegments(cg, new THREE.LineBasicMaterial({ color: 0x2a2030 }));
    cl.frustumCulled = false;
    g.add(cl);
    // mörka stålbalkar högt upp
    const beams: THREE.Matrix4[] = [];
    const bq = new THREE.Quaternion();
    const m4 = new THREE.Matrix4();
    for (let s = s0 + 8; s < s1; s += 40) {
      t.frameAt(s, f);
      const hw = t.halfAt(s) + 1.2;
      m4.makeBasis(f.right, f.up, f.tan.clone().negate());
      bq.setFromRotationMatrix(m4);
      beams.push(new THREE.Matrix4().compose(f.pos.clone().addScaledVector(f.up, 10.5), bq, new THREE.Vector3(hw * 2, 0.7, 0.9)));
      for (const sd of [-1, 1]) beams.push(new THREE.Matrix4().compose(f.pos.clone().addScaledVector(f.right, sd * hw).addScaledVector(f.up, 5.4), bq, new THREE.Vector3(0.7, 10.8, 0.9)));
    }
    const bm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x1a1620, roughness: 0.6, metalness: 0.5 }), beams.length);
    beams.forEach((m, i) => bm.setMatrixAt(i, m));
    bm.frustumCulled = false;
    g.add(bm);
    // neonskylt mitt i gränden
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 192;
    const x = c.getContext('2d')!;
    x.fillStyle = 'rgba(10,4,14,0.85)';
    x.fillRect(0, 0, 512, 192);
    x.strokeStyle = '#ff2bd6';
    x.lineWidth = 8;
    x.shadowColor = '#ff2bd6';
    x.shadowBlur = 24;
    x.strokeRect(10, 10, 492, 172);
    x.font = 'bold 120px sans-serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillStyle = '#ffe0f6';
    x.shadowColor = '#ff2bd6';
    x.shadowBlur = 30;
    x.fillText('裏道', 256, 100);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(9, 3.4), new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, toneMapped: false }));
    t.frameAt(s0 + 30, f);
    m4.makeBasis(f.right, f.up, f.tan.clone().negate());
    sign.quaternion.setFromRotationMatrix(m4);
    sign.position.copy(f.pos).addScaledVector(f.up, 12.6);
    g.add(sign);
  }
  return g;
}
