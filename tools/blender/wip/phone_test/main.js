import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

// ---- rörelseoskärpa från kamerans rörelse: varje pixels världsposition (ur djupet) projiceras med förra
// bildens kamera; skillnaden är hur pixeln rört sig på skärmen, och bilden suddas längs den sträckan.
// Skeppen åker med kameran och maskas bort så att de förblir skarpa.
class MotionBlurPass extends Pass {
  constructor() {
    super();
    this.mat = new THREE.ShaderMaterial({
      uniforms: { tColor: { value: null }, tDepth: { value: null }, tMask: { value: null },
        invVP: { value: new THREE.Matrix4() }, prevVP: { value: new THREE.Matrix4() }, shutter: { value: 0.5 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `uniform sampler2D tColor, tDepth, tMask; uniform mat4 invVP, prevVP; uniform float shutter; varying vec2 vUv;
        void main(){
          vec4 base = texture2D(tColor, vUv);
          if (shutter <= 0.0 || texture2D(tMask, vUv).r > 0.5) { gl_FragColor = base; return; }
          float d = texture2D(tDepth, vUv).x;
          vec4 w = invVP * vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); w /= w.w;
          vec4 p = prevVP * w; vec2 prevUv = p.xy / p.w * 0.5 + 0.5;
          vec2 vel = (vUv - prevUv) * shutter;
          float L = length(vel); if (L > 0.04) vel *= 0.04 / L;
          if (L < 0.0008) { gl_FragColor = base; return; }
          vec4 acc = base; float n = 1.0;
          for (int i = 1; i < 10; i++) {
            vec2 q = vUv + vel * (float(i) / 9.0 - 0.5);
            if (texture2D(tMask, q).r > 0.5) continue;
            acc += texture2D(tColor, q); n += 1.0;
          }
          gl_FragColor = acc / n;
        }`,
      depthTest: false, depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.mat);
  }
  render(renderer, writeBuffer, readBuffer) {
    this.mat.uniforms.tColor.value = readBuffer.texture; this.mat.uniforms.tDepth.value = readBuffer.depthTexture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.quad.render(renderer);
  }
}

{
  const $ = (id) => document.getElementById(id);
  const FILES = [['suncoast.gltf.json', 5944212], ['mammoth.gltf.json', 1835147], ['lans2.gltf.json', 1162657],
    ['sky_1k.hdr.json', 1913503], ['overcast_1k.hdr.json', 1594435]];
  const TOTAL = FILES.reduce((a, f) => a + f[1], 0);
  const got = {};
  const progress = () => {
    const n = Object.values(got).reduce((a, b) => a + b, 0);
    $('prog').firstElementChild.style.width = Math.min(100, (n / TOTAL) * 100) + '%';
    $('note').textContent = `Laddar ${(n / 1e6).toFixed(1)} av ${(TOTAL / 1e6).toFixed(0)} MB`;
  };
  async function fetchBuf(name) {
    const res = await fetch(name);
    if (!res.ok) throw new Error(name + ' ' + res.status);
    const reader = res.body.getReader(); const parts = []; got[name] = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); got[name] += value.length; progress(); }
    const out = new Uint8Array(got[name]); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
    return out.buffer;
  }

  // ---- renderare, scen, kamera
  const r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.75;
  r.shadowMap.enabled = true; r.info.autoReset = false;
  document.body.prepend(r.domElement);
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(55, 1, 1.0, 3000);
  const sun = new THREE.DirectionalLight(0xfff2dd, 2.2);
  sun.position.set(-40, 60, -60); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.06;
  Object.assign(sun.shadow.camera, { left: -90, right: 90, top: 90, bottom: -90, near: 1, far: 300 });
  scene.add(sun, sun.target);
  const BLACK = new THREE.Color(0);

  const S = { wet: false, follow: true, q: 'high', shadows: true, bloom: true, paused: false, slow: false, blur: true, empty: false };
  const roadMats = []; const ships = []; let skyDry, skyWet, refl, comp, bloomPass, blurPass;
  const maskRT = new THREE.WebGLRenderTarget(16, 16); const WHITE = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const prevVP = new THREE.Matrix4(), curVP = new THREE.Matrix4(), prevCamPos = new THREE.Vector3();

  function size() {
    const dpr = Math.min(window.devicePixelRatio || 1, S.q === 'high' ? 2 : S.q === 'mid' ? 1.5 : 1);
    r.setPixelRatio(dpr); r.setSize(innerWidth, innerHeight, false);
    cam.aspect = innerWidth / innerHeight;
    cam.fov = cam.aspect < 1 ? 70 : 52; cam.updateProjectionMatrix();
    if (comp) { comp.setPixelRatio(dpr); comp.setSize(innerWidth, innerHeight); maskRT.setSize(Math.round(innerWidth * dpr / 2), Math.round(innerHeight * dpr / 2));
      // glöden räknas i full upplösning (standard är halv): tunna neonrör blinkar annars när de rör sig
      if (S.q !== 'low') bloomPass.setSize(innerWidth * dpr * 2, innerHeight * dpr * 2); }
    if (refl) { const k = S.q === 'low' ? 1.5 : 1; refl.getRenderTarget().setSize(Math.round(innerWidth * dpr / k), Math.round(innerHeight * dpr / k)); }
  }

  function setWeather() {
    const w = S.wet ? 1 : 0;
    const sky = S.wet ? skyWet : skyDry;
    scene.background = sky; scene.environment = sky;
    scene.environmentIntensity = scene.backgroundIntensity = S.wet ? 0.35 : 0.6;
    sun.intensity = S.wet ? 0.25 : 2.2;
    r.toneMappingExposure = S.wet ? 0.5 : 0.75;
    for (const m of roadMats) { m.roughness = m.userData.r * (1 - 0.72 * w); m.color.copy(m.userData.c).multiplyScalar(1 - 0.35 * w); }
    refl.visible = S.wet;
    bloomPass.strength = S.wet ? 0.22 : 0.12;
    $('wet').setAttribute('aria-pressed', S.wet); $('wet').textContent = S.wet ? 'Regn: på' : 'Regn';
  }

  function makeReflector() {
    const shader = {
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
      vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW;
        void main(){ vUv = textureMatrix * vec4(position,1.0); vW = (modelMatrix*vec4(position,1.0)).xyz; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `uniform sampler2D tDiffuse; varying vec4 vUv; varying vec3 vW;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
          return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
        void main(){
          vec2 p = vW.xz * 0.12; float f = 0.5*n(p) + 0.25*n(p*2.1) + 0.125*n(p*4.3) + 0.0625*n(p*8.7);
          float puddle = smoothstep(0.5, 0.56, f);
          float k = 0.18 + 0.82 * puddle;
          vec4 uv = vUv; uv.xy += (n(vW.xz*vec2(2.0,0.4))-0.5) * 0.005 * uv.w * (1.0 - puddle);
          vec2 sc = uv.xy / uv.w; vec2 px = vec2(0.004, 0.006);
          vec3 c = texture2D(tDiffuse, sc).rgb * 0.4 + (texture2D(tDiffuse, sc + px).rgb + texture2D(tDiffuse, sc - px).rgb
                 + texture2D(tDiffuse, sc + vec2(px.x, -px.y)).rgb + texture2D(tDiffuse, sc - vec2(px.x, -px.y)).rgb) * 0.15;
          gl_FragColor = vec4(c * k, 1.0);
        }`,
    };
    const rf = new Reflector(new THREE.PlaneGeometry(24, 220), { textureWidth: 512, textureHeight: 1024, shader, clipBias: 0.003, multisample: 4 });
    rf.material.blending = THREE.AdditiveBlending; rf.material.transparent = true; rf.material.depthWrite = false;
    rf.rotation.x = -Math.PI / 2; rf.position.set(0, 0.02, -40);
    const getRC = rf.getReflectionCamera.bind(rf);
    rf.getReflectionCamera = (c) => { const rc = getRC(c); rc.layers.set(1); return rc; };
    const ob = rf.onBeforeRender;
    rf.onBeforeRender = (a, s, c) => { const bg = scene.background, env = scene.environment; scene.background = BLACK; scene.environment = null; ob.call(rf, a, s, c); scene.background = bg; scene.environment = env; };
    return rf;
  }

  function prepMesh(o) {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    const m = o.material;
    // ytor som ligger tätt på andra (vägmålning, galler, boostplattor): dra fram dem i djupled, annars z-fighting (randigt flimmer)
    if (/line_|grate|hazard|neon_|glow_|tech_panel/.test(m.name)) { m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -4; }
    // enkelsidigt utom glas och löv: baksidor som ritas genom tunna ytor flimrar också
    if (!/glass|leaf|holo/.test(m.name)) m.side = THREE.FrontSide;
    const an = r.capabilities.getMaxAnisotropy();
    for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap']) if (m[k]) m[k].anisotropy = an;
    m.emissiveIntensity *= 0.6;
    if (m.emissiveIntensity > 0.5) { o.layers.enable(1); o.castShadow = false; }
    if (/asphalt|concrete|dark_metal|steel/.test(m.name)) { m.userData.r = m.roughness; m.userData.c = m.color.clone(); roadMats.push(m); }
    if (m.name === 'fz_asphalt' && m.normalScale) m.normalScale.setScalar(0.25);
  }

  // ---- kameror: följ skeppet bakifrån, eller långsam svepning
  const t0 = performance.now(); let simT = 0, prevT = t0;
  const fade = document.createElement('div'); fade.style.cssText = 'position:fixed;inset:0;background:#000;pointer-events:none;opacity:0;z-index:1';
  document.body.appendChild(fade);
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
  function place(time) {
    const L = 150, speed = 26;                     // bron z 55 → −95, loopar
    const s = ((time * speed) % L);
    const z = 50 - s;
    // svart övertoning runt hoppet till brons början, så det blir ett klipp och inte ett ryck
    const edge = Math.min(s, L - s) / speed;   // sekunder till/från hoppet
    fade.style.opacity = S.follow ? Math.max(0, 1 - edge / 0.35).toFixed(3) : 0;
    ships[0].position.set(-5 + Math.sin(time * 0.6) * 2.5, 1.1 + Math.sin(time * 3) * 0.08, z - 22);
    ships[1].position.set(5 + Math.sin(time * 0.5 + 1) * 2.5, 1.1 + Math.sin(time * 3.4) * 0.08, z - 6);
    ships[0].rotation.z = -Math.cos(time * 0.6) * 0.12; ships[1].rotation.z = -Math.cos(time * 0.5 + 1) * 0.12;
    if (S.follow) {
      const tgt = ships[1].position;
      const want = new THREE.Vector3(tgt.x * 0.6, 4.2, tgt.z + 13);
      const jump = camPos.distanceTo(want) > 20;            // ny varv: hoppa direkt, inte glida
      if (jump) camPos.copy(want); else camPos.x += (want.x - camPos.x) * 0.08, camPos.y = want.y, camPos.z = want.z;
      cam.position.copy(camPos);
      camLook.x += ((tgt.x * 0.8) - camLook.x) * (jump ? 1 : 0.08); camLook.set(camLook.x, 1.6, tgt.z - 10);
      cam.lookAt(camLook);
    } else {
      const a = time * 0.15;
      cam.position.set(Math.sin(a) * 45, 14 + Math.sin(a * 0.7) * 6, -20 + Math.cos(a) * 60);
      cam.lookAt(0, 2, -25);
    }
  }

  // ---- bildfrekvens: medel över 2 s, lägsta (1 % sämsta), draw calls, trianglar
  const frames = []; let last = performance.now(), lastShow = 0;
  const ft = $('ft'), fg = ft.getContext('2d');
  function drawFt(win) {
    // varje stapel = en bildruta; grön linje = 16,7 ms (60 fps). Jämna staplar = mjukt, taggigt = ryckigt
    fg.clearRect(0, 0, 240, 44);
    fg.strokeStyle = 'rgba(80,255,160,.6)'; fg.beginPath(); fg.moveTo(0, 44 - 16.7); fg.lineTo(240, 44 - 16.7); fg.stroke();
    win.forEach((d, i) => { const off = Math.abs(d - 16.7) > 4; fg.fillStyle = off ? '#ff2f9a' : '#3cf0ff'; fg.fillRect(i * 2, 44 - Math.min(44, d), 1.5, Math.min(44, d)); });
    const bad = win.filter((d) => Math.abs(d - 16.7) > 4).length;
    $('ftl').textContent = `ojämna bildrutor: ${bad} av ${win.length}`;
  }
  function stats(now) {
    frames.push(now - last); last = now;
    if (frames.length > 240) frames.shift();
    if (now - lastShow < 500) return; lastShow = now;
    const win = frames.slice(-120); const avg = win.reduce((a, b) => a + b, 0) / win.length;
    const worst = [...win].sort((a, b) => b - a)[Math.floor(win.length * 0.05)] || avg;
    drawFt(win);
    $('fps').innerHTML = `${Math.round(1000 / avg)} <small>fps</small>`;
    $('sub').textContent = `sämsta ${Math.round(1000 / worst)} fps · ${r.info.render.calls} anrop · ${Math.round(r.info.render.triangles / 1000)}k tri · ${r.getPixelRatio()}x`;
  }

  // ---- fånga: 9 bildrutor i rad av ett litet område runt där du trycker, i full upplösning, som ett 3×3-rutnät
  const CAP = 9, BOX = 140;          // område i CSS-pixlar
  let cap = null;
  function grab() {
    if (!cap || cap.n >= CAP) return;
    const d = r.getPixelRatio(), w = Math.round(BOX * d);
    const sx = Math.round(cap.x * d - w / 2), sy = Math.round(cap.y * d - w / 2);
    const i = cap.n, gx = (i % 3) * (w + 4), gy = Math.floor(i / 3) * (w + 4);
    cap.g.drawImage(r.domElement, sx, sy, w, w, gx, gy, w, w);
    cap.g.fillStyle = '#3cf0ff'; cap.g.font = `${Math.round(14 * d)}px system-ui`; cap.g.fillText(String(i + 1), gx + 6 * d, gy + 18 * d);
    cap.n++;
    if (cap.n === CAP) {
      S.paused = true; $('pause').textContent = 'Fortsätt'; $('pause').setAttribute('aria-pressed', 'true');
      const v = document.createElement('div'); v.id = 'capv';
      v.innerHTML = '<div>Bildruta 1–9 i följd, samma ställe. Ta en skärmdump och skicka den. Tryck för att stänga.</div>';
      v.appendChild(cap.c); v.addEventListener('click', () => v.remove()); document.body.appendChild(v);
      cap = null; $('cap').setAttribute('aria-pressed', 'false');
    }
  }
  let capArm = false;
  r.domElement.addEventListener('pointerdown', (e) => {
    if (!capArm) return; capArm = false; $('caphint')?.remove();
    const d = r.getPixelRatio(), w = Math.round(BOX * d);
    const c = document.createElement('canvas'); c.width = c.height = w * 3 + 8;
    const g = c.getContext('2d'); g.fillStyle = '#05070b'; g.fillRect(0, 0, c.width, c.height);
    if (S.paused) { S.paused = false; $('pause').textContent = 'Paus'; $('pause').setAttribute('aria-pressed', 'false'); }
    cap = { x: e.clientX, y: e.clientY, n: 0, c, g };
  });

  function loop(now) {
    requestAnimationFrame(loop);
    if (S.paused) { last = prevT = now; return; }
    simT += Math.min(0.05, Math.max(0, (now - prevT) / 1000)) * (S.slow ? 0.5 : 1); prevT = now;
    place(simT);
    if (S.empty) { r.setRenderTarget(null); r.setClearColor(0x102030); r.clear(); stats(now); $('sub').textContent = 'tomt test: ingenting ritas'; return; }   // tomt test: rita ingenting
    r.info.reset();
    cam.updateMatrixWorld(); curVP.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    if (cam.position.distanceTo(prevCamPos) > 10) prevVP.copy(curVP);   // nytt varv / kamerabyte: ingen oskärpa
    blurPass.enabled = S.blur;
    if (S.blur) {
      // mask: bara skeppen, vita på svart
      const bg = scene.background, env = scene.environment, lay = cam.layers.mask, au = r.shadowMap.autoUpdate;
      scene.background = BLACK; scene.environment = null; scene.overrideMaterial = WHITE; cam.layers.set(2); r.shadowMap.autoUpdate = false;
      r.setRenderTarget(maskRT); r.clear(); r.render(scene, cam); r.setRenderTarget(null);
      scene.background = bg; scene.environment = env; scene.overrideMaterial = null; cam.layers.mask = lay; r.shadowMap.autoUpdate = au;
      blurPass.mat.uniforms.invVP.value.copy(curVP).invert(); blurPass.mat.uniforms.prevVP.value.copy(prevVP);
    }
    bloomPass.enabled = S.bloom;
    comp.render();
    prevVP.copy(curVP); prevCamPos.copy(cam.position);
    grab();
    stats(now);
  }

  async function start() {
    const bufs = await Promise.all(FILES.map(([f]) => fetchBuf(f)));
    // himlar: .hdr som base64 i JSON (bildavkodning i iOS ändrar exponenten → fläckig himmel)
    const hl = new RGBELoader();
    const hdr = (buf) => { const b64 = JSON.parse(new TextDecoder().decode(buf)).hdr;
      const bin = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0)); const d = hl.parse(bin.buffer);
      const t = new THREE.DataTexture(d.data, d.width, d.height, THREE.RGBAFormat, d.type);
      t.colorSpace = THREE.LinearSRGBColorSpace; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.flipY = true;
      t.mapping = THREE.EquirectangularReflectionMapping; t.needsUpdate = true; return t; };
    skyDry = hdr(bufs[3]); skyWet = hdr(bufs[4]);
    // modeller: glTF-JSON med inbäddad buffert → packas om till GLB i minnet (inga data:-hämtningar)
    const toGlb = (buf) => { const j = JSON.parse(new TextDecoder().decode(buf)); const uri = j.buffers[0].uri;
      const bin = Uint8Array.from(atob(uri.slice(uri.indexOf(',') + 1)), (ch) => ch.charCodeAt(0)); delete j.buffers[0].uri;
      let js = new TextEncoder().encode(JSON.stringify(j)); const jp = (4 - (js.length % 4)) % 4, bp = (4 - (bin.length % 4)) % 4;
      const total = 12 + 8 + js.length + jp + 8 + bin.length + bp; const out = new Uint8Array(total); const dv = new DataView(out.buffer);
      dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
      dv.setUint32(12, js.length + jp, true); dv.setUint32(16, 0x4e4f534a, true); out.set(js, 20); out.fill(0x20, 20 + js.length, 20 + js.length + jp);
      let o = 20 + js.length + jp; dv.setUint32(o, bin.length + bp, true); dv.setUint32(o + 4, 0x004e4942, true); out.set(bin, o + 8);
      return out.buffer; };
    // texturer laddas som <img> från blob: (fetch av blob: kan vara spärrad)
    const gl = new GLTFLoader();
    const parse = (b) => new Promise((ok, no) => { const cib = window.createImageBitmap; window.createImageBitmap = undefined;
      try { gl.parse(toGlb(b), './', ok, no); } finally { window.createImageBitmap = cib; } });
    const track = await parse(bufs[0]), mam = await parse(bufs[1]), lans = await parse(bufs[2]);
    scene.backgroundRotation.y = scene.environmentRotation.y = THREE.MathUtils.degToRad(36);
    track.scene.traverse(prepMesh); scene.add(track.scene);
    for (const g of [mam, lans]) { g.scene.traverse(prepMesh); g.scene.rotation.order = 'YXZ'; g.scene.rotation.x = THREE.MathUtils.degToRad(-3); scene.add(g.scene); ships.push(g.scene); g.scene.traverse((o) => o.layers.enable(2)); }
    refl = makeReflector(); scene.add(refl);
    const crt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 });
    crt.depthTexture = new THREE.DepthTexture(innerWidth, innerHeight); crt.depthTexture.type = THREE.UnsignedIntType;
    comp = new EffectComposer(r, crt);
    comp.addPass(new RenderPass(scene, cam));
    blurPass = new MotionBlurPass(); blurPass.mat.uniforms.tMask.value = maskRT.texture; comp.addPass(blurPass);
    bloomPass = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.12, 0.05, 3);
    // mjuk tröskel: glöden tonar in mellan 1,5 och 4,5 i stället för att slå på vid exakt 3.
    // Annars blinkar tunna neonrör (delvis täckta pixlar) in och ut från bild till bild.
    bloomPass.threshold = 1.5; bloomPass.highPassUniforms.smoothWidth.value = 3.0;
    comp.addPass(bloomPass); comp.addPass(new OutputPass());
    size(); setWeather();
    $('load').remove(); $('hud').hidden = false; $('bar').hidden = false;
    requestAnimationFrame(loop);
  }

  // ---- knappar
  $('wet').addEventListener('click', () => { S.wet = !S.wet; setWeather(); });
  $('cam').addEventListener('click', () => { S.follow = !S.follow; $('cam').textContent = S.follow ? 'Kamera: följ' : 'Kamera: svep'; });
  $('q').addEventListener('click', () => {
    S.q = S.q === 'high' ? 'mid' : S.q === 'mid' ? 'low' : 'high';
    $('q').textContent = 'Kvalitet: ' + ({ high: 'hög', mid: 'mellan', low: 'låg' })[S.q];
    sun.shadow.mapSize.setScalar(S.q === 'high' ? 4096 : 2048); sun.shadow.map?.dispose(); sun.shadow.map = null;
    size();
  });
  $('sh').addEventListener('click', () => { S.shadows = !S.shadows; r.shadowMap.enabled = S.shadows; sun.castShadow = S.shadows;
    scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; }); $('sh').setAttribute('aria-pressed', S.shadows); });
  $('cap').addEventListener('click', () => {
    capArm = true; $('cap').setAttribute('aria-pressed', 'true');
    const h = document.createElement('div'); h.id = 'caphint'; h.textContent = 'Tryck där det flimrar'; document.body.appendChild(h);
  });
  $('em').addEventListener('click', () => { S.empty = !S.empty; $('em').setAttribute('aria-pressed', S.empty); });
  $('mb').addEventListener('click', () => { S.blur = !S.blur; $('mb').setAttribute('aria-pressed', S.blur); });
  $('sp').addEventListener('click', () => { S.slow = !S.slow; $('sp').setAttribute('aria-pressed', S.slow); $('sp').textContent = 'Fart: ' + (S.slow ? 'halv' : 'full'); });
  $('bl').addEventListener('click', () => { S.bloom = !S.bloom; $('bl').setAttribute('aria-pressed', S.bloom); });
  $('pause').addEventListener('click', () => { S.paused = !S.paused; $('pause').setAttribute('aria-pressed', S.paused); $('pause').textContent = S.paused ? 'Fortsätt' : 'Paus'; });
  addEventListener('resize', size);
  start().catch((e) => { $('note').textContent = 'Kunde inte ladda: ' + e.message; });
}
