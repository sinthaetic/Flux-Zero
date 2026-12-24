import * as THREE from 'three';
import { Probe, type Skin } from './skins';

/**
 * Banskin för Ember Canyon, Sun Coast, Chrome Spire och Kaiten Tokyo.
 * Ember: värmesköld på nosen som glöder av farten och gnistor under skeppet i kurvorna.
 * Sol: solsegel av tunn film som vecklas ut åt sidorna och skiftar färg med vinkeln.
 * Chrome: dataekon, genomskinliga kopior av skeppet som släpar efter och glitchar.
 * Kaiten: en karusell av hologramskyltar som snurrar runt skeppet.
 */

type Reg = (m: THREE.MeshStandardMaterial) => void;
const rnd = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;


/** Strålar uppifrån mot modellen: ytpunkter och normaler i body-rummet, på ett rutnät. */
const hitCache = new Map<string, { p: THREE.Vector3; n: THREE.Vector3 }[]>();
export function topHits(model: THREE.Object3D, body: THREE.Object3D, pr: Probe, step: number, zMax: number, zMin = 0) {
  body.updateWorldMatrix(true, true);
  model.updateWorldMatrix(true, true);
  // samma skepp ger samma träffar: räkna en gång per modell (i modellens eget rum) och flytta sedan till body
  const toBody = body.matrixWorld.clone().invert().multiply(model.matrixWorld);
  const toModel = toBody.clone().invert();
  const geos: string[] = [];
  model.traverse((o) => { if ((o as THREE.Mesh).isMesh) geos.push((o as THREE.Mesh).geometry.uuid); });
  const key = geos.join(',') + '|' + (step / pr.len).toFixed(4) + '|' + zMax + '|' + zMin;
  const cached = hitCache.get(key);
  if (cached) return cached.map((h) => ({ p: h.p.clone().applyMatrix4(toBody), n: h.n.clone().transformDirection(toBody) }));
  const res = rawHits(model, body, pr, step, zMax, zMin);
  hitCache.set(key, res.map((h) => ({ p: h.p.clone().applyMatrix4(toModel), n: h.n.clone().transformDirection(toModel) })));
  return res;
}
function rawHits(model: THREE.Object3D, body: THREE.Object3D, pr: Probe, step: number, zMax: number, zMin: number) {
  const { min, max } = pr.box, L = pr.len;
  const targets: THREE.Mesh[] = [];
  model.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mt = m.material as THREE.MeshStandardMaterial;
    if (mt.transparent || (mt.emissive && mt.emissive.getHex() !== 0 && mt.emissiveIntensity > 0.5)) return;
    targets.push(m);
  });
  body.updateWorldMatrix(true, true);
  // höjdkarta i ett svep över trianglarna: för varje rutnätspunkt sparas den högsta ytan som vetter uppåt,
  // samma svar som en stråle rakt uppifrån men utan att testa alla trianglar per stråle
  const inv = body.matrixWorld.clone().invert();
  const x0 = min.x + step * 0.5, z0 = min.z + L * zMin + step * 0.5;
  const nx = Math.max(0, Math.ceil((max.x - x0) / step)), nz = Math.max(0, Math.ceil((min.z + L * zMax - z0) / step));
  const hy = new Float32Array(nx * nz).fill(-Infinity);
  const hn = new Float32Array(nx * nz * 3);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  const mw = new THREE.Matrix4();
  for (const m of targets) {
    const pos = m.geometry.attributes.position;
    const idx = m.geometry.index;
    mw.multiplyMatrices(inv, m.matrixWorld);
    const flipW = mw.determinant() < 0;
    const two = (m.material as THREE.Material).side === THREE.DoubleSide;
    const tri = idx ? idx.count / 3 : pos.count / 3;
    for (let t = 0; t < tri; t++) {
      const i0 = idx ? idx.getX(t * 3) : t * 3, i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
      a.fromBufferAttribute(pos, i0).applyMatrix4(mw);
      b.fromBufferAttribute(pos, i1).applyMatrix4(mw);
      c.fromBufferAttribute(pos, i2).applyMatrix4(mw);
      n.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a));
      if (flipW) n.negate();
      if (n.y <= 0) { if (!two || n.y === 0) continue; n.negate(); }
      n.normalize();
      const ix0 = Math.max(0, Math.ceil((Math.min(a.x, b.x, c.x) - x0) / step)), ix1 = Math.min(nx - 1, Math.floor((Math.max(a.x, b.x, c.x) - x0) / step));
      const iz0 = Math.max(0, Math.ceil((Math.min(a.z, b.z, c.z) - z0) / step)), iz1 = Math.min(nz - 1, Math.floor((Math.max(a.z, b.z, c.z) - z0) / step));
      if (ix0 > ix1 || iz0 > iz1) continue;
      const d = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z);
      if (Math.abs(d) < 1e-12) continue;
      for (let iz = iz0; iz <= iz1; iz++) {
        const pz = z0 + iz * step;
        for (let ix = ix0; ix <= ix1; ix++) {
          const px = x0 + ix * step;
          const w0 = ((b.z - c.z) * (px - c.x) + (c.x - b.x) * (pz - c.z)) / d;
          const w1 = ((c.z - a.z) * (px - c.x) + (a.x - c.x) * (pz - c.z)) / d;
          const w2 = 1 - w0 - w1;
          if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
          const y = w0 * a.y + w1 * b.y + w2 * c.y;
          const k = iz * nx + ix;
          if (y > hy[k]) { hy[k] = y; hn[k * 3] = n.x; hn[k * 3 + 1] = n.y; hn[k * 3 + 2] = n.z; }
        }
      }
    }
  }
  const out: { p: THREE.Vector3; n: THREE.Vector3 }[] = [];
  for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
    const k = iz * nx + ix;
    if (hy[k] === -Infinity) continue;
    out.push({ p: new THREE.Vector3(x0 + ix * step, hy[k], z0 + iz * step), n: new THREE.Vector3(hn[k * 3], hn[k * 3 + 1], hn[k * 3 + 2]) });
  }
  return out;
}

