import * as THREE from 'three';
import { Probe, buildAbyssSkin, type Skin } from './skins';
import { buildEmberSkin, buildSolSkin, buildChromeSkin, buildKaitenSkin, topHits } from './skins3';

/**
 * Banskin som gör något i farten: Cryo växer is som splittras vid boost, Neon drar ljusspår som en
 * lång exponering av staden, Mecha fäller ut bladvingar på kolvar. Allt byggs från skeppets egen form.
 */

type Reg = (m: THREE.MeshStandardMaterial) => void;

/** Framkantens kontur: den främsta punkten i varje skiva tvärs över skeppet. */
function leadingEdge(pr: Probe, bins: number): THREE.Vector3[] {
  const { min, max } = pr.box;
  const w = (max.x - min.x) / bins;
  const best: (THREE.Vector3 | null)[] = Array(bins).fill(null);
  const yMin = min.y + (max.y - min.y) * 0.15;
  for (const p of pr.pts) {
    if (p.y < yMin) continue;
    const i = Math.min(bins - 1, Math.floor((p.x - min.x) / w));
    if (!best[i] || p.z < best[i]!.z) best[i] = p;
  }
  return best.filter((p): p is THREE.Vector3 => !!p);
}

/** Yttersta punkterna åt sidorna (vingspetsar). */
function tips(pr: Probe): THREE.Vector3[] {
  let l = pr.pts[0], r = pr.pts[0];
  for (const p of pr.pts) {
    if (p.x < l.x) l = p;
    if (p.x > r.x) r = p;
  }
  return [l, r];
}

const rnd = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

// ------------------------------------------------------------------ CRYO

