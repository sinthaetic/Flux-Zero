import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildShipModel, formReady, movingParts, driftShards, makePipeFire, updatePipeFire, registerShipMat, type ShipDef } from './shipmodels';
import { dress, lookKey, type Dressing, type Look } from './looks';
import { glowTexture } from './ship';

/**
 * FÖRHANDSVERSION: filmisk skeppsstudio för skeppsvalet. Skeppet svävar över ett blankt, mörkt golv
 * (spegling + kontaktskugga), snurrar sakta och belyses som i en produktfilm: varm nyckel, kall fyllnad,
 * två kantljus i skeppets egna färger och en mjuk topp. En glödande ring i golvet tar skeppets glödfärg.
 */
const PCT = 0.95;
/** scenens radie: rymmer det största skeppet (KESTREL ≈ 4.1) */
const STAGE_R = 3.45;

export class ShipStudio {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(22, 1, 0.1, 300);
  readonly env: THREE.Texture;
  private holder = new THREE.Group();
  private mirror = new THREE.Group();
  private model: THREE.Group | null = null;
  private dressing: Dressing | null = null;
  private mirrorModel: THREE.Object3D | null = null;
  private defId = '';
  private radius = 4.5;
  private radiusTarget = 4.5;
  private height = 1.2;
  stats = { max: 0, p90: 0, p95: 0, p98: 0 };
  private heightTarget = 1.2;
  private t = 0;
  private rimA: THREE.DirectionalLight;
  private rimB: THREE.DirectionalLight;
  private floorMat: THREE.ShaderMaterial;
  private backMat: THREE.ShaderMaterial;
  private motes: THREE.Points;
  private moteMat: THREE.PointsMaterial;
  private glowCol = new THREE.Color();
  private accCol = new THREE.Color();

