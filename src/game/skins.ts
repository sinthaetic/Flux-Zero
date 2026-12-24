import * as THREE from 'three';

/** Skin = tillbehör som fästs på punkter alla skepp har (nos, rygg, sidor, motorer). Byggs från skeppets egen form. */
export interface Skin {
  group: THREE.Group;
  update(dt: number, t: number, pw: number, steer: number, speedK: number): void;
  dispose(): void;
}

/** Ytprov av skeppet i kroppens koordinater (−z är framåt). */
export class Probe {
  pts: THREE.Vector3[] = [];
  box = new THREE.Box3();
  constructor(model: THREE.Object3D, body: THREE.Object3D, whole = false) {
    body.updateWorldMatrix(true, true);
    const inv = body.matrixWorld.clone().invert();
    const v = new THREE.Vector3();
    // osymmetriska former: bara huvudskrovet räknas, annars hamnar tillbehören i luften mellan kropparna
    const core = whole ? undefined : (model.userData.core as [number, number] | undefined);
    model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.geometry?.attributes.position) return;
      const mat = m.material as THREE.MeshStandardMaterial;
      if (mat.transparent || (mat.emissive && mat.emissive.getHex() !== 0)) return;
      const pos = m.geometry.attributes.position;
      const mw = m.matrixWorld.clone().premultiply(inv);
      const step = Math.max(1, Math.floor(pos.count / 6000));
      for (let i = 0; i < pos.count; i += step) {
        v.fromBufferAttribute(pos, i).applyMatrix4(mw);
        if (!core || (v.x > core[0] && v.x < core[1])) this.pts.push(v.clone());
      }
    });
    this.box.setFromPoints(this.pts);
  }
  get len(): number { return this.box.max.z - this.box.min.z; }
  get cx(): number { return (this.box.max.x + this.box.min.x) / 2; }
  /** z från nosen (0) till aktern (1) */
  z(f: number): number { return this.box.min.z + this.len * f; }
  topY(x: number, z: number, r: number): number {
    let y = -Infinity;
    for (const p of this.pts) if (Math.abs(p.x - x) < r && Math.abs(p.z - z) < r) y = Math.max(y, p.y);
    return y === -Infinity ? this.box.max.y : y;
  }
  /** yttersta punkten åt ena sidan i ett z-band, i mittenhöjd */
  side(z: number, sgn: number, r: number): THREE.Vector3 | null {
    const midY = (this.box.min.y + this.box.max.y) / 2;
    const hy = (this.box.max.y - this.box.min.y) * 0.35;
    let best: THREE.Vector3 | null = null;
    for (const p of this.pts) {
      if (Math.abs(p.z - z) > r || Math.abs(p.y - midY) > hy) continue;
      const d = (p.x - this.cx) * sgn;
      if (d > 0 && (!best || d > (best.x - this.cx) * sgn)) best = p;
    }
    return best;
  }
}

const TEAL = new THREE.Color(0x2affd0);
const VIOLET = new THREE.Color(0x8a4dff);