// ------------------------------------------------------------------ EMBER

export function buildEmberSkin(model: THREE.Object3D, body: THREE.Object3D, _e: THREE.Vector3[], glowTex: THREE.Texture, reg: Reg): Skin {
  const pr = new Probe(model, body);
  const L = pr.len, { min } = pr.box;
  const g = new THREE.Group();
  g.name = 'skin_ember';
  const r = rnd(11);
  // värmesköld: keramikplattor på skrovets ovansida, lagda med strålar mot modellen så att de ligger på ytan
  const tiles: { p: THREE.Vector3; n: THREE.Vector3; s: number; f: number }[] = [];
  const step = L * 0.05;
  for (const h of topHits(model, body, pr, step, 0.9)) if (h.n.y >= 0.55) tiles.push({ p: h.p, n: h.n, s: step, f: (h.p.z - min.z) / (L * 0.9) });
  const tGeo = new THREE.BoxGeometry(1, 1, 1);
  const tMat = new THREE.MeshStandardMaterial({ color: 0x1b1513, roughness: 0.8, metalness: 0.1, envMapIntensity: 0.4 });
  reg(tMat);
  const gMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const tileMesh = new THREE.InstancedMesh(tGeo, tMat, Math.max(1, tiles.length));
  const glowMesh = new THREE.InstancedMesh(tGeo, gMat, Math.max(1, tiles.length));
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0), q2 = new THREE.Quaternion();
  tiles.forEach((t, i) => {
    q.setFromUnitVectors(up, t.n).multiply(q2.setFromAxisAngle(up, (r() - 0.5) * 0.15));
    tileMesh.setMatrixAt(i, m4.compose(t.p.clone().addScaledVector(t.n, L * 0.008), q, sc.set(t.s * 0.82, L * 0.01, t.s * 0.82)));
    glowMesh.setMatrixAt(i, m4.compose(t.p.clone().addScaledVector(t.n, L * 0.003), q, sc.set(t.s * 0.98, L * 0.006, t.s * 0.98)));
    glowMesh.setColorAt(i, new THREE.Color(0x000000));
  });
  tileMesh.count = glowMesh.count = tiles.length;
  g.add(glowMesh, tileMesh);
  // glödande nosspets
  const tipSpr = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff5a1a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  const nose = pr.pts.reduce((a, b) => (b.z < a.z ? b : a));
  tipSpr.position.copy(nose);
  g.add(tipSpr);
  // gnistor som skrapar under skeppet
  const NS = 120;
  const sPos = new Float32Array(NS * 3), sVel = new Float32Array(NS * 3), sLife = new Float32Array(NS), sCol = new Float32Array(NS * 3);
  const sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  sGeo.setAttribute('color', new THREE.BufferAttribute(sCol, 3));
  const sMat = new THREE.PointsMaterial({ map: glowTex, size: L * 0.05, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const sparks = new THREE.Points(sGeo, sMat);
  sparks.frustumCulled = false;
  g.add(sparks);
  const skids = [-1, 1].map((sgn) => {
    let best = pr.pts[0];
    for (const p of pr.pts) if (p.z > pr.z(0.5) && p.z < pr.z(0.85) && (p.x - pr.cx) * sgn > (best.x - pr.cx) * sgn * 0.6 && p.y < best.y) best = p;
    return best.clone();
  });
  let si = 0, emit = 0;
  const col = new THREE.Color(), hot = new THREE.Color(0xffd27a), warm = new THREE.Color(0xff3a0a), dark = new THREE.Color(0x3a0600);
  return {
    group: g,
    update(dt, t, pw, steer, speedK) {
      if (dt <= 0) return;
      const boost = Math.min(1, Math.max(0, pw - 0.9) * 2);
      const heat = Math.min(1.3, 0.25 + speedK * 0.75 + boost * 0.5);
      tiles.forEach((tl, i) => {
        // framkanten blir hetast; flimrar lite som glöd
        const h = THREE.MathUtils.clamp(heat * (1.15 - tl.f * 0.9) + Math.sin(t * 7 + i * 1.7) * 0.05, 0, 1.3);
        if (h < 0.5) col.copy(dark).lerp(warm, h / 0.5);
        else col.copy(warm).lerp(hot, Math.min(1, (h - 0.5) / 0.6));
        col.multiplyScalar(0.6 + h);
        glowMesh.setColorAt(i, col);
      });
      if (glowMesh.instanceColor) glowMesh.instanceColor.needsUpdate = true;
      tipSpr.scale.setScalar(L * (0.08 + heat * 0.1));
      (tipSpr.material as THREE.SpriteMaterial).color.copy(warm).lerp(hot, Math.min(1, heat * 0.6));
      // gnistor: mer i kurvor och vid boost
      emit += dt * (Math.abs(steer) * 90 + boost * 70 + 14 + speedK * 16);
      while (emit >= 1) {
        emit--;
        const j = si++ % NS;
        if (j % 2 && tiles.length) {
          // glöd som lossnar från plattorna och driver bakåt
          const tl = tiles[Math.floor(Math.random() * tiles.length)];
          sPos.set([tl.p.x, tl.p.y + L * 0.01, tl.p.z], j * 3);
          sVel.set([(Math.random() - 0.5) * L * 0.2, L * (0.25 + Math.random() * 0.4), L * (0.4 + speedK * 1.2 + Math.random() * 0.6)], j * 3);
          sLife[j] = 0.4 + Math.random() * 0.5;
          continue;
        }
        const sk = skids[steer > 0.1 ? 0 : steer < -0.1 ? 1 : si % 2];
        sPos.set([sk.x + (Math.random() - 0.5) * L * 0.05, sk.y, sk.z + (Math.random() - 0.5) * L * 0.1], j * 3);
        sVel.set([(Math.random() - 0.5) * L * 0.6 + steer * L * 0.5, Math.random() * L * 0.5, L * (0.8 + Math.random() * 1.4)], j * 3);
        sLife[j] = 0.25 + Math.random() * 0.35;
      }
      for (let j = 0; j < NS; j++) {
        if (sLife[j] <= 0) { sPos[j * 3 + 1] = -1e4; continue; }
        sLife[j] -= dt;
        for (let k = 0; k < 3; k++) sPos[j * 3 + k] += sVel[j * 3 + k] * dt;
        sVel[j * 3 + 1] -= (j % 2 ? -L * 0.2 : L * 2.2) * dt;
        const a = Math.max(0, sLife[j] * 2.5);
        sCol.set([a, a * 0.55, a * 0.15], j * 3);
      }
      sGeo.attributes.position.needsUpdate = true;
      sGeo.attributes.color.needsUpdate = true;
    },
    dispose() { tGeo.dispose(); tMat.dispose(); gMat.dispose(); (tipSpr.material as THREE.Material).dispose(); sGeo.dispose(); sMat.dispose(); },
  };
}

// ------------------------------------------------------------------ SOL (Sun Coast)

function filmMat(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 }, glint: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        vUv = uv;
        vec4 wp = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-wp.xyz);
        gl_Position = projectionMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform float t; uniform float glint;
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      vec3 hue(float h) { return clamp(abs(fract(h + vec3(0.0, 2.0/3.0, 1.0/3.0)) * 6.0 - 3.0) - 1.0, 0.0, 1.0); }
      void main() {
        float ndv = abs(dot(normalize(vN), normalize(vV)));
        // tunn film: färgen vandrar med betraktningsvinkeln, som en såpbubbla eller ett solpanelsglas
        vec3 film = hue(0.08 + (1.0 - ndv) * 0.9 + vUv.y * 0.25 + t * 0.03);
        float ribs = smoothstep(0.92, 1.0, abs(fract(vUv.y * 6.0) * 2.0 - 1.0)) + smoothstep(0.9, 1.0, abs(vUv.x * 2.0 - 1.0));
        float cells = step(0.94, fract(vUv.x * 9.0)) * 0.6;
        vec3 c = mix(film * 0.9, vec3(1.0, 0.86, 0.55), ribs * 0.7) + cells * 0.15;
        float edge = pow(1.0 - ndv, 2.0);
        float a = 0.35 + edge * 0.45 + ribs * 0.4;
        c += vec3(1.0, 0.9, 0.7) * glint * smoothstep(0.6, 1.0, sin(vUv.y * 9.0 - t * 6.0) * 0.5 + 0.5) * 0.6;
        gl_FragColor = vec4(c, a);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

export function buildSolSkin(model: THREE.Object3D, body: THREE.Object3D, _e: THREE.Vector3[], glowTex: THREE.Texture): Skin {
  const pr = new Probe(model, body);
  const L = pr.len, cx = pr.cx;
  const g = new THREE.Group();
  g.name = 'skin_sun';
  const mat = filmMat();
  const spar = new THREE.MeshBasicMaterial({ color: 0xffd27a });
  // ett segel: smal kilform från navet och ut, uv.x tvärs, uv.y längs
  const pl = L * 0.34, pw0 = L * 0.012, pw1 = L * 0.085;
  const geo = new THREE.BufferGeometry();
  const segs = 8;
  const pos: number[] = [], uv: number[] = [], nrm: number[] = [], idx: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const v = i / segs;
    const w = pw0 + (pw1 - pw0) * Math.sin(v * Math.PI * 0.62) - (v > 0.85 ? (v - 0.85) * pw1 * 4 : 0);
    const curl = Math.sin(v * Math.PI) * L * 0.012;
    pos.push(-w / 2, curl, v * pl, w / 2, curl, v * pl);
    uv.push(0, v, 1, v);
    nrm.push(0, 1, 0, 0, 1, 0);
    if (i < segs) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setIndex(idx);
  geo.rotateY(Math.PI / 2); // längs +x (utåt)
  const NP = 4;
  type Fan = { hub: THREE.Group; petals: THREE.Group[]; sgn: number };
  const fans: Fan[] = [];
  // fäste: yttersta ytpunkten åt höger i bakre halvan, sedd uppifrån
  let sp = new THREE.Vector3(cx + L * 0.1, pr.box.max.y * 0.5, pr.z(model.userData.moving ? 0.22 : 0.62));
  let bestX = -Infinity;
  for (const h of topHits(model, body, pr, L * 0.025, ...((model.userData.moving ? [0.27, 0.16] : [0.75, 0.45]) as [number, number]))) if (h.n.y > 0.3 && h.p.x > bestX) { bestX = h.p.x; sp = h.p; }
  for (const sgn of [-1, 1]) {
    const side = new THREE.Group();
    side.scale.x = sgn;
    side.position.x = sgn < 0 ? 2 * cx : 0;
    g.add(side);
    const hub = new THREE.Group();
    hub.position.set(sp.x - L * 0.01, sp.y + L * 0.02, sp.z);
    side.add(hub);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(L * 0.016, L * 0.02, L * 0.02, 10), spar);
    cap.rotation.z = Math.PI / 2;
    hub.add(cap);
    const petals: THREE.Group[] = [];
    for (let i = 0; i < NP; i++) {
      const p = new THREE.Group();
      p.add(new THREE.Mesh(geo, mat));
      p.renderOrder = 2;
      hub.add(p);
      petals.push(p);
    }
    fans.push({ hub, petals, sgn });
  }
  const glint = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffe2a0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  g.add(glint);
  let open = 0.3;
  return {
    group: g,
    update(dt, t, pw, steer, speedK) {
      if (dt <= 0) return;
      const boost = Math.min(1, Math.max(0, pw - 0.9) * 2);
      // seglen vecklas ut med farten, och slår ut helt vid boost
      const tgt = Math.min(1, 0.25 + speedK * 0.55 + boost * 0.5);
      open += (tgt - open) * Math.min(1, dt * 3);
      for (const f of fans) {
        f.petals.forEach((p, i) => {
          // infällt: alla blad bakåt i ett knippe; utfällt: solfjäder från bakåt till snett framåt-utåt
          const a = -Math.PI / 2 + 0.1 * i + open * (i / (NP - 1)) * 1.35 + open * 0.2;
          p.rotation.set(0, a, 0.05 + i * 0.03 * open + steer * f.sgn * 0.05 + Math.sin(t * 2 + i) * 0.015, 'YXZ');
        });
      }
      mat.uniforms.t.value = t;
      mat.uniforms.glint.value = boost;
      glint.position.set(fans[1].hub.position.x + L * 0.15 * open, fans[1].hub.position.y + L * 0.03, fans[1].hub.position.z - L * 0.05);
      glint.scale.setScalar(L * (0.05 + boost * 0.12 + Math.max(0, Math.sin(t * 1.3)) * 0.04));
    },
    dispose() { geo.dispose(); mat.dispose(); spar.dispose(); (glint.material as THREE.Material).dispose(); },
  };
}