export function buildCryoSkin(model: THREE.Object3D, body: THREE.Object3D, _engines: THREE.Vector3[], glowTex: THREE.Texture, reg: Reg): Skin {
  const pr = new Probe(model, body, !model.userData.moving); // isen följer alla framkanter, även en utriggares, men inte delar som rör sig
  const L = pr.len, cx = pr.cx;
  const g = new THREE.Group();
  g.name = 'skin_cryo';
  const r = rnd(7);
  const edge = leadingEdge(pr, 22);
  // kristallerna: en femsidig spets, utsträckt framåt och utåt från framkanten
  const geo = new THREE.ConeGeometry(0.5, 1, 5, 1);
  geo.translate(0, 0.5, 0);
  const mat = new THREE.MeshStandardMaterial({ color: 0x8fd8ff, metalness: 0.05, roughness: 0.04, transparent: true, opacity: 0.82, emissive: 0x1f7fe0, emissiveIntensity: 0.9, flatShading: true, envMapIntensity: 1.6 });
  reg(mat);
  const coreMat = new THREE.MeshBasicMaterial({ color: 0x6fd0ff, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false });
  type C = { p: THREE.Vector3; q: THREE.Quaternion; w: number; len: number; delay: number };
  const cs: C[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  for (const e of edge) {
    const side = Math.sign(e.x - cx) || 0;
    const n = 1 + Math.floor(r() * 3);
    for (let k = 0; k < n; k++) {
      const dir = new THREE.Vector3(side * (0.35 + r() * 0.6), 0.15 + r() * 0.5, -1 + r() * 0.3).normalize();
      cs.push({
        p: e.clone().add(new THREE.Vector3((r() - 0.5) * L * 0.02, (r() - 0.3) * L * 0.015, L * 0.01)),
        q: new THREE.Quaternion().setFromUnitVectors(up, dir),
        w: L * (0.018 + r() * 0.018),
        len: L * (0.07 + r() * 0.12) * (Math.abs(e.x - cx) < L * 0.05 ? 1.6 : 1),
        delay: r(),
      });
    }
  }
  const ice = new THREE.InstancedMesh(geo, mat, cs.length);
  const core = new THREE.InstancedMesh(geo, coreMat, cs.length);
  g.add(ice, core);
  // splitter vid boost: ljuspunkter som yr bakåt
  const NS = 90;
  const sPos = new Float32Array(NS * 3);
  const sVel = new Float32Array(NS * 3);
  const sLife = new Float32Array(NS);
  const sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  const sMat = new THREE.PointsMaterial({ map: glowTex, color: 0xbfefff, size: L * 0.035, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const shards = new THREE.Points(sGeo, sMat);
  shards.frustumCulled = false;
  g.add(shards);
  let grow = 0.35, prevPw = 0, cool = 0;
  const m4 = new THREE.Matrix4(), s3 = new THREE.Vector3();
  const place = (): void => {
    cs.forEach((c, i) => {
      const k = THREE.MathUtils.clamp((grow - c.delay * 0.6) / 0.4, 0, 1);
      const e = k * k * (3 - 2 * k);
      s3.set(c.w * (0.4 + 0.6 * e), c.len * e + 1e-4, c.w * (0.4 + 0.6 * e));
      ice.setMatrixAt(i, m4.compose(c.p, c.q, s3));
      s3.multiplyScalar(0.55);
      core.setMatrixAt(i, m4.compose(c.p, c.q, s3));
    });
    ice.instanceMatrix.needsUpdate = true;
    core.instanceMatrix.needsUpdate = true;
  };
  place();
  return {
    group: g,
    update(dt, t, pw) {
      if (dt <= 0) return;
      cool = Math.max(0, cool - dt);
      // boost: kristallerna splittras och börjar om
      if (pw > 1.15 && prevPw <= 1.15 && cool <= 0 && grow > 0.3) {
        let j = 0;
        cs.forEach((c) => {
          for (let k = 0; k < 2 && j < NS; k++, j++) {
            sPos.set([c.p.x, c.p.y, c.p.z], j * 3);
            sVel.set([(Math.random() - 0.5) * L * 0.9, (Math.random() * 0.8) * L * 0.6, L * (1.2 + Math.random() * 1.6)], j * 3);
            sLife[j] = 0.6 + Math.random() * 0.5;
          }
        });
        grow = 0;
        cool = 1.5;
      }
      prevPw = pw;
      grow = Math.min(1.2, grow + dt * 0.11);
      place();
      for (let j = 0; j < NS; j++) {
        if (sLife[j] <= 0) { sPos[j * 3 + 1] = -1e4; continue; }
        sLife[j] -= dt;
        sPos[j * 3] += sVel[j * 3] * dt;
        sPos[j * 3 + 1] += sVel[j * 3 + 1] * dt;
        sPos[j * 3 + 2] += sVel[j * 3 + 2] * dt;
        sVel[j * 3 + 1] -= L * 1.5 * dt;
      }
      sGeo.attributes.position.needsUpdate = true;
      coreMat.opacity = 0.4 + 0.2 * Math.sin(t * 2.3);
    },
    dispose() { geo.dispose(); mat.dispose(); coreMat.dispose(); sGeo.dispose(); sMat.dispose(); },
  };
}

// ------------------------------------------------------------------ NEON

function trailMat(a: number, b: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 }, glow: { value: 1 }, cA: { value: new THREE.Color(a) }, cB: { value: new THREE.Color(b) } },
    vertexShader: /* glsl */ `
      attribute float u; varying float vU; varying float vS;
      attribute float s;
      void main() { vU = u; vS = s; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float t; uniform float glow; uniform vec3 cA; uniform vec3 cB;
      varying float vU; varying float vS;
      void main() {
        float core = pow(1.0 - abs(vS), 3.0);
        // ljuset flimrar som gatubelysning som passeras i lång exponering
        float flick = 0.75 + 0.25 * sin(vU * 60.0 - t * 30.0);
        float fade = pow(1.0 - vU, 1.6);
        vec3 c = mix(mix(vec3(1.0), cA, smoothstep(0.0, 0.12, vU)), cB, smoothstep(0.25, 1.0, vU));
        c = mix(c, vec3(1.0), core * core * 0.6);
        gl_FragColor = vec4(c * glow * flick * (0.7 + core * 1.6), min(1.0, core * 1.3) * fade);
      }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

export function buildNeonSkin(model: THREE.Object3D, body: THREE.Object3D, _engines: THREE.Vector3[], glowTex: THREE.Texture): Skin {
  const pr = new Probe(model, body);
  const L = pr.len;
  const g = new THREE.Group();
  g.name = 'skin_neon';
  const N = 56;
  const tipsP = tips(pr);
  const cols: [number, number][] = [[0xff2bd6, 0x7a2bff], [0x19e6ff, 0x2b6bff]];
  const trails = tipsP.map((tp, i) => {
    // två korsade band (X i tvärsnitt) så att spåret syns från alla håll
    const pos = new Float32Array(N * 4 * 3);
    const u = new Float32Array(N * 4);
    const s = new Float32Array(N * 4);
    const idx: number[] = [];
    for (let k = 0; k < N; k++) {
      for (let b = 0; b < 4; b++) { u[k * 4 + b] = k / (N - 1); s[k * 4 + b] = b % 2 ? 1 : -1; }
      if (k < N - 1) for (const o of [0, 2]) { const a = k * 4 + o, c = a + 4; idx.push(a, a + 1, c, a + 1, c + 1, c); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('u', new THREE.BufferAttribute(u, 1));
    geo.setAttribute('s', new THREE.BufferAttribute(s, 1));
    geo.setIndex(idx);
    const mat = trailMat(cols[i][0], cols[i][1]);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    g.add(mesh);
    // sändaren på vingspetsen
    const cap = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: cols[i][0], blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    cap.position.copy(tp);
    cap.scale.setScalar(L * 0.09);
    g.add(cap);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(L * 0.016, L * 0.004, 6, 18), new THREE.MeshBasicMaterial({ color: cols[i][0] }));
    ring.position.copy(tp);
    g.add(ring);
    return { tp, pos, geo, mat, cap, ring, hx: new Float32Array(N), hy: new Float32Array(N) };
  });
  // neonrör som följer aktern tvärs över, som kanten på en neonskylt: syns tydligt bakifrån
  const zr = pr.z(0.86), step = L * 0.025;
  const row = topHits(model, body, pr, step, 0.92, 0.8).filter((h) => Math.abs(h.p.z - zr) < step * 0.6).sort((a, b) => a.p.x - b.p.x);
  let tube: THREE.Mesh | null = null, halo: THREE.Mesh | null = null;
  const tubeMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const haloMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  if (row.length >= 3) {
    // gles ut punkterna så att röret blir mjukt, men behåll ändarna
    const keep = row.filter((_, i) => i % 2 === 0 || i === row.length - 1).map((h) => h.p.clone().add(new THREE.Vector3(0, L * 0.022, 0)));
    const curve = new THREE.CatmullRomCurve3(keep, false, 'centripetal');
    const mk = (r: number, m: THREE.Material) => {
      const tg = new THREE.TubeGeometry(curve, 72, r, 6, false);
      const n = tg.attributes.position.count, col = new Float32Array(n * 3);
      const a = new THREE.Color(0xff2bd6), b = new THREE.Color(0x19e6ff), c = new THREE.Color();
      for (let i = 0; i < n; i++) { c.copy(a).lerp(b, Math.floor(i / 7) / 72); col.set([c.r, c.g, c.b], i * 3); }
      tg.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const me = new THREE.Mesh(tg, m);
      me.renderOrder = 3;
      g.add(me);
      return me;
    };
    tube = mk(L * 0.0065, tubeMat);
    halo = mk(L * 0.02, haloMat);
  }
  let acc = 0, lastBoost = 0, flick = 0;
  return {
    group: g,
    update(dt, t, pw, steer, speedK) {
      if (dt <= 0) return;
      const boost = Math.min(1, Math.max(0, pw - 0.9) * 2);
      const len = L * (0.45 + speedK * 1.1 + boost * 0.5);
      const seg = len / (N - 1);
      // smala och skarpa: breda band blev suddiga solfjädrar mot kameran
      const w = L * (0.011 + boost * 0.008);
      // neonröret: surrar svagt, och flimrar till som en skylt som tänds när boosten slår på
      if (boost > 0.5 && lastBoost <= 0.5) flick = 0.45;
      lastBoost = boost;
      flick = Math.max(0, flick - dt);
      let lum = 1.6 + boost * 1.6 + Math.sin(t * 120) * 0.05;
      if (flick > 0) lum *= Math.sin(flick * 70) > 0.2 ? 1 : 0.15;
      tubeMat.color.setScalar(lum);
      haloMat.opacity = 0.18 + boost * 0.2;
      acc += dt;
      for (const tr of trails) {
        // historiken förskjuts åt sidan när skeppet svänger: spåret böjer sig som en lång exponering
        if (acc > 1 / 60) {
          for (let k = N - 1; k > 0; k--) { tr.hx[k] = tr.hx[k - 1] - steer * L * 0.03; tr.hy[k] = tr.hy[k - 1]; }
          tr.hx[0] = 0;
          tr.hy[0] = Math.sin(t * 3.1 + tr.tp.x) * L * 0.004;
        }
        for (let k = 0; k < N; k++) {
          const x = tr.tp.x + tr.hx[k], y = tr.tp.y + tr.hy[k], z = tr.tp.z + k * seg + L * 0.01;
          const ww = w * (1 - k / N * 0.7);
          const o = k * 12;
          // ett liggande band (syns från jaktkameran ovanför) och ett smalare stående (syns från sidan)
          tr.pos[o] = x - ww; tr.pos[o + 1] = y; tr.pos[o + 2] = z;
          tr.pos[o + 3] = x + ww; tr.pos[o + 4] = y; tr.pos[o + 5] = z;
          tr.pos[o + 6] = x; tr.pos[o + 7] = y + ww * 0.5; tr.pos[o + 8] = z;
          tr.pos[o + 9] = x; tr.pos[o + 10] = y - ww * 0.5; tr.pos[o + 11] = z;
        }
        tr.geo.attributes.position.needsUpdate = true;
        tr.mat.uniforms.t.value = t;
        tr.mat.uniforms.glow.value = 1 + boost * 1.2;
        tr.cap.scale.setScalar(L * (0.08 + boost * 0.05 + Math.sin(t * 9 + tr.tp.x) * 0.006));
        tr.ring.rotation.x = t * 3;
        tr.ring.rotation.y = t * 2;
      }
      if (acc > 1 / 60) acc = 0;
    },
    dispose() {
      tube?.geometry.dispose(); halo?.geometry.dispose(); tubeMat.dispose(); haloMat.dispose();
      for (const tr of trails) { tr.geo.dispose(); tr.mat.dispose(); (tr.cap.material as THREE.Material).dispose(); tr.ring.geometry.dispose(); (tr.ring.material as THREE.Material).dispose(); }
    },
  };
}

// ------------------------------------------------------------------ MECHA

export function buildMechaSkin(model: THREE.Object3D, body: THREE.Object3D, engines: THREE.Vector3[], glowTex: THREE.Texture, reg: Reg): Skin {
  const pr = new Probe(model, body);
  const L = pr.len, cx = pr.cx;
  const g = new THREE.Group();
  g.name = 'skin_mecha';
  const gun = new THREE.MeshStandardMaterial({ color: 0x2b2e34, metalness: 0.85, roughness: 0.38, envMapIntensity: 1.2 });
  reg(gun);
  const amber = new THREE.MeshBasicMaterial({ color: 0xffa020 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xc8ccd4, metalness: 1, roughness: 0.18 });
  reg(chrome);
  const made: { dispose(): void }[] = [gun, amber, chrome];

  // bladvinge: platt sexkantig skiva med spets, glödande ytterkant
  const bl = L * 0.5, bw = L * 0.11, th = L * 0.012;
  const shape = new THREE.Shape();
  shape.moveTo(0, -bw * 0.5);
  shape.lineTo(bl * 0.78, -bw * 0.38);
  shape.lineTo(bl, 0);
  shape.lineTo(bl * 0.7, bw * 0.5);
  shape.lineTo(0, bw * 0.42);
  const bladeGeo = new THREE.ExtrudeGeometry(shape, { depth: th, bevelEnabled: true, bevelThickness: th * 0.3, bevelSize: th * 0.4, bevelSegments: 1 });
  bladeGeo.translate(0, 0, -th / 2);
  bladeGeo.rotateX(Math.PI / 2); // liggande: längd längs +x, bredd längs z
  const edgeGeo = new THREE.BoxGeometry(bl * 0.76, th * 1.8, bw * 0.08);
  edgeGeo.translate(bl * 0.42, 0, bw * 0.4);
  const tipGeo = new THREE.BoxGeometry(bl * 0.12, th * 2, bw * 0.5);
  tipGeo.translate(bl * 0.86, 0, 0);
  const pistonGeo = new THREE.CylinderGeometry(L * 0.007, L * 0.007, 1, 8);
  pistonGeo.translate(0, 0.5, 0);
  pistonGeo.rotateX(Math.PI / 2);
  const sleeveGeo = new THREE.CylinderGeometry(L * 0.012, L * 0.012, 1, 8);
  sleeveGeo.translate(0, 0.5, 0);
  sleeveGeo.rotateX(Math.PI / 2);
  made.push(bladeGeo, edgeGeo, tipGeo, pistonGeo, sleeveGeo);

  type W = { side: THREE.Group; hinge: THREE.Group; anchor: THREE.Vector3; mount: THREE.Vector3; piston: THREE.Mesh; sleeve: THREE.Mesh; sgn: number };
  const wings: W[] = [];
  // högra sidans fästpunkt; vänster sida är en spegling kring skeppets mittlinje
  const sp = pr.side(pr.z(0.42), 1, L * 0.04) ?? new THREE.Vector3(cx + L * 0.1, pr.box.max.y * 0.6, pr.z(0.42));
  for (const sgn of [-1, 1]) {
    const side = new THREE.Group();
    side.scale.x = sgn;
    side.position.x = sgn < 0 ? 2 * cx : 0;
    g.add(side);
    const hinge = new THREE.Group();
    hinge.position.set(sp.x + L * 0.01, sp.y + L * 0.02, sp.z);
    side.add(hinge);
    hinge.add(new THREE.Mesh(bladeGeo, gun), new THREE.Mesh(edgeGeo, amber), new THREE.Mesh(tipGeo, amber));
    const piston = new THREE.Mesh(pistonGeo, chrome);
    const sleeve = new THREE.Mesh(sleeveGeo, gun);
    side.add(piston, sleeve);
    const anchor = new THREE.Vector3(sp.x - L * 0.004, sp.y - L * 0.015, sp.z + L * 0.17);
    wings.push({ side, hinge, anchor, mount: new THREE.Vector3(bl * 0.42, -th, 0), piston, sleeve, sgn });
  }

  // två avgasrör på ryggen bak, med glödande ring
  const stackGeo = new THREE.CylinderGeometry(L * 0.022, L * 0.028, L * 0.11, 10, 1, true);
  stackGeo.rotateX(-Math.PI / 2 + 0.5);
  const ringGeo = new THREE.TorusGeometry(L * 0.017, L * 0.005, 6, 16);
  made.push(stackGeo, ringGeo);
  const heat: THREE.Sprite[] = [];
  const zr = pr.z(0.82);
  for (const sgn of [-1, 1]) {
    const x = cx + sgn * L * 0.05;
    const y = pr.topY(x, zr, L * 0.04);
    const st = new THREE.Mesh(stackGeo, new THREE.MeshStandardMaterial({ color: 0x55585f, metalness: 0.85, roughness: 0.35, side: THREE.DoubleSide }));
    st.position.set(x, y + L * 0.03, zr);
    g.add(st);
    made.push(st.material as THREE.Material);
    const rg = new THREE.Mesh(ringGeo, amber);
    rg.position.set(x, y + L * 0.056, zr + L * 0.045);
    rg.rotation.x = -0.5 - Math.PI / 2 + Math.PI / 2;
    rg.lookAt(rg.position.clone().add(new THREE.Vector3(0, Math.sin(0.5), Math.cos(0.5))));
    g.add(rg);
    const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff7a10, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    h.position.copy(rg.position);
    h.scale.setScalar(L * 0.08);
    g.add(h);
    heat.push(h);
    made.push(h.material as THREE.Material);
  }
  void engines;

  let open = 0, vel = 0;
  const tmp = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const zAxis = new THREE.Vector3(0, 0, 1);
  return {
    group: g,
    update(dt, t, pw, steer) {
      if (dt <= 0) return;
      const boost = Math.min(1, Math.max(0, pw - 0.9) * 2.5);
      // fjädrande utfällning: snabbt ut vid boost, lugnare in
      const tgt = 0.12 + boost * 0.88;
      vel += ((tgt - open) * (tgt > open ? 140 : 40) - vel * (tgt > open ? 14 : 9)) * dt;
      open += vel * dt;
      for (const w of wings) {
        // infälld: pekar bakåt längs sidan; utfälld: ut åt sidan med lite pilform och uppåtlyft spets
        w.hinge.rotation.set(0, -Math.PI / 2 + open * 1.3, open * 0.16 + steer * w.sgn * 0.08, 'YZX');
        w.hinge.updateMatrixWorld();
        // kolven: från fästet på skrovet till bladets mitt (allt i sidans egna koordinater)
        const m = w.side.worldToLocal(w.hinge.localToWorld(tmp.copy(w.mount)));
        const d = m.clone().sub(w.anchor);
        const len = d.length();
        q.setFromUnitVectors(zAxis, d.normalize());
        for (const [mesh, k] of [[w.sleeve, 0.55], [w.piston, 1]] as const) {
          mesh.position.copy(w.anchor);
          mesh.quaternion.copy(q);
          mesh.scale.set(1, 1, len * k);
        }
      }
      amber.color.setRGB(1, 0.55 + boost * 0.3, 0.1 + boost * 0.35);
      for (const h of heat) h.scale.setScalar(L * (0.035 + pw * 0.035 + Math.sin(t * 17 + h.position.x * 9) * 0.004));
    },
    dispose() { for (const m of made) m.dispose(); },
  };
}

function pickSkin(id: string, model: THREE.Object3D, body: THREE.Object3D, engines: THREE.Vector3[], glowTex: THREE.Texture, reg: Reg): Skin | null {
  if (id === 'abyss') return buildAbyssSkin(model, body, engines, glowTex);
  if (id === 'cryo') return buildCryoSkin(model, body, engines, glowTex, reg);
  if (id === 'neon') return buildNeonSkin(model, body, engines, glowTex);
  if (id === 'mecha') return buildMechaSkin(model, body, engines, glowTex, reg);
  if (id === 'dusk') return buildEmberSkin(model, body, engines, glowTex, reg);
  if (id === 'sun') return buildSolSkin(model, body, engines, glowTex);
  if (id === 'cyber') return buildChromeSkin(model, body, engines);
  if (id === 'kaiten') return buildKaitenSkin(model, body);
  return null;
}

export function buildSkin(id: string, model: THREE.Object3D, body: THREE.Object3D, engines: THREE.Vector3[], glowTex: THREE.Texture, reg: Reg): Skin | null {
  const skin = pickSkin(id, model, body, engines, glowTex, reg);
  // genomskinliga dubbelsidiga delar ritas annars två gånger (baksida, framsida); de är additiva eller tunna, så ett pass räcker
  skin?.group.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    for (const mt of Array.isArray(m) ? m : m ? [m] : []) if (mt.transparent && mt.side === THREE.DoubleSide) mt.forceSinglePass = true;
    o.castShadow = false;
  });
  return skin;
}

export const SKIN_GLOW: Record<string, number> = { abyss: 0x2affd0, cryo: 0x9fe6ff, neon: 0xff2bd6, mecha: 0xffa020, dusk: 0xff5a1a, sun: 0xffc86a, cyber: 0x19e6ff, kaiten: 0xff2bd6 };