function tendrilMat(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 }, amp: { value: 1 }, glow: { value: 1 }, cA: { value: TEAL.clone() }, cB: { value: VIOLET.clone() }, ph: { value: 0 } },
    vertexShader: /* glsl */ `
      uniform float t; uniform float amp; uniform float ph;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        float u = uv.y; // 0 vid motorn, 1 i spetsen
        float a = amp * u * u;
        p.x *= 1.0 - u * 0.75;
        p.x += sin(u * 7.0 - t * 5.0 + ph) * a * 0.55;
        p.y += sin(u * 5.0 - t * 3.7 + ph * 1.7) * a * 0.35;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float t; uniform float glow; uniform vec3 cA; uniform vec3 cB; uniform float ph;
      varying vec2 vUv;
      void main() {
        float u = vUv.y;
        float edge = 1.0 - abs(vUv.x - 0.5) * 2.0;
        float core = pow(edge, 2.5);
        // lysande prickar som vandrar bakåt längs tentakeln
        float dots = smoothstep(0.75, 1.0, sin(u * 34.0 - t * 9.0 + ph) * 0.5 + 0.5) * smoothstep(0.3, 0.9, edge);
        vec3 c = mix(cA, cB, smoothstep(0.2, 1.0, u));
        float a = (core * 1.2 + dots * 1.6) * (1.0 - smoothstep(0.55, 1.0, u)) * smoothstep(0.0, 0.06, u);
        gl_FragColor = vec4(c * glow * (1.0 + dots * 1.5), a);
      }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

export function buildAbyssSkin(model: THREE.Object3D, body: THREE.Object3D, engines: THREE.Vector3[], glowTex: THREE.Texture): Skin {
  const pr = new Probe(model, body);
  const L = pr.len, cx = pr.cx;
  const g = new THREE.Group();
  g.name = 'skin_abyss';
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T): T => (disposables.push(x), x);

  const metal = keep(new THREE.MeshStandardMaterial({ color: 0x2a3a4a, metalness: 0.7, roughness: 0.3, emissive: 0x0e5a4c }));
  const bulbMat = keep(new THREE.MeshBasicMaterial({ color: TEAL.clone() }));
  const ringMat = keep(new THREE.MeshBasicMaterial({ color: TEAL.clone().multiplyScalar(0.7) }));

  // --- lampan: ett ledat spö från ryggen, böjt fram över nosen ---
  const zb = pr.z(0.12);
  const baseY = pr.topY(cx, zb, L * 0.06);
  const pivot = new THREE.Group();
  pivot.position.set(cx, baseY - L * 0.005, zb);
  g.add(pivot);
  const noseY = pr.topY(cx, pr.z(0.04), L * 0.06);
  const tip = new THREE.Vector3(0, Math.max(noseY - baseY, 0) + L * 0.075, -(zb - pr.box.min.z) - L * 0.1);
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, L * 0.06, -L * 0.01),
    new THREE.Vector3(0, tip.y + L * 0.045, tip.z * 0.55),
    tip,
  ]);
  const stalk = new THREE.Mesh(keep(new THREE.TubeGeometry(curve, 40, L * 0.007, 8, false)), metal);
  pivot.add(stalk);
  // lysande leder längs spöet
  const jointGeo = keep(new THREE.TorusGeometry(L * 0.011, L * 0.003, 6, 16));
  for (const f of [0.3, 0.6, 0.85]) {
    const j = new THREE.Mesh(jointGeo, ringMat);
    j.position.copy(curve.getPointAt(f));
    j.lookAt(j.position.clone().add(curve.getTangentAt(f)));
    pivot.add(j);
  }
  // själva lampan: kärna + roterande bur + gloria
  const lamp = new THREE.Group();
  lamp.position.copy(tip).add(new THREE.Vector3(0, -L * 0.035, 0));
  pivot.add(lamp);
  const hook = new THREE.Mesh(keep(new THREE.CylinderGeometry(L * 0.004, L * 0.004, L * 0.03, 6)), metal);
  hook.position.y = L * 0.018;
  lamp.add(hook);
  const bulb = new THREE.Mesh(keep(new THREE.IcosahedronGeometry(L * 0.026, 2)), bulbMat);
  lamp.add(bulb);
  const cage = new THREE.Group();
  const cageGeo = keep(new THREE.TorusGeometry(L * 0.042, L * 0.003, 6, 32));
  for (let i = 0; i < 3; i++) {
    const r = new THREE.Mesh(cageGeo, ringMat);
    r.rotation.set(i * 1.05, i * 0.7, 0);
    cage.add(r);
  }
  lamp.add(cage);
  const haloMat = keep(new THREE.SpriteMaterial({ map: glowTex, color: TEAL.clone(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  const halo = new THREE.Sprite(haloMat);
  halo.scale.setScalar(L * 0.15);
  lamp.add(halo);
  // ingen riktig ljuskälla: en extra lampa tvingar alla upplysta material i scenen att kompileras om (hack på mobil)

  // --- lysande prickar längs sidorna (fotoforer) ---
  const dotGeo = keep(new THREE.SphereGeometry(L * 0.0085, 8, 6));
  const dotMat = keep(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const dotPos: { p: THREE.Vector3; f: number }[] = [];
  for (const sgn of [-1, 1]) {
    for (let i = 0; i < 13; i++) {
      const f = 0.3 + i * 0.045;
      const s = pr.side(pr.z(f), sgn, L * 0.025);
      if (!s) continue;
      dotPos.push({ p: s.clone().add(new THREE.Vector3(sgn * L * 0.006, 0, 0)), f });
    }
  }
  // ring av prickar runt varje motor: syns bakifrån
  for (const e of engines.slice(0, 2)) {
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      dotPos.push({ p: new THREE.Vector3(e.x + Math.cos(a) * L * 0.055, e.y + Math.sin(a) * L * 0.055, e.z - L * 0.012), f: 1.2 + i * 0.03 });
    }
  }
  const dots = new THREE.InstancedMesh(dotGeo, dotMat, Math.max(1, dotPos.length));
  const mtx = new THREE.Matrix4();
  dotPos.forEach((d, i) => { dots.setMatrixAt(i, mtx.makeTranslation(d.p.x, d.p.y, d.p.z)); dots.setColorAt(i, TEAL); });
  dots.count = dotPos.length;
  g.add(dots);

  // --- tentakler som släpar efter motorerna ---
  const tMats: THREE.ShaderMaterial[] = [];
  const tLen = L * 0.5;
  engines.slice(0, 2).forEach((e, ei) => {
    for (let k = 0; k < 2; k++) {
      const geo = keep(new THREE.PlaneGeometry(L * 0.075, tLen, 1, 40));
      geo.rotateX(-Math.PI / 2); // längs +z (bakåt)
      // uv.y: 0 vid fästet → 1 i spetsen
      const uv = geo.attributes.uv;
      const pos = geo.attributes.position;
      for (let i = 0; i < uv.count; i++) uv.setY(i, (pos.getZ(i) + tLen / 2) / tLen);
      geo.translate(0, 0, tLen / 2);
      const m = keep(tendrilMat());
      m.uniforms.ph.value = ei * 2.3 + k * 1.4;
      tMats.push(m);
      const mesh = new THREE.Mesh(geo, m);
      const sx = e.x > cx ? 1 : -1;
      mesh.position.set(e.x + sx * L * (0.06 + k * 0.03), e.y + L * (k ? 0.02 : 0.09), e.z - L * 0.04);
      mesh.rotation.z = sx * (k ? 0.9 : 0.45);
      mesh.rotation.x = k ? 0.05 : -0.12;
      mesh.renderOrder = 2;
      g.add(mesh);
    }
  });

  // fjädrande pendel för lampan
  let swX = 0, swZ = 0, vX = 0, vZ = 0, prevPw = 0;
  const c = new THREE.Color();
  return {
    group: g,
    update(dt, t, pw, steer, speedK) {
      if (dt <= 0) return;
      const dPw = (pw - prevPw) / dt;
      prevPw = pw;
      // gas bakåt, sväng åt sidan, lite gung från fart
      const tgX = THREE.MathUtils.clamp(dPw * 0.03, -0.25, 0.25) + speedK * 0.06 + Math.sin(t * 2.1) * 0.03;
      const tgZ = -steer * 0.35 + Math.sin(t * 1.7) * 0.02;
      vX += ((tgX - swX) * 60 - vX * 7) * dt;
      vZ += ((tgZ - swZ) * 50 - vZ * 6) * dt;
      swX += vX * dt;
      swZ += vZ * dt;
      pivot.rotation.set(swX, 0, swZ);
      lamp.rotation.set(-swX * 1.6, 0, -swZ * 1.6);
      cage.rotation.y += dt * (0.6 + pw * 2.5);
      cage.rotation.x += dt * 0.35;
      const boost = Math.min(1, Math.max(0, pw - 0.9) * 2);
      const pulse = 0.8 + 0.2 * Math.sin(t * 3.2) + boost * 0.6;
      c.copy(TEAL).lerp(new THREE.Color(0xffffff), boost * 0.5).multiplyScalar(0.55 + pulse * 0.25);
      bulbMat.color.copy(c);
      haloMat.color.copy(TEAL).multiplyScalar(0.35 + pulse * 0.25);
      halo.scale.setScalar(L * (0.15 + pulse * 0.05));
      // fotoforerna: en våg som löper bakåt
      dotPos.forEach((d, i) => {
        const w = Math.sin(d.f * 30 - t * 6) * 0.5 + 0.5;
        c.copy(TEAL).lerp(VIOLET, w * 0.6).multiplyScalar(0.5 + w * 1.4 + boost);
        dots.setColorAt(i, c);
      });
      if (dots.instanceColor) dots.instanceColor.needsUpdate = true;
      // tentaklerna rätas ut i fart och slingrar när det går långsamt
      for (const m of tMats) {
        m.uniforms.t.value = t;
        m.uniforms.amp.value = L * (0.16 / (0.6 + speedK * 1.4) + boost * 0.03);
        m.uniforms.glow.value = 0.9 + boost * 0.8;
      }
    },
    dispose() { for (const d of disposables) d.dispose(); },
  };
}