  constructor(renderer: THREE.WebGLRenderer) {
    const pm = new THREE.PMREMGenerator(renderer);
    this.env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    const sc = this.scene;
    sc.background = new THREE.Color(0x020306);

    // bakgrund: kupol med mörk gradient och svag horisontglöd i skeppets färg
    this.backMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { glow: { value: new THREE.Color(0x19e6ff) }, t: { value: 0 } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform vec3 glow; uniform float t; varying vec3 vP;
        void main(){
          float h = vP.y;
          vec3 top = vec3(0.004,0.006,0.014), hor = vec3(0.02,0.024,0.04);
          vec3 c = mix(hor, top, smoothstep(0.0, 0.6, h));
          c = mix(c, vec3(0.002,0.0025,0.004), smoothstep(0.0, -0.25, h));
          c += glow * 0.07 * exp(-abs(h - 0.02) * 14.0);
          // svaga, långsamma ljusstrimmor bakom skeppet (som strålkastare i rök)
          float a = atan(vP.x, vP.z);
          float beams = pow(max(0.0, sin(a * 3.0 + t * 0.15)), 18.0) * smoothstep(0.55, 0.05, h) * smoothstep(-0.05, 0.1, h);
          c += glow * beams * 0.05;
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    const back = new THREE.Mesh(new THREE.SphereGeometry(80, 48, 24), this.backMat);
    sc.add(back);

    // golv: mörkt och blankt; halvgenomskinligt så att den speglade kopian under syns som reflex
    this.floorMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { glow: { value: new THREE.Color(0x19e6ff) }, t: { value: 0 } },
      vertexShader: 'varying vec2 vU; void main(){ vU = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform vec3 glow; uniform float t; varying vec2 vU;
        void main(){
          float r = length(vU);
          float refl = 0.2 * smoothstep(7.0, 1.5, r);            // spegling syns nära skeppet
          vec3 c = vec3(0.006,0.007,0.011);
          float ring = exp(-pow((r - 4.6) * 7.0, 2.0));          // glödande ring
          float ring2 = exp(-pow((r - 4.95) * 22.0, 2.0)) * 0.5;
          float puls = 0.75 + 0.25 * sin(t * 1.4 - r * 0.6);
          c += glow * (ring * 0.55 + ring2 * 0.7) * puls;
          // fint rutnät som tonar ut
          vec2 g = abs(fract(vU * 0.5) - 0.5);
          float grid = smoothstep(0.49, 0.5, max(g.x, g.y)) * smoothstep(9.0, 4.0, r) * 0.12;
          c += glow * grid * 0.25;
          float a = mix(1.0 - refl, 1.0, smoothstep(10.0, 16.0, r)) * smoothstep(38.0, 20.0, r);
          gl_FragColor = vec4(c, a);
        }`,
    });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 96), this.floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.renderOrder = 2;
    sc.add(floor);
    // kontaktskugga
    const sh = document.createElement('canvas');
    sh.width = sh.height = 128;
    const g = sh.getContext('2d')!;
    const grd = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    grd.addColorStop(0, 'rgba(0,0,0,0.85)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(9, 11),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sh), transparent: true, depthWrite: false }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.01;
    shadow.renderOrder = 3;
    sc.add(shadow);

    // ljus: nyckel, fyllnad, två färgade kantljus, topp
    const key = new THREE.DirectionalLight(0xfff1e0, 2.8);
    key.position.set(6, 7, 5);
    const fill = new THREE.DirectionalLight(0x9fb8ff, 0.45);
    fill.position.set(-7, 3, 4);
    this.rimA = new THREE.DirectionalLight(0xff2bd6, 4);
    this.rimA.position.set(-6, 3, -8);
    this.rimB = new THREE.DirectionalLight(0x19e6ff, 4);
    this.rimB.position.set(7, 2.5, -7);
    const top = new THREE.DirectionalLight(0xffffff, 0.8);
    top.position.set(0, 10, 0);
    const hemi = new THREE.HemisphereLight(0x6070a0, 0x050608, 0.35);
    // spegelvärlden får samma ljus (speglat i y) så att reflexen ser rätt ut
    for (const l of [key, fill, this.rimA, this.rimB, top]) sc.add(l);
    sc.add(hemi);

    this.mirror.scale.y = -1;
    sc.add(this.holder, this.mirror);

    // svävande dammkorn i ljuset
    const N = 160;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const a = Math.random() * Math.PI * 2, r = 2 + Math.random() * 12;
      pos.set([Math.cos(a) * r, 0.3 + Math.random() * 6, Math.sin(a) * r], i * 3);
    }
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.moteMat = new THREE.PointsMaterial({ size: 0.035, color: 0x88ccff, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending });
    this.motes = new THREE.Points(mg, this.moteMat);
    sc.add(this.motes);
  }

  private wheels: THREE.Object3D[] = [];
  private shards: THREE.Object3D[][] = [];
  private rotors: THREE.Object3D[] = [];
  private fires: THREE.InstancedMesh[] = [];
  private setShip(def: ShipDef, look: Look | null): void {
    const key = def.id + '#' + lookKey(look) + (formReady(look?.form) ? '' : '…'); // byggs om när formens modell har kommit
    if (this.defId === key) return;
    this.defId = key;
    if (this.model) this.holder.remove(this.model);
    if (this.mirrorModel) this.mirror.remove(this.mirrorModel);
    const m = buildShipModel(def, look?.form);
    // mät skeppet fristående (innan det hängs på den vridna och pop-skalade hållaren),
    // annars varierar storlek och mittpunkt beroende på var animationen råkar vara
    m.group.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(m.group);
    const c = b.getCenter(new THREE.Vector3());
    m.group.position.set(-c.x, -b.min.y, -c.z);
    // skeppets "snurrcylinder": största avstånd från vridaxeln + höjd, så att
    // inramningen blir lika oavsett hur skeppet råkar vara vänt
    m.group.updateMatrixWorld(true);
    // tunna utstickare (pitotrör, antenner, nålnosar) ska inte styra zoomen:
    // använd en hög percentil av avståndet från vridaxeln i stället för max
    const ds: number[] = [];
    const v = new THREE.Vector3();
    m.group.traverse((o) => {
      const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
      const pos = g?.attributes?.position;
      if (!pos) return;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        ds.push(Math.hypot(v.x, v.z));
      }
    });
    ds.sort((a, b) => a - b);
    const rh = ds.length ? ds[Math.floor(ds.length * PCT)] : 0;
    this.stats = { max: ds[ds.length - 1] ?? 0, p90: ds[Math.floor(ds.length * 0.9)] ?? 0, p95: ds[Math.floor(ds.length * 0.95)] ?? 0, p98: ds[Math.floor(ds.length * 0.98)] ?? 0 };
    this.radiusTarget = rh || 3;
    this.heightTarget = b.max.y - b.min.y;
    if (!this.model) { this.radius = this.radiusTarget; this.height = this.heightTarget; }
    // utseende (skin + lack) – byggs i skeppets egna koordinater
    const wrap = new THREE.Group();
    wrap.position.copy(m.group.position);
    m.group.position.set(0, 0, 0);
    wrap.add(m.group);
    this.dressing?.dispose();
    wrap.updateMatrixWorld(true);
    this.dressing = dress(m.group, wrap, m.engines, look, glowTexture(), registerShipMat, def);
    const fire = makePipeFire(m.group, look?.form);
    if (fire) wrap.add(fire);
    this.model = wrap;
    this.holder.add(wrap);
    this.mirrorModel = wrap.clone(true);
    this.mirror.add(this.mirrorModel);
    const both = [wrap, this.mirrorModel];
    this.wheels = both.flatMap((o) => movingParts(o, 'spin'));
    this.rotors = both.flatMap((o) => movingParts(o, 'rotor'));
    this.fires = both.flatMap((o) => movingParts(o, 'fire')) as THREE.InstancedMesh[];
    this.shards = both.map((o) => movingParts(o, 'drift'));
    this.glowCol.set(this.dressing.glow ?? def.glow);
    this.accCol.set(def.accent);
    this.rimA.color.copy(this.accCol);
    // mörka/matta lacker: kantljuset tar lackens glödfärg och dämpas, annars blir svart lack lila
    const lk = this.dressing.lack;
    if (lk) this.rimA.color.copy(this.glowCol);
    this.rimA.intensity = lk && lk.mat[3] ? 1.6 : 4;
    this.rimB.color.copy(this.glowCol);
    (this.floorMat.uniforms.glow.value as THREE.Color).copy(this.glowCol);
    (this.backMat.uniforms.glow.value as THREE.Color).copy(this.accCol);
    this.moteMat.color.copy(this.glowCol).lerp(new THREE.Color(0xffffff), 0.5);
  }

  /** pop: 0–1 när ett nytt skepp väljs (kort skalning). */
  update(dt: number, def: ShipDef, pop: number, w: number, h: number, look: Look | null = null): void {
    this.setShip(def, look);
    this.t += dt;
    for (const w of this.wheels) w.rotation.x -= dt * 1.2;
    for (const r of this.rotors) r.rotation.z -= dt * 0.8;
    for (const f of this.fires) updatePipeFire(f, Math.max(0, Math.sin(this.t * 0.5) * 1.6 - 0.6), this.t);
    // skärvorna öppnar sig då och då i samma takt som skinnen visar sin boost
    for (const s of this.shards) driftShards(s, Math.pow(Math.max(0, Math.sin(this.t * 0.5)), 6), this.t);
    const t = this.t;
    const k = Math.min(1, dt * 3);
    this.radius += (this.radiusTarget - this.radius) * k;
    this.height += (this.heightTarget - this.height) * k;
    const yaw = 0.6 + t * 0.32; // långsam vridning
    const hover = 0.55 + Math.sin(t * 1.3) * 0.06;
    const s = 0.55 + 0.45 * pop;
    for (const grp of [this.holder, this.mirror]) {
      grp.rotation.set(Math.sin(t * 0.9) * 0.025, yaw, Math.sin(t * 1.1) * 0.03);
      grp.position.y = grp === this.holder ? hover : -hover;
      grp.scale.set(s, grp === this.holder ? s : -s, s);
    }
    // gas som andas, med en boost då och då så att skinnen visar vad de gör
    this.dressing?.skin?.update(dt, t, 0.55 + Math.sin(t * 0.8) * 0.2 + Math.pow(Math.max(0, Math.sin(t * 0.5)), 10) * 0.8, Math.sin(t * 0.5) * 0.4, 0.4);
    this.floorMat.uniforms.t.value = t;
    this.backMat.uniforms.t.value = t;
    this.motes.rotation.y = t * 0.03;
    // kameran: låg vinkel, andas sakta in och ut
    const cam = this.camera;
    // avstånd så att skeppet får plats i den fria ytan bredvid/ovanför menypanelen
    const wide = w / h > 1.1;
    const tv = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const fit = wide ? Math.min(tv * 0.9, tv * (w / h) * 0.45) : Math.min(tv * 0.6, tv * (w / h));
    // cylinderns närmaste kant ligger radius närmare kameran: lägg till den
    // fast scen: samma kameraavstånd för alla skepp, så att golv och ring aldrig
    // zoomar – skeppen visas i sin verkliga storlek i förhållande till varandra
    const r = STAGE_R;
    const R = (r * 0.87) / fit + r * 0.5;
    const ca = 0.35 + Math.sin(t * 0.13) * 0.12;
    const el = 0.3 + Math.sin(t * 0.17) * 0.03; // konstant betraktningsvinkel uppifrån
    const cy = hover + 0.7;
    cam.position.set(Math.sin(ca) * Math.cos(el) * R, cy + Math.sin(el) * R, Math.cos(ca) * Math.cos(el) * R);
    cam.lookAt(0, cy - r * 0.08, 0);
    cam.aspect = w / h;
    // skeppet hamnar bredvid/ovanför menypanelen
    if (wide) cam.setViewOffset(w, h, -w * 0.22, 0, w, h);
    else cam.setViewOffset(w, h, 0, h * 0.22, w, h);
    cam.updateProjectionMatrix();
  }
}
