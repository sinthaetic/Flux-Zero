import * as THREE from 'three';
import { emberTime } from './preview';

/**
 * Chrome Spire: banans landmärke. En spegelblank kromspira mitt i spiralen – räfflad, med
 * avsatser, fenor nertill, ljuslinjer som pulserar uppåt i räfflorna, en krona av lutande ringar
 * som roterar och en ljuskägla rakt upp i regnet.
 */
export class ChromeSpire {
  readonly group = new THREE.Group();
  private mats: THREE.Material[] = [];
  private geos: THREE.BufferGeometry[] = [];
  private crown: THREE.Group = new THREE.Group();
  private lamp: THREE.MeshBasicMaterial;
  private t = 0;

  constructor(info: { cx: number; cz: number; bottom: number; top: number; rFree: number }, env: THREE.Texture | null) {
    const { cx, cz, bottom } = info;
    const top = info.top + 260; // högre än förut: syns från hela banan
    const H = top - bottom;
    const R = Math.max(20, Math.min(70, info.rFree - 8));
    // profil: bred fot, smal midja, avsatser (krage) med jämna mellanrum, nål i toppen
    const prof: THREE.Vector2[] = [];
    const N = 90;
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      let r = R * (1 - 0.62 * Math.pow(u, 1.25));
      r *= 1 - 0.08 * Math.sin(u * Math.PI); // svag midja
      const step = (u * 7) % 1;
      r += R * 0.06 * Math.exp(-step * 22); // krage vid varje avsats
      if (u > 0.9) r *= 1 - (u - 0.9) / 0.1 * 0.85; // nål
      prof.push(new THREE.Vector2(Math.max(0.6, r), u * H));
    }
    const shaftGeo = new THREE.LatheGeometry(prof, 72).translate(cx, bottom, cz);
    const chrome = new THREE.MeshStandardMaterial({ color: 0xaab4c0, metalness: 1, roughness: 0.16, envMap: env, envMapIntensity: 0.95 });
    const U = { spT: emberTime, spC: { value: new THREE.Vector2(cx, cz) }, spBot: { value: bottom }, spH: { value: H } };
    chrome.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSpW;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvSpW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec3 vSpW;
uniform float spT, spBot, spH;
uniform vec2 spC;
float spL(float d, float w) { float aa = fwidth(d) * 1.2 + 1e-4; return 1.0 - smoothstep(w - aa, w + aa, d); }`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  // räfflor: lutar normalen i sidled så att reflexerna bryts i lodräta band
  vec3 radial = normalize(vec3(vSpW.x - spC.x, 0.0, vSpW.z - spC.y));
  vec3 tang = vec3(-radial.z, 0.0, radial.x);
  float tilt = sin(spFl * 6.28318) * 0.35;
  vec3 nW = normalize((vec4(normal, 0.0) * viewMatrix).xyz + tang * tilt);
  normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);
}`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
float spA = atan(vSpW.z - spC.y, vSpW.x - spC.x);
float spU = (vSpW.y - spBot) / spH;
float spFl = fract(spA / 6.28318 * 36.0);
roughnessFactor = mix(0.08, 0.3, smoothstep(0.4, 0.5, abs(spFl - 0.5)));`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{
  // ljuslinjer i var tredje räffla, med pulser som klättrar uppåt
  float groove = spL(abs(spFl - 0.5) * 2.0 - 1.0 + 0.04, 0.04);
  float lane = step(0.66, fract(floor(spA / 6.28318 * 36.0) / 3.0 + 0.01));
  float puls = pow(fract(spU * 6.0 - spT * 0.35 + floor(spA * 5.73) * 0.13), 10.0);
  vec3 c = mix(vec3(0.16, 1.0, 0.82), vec3(1.0, 0.48, 0.1), step(0.75, fract(floor(spA / 6.28318 * 12.0) * 0.37)));
  totalEmissiveRadiance += c * lane * (0.35 + 3.0 * puls) * (1.0 - spU * 0.3);
  // tunna ringar vid varje avsats
  float ring = spL(abs(fract(spU * 7.0 + 0.003) - 0.003) * spH / 7.0, 0.6);
  totalEmissiveRadiance += vec3(0.2, 1.0, 0.85) * ring * 1.4;
}`);
    };
    chrome.customProgramCacheKey = () => 'spchrome';
    const shaft = new THREE.Mesh(shaftGeo, chrome);
    shaft.frustumCulled = false;
    this.group.add(shaft);
    this.keep(chrome, shaftGeo);

    // fenor nertill: tunna kromblad som lutar ut från foten
    const finShape = new THREE.Shape();
    finShape.moveTo(0, 0);
    finShape.lineTo(R * 0.9, 0);
    finShape.lineTo(0, H * 0.42);
    finShape.lineTo(0, 0);
    const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 2.4, bevelEnabled: false });
    finGeo.translate(0, 0, -1.2);
    const fins: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 4; i++) {
      const g = finGeo.clone();
      g.translate(R * 0.75, 0, 0);
      g.rotateY((i / 4) * Math.PI * 2 + Math.PI / 4);
      g.translate(cx, bottom, cz);
      fins.push(g);
    }
    for (const g of fins) {
      const m = new THREE.Mesh(g, chrome);
      m.frustumCulled = false;
      this.group.add(m);
      this.geos.push(g);
    }
    finGeo.dispose();

    // krona: lutande ringar runt toppen som roterar långsamt
    const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 2.6, 2.2), toneMapped: false });
    const ringMat2 = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.1, 0.25), toneMapped: false });
    const cy = bottom + H * 0.86;
    const rr = R * 0.38 + 14;
    for (let i = 0; i < 3; i++) {
      const g = new THREE.TorusGeometry(rr + i * 7, 0.7, 6, 64);
      const m = new THREE.Mesh(g, i === 1 ? ringMat2 : ringMat);
      m.rotation.set(Math.PI / 2 + 0.35 * (i - 1), 0, i * 0.8);
      this.crown.add(m);
      this.geos.push(g);
    }
    this.crown.position.set(cx, cy, cz);
    this.group.add(this.crown);
    this.keep(ringMat);
    this.keep(ringMat2);

    // ljuskägla rakt upp och ett blinkande ljus på nålen
    const beamGeo = new THREE.CylinderGeometry(2, 40, 900, 16, 1, true).translate(cx, top + 450, cz);
    const beamMat = new THREE.ShaderMaterial({
      uniforms: { t: emberTime },
      vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float t; varying vec2 vUv;
        void main() {
          float a = (1.0 - vUv.y) * (0.5 + 0.5 * sin(vUv.x * 60.0 + t * 0.7)) * 0.22;
          gl_FragColor = vec4(vec3(0.3, 1.0, 0.9) * a, 1.0);
        }`,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.frustumCulled = false;
    this.group.add(beam);
    this.keep(beamMat, beamGeo);
    this.lamp = new THREE.MeshBasicMaterial({ color: 0xff2b3a, toneMapped: false });
    const lampGeo = new THREE.SphereGeometry(3.5, 10, 8).translate(cx, top + 2, cz);
    const lamp = new THREE.Mesh(lampGeo, this.lamp);
    this.group.add(lamp);
    this.keep(this.lamp, lampGeo);
  }

  private keep(m: THREE.Material, g?: THREE.BufferGeometry): void {
    this.mats.push(m);
    if (g) this.geos.push(g);
  }

  update(dt: number): void {
    this.t += dt;
    this.crown.rotation.y += dt * 0.12;
    this.crown.children.forEach((c, i) => (c.rotation.z += dt * (0.08 + i * 0.05) * (i % 2 ? -1 : 1)));
    const on = Math.sin(this.t * 2.4) > 0.1;
    this.lamp.color.setRGB(on ? 3 : 0.15, on ? 0.15 : 0.01, on ? 0.2 : 0.02);
  }

  dispose(): void {
    for (const m of this.mats) m.dispose();
    for (const g of this.geos) g.dispose();
  }
}