// ------------------------------------------------------------------ CHROME (dataeko)

/** kantlinjer per skeppsgeometri: räknas en gång och delas mellan alla ekon och byggen (frigörs aldrig, åtta skepp) */
const edgeCache = new Map<string, THREE.EdgesGeometry>();

function echoMat(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 }, a: { value: 0.5 }, glitch: { value: 0 }, col: { value: new THREE.Color(0x19e6ff) }, seed: { value: 0 } },
    vertexShader: /* glsl */ `
      uniform float t; uniform float glitch; uniform float seed;
      varying vec3 vN; varying vec3 vV; varying float vY;
      float h(float n) { return fract(sin(n) * 43758.5453); }
      void main() {
        vec3 p = position;
        // glitch: tvärsnitt av skeppet förskjuts i sidled ett ögonblick
        float band = floor((p.y + p.z * 0.6) * 7.0 + floor(t * 9.0 + seed) * 3.0);
        float on = step(1.0 - glitch * 0.35, h(band + seed));
        p.x += (h(band * 1.7 + floor(t * 13.0)) - 0.5) * on * 0.9;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        vY = (modelMatrix * vec4(p, 1.0)).y;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float t; uniform float a; uniform vec3 col;
      varying vec3 vN; varying vec3 vV; varying float vY;
      void main() {
        float fr = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
        float scan = 0.55 + 0.45 * step(0.5, fract(vY * 22.0 - t * 4.0));
        float line = smoothstep(0.85, 1.0, fract(vY * 6.0 - t * 1.5));
        gl_FragColor = vec4(col * (0.2 + fr * 1.2 + line * 0.8) * scan, a * (0.04 + fr * 0.4 + line * 0.3));
      }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
}

export function buildChromeSkin(model: THREE.Object3D, body: THREE.Object3D, _e: THREE.Vector3[]): Skin {
  const pr = new Probe(model, body);
  const L = pr.len;
  const g = new THREE.Group();
  g.name = 'skin_cyber';
  // närmast vitsilver (krom), sedan cyan och magenta: det första ekot får inte smälta ihop med motorernas cyanfärgade sken
  const cols = [0xdff0ff, 0x19e6ff, 0xff2bd6];
  const lineMats: THREE.LineBasicMaterial[] = [];
  const echoes = cols.map((c, i) => {
    const e = model.clone(true);
    const m = echoMat();
    m.uniforms.col.value.setHex(c);
    m.uniforms.seed.value = i * 17.3;
    const lm = new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    lineMats.push(lm);
    const meshes: THREE.Mesh[] = [];
    e.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    for (const mesh of meshes) {
      mesh.material = m;
      mesh.castShadow = mesh.receiveShadow = false;
      mesh.renderOrder = 1;
      let eg = edgeCache.get(mesh.geometry.uuid);
      if (!eg) { eg = new THREE.EdgesGeometry(mesh.geometry, 28); edgeCache.set(mesh.geometry.uuid, eg); }
      const ls = new THREE.LineSegments(eg, lm);
      ls.renderOrder = 1;
      mesh.add(ls);
    }
    g.add(e);
    return { e, m, lm, base: model.position.clone(), jit: 0 };
  });
  // historik över sidled och höjd: kopiorna följer skeppets väg med fördröjning
  const H = 40;
  const hx = new Float32Array(H), hy = new Float32Array(H);
  let acc = 0, gl = 0;
  return {
    group: g,
    update(dt, t, pw, steer, speedK) {
      if (dt <= 0) return;
      const boost = Math.min(1, Math.max(0, pw - 0.9) * 2);
      acc += dt;
      if (acc > 1 / 60) {
        acc = 0;
        for (let k = H - 1; k > 0; k--) { hx[k] = hx[k - 1] - steer * L * 0.02; hy[k] = hy[k - 1]; }
        hx[0] = 0;
        hy[0] = Math.sin(t * 2.2) * L * 0.01;
      }
      // glitchen slår till i stötar, och alltid vid boost
      gl = Math.max(gl - dt * 2.5, boost, Math.random() < dt * 0.8 ? 1 : 0);
      echoes.forEach((ec, i) => {
        const k = Math.min(H - 1, (i + 1) * 8);
        const back = L * (0.32 + speedK * 0.3 + boost * 0.25) * (i + 1);
        // ekona trappar sig snett uppåt bakåt, ovanför motorlågorna
        ec.e.position.set(ec.base.x + hx[k], ec.base.y + hy[k] + L * 0.045 * (i + 1) * (0.6 + speedK * 0.4), ec.base.z + back);
        ec.e.visible = i < 2 || boost > 0.1;
        ec.m.uniforms.t.value = t;
        ec.m.uniforms.a.value = (0.9 - i * 0.25) * (0.8 + boost * 0.4);
        ec.m.uniforms.glitch.value = gl;
        // glitch: hela ekot hoppar i sidled ett ögonblick
        if (Math.random() < dt * (2 + gl * 10)) ec.jit = (Math.random() - 0.5) * L * 0.08;
        ec.jit *= Math.max(0, 1 - dt * 12);
        ec.e.position.x += ec.jit;
        ec.lm.opacity = (0.85 - i * 0.25) * (0.75 + boost * 0.4) * (Math.random() < gl * 0.15 ? 0.2 : 1);
      });
    },
    dispose() { for (const ec of echoes) ec.m.dispose(); for (const l of lineMats) l.dispose(); },
  };
}

// ------------------------------------------------------------------ KAITEN

function glyphTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const x = c.getContext('2d')!;
  const r = rnd(5);
  const pal = ['#ff2bd6', '#19e6ff', '#ffd400', '#ff5a3a', '#7dffb0', '#ffffff'];
  for (let cell = 0; cell < 8; cell++) {
    const ox = cell * 64;
    x.fillStyle = 'rgba(10,6,24,0.55)';
    x.fillRect(ox + 3, 3, 58, 122);
    const col = pal[Math.floor(r() * pal.length)];
    x.strokeStyle = col;
    x.lineWidth = 2;
    x.strokeRect(ox + 5, 5, 54, 118);
    x.fillStyle = col;
    // påhittade tecken av streck och block: läses som skyltar utan att vara riktig text
    for (let row = 0; row < 5; row++) {
      const y = 14 + row * 21;
      let px = ox + 12;
      while (px < ox + 50) {
        const w = 3 + Math.floor(r() * 9);
        if (r() < 0.75) x.fillRect(px, y + Math.floor(r() * 4), w, 3 + Math.floor(r() * 12));
        px += w + 2;
      }
    }
    x.fillRect(ox + 10, 112, 10 + r() * 34, 4);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildKaitenSkin(model: THREE.Object3D, body: THREE.Object3D): Skin {
  const pr = new Probe(model, body);
  const L = pr.len, { min, max } = pr.box;
  const g = new THREE.Group();
  g.name = 'skin_kaiten';
  const tex = glyphTexture();
  const NP = 10;
  const rx = (max.x - min.x) * 0.5 * 1.25 + L * 0.06;
  const rz = L * 0.5 * 0.95;
  const cy = (min.y + max.y) / 2 + L * 0.04;
  const center = new THREE.Vector3(pr.cx, cy, (min.z + max.z) / 2);
  const ring = new THREE.Group();
  ring.position.copy(center);
  g.add(ring);
  // alla skyltar i en enda mesh: positionerna räknas om varje bildruta på CPU (40 hörn), ett ritanrop
  const pwid = L * 0.1, phei = L * 0.2;
  const pPos = new Float32Array(NP * 4 * 3), pUv = new Float32Array(NP * 4 * 2), pCol = new Float32Array(NP * 4 * 3);
  const pIdx: number[] = [];
  for (let i = 0; i < NP; i++) {
    const u0 = (i % 8) / 8;
    pUv.set([u0, 1, u0 + 1 / 8, 1, u0, 0, u0 + 1 / 8, 0], i * 8);
    const o = i * 4;
    pIdx.push(o, o + 2, o + 1, o + 2, o + 3, o + 1);
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute('uv', new THREE.BufferAttribute(pUv, 2));
  pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
  pGeo.setIndex(pIdx);
  const pMat = new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const panelMesh = new THREE.Mesh(pGeo, pMat);
  panelMesh.frustumCulled = false;
  panelMesh.renderOrder = 2;
  ring.add(panelMesh);
  // skenet från banan som skyltarna åker på
  const trackGeo = new THREE.TorusGeometry(1, L * 0.0035, 6, 96);
  trackGeo.rotateX(Math.PI / 2);
  const trackMat = new THREE.MeshBasicMaterial({ color: 0xff2bd6, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false });
  const track = new THREE.Mesh(trackGeo, trackMat);
  track.scale.set(rx, 1, rz);
  track.position.y = -L * 0.085;
  ring.add(track);
  let rot = 0;
  return {
    group: g,
    update(dt, t, pw, steer, speedK) {
      if (dt <= 0) return;
      const boost = Math.min(1, Math.max(0, pw - 0.9) * 2);
      // karusellen snurrar med farten; vid boost vidgas den och lutar
      rot += dt * (0.5 + speedK * 1.6 + boost * 2.5);
      const k = 1 + boost * 0.18;
      ring.rotation.set(boost * 0.12, 0, -steer * 0.15);
      track.scale.set(rx * k, 1, rz * k);
      for (let i = 0; i < NP; i++) {
        const a = rot + (i / NP) * Math.PI * 2;
        const cx2 = Math.cos(a) * rx * k, cz2 = Math.sin(a) * rz * k, y0 = Math.sin(t * 2 + i) * L * 0.006;
        // skylten står vinkelrätt mot radien och vänder sig utåt
        const tx = -Math.sin(a) * pwid * 0.5, tz = Math.cos(a) * pwid * 0.5;
        pPos.set([cx2 - tx, y0 + phei / 2, cz2 - tz, cx2 + tx, y0 + phei / 2, cz2 + tz, cx2 - tx, y0 - phei / 2, cz2 - tz, cx2 + tx, y0 - phei / 2, cz2 + tz], i * 12);
        const br = 0.65 + 0.3 * (Math.sin(t * 9 + i * 2.3) > 0.85 ? 0.2 : 1) + boost * 0.2;
        for (let v = 0; v < 4; v++) pCol.set([br, br, br], (i * 4 + v) * 3);
      }
      pGeo.attributes.position.needsUpdate = true;
      pGeo.attributes.color.needsUpdate = true;
      trackMat.opacity = 0.5 + boost * 0.4;
    },
    dispose() { tex.dispose(); pGeo.dispose(); pMat.dispose(); trackGeo.dispose(); trackMat.dispose(); },
  };
}
