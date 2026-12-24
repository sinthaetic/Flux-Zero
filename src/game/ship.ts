import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Track, Frame, makeFrame, type Skip, type Fork } from './track';
import type { ItemId } from './items';
import { isTV } from '../env';
import { dress, type Dressing, type Look } from './looks';
import { registerShipMat } from './shipmodels';
import { SHIPS, buildShipModel, formReady, loadForm, movingParts, driftShards, makePipeFire, updatePipeFire, DEFAULT_TRAITS, type ShipDef, type ShipStats, type ShipTraits } from './shipmodels';

export const BASE_SPEED = 150; // enheter/s  (≈ 540 km/h i mätaren)
export const BOOST_SPEED = 235;
export const KMH_PER_UNIT = 3.6;
const BOOST_COL = new THREE.Color(0xff8a1f);
const HOVER = 1.1;

/** Motorlåga: brusande, fladdrande kon med vitglödande kärna nära munstycket och trasig spets. */
function makeFlameMat(color: THREE.Color): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { color: { value: color }, time: { value: 0 }, boost: { value: 0 }, power: { value: 0.7 }, scroll: { value: 0 } },
    vertexShader: /* glsl */ `
      uniform float time;
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        vUv = uv;
        vec3 p = position;
        float a = uv.y;
        // fladder: radien pulserar och spetsen slingrar lite
        float w = 1.0 + 0.18 * a * sin(time * 47.0 + a * 9.0) + 0.1 * a * sin(time * 83.0 + uv.x * 25.0);
        p.xy *= w;
        p.x += a * a * 0.05 * sin(time * 31.0);
        p.y += a * a * 0.05 * cos(time * 27.0);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vN = normalMatrix * normal;
        vV = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 color; uniform float time; uniform float boost; uniform float power; uniform float scroll;
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        // a hålls strikt inom 0..1: pow() med negativ bas ger NaN på t.ex. Nvidia-kort, vilket bloom sedan sprider till stora svarta block
        float a = clamp(vUv.y, 0.0, 1.0); // 0 = munstycket, 1 = spetsen
        float ia = max(1.0 - a, 0.0);
        vec2 q = vec2(vUv.x * 10.0, a * 5.0 - scroll);
        float n = noise(q) * 0.6 + noise(q * 2.3 + 7.0) * 0.4;
        float facing = clamp(abs(dot(vN, vV)) * inversesqrt(max(dot(vN, vN) * dot(vV, vV), 1e-12)), 0.0, 1.0);
        float body = pow(ia, 1.3) * (0.45 + 0.9 * n);
        // kärnan växer med gaspådraget: kort och dov vid broms, lång och vit vid boost
        float core = pow(facing, 2.5) * pow(ia, mix(9.0, 2.6, clamp(power / 1.6, 0.0, 1.0)));
        // stötdiamanter (efterbrännare) vid boost
        float dia = boost * pow(max(0.0, sin(a * 28.0 - 1.2)), 10.0) * pow(ia, 1.5) * facing;
        // spetsen trasas sönder av bruset i stället för att sluta i en hård kon
        float shred = smoothstep(0.0, 0.3, n + 0.55 - a * 1.1);
        vec3 c = color * body * (0.55 + 0.75 * facing) * shred * (0.9 + power * 0.6) + vec3(1.0, 0.96, 0.9) * (core * (1.1 + boost * 1.4) + dia * 1.6);
        gl_FragColor = vec4(clamp(c, 0.0, 16.0), 1.0);
      }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}
const KO_TIME = 1.5;
const KICK_DECAY = 2.6;
/** Hur hårt kurvor trycker skeppet utåt (spelaren måste styra emot). */
export const CENT_K = 0.13 * 0.58; // centrifugalkraft i kurvor: skarpa kurvor kräver nu broms/gaspådrag av, särskilt i boost
/** Minsta fart för att klara ett hopp. */
export const GAP_MIN = 90;
/** Tyngdkraft för frifall efter backkrön. */
const FREE_G = 85;

export function glowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.3, 'rgba(255,255,255,0.45)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export interface ShipUpdate {
  hitWall: boolean;
  padHit: boolean;
  boostStarted: boolean;
  knockedOut: boolean;
  respawned: boolean;
  landed: boolean;
  fell: boolean;
}

const ICE_SPIN = 1.1; // sekunder för ett varv på isen

export class Ship {
  readonly group = new THREE.Group();
  /** Ljuspöl på banan under skeppet. */
  readonly underglow: THREE.Mesh;
  private body = new THREE.Group();
  beam: THREE.Mesh;
  stats: ShipStats = SHIPS[0].stats;
  traits: ShipTraits = DEFAULT_TRAITS;
  // härledda egenskaper
  speedK = 1;
  accelK = 1;
  handlingK = 1;
  gripK = 1;
  mass = 1;
  /** Sidohastighet från knuffar (avklingar). */
  kick = 0;
  /** > 0 = utprejad och flyger. */
  koT = 0;
  koSide = 1;
  /** Skydd efter återkomst (inga krockar, blinkar). */
  invuln = 0;
  spawnFx = 0;
  contactCd = 0;
  /** Skrapar mot räcket den här bildrutan: -1/1 = sida, 0 = nej (för gnistor). */
  scrape = 0;
  /** Hållet föremål och tid sedan upplockning. */
  item: ItemId | null = null;
  itemT = 0;
  shieldT = 0;
  spinT = 0;
  // ---- special (se specials.ts): laddning 0–1, verkan och nackdel i sekunder, och modifierare som sätts varje bildruta
  spCharge = 0;
  spT = 0;
  spAfter = 0;
  spHitSeen = false;
  spJamPulse = 0;
  spTop = 1;
  spAcc = 1;
  spHand = 1;
  spMass = 1;
  spRegen = 1;
  spGrav = 1;
  spInf = false;
  spForceBoost = false;
  spNoKO = false;
  spNoFall = false;
  spJam = false;
  spGuard = false;
  spRam = false;
  spMesh: THREE.Mesh;
  shieldMesh: THREE.Mesh;
  /** Höjd över vägen under hopp. */
  airH = 0;
  airSlope = 0;
  inGap = false;
  freeAir = false;
  /** Genväg: flyger rakt över banan i en båge. */
  flight: { t: number; T: number; sA: number; sB: number; pa: THREE.Vector3; pb: THREE.Vector3; H: number; x0: number; ra: THREE.Vector3; rb: THREE.Vector3; lim: number; vx: number } | null = null;
  private vy = 0;
  private prevGvy = 0;
  private koFall = false;
  lastFall: { s: number; x: number; speed: number } | null = null;
  private respawnS = 0;
  private respawnX = 0;
  private flames: THREE.Mesh[] = [];
  private flameSeed = Math.random() * 100;
  /** Gaspådrag för lågan: mål (från körningen), utjämnat värde och en kort extra puff när boost tänds. */
  private thrTgt = 0.7;
  private thr = 0.7;
  private thrKick = 0;
  private flameScroll = 0;
  private lastFlameT: number | undefined;
  /** Gaspådrag 0–2 (broms ≈ 0,1, marschfart ≈ 0,7, boost ≈ 1,5+) – för låga och motorljud. */
  get thrust(): number {
    return this.thr + this.thrKick;
  }
  private flameGlow: THREE.Sprite[] = [];
  private baseGlow = 0x19e6ff;
  /** Upplåst motorfärg (spelarens skepp): ett hex-värde, 'rainbow' eller null för skeppets egen. */
  private glowPick: number | 'rainbow' | null = null;
  private flameCol = new THREE.Color(0x19e6ff);
  private flameMat = makeFlameMat(this.flameCol);

  s = 0;
  /** Sidoväg: om skeppet kör på en förgrening är `s`/`x` lokala för den vägen. */
  fork: Fork | null = null;
  /** Får köra genom hemliga vägens hologramvägg (bara spelaren). */
  secretOk = false;
  /** Varvbas (varv × banlängd) medan skeppet är på en sidoväg. */
  base = 0;
  x = 0;
  vx = 0;
  speed = 0;
  energy = 1;
  boostK = 0; // 0..1 jämnad
  /** Blöt väg 0..1: ljuspölen blir en utsmetad reflex bakom skeppet. */
  wet = 0;
  padBoost = 0; // sekunder kvar
  hitFlash = 0;
  steerSm = 0;
  boosting = false;
  braking = false;
  /** Kvarvarande tid med nedsatt fart efter väggkrock. */
  slowT = 0;
  /** Banfaror sätter dessa varje bildruta: 1 = blank is (Cryos isfläckar), sidvind i m/s (Neon Citys broar). */
  slick = 0;
  /** isfläck: snurr (sekunder kvar) och riktning */
  slideT = 0;
  slideDir = 1;
  /** störningsfält: styrningen hackar (sekunder kvar) */
  glitchT = 0;
  wind = 0;
  /** Sidohastighetens ändringstakt (för tröghet i styrningen). */
  vxv = 0;
  private hitCd = 0;
  private padCd = 0;
  private t = 0;
  private frame: Frame = makeFrame();
  private q = new THREE.Quaternion();
  private qa = new THREE.Quaternion();
  private m = new THREE.Matrix4();
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();
  private tmp3 = new THREE.Vector3();
  private euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private wasBoosting = false;
  private beamQ = new THREE.Quaternion();

  constructor(def: ShipDef = SHIPS[0]) {
    this.group.add(this.body);
    this.underglow = new THREE.Mesh(
      new THREE.PlaneGeometry(9, 12),
      new THREE.MeshBasicMaterial({
        map: glowTexture(),
        color: 0x19e6ff,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
      }),
    );
    this.underglow.matrixAutoUpdate = false;
    this.underglow.renderOrder = 1;
    // kontaktskugga: mjuk mörk fläck under skeppet som förankrar det mot vägen (ritas före ljuspölen)
    const contact = new THREE.Mesh(
      new THREE.PlaneGeometry(9, 12),
      new THREE.MeshBasicMaterial({
        map: (this.underglow.material as THREE.MeshBasicMaterial).map,
        color: 0x000000,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
      }),
    );
    contact.scale.set(0.62, 0.6, 1);
    contact.position.z = -0.03;
    contact.renderOrder = 0;
    this.underglow.add(contact);
    this.beam = new THREE.Mesh(
      new THREE.CylinderGeometry(1.6, 1.6, 1, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x19e6ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    );
    this.beam.visible = false;
    this.group.add(this.beam);
    this.shieldMesh = new THREE.Mesh(
      new THREE.SphereGeometry(3.4, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0x4af0ff, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    );
    this.shieldMesh.visible = false;
    this.group.add(this.shieldMesh);
    // skimmer runt skeppet medan specialen verkar (färg per special)
    this.spMesh = new THREE.Mesh(
      new THREE.SphereGeometry(3.1, 24, 16),
      new THREE.ShaderMaterial({
        uniforms: { color: { value: new THREE.Color(0xffffff) }, opacity: { value: 0 }, time: { value: 0 } },
        vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vP = position; gl_Position = projectionMatrix * mv; }`,
        fragmentShader: `uniform vec3 color; uniform float opacity; uniform float time; varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main() {
  float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
  float bands = 0.75 + 0.25 * sin(vP.z * 3.0 - time * 14.0);
  gl_FragColor = vec4(color * (rim * 2.2 * bands + 0.05) * opacity, 1.0);
}`,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.spMesh.scale.set(1, 0.55, 1.5);
    this.spMesh.visible = false;
    this.group.add(this.spMesh);
    this.setModel(def);
  }

  /** Långt bort (TV): dölj lågor och glödsprites så skeppet kostar färre ritanrop. */
  setFar(far: boolean): void {
    for (const f of this.flames) f.visible = !far;
    for (const f of this.flameGlow) f.visible = !far;
    if (this.modelGroup) this.modelGroup.visible = !far || !this.lod;
    if (this.lod) this.lod.visible = far;
  }

  private modelGroup: THREE.Group | null = null;
  private lod: THREE.Mesh | null = null;
  private lodMat = new THREE.MeshLambertMaterial({ vertexColors: true });

  /** Enkel version av skeppet i ett enda ritanrop (för rivaler långt bort på TV). */
  private buildLod(root: THREE.Group, def: ShipDef): void {
    if (this.lod) {
      this.body.remove(this.lod);
      this.lod.geometry.dispose();
      this.lod = null;
    }
    root.updateMatrixWorld(true);
    const inv = root.matrixWorld.clone().invert();
    const base = new THREE.Color(def.base);
    const parts: THREE.BufferGeometry[] = [];
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || Array.isArray(m.material)) return;
      let g = m.geometry.clone();
      g.applyMatrix4(inv.clone().multiply(m.matrixWorld));
      if (g.index) g = g.toNonIndexed();
      for (const n of Object.keys(g.attributes)) if (n !== 'position' && n !== 'normal') g.deleteAttribute(n);
      if (!g.attributes.normal) g.computeVertexNormals();
      const mat = m.material as THREE.MeshStandardMaterial;
      const c = mat.map ? base : mat.color ?? base;
      const col = new Float32Array(g.attributes.position.count * 3);
      for (let i = 0; i < col.length; i += 3) { col[i] = c.r; col[i + 1] = c.g; col[i + 2] = c.b; }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      parts.push(g);
    });
    const merged = parts.length ? mergeGeometries(parts) : null;
    parts.forEach((x) => x.dispose());
    if (!merged) return;
    this.lod = new THREE.Mesh(merged, this.lodMat);
    this.lod.position.copy(root.position);
    this.lod.quaternion.copy(root.quaternion);
    this.lod.scale.copy(root.scale);
    this.lod.visible = false;
    this.body.add(this.lod);
  }

  /** Byt skeppsmodell (även under körning). */
  def: ShipDef = SHIPS[0];
  /** färg på specialens skimmer (sätts av spelet) */
  spColor = 0xffffff;
  setGlow(g: number | 'rainbow' | null): void {
    this.glowPick = g;
    this.baseGlow = typeof g === 'number' ? g : this.dressing?.glow ?? this.def.glow;
    for (const sp of this.flameGlow) (sp.material as THREE.SpriteMaterial).color.setHex(this.baseGlow);
  }

  private dressing: Dressing | null = null;
  /** valt utseende (skin + lack); null = skeppets standard */
  look: Look | null = null;
  private engines: THREE.Vector3[] = [];
  private jetScale: number[] = [];
  private wheels: THREE.Object3D[] = [];
  private shards: THREE.Object3D[] = [];
  private rotors: THREE.Object3D[] = [];
  private fire: THREE.InstancedMesh | null = null;
  private fireOpen = 0;
  private shardOpen = 0;
  /** Byt utseende. Påverkar inte fysiken. */
  /** skinnets tillbehör, om något (för att hoppa över dem i vägens spegling) */
  get skinGroup(): THREE.Object3D | undefined { return this.dressing?.skin?.group; }

  setLook(look: Look | null): void {
    const prev = this.look?.form;
    this.look = look ? { ...look } : null;
    if (this.modelGroup && this.look?.form !== prev) { this.setModel(this.def); return; }
    this.dressing?.dispose();
    this.dressing = null;
    if (this.modelGroup) this.applyLook();
  }
  private applyLook(): void {
    if (!this.modelGroup || !this.look) return;
    this.dressing = dress(this.modelGroup, this.body, this.engines, this.look, glowTexture(), registerShipMat, this.def);
    this.setGlow(this.glowPick);
  }

  setModel(def: ShipDef): void {
    this.def = def;
    this.dressing?.dispose();
    this.dressing = null;
    for (const c of [...this.body.children]) {
      this.body.remove(c);
      c.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
      });
    }
    this.flames = [];
    this.flameGlow = [];
    this.baseGlow = typeof this.glowPick === 'number' ? this.glowPick : def.glow;
    this.stats = def.stats;
    this.traits = { ...DEFAULT_TRAITS, ...def.traits };
    const st = def.stats;
    this.speedK = 0.92 + (st.speed - 1) * 0.0178;
    this.accelK = 0.8 + (st.accel - 1) * 0.044;
    this.handlingK = 0.88 + (st.handling - 1) * 0.0267;
    this.gripK = 0.9 + (st.handling - 1) * 0.0222;
    // tyngd växer kvadratiskt med skölden: tunga skepp (9) väger ~3,5× lätta (3)
    this.mass = 0.6 + st.shield * st.shield * 0.03;
    (this.beam.material as THREE.MeshBasicMaterial).color.setHex(def.glow);
    const form = this.look?.form;
    if (form && !formReady(form)) void loadForm(form).then((ok) => { if (ok && this.look?.form === form) this.setModel(this.def); });
    const model = buildShipModel(def, form);
    this.jetScale = model.jetScale ?? [];
    this.wheels = movingParts(model.group, 'spin');
    this.shards = movingParts(model.group, 'drift');
    this.rotors = movingParts(model.group, 'rotor');
    this.body.add(model.group);
    this.modelGroup = model.group;
    this.fire = makePipeFire(model.group, form);
    if (this.fire) this.body.add(this.fire);
    this.engines = model.engines;
    if (isTV) this.buildLod(model.group, def);
    for (const e of model.engines) {
      const flameGeo = new THREE.ConeGeometry(0.2, 1, 16, 6, true);
      flameGeo.rotateX(Math.PI / 2);
      flameGeo.translate(0, 0, 0.5);
      const flame = new THREE.Mesh(flameGeo, this.flameMat);
      flame.position.copy(e).add(new THREE.Vector3(0, 0, 0.05));
      this.body.add(flame);
      this.flames.push(flame);
      const spr = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: glowTexture(), color: def.glow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
      );
      spr.position.copy(e).add(new THREE.Vector3(0, 0, 0.1));
      this.body.add(spr);
      this.flameGlow.push(spr);
    }
    this.body.scale.setScalar(def.scale);
    this.applyLook();
  }

  /** Framsteg längs huvudbanan (sidovägar normaliseras) – för placering, gummiband och varvlinjen. */
  get prog(): number {
    const f = this.fork;
    return f ? this.base + f.sa + (this.s / f.track.length) * (f.sb - f.sa) : this.s;
  }

  reset(s: number, x = 0): void {
    this.fork = null;
    this.s = s;
    this.x = x;
    this.vx = 0;
    this.vxv = 0;
    this.speed = 0;
    this.energy = 1;
    this.spCharge = 0;
    this.spT = 0;
    this.spAfter = 0;
    this.boostK = 0;
    this.padBoost = 0;
    this.hitFlash = 0;
    this.steerSm = 0;
    this.boosting = false;
    this.wasBoosting = false;
    this.hitCd = 0;
    this.padCd = 0;
    this.kick = 0;
    this.koT = 0;
    this.lastHole = null;
    this.invuln = 0;
    this.spawnFx = 0;
    this.contactCd = 0;
    this.item = null;
    this.itemT = 0;
    this.shieldT = 0;
    this.spinT = 0;
    this.slowT = 0;
    this.slick = 0;
    this.slideT = 0;
    this.glitchT = 0;
    this.wind = 0;
    this.vxv = 0;
    this.airH = 0;
    this.airSlope = 0;
    this.inGap = false;
    this.freeAir = false;
    this.flight = null;
    this.prevGvy = 0;
    this.koFall = false;
    this.group.visible = true;
    this.underglow.visible = true;
  }

  /** Knuff från en annan farkost: sidoimpuls och fartförlust. */
  bump(sideImpulse: number, speedMul: number): void {
    this.kick += sideImpulse;
    this.speed *= speedMul;
    this.hitFlash = Math.max(this.hitFlash, 0.6);
  }

  private startFlight(track: Track, sk: Skip): void {
    const L = track.length;
    const base = Math.floor(this.s / L) * L;
    const sA = base + sk.s0;
    const sB = base + sk.s1;
    const fa = track.frameAt(sA, makeFrame());
    const fb = track.frameAt(sB, makeFrame());
    const x = Math.min(this.x, 9);
    const pa = fa.pos.clone().addScaledVector(fa.right, x).addScaledVector(fa.up, HOVER);
    const pb = fb.pos.clone().addScaledVector(fb.right, x).addScaledVector(fb.up, HOVER);
    const dist = pa.distanceTo(pb);
    const lim = Math.min(track.halfAt(sA), track.halfAt(sB)) - 1.7;
    this.flight = { t: 0, T: dist / Math.max(this.speed, 140), sA, sB, pa, pb, H: Math.max(14, Math.min(55, dist * 0.14)), x0: x, ra: fa.right.clone(), rb: fb.right.clone(), lim, vx: 0 };
    this.x = x;
    this.vx = 0;
    this.vxv = 0;
    this.kick = 0;
  }

  private updateFlight(dt: number, track: Track, res: ShipUpdate, steerIn: number): ShipUpdate {
    const fl = this.flight!;
    fl.t += dt;
    const u = Math.min(1, fl.t / fl.T);
    // sidostyrning i luften: lagom kraftig, men landningen hålls alltid inom banan
    const tvx = steerIn * 20 * Math.min(1, 0.55 * this.traits.airSteer);
    fl.vx += (tvx - fl.vx) * Math.min(1, dt * 5);
    this.x = Math.max(-fl.lim, Math.min(fl.lim, this.x + fl.vx * dt));
    if (Math.abs(this.x) >= fl.lim) fl.vx = 0;
    this.s = fl.sA + (fl.sB - fl.sA) * u;
    this.airH = 4 * fl.H * u * (1 - u) + 2;
    this.speed += (Math.max(this.speed, 150) - this.speed) * Math.min(1, dt);
    this.steerSm += (steerIn * 0.5 - this.steerSm) * Math.min(1, dt * 8);
    if (u >= 1) {
      this.flight = null;
      this.airH = 0;
      this.airSlope = 0;
      this.s = fl.sB;
      this.prevGvy = 0;
      this.freeAir = false;
      this.hitFlash = 0.5;
      res.landed = true;
      void track;
    }
    return res;
  }

  private placeFlight(): void {
    const fl = this.flight!;
    const u = Math.min(1, fl.t / fl.T);
    const up = this.tmp.set(0, 1, 0);
    const pos = this.tmp2.copy(fl.pa).lerp(fl.pb, u);
    pos.addScaledVector(fl.ra, (this.x - fl.x0) * (1 - u)).addScaledVector(fl.rb, (this.x - fl.x0) * u);
    pos.y += 4 * fl.H * u * (1 - u);
    this.group.position.copy(pos);
    const dir = new THREE.Vector3().subVectors(fl.pb, fl.pa).normalize();
    dir.y += (4 * fl.H * (1 - 2 * u)) / fl.pa.distanceTo(fl.pb);
    dir.normalize();
    const right = new THREE.Vector3().crossVectors(dir, up).normalize();
    const up2 = new THREE.Vector3().crossVectors(right, dir);
    this.m.makeBasis(right, up2, dir.clone().negate());
    this.group.quaternion.setFromRotationMatrix(this.m);
    this.group.quaternion.multiply(this.qa.setFromEuler(this.euler.set(0, 0, Math.sin(u * Math.PI * 2) * 0.35 - this.steerSm * 0.5, 'YXZ')));
  }

  /** Träffad av ett vapen. Returnerar false om skölden tog smällen. */
  hit(side: number): boolean {
    if (this.koT > 0 || this.invuln > 0 || this.flight) return false;
    if (this.spGuard) {
      this.hitFlash = 0.8;
      return false;
    }
    if (this.shieldT > 0) {
      this.shieldT = 0;
      this.hitFlash = 0.8;
      return false;
    }
    this.spinT = 1.2;
    this.speed *= 0.55;
    this.kick += side * 7;
    this.hitFlash = 1;
    this.boosting = false;
    this.padBoost = 0;
    return true;
  }

  /** Körde in på en isfläck: ett varv runt och lite sladd, men inget stopp. */
  iceSpin(dir: number): void {
    if (this.koT > 0 || this.flight || this.slideT > 0 || this.spinT > 0) return;
    this.slideT = ICE_SPIN;
    this.slideDir = dir;
    this.speed *= 0.86;
    this.kick += dir * 4;
    this.boosting = false;
    this.padBoost = 0;
  }

  /** Störningsfält: farten sjunker, boosten bryts och styrningen hackar en stund. */
  glitchHit(): void {
    if (this.koT > 0 || this.flight) return;
    this.glitchT = 1.3;
    this.speed *= 0.8;
    this.boosting = false;
    this.padBoost = 0;
    this.energy = Math.max(0, this.energy - 0.25);
  }

  private lastHole: object | null = null;
  private lastHoleS = 0;

  /** Föll ned i ett hål/gap: återkommer vid givet läge. */
  private fall(back: number, x: number): void {
    this.lastFall = { s: this.s, x: this.x, speed: this.speed };
    this.koT = KO_TIME * 0.85;
    this.koFall = true;
    this.respawnS = this.s - back;
    this.respawnX = x;
    this.boosting = false;
    this.padBoost = 0;
    this.hitFlash = 1;
    this.inGap = false;
    this.airH = 0;
  }

  /** Prejad ur banan: flyger över kanten en stund och dyker sedan upp igen. */
  private knockOut(side: number): void {
    this.koT = KO_TIME;
    this.koSide = side;
    this.boosting = false;
    this.padBoost = 0;
    this.hitFlash = 1;
  }

  /** Autopilot (meny, efter målgång). */
  autopilotSteer(): number {
    return THREE.MathUtils.clamp(-this.x * 0.22 + Math.sin(this.t * 0.7) * 0.25, -1, 1);
  }

  update(
    dt: number,
    track: Track,
    steerIn: number,
    boostHeld: boolean,
    pads: ReadonlyArray<{ s: number; x: number }>,
    opts: { cruise?: number; drive?: boolean; brake?: boolean; scale?: number } = {},
  ): ShipUpdate {
    const res: ShipUpdate = { hitWall: false, padHit: false, boostStarted: false, knockedOut: false, respawned: false, landed: false, fell: false };
    this.t += dt;
    this.invuln = Math.max(0, this.invuln - dt);
    this.spawnFx = Math.max(0, this.spawnFx - dt);
    this.contactCd = Math.max(0, this.contactCd - dt);
    this.shieldT = Math.max(0, this.shieldT - dt);
    this.spinT = Math.max(0, this.spinT - dt);
    this.slideT = Math.max(0, this.slideT - dt);
    this.glitchT = Math.max(0, this.glitchT - dt);
    if (this.koT > 0) {
      this.koT -= dt;
      if (!this.koFall) this.x += this.koSide * 13 * Math.max(0, this.koT / KO_TIME) * dt;
      this.speed *= Math.exp(-dt * (this.koFall ? 1 : 2));
      this.s += this.speed * dt;
      this.boostK *= Math.exp(-dt * 4);
      if (this.koT <= 0) {
        this.koT = 0;
        this.x = 0;
        this.vx = 0;
        this.vxv = 0;
        this.kick = 0;
        this.speed = Math.max(this.speed, BASE_SPEED * 0.55);
        if (this.koFall) {
          this.koFall = false;
          this.s = this.respawnS;
          this.x = this.respawnX;
          this.speed = BASE_SPEED * 0.9;
        }
        this.invuln = 2.2;
        this.spawnFx = 1;
        this.hitFlash = 0;
        res.respawned = true;
      }
      return res;
    }
    const drive = opts.drive ?? true;
    if (this.flight) return this.updateFlight(dt, track, res, drive ? steerIn : 0);
    const k = track.curvatureAt(this.s);

    // boost
    this.padBoost = Math.max(0, this.padBoost - dt);
    this.padCd = Math.max(0, this.padCd - dt);
    const braking = !!opts.brake && drive;
    this.braking = braking;
    const wantBoost = drive && ((boostHeld && !braking && this.energy > 0.02) || this.spForceBoost) && this.spinT <= 0 && this.glitchT <= 0;
    if (wantBoost && !this.spInf && !this.spForceBoost) this.energy = Math.max(0, this.energy - dt * 0.34 * this.traits.boostDrain);
    else if (!wantBoost) this.energy = Math.min(1, this.energy + dt * (this.boosting ? 0 : 0.09 * this.traits.boostRegen * this.spRegen));
    if (braking) this.padBoost = 0;
    this.boosting = wantBoost || this.padBoost > 0;
    if (this.boosting && !this.wasBoosting) res.boostStarted = true;
    this.wasBoosting = this.boosting;
    this.boostK += ((this.boosting ? 1 : 0) - this.boostK) * Math.min(1, dt * (this.boosting ? 5 : 2.2));

    // fart
    this.slowT = Math.max(0, this.slowT - dt);
    const target = opts.cruise ?? (braking ? BASE_SPEED * 0.62 : (this.boosting ? BOOST_SPEED * this.speedK * this.traits.boostTop : BASE_SPEED * this.speedK * (opts.scale ?? 1) * (this.spinT > 0 ? 0.55 : 1) * (this.slowT > 0 ? 0.72 : 1)) * this.spTop);
    const acc = (this.speed < target ? (this.boosting ? 120 * this.traits.boostAcc : this.speed < BASE_SPEED * 0.88 ? 95 : 48 * this.traits.cruiseAcc) * this.accelK * this.spAcc : braking ? 170 : 40);
    this.speed += Math.sign(target - this.speed) * Math.min(Math.abs(target - this.speed), acc * dt);
    if (!drive && !opts.cruise) this.speed = 0;
    // lågan: broms → nästan släckt, gas/acceleration → full, boost → längst; träff/snurr → hackar
    const accelerating = this.speed < target - 2;
    this.thrTgt = !drive ? 0.35 : braking ? 0.12 : this.boosting ? 1.55 : accelerating ? 1.15 : 0.72;
    if (this.spinT > 0 || this.glitchT > 0) this.thrTgt *= Math.random() < 0.5 ? 0.2 : 1.1;
    if (res.boostStarted) this.thrKick = 0.7;

    // sidled
    if (this.inGap || this.freeAir || this.flight) steerIn *= Math.min(1, (this.freeAir ? 0.6 : 0.5) * this.traits.airSteer); // lite styrning i luften
    if (this.spinT > 0) steerIn = Math.sin(this.t * 11) * 0.5;
    else if (this.slideT > 0) steerIn = steerIn * 0.3 + this.slideDir * 0.35 * (this.slideT / ICE_SPIN);
    if (this.glitchT > 0) steerIn = steerIn * 0.55 + Math.sin(this.t * 17) * Math.sin(this.t * 5.3) * 0.6;
    this.steerSm += (steerIn - this.steerSm) * Math.min(1, dt * 14);
    // is: sämre grepp, mer glid och tröghet (bromsen hjälper fortfarande, men mindre)
    const ice = track.def?.theme === 'ice' && !this.inGap && !this.freeAir && !this.flight;
    const grip = braking ? (ice ? 1.3 : 1.6) : 1; // broms ger mycket bättre grepp i kurvor
    // isfläck: nästan inget grepp – styrningen tar dåligt och skeppet glider vidare
    const sl = this.inGap || this.freeAir ? 0 : this.slick;
    const latMax = (17 + this.speed * 0.045) * grip * this.handlingK * (ice ? 0.92 : 1) * this.spHand * (1 - 0.55 * sl);
    const tvx = this.steerSm * latMax - (k * this.speed * this.speed * CENT_K) / (grip * this.gripK * (ice ? 0.8 : 1) * (1 - 0.35 * sl));
    // andra ordningens svar (fjäder + dämpning): mjukt, med lätt tröghet och överslag, som en bubbla i ett vattenpass
    const W = (ice ? 4.6 : 6.5) * (1 - 0.55 * sl), Z = (ice ? 0.5 : 0.78) * (1 - 0.3 * sl);
    this.vxv += (W * W * (tvx - this.vx) - 2 * Z * W * this.vxv) * dt;
    this.vx += this.vxv * dt;
    // bromsladdning: att bromsa i en kurva fyller boostmätaren
    if (braking && Math.abs(k) > 0.004 && this.speed > BASE_SPEED * 0.5) this.energy = Math.min(1, this.energy + dt * 0.32);
    this.x += (this.vx + this.kick + this.wind) * dt;
    this.kick *= Math.exp(-dt * KICK_DECAY);
    this.hitCd = Math.max(0, this.hitCd - dt);
    this.hitFlash = Math.max(0, this.hitFlash - dt * 2.5);
    const LIMIT = track.halfAt(this.s) - 1.7;
    if ((this.inGap || this.freeAir) && Math.abs(this.x) > LIMIT) this.x = Math.sign(this.x) * LIMIT;
    this.scrape = 0;
    // hemliga vägen: räcket är ett hologram – spelaren glider rakt igenom (spelet byter till gränden)
    const open = this.secretOk && !this.fork ? track.wallOpen(this.s) : 0;
    const WL = open && Math.sign(this.x) === open ? LIMIT + 4 : LIMIT;
    if (!this.inGap && !this.freeAir && Math.abs(this.x) > WL) {
      const side = Math.sign(this.x);
      this.scrape = side;
      this.x = side * WL;
      const kickOut = this.kick * side;
      if (this.invuln <= 0 && this.shieldT <= 0 && !this.spNoKO && kickOut > 4 + this.stats.shield * 0.95) {
        this.kick = 0;
        this.knockOut(side);
        res.knockedOut = true;
        res.hitWall = true;
        return res;
      }
      if (this.vx * side > 0) { this.vx *= -0.25; this.vxv = 0; }
      if (kickOut > 0) this.kick *= -0.3;
      this.speed *= 1 - Math.min(0.5, dt * 2.8 * this.traits.wallLoss); // skrap
      if (this.hitCd <= 0 && this.shieldT > 0) {
        this.hitCd = 0.35; // skölden skyddar mot väggsmällen: studsa men ingen fartförlust
        this.hitFlash = 0.6;
      } else if (this.hitCd <= 0) {
        this.hitCd = 0.35;
        this.hitFlash = 1;
        this.slowT = 0.9;
        this.padBoost = 0;
        this.energy = Math.max(0, this.energy - 0.1);
        this.speed *= 1 - (0.3 - this.stats.shield * 0.014) * this.traits.wallLoss;
        res.hitWall = true;
      }
    }

    const prevS = this.s;
    this.s += this.speed * dt;

    // spärrar på vägen
    if (drive && !this.inGap && !this.freeAir && this.airH < 1.2 && this.invuln <= 0) {
      const br = track.barrierCross(prevS, this.s, this.x);
      if (br && this.hit(Math.sign(this.x - track.barrierX(br)) || 1)) res.hitWall = true;
    }
    // genväg: kör över rampen i högerfilen med god fart
    if (drive && !this.inGap && !this.freeAir && this.speed > 120) {
      const sk = track.skipCross(prevS, this.s, this.x);
      if (sk) {
        this.startFlight(track, sk);
        res.boostStarted = true;
        return res;
      }
    }
    // hopp (luftfärd) och hål
    if (drive) {
      const gap = track.gapAt(this.s);
      if (gap) {
        if (!this.inGap) {
          this.inGap = true;
          this.freeAir = false;
          if (this.speed < GAP_MIN * this.traits.gapMin && !this.spNoFall) {
            this.fall(track.wrap(this.s) - (gap.s0 - 30), 0);
            res.fell = true;
            return res;
          }
        }
        this.airH = 4 * gap.H * gap.u * (1 - gap.u);
        this.airSlope = (4 * gap.H * (1 - 2 * gap.u)) / gap.len;
      } else if (this.inGap) {
        this.inGap = false;
        this.airH = 0;
        this.airSlope = 0;
        res.landed = true;
      } else {
        // backkrön: lämnar du marken när vägen faller undan snabbare än tyngdkraften
        const inLoop = track.inLoop(this.s, 8);
        const gvy = inLoop ? 0 : track.pitchAt(this.s) * this.speed;
        if (inLoop) {
          // i en loop klistrar skeppet fast vid banan (ingen backkrön)
          this.freeAir = false;
          this.airH = 0;
          this.airSlope = 0;
        } else if (!this.freeAir && this.speed > 110 && (gvy - this.prevGvy) / Math.max(dt, 1e-3) < -FREE_G * 1.15) {
          this.freeAir = true;
          this.vy = this.prevGvy;
          this.airH = 0.01;
        }
        if (this.freeAir) {
          this.vy -= FREE_G * this.traits.airGrav * this.spGrav * dt;
          const rel = this.vy - gvy;
          this.airH += rel * dt;
          this.airSlope = rel / Math.max(60, this.speed);
          if (this.airH <= 0) {
            this.freeAir = false;
            this.airH = 0;
            this.airSlope = 0;
            if (rel < -28) {
              res.landed = true;
              this.speed *= 1 - 0.03 * this.traits.landLoss;
            }
          }
        }
        this.prevGvy = gvy;
        const hole = this.freeAir ? null : track.holeAt(this.s, this.x);
        if (hole) {
          // andra fallet i rad i samma hål: kom tillbaka efter hålet, så att ingen fastnar. Fallen kostar mer tid än hålet är långt.
          const again = this.lastHole === hole && this.s - this.lastHoleS < track.length / 2;
          this.lastHole = again ? null : hole;
          this.lastHoleS = this.s;
          this.fall(track.wrap(this.s) - (again ? hole.s1 + 6 : hole.s0 - 35), -hole.side * 5);
          res.fell = true;
          return res;
        }
      }
    }

    // boostplattor
    if (this.padCd <= 0 && drive) {
      const w = track.wrap(this.s);
      for (const p of pads) {
        let d = p.s - w;
        if (d > track.length / 2) d -= track.length;
        if (d < -track.length / 2) d += track.length;
        if (Math.abs(d) < 9 + this.speed * dt && Math.abs(this.x - p.x) < 5.5) {
          this.padBoost = 1.7;
          this.padCd = 1.2;
          this.energy = Math.min(1, this.energy + 0.12 * this.traits.padEnergy);
          res.padHit = true;
          break;
        }
      }
    }
    void prevS;
    return res;
  }

  /** Placera 3D-objekten från aktuellt läge. */
  place(track: Track): Frame {
    const f = track.frameAt(this.s, this.frame);
    const bob = Math.sin(this.t * 2.3) * 0.12 + Math.sin(this.t * 5.1) * 0.03;
    const k = track.curvatureAt(this.s);
    this.tmp.copy(f.pos).addScaledVector(f.right, this.x).addScaledVector(f.up, HOVER + bob);
    let lift = 0;
    let ko = 0;
    if (this.koT > 0) {
      ko = 1 - this.koT / KO_TIME;
      lift = this.koFall ? -ko * ko * 90 : Math.sin(Math.PI * Math.min(1, ko * 1.15)) * 7;
      this.tmp.addScaledVector(f.up, lift);
    }
    if (this.airH > 0) this.tmp.addScaledVector(f.up, this.airH);
    this.group.position.copy(this.tmp);
    this.m.makeBasis(f.right, f.up, this.tmp2.copy(f.tan).negate());
    this.q.setFromRotationMatrix(this.m);
    const yaw = -Math.atan2(this.vx, Math.max(40, this.speed)) * 1.6 + (this.spinT > 0 ? (1 - this.spinT / 1.2) * Math.PI * 4 : 0) + (this.slideT > 0 ? this.slideDir * (1 - (this.slideT / ICE_SPIN) ** 2) * Math.PI * 2 : 0);
    const roll = -this.steerSm * 0.5 - k * 9 * (this.speed / BASE_SPEED) + Math.sin(this.t * 1.7) * 0.035 + this.hitFlash * Math.sin(this.t * 60) * 0.12;
    const pitch = -this.boostK * 0.06 + Math.sin(this.t * 2.1 + 1) * 0.015 + (this.airH > 0 ? Math.atan(this.airSlope) : 0);
    this.qa.setFromEuler(this.euler.set(pitch, yaw, roll, 'YXZ'));
    if (ko > 0) this.qa.premultiply(new THREE.Quaternion().setFromAxisAngle(f.tan, this.koFall ? ko * 2 : -this.koSide * ko * 9)); // trillar
    this.q.multiply(this.qa);
    this.group.quaternion.copy(this.q);
    if (this.flight) this.placeFlight();
    this.shieldMesh.visible = this.shieldT > 0 && (this.shieldT > 1.5 || Math.floor(this.t * 10) % 2 === 0);
    {
      const on = this.spT > 0 ? 1 : this.spAfter > 0 ? 0.35 : 0;
      this.spMesh.visible = on > 0;
      if (on > 0) {
        const u = (this.spMesh.material as THREE.ShaderMaterial).uniforms;
        u.color.value.setHex(this.spColor);
        const fade = this.spT > 0 ? Math.min(1, this.spT / 0.4) : 1;
        u.opacity.value = (0.85 + Math.sin(this.t * 9) * 0.15) * on * fade;
        u.time.value = this.t;
      }
      this.spJamPulse = Math.max(0, this.spJamPulse - 0.03);
    }
    if (this.shieldMesh.visible) (this.shieldMesh.material as THREE.MeshBasicMaterial).opacity = 0.2 + Math.sin(this.t * 6) * 0.06;
    // blink efter återkomst + ljusstråle
    const blink = this.invuln > 0 ? Math.floor(this.t * 16) % 2 === 0 : true;
    this.group.visible = blink;
    this.underglow.visible = blink && this.koT <= 0 && this.airH < 1.2;
    const bm = this.beam.material as THREE.MeshBasicMaterial;
    this.beam.visible = this.spawnFx > 0;
    if (this.beam.visible) {
      const u = this.spawnFx; // 1 → 0
      bm.opacity = Math.min(1, u * 1.6) * 0.7;
      const h = 40 * u + 2;
      this.beam.scale.set(0.4 + (1 - u) * 1.4, h, 0.4 + (1 - u) * 1.4);
      this.beam.position.set(0, h / 2 - 1, 0);
      this.beam.quaternion.copy(this.group.quaternion).invert().multiply(this.beamQ.setFromUnitVectors(this.tmp2.set(0, 1, 0), f.up));
    }

    // motorflamma
    // fjädrande gaspådrag: snabbt upp, lite långsammare ner
    const dtF = Math.min(0.05, Math.max(0, this.t - (this.lastFlameT ?? this.t)));
    this.lastFlameT = this.t;
    this.thr += (this.thrTgt - this.thr) * Math.min(1, dtF * (this.thrTgt > this.thr ? 9 : 4.5));
    this.thrKick *= Math.exp(-dtF * 4);
    const pw = this.thr + this.thrKick;
    this.flameScroll += dtF * (5 + pw * 9);
    this.dressing?.skin?.update(dtF, this.t, pw, this.steerSm * 2, this.speed / BASE_SPEED);
    // svänghjulen rullar med farten (taket hindrar att de ser ut att snurra baklänges)
    for (const w of this.wheels) w.rotation.x = (w.rotation.x - dtF * Math.min(13, 1 + (this.speed / BASE_SPEED) * 8)) % (Math.PI * 2);
    for (const r of this.rotors) r.rotation.z = (r.rotation.z - dtF * (0.5 + Math.min(1.4, this.speed / BASE_SPEED) * 1.3 + Math.min(1, this.boostK) * 5)) % (Math.PI * 2);
    if (this.fire) {
      const to = this.boosting ? 1 : 0;
      this.fireOpen += Math.max(-dtF * 3, Math.min(dtF * 1.8, to - this.fireOpen));
      updatePipeFire(this.fire, this.fireOpen, this.t);
    }
    if (this.shards.length) {
      this.shardOpen += (Math.min(1, this.boostK) - this.shardOpen) * Math.min(1, dtF * 5);
      driftShards(this.shards, this.shardOpen, this.t);
    }
    // ojämnt fladder: två brusande frekvenser, kraftigare ju mer gas
    const fl = 1 + (Math.sin(this.t * 37 + this.flameSeed) * 0.5 + Math.sin(this.t * 71.3 + this.flameSeed * 2) * 0.35 + Math.sin(this.t * 13.1) * 0.15) * 0.09 * (0.5 + pw);
    const len = (0.35 + pw * 1.75 + (this.speed / BASE_SPEED) * 0.35) * fl;
    const col = this.flameCol;
    const fu = this.flameMat.uniforms;
    fu.time.value = this.t + this.flameSeed;
    fu.boost.value = this.boostK;
    fu.power.value = pw;
    fu.scroll.value = this.flameScroll;
    if (this.glowPick === 'rainbow') col.setHSL((this.t * 0.12) % 1, 1, 0.55);
    else col.setHex(this.baseGlow);
    col.lerp(BOOST_COL, this.boostK);
    if (this.braking) col.setHex(0xff2b4a);
    this.flames.forEach((f2, i) => {
      const own = 1 + Math.sin(this.t * 29 + i * 2.1 + this.flameSeed) * 0.05 * pw;
      const w = (0.72 + pw * 0.3) * own;
      const js = this.jetScale[i] ?? 1;
      f2.scale.set(w * js, w * js, len * own * (js < 1 ? 0.7 : 1));
    });
    this.flameGlow.forEach((sp, i) => {
      (sp.material as THREE.SpriteMaterial).color.copy(col);
      sp.scale.setScalar((0.35 + pw * 0.6 + this.boostK * 0.5) * fl * (this.jetScale.length ? Math.min(0.9, this.jetScale[i]) : 1));
    });

    // ljuspöl
    this.m.makeBasis(f.right, f.tan, f.up);
    this.m.setPosition(this.tmp2.copy(f.pos).addScaledVector(f.right, this.x).addScaledVector(f.tan, -this.wet * 3.2).addScaledVector(f.up, 0.12));
    this.m.scale(this.tmp3.set(1 + this.wet * 0.25, 1 + this.wet * 1.1, 1));
    this.underglow.matrix.copy(this.m);
    const mat = this.underglow.material as THREE.MeshBasicMaterial;
    mat.color.copy(col);
    mat.opacity = 0.4 + this.boostK * 0.35 + this.wet * 0.3;
    return f;
  }
}
