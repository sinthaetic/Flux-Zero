import * as THREE from 'three';
import { isTouch } from '../env';

const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const EXTRACT = /* glsl */ `
uniform sampler2D tDiffuse; uniform vec2 texel; uniform float threshold;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tDiffuse, vUv + texel * vec2(-1.0, -1.0)).rgb
         + texture2D(tDiffuse, vUv + texel * vec2( 1.0, -1.0)).rgb
         + texture2D(tDiffuse, vUv + texel * vec2(-1.0,  1.0)).rgb
         + texture2D(tDiffuse, vUv + texel * vec2( 1.0,  1.0)).rgb;
  c *= 0.25;
  // skydd: en enda trasig pixel (NaN/oändligt) får inte smetas ut av blooms oskärpa till stora svarta block
  float l = max(c.r, max(c.g, c.b));
  if (!(l < 1.0e4)) { c = vec3(0.0); l = 0.0; }
  c = max(c, 0.0);
  gl_FragColor = vec4(c * smoothstep(threshold, threshold + 0.4, l), 1.0);
}`;

const BLUR = /* glsl */ `
uniform sampler2D tDiffuse; uniform vec2 dir;
varying vec2 vUv;
void main() {
  vec3 s = texture2D(tDiffuse, vUv).rgb * 0.2270270270;
  s += texture2D(tDiffuse, vUv + dir * 1.3846153846).rgb * 0.3162162162;
  s += texture2D(tDiffuse, vUv - dir * 1.3846153846).rgb * 0.3162162162;
  s += texture2D(tDiffuse, vUv + dir * 3.2307692308).rgb * 0.0702702703;
  s += texture2D(tDiffuse, vUv - dir * 3.2307692308).rgb * 0.0702702703;
  gl_FragColor = vec4(s, 1.0);
}`;

const COMPOSITE = /* glsl */ `
uniform sampler2D tScene; uniform sampler2D tBloom;
uniform float strength; uniform float halo; uniform float aberr; uniform float vignette;
uniform float mblur; uniform vec4 drops[32]; uniform vec4 dropV[32]; uniform float aspect; uniform float flash; uniform float gloom; uniform float under; uniform vec2 px; uniform float grade; uniform vec3 sunU; uniform vec3 sunCol;
uniform sampler2D tDirt; uniform float dirtK; uniform float glit; uniform float gT;
uniform vec3 gLift; uniform vec3 gGain; uniform float gSat; uniform float gCon;
varying vec2 vUv;
void main() {
  vec2 d = vUv - 0.5;
  vec2 uv = vUv;
  float rim = 0.0;
  float spec = 0.0;
  float inDrop = 0.0;
  // regndroppar på linsen: varje droppe är en liten omvänd lins (mörk kant, blänk). Rörliga droppar dras ut
  // i rörelseriktningen (tårform: rund front, smal svans) och lämnar ett smalt, vått spår som bryter ljuset svagt.
  for (int i = 0; i < 32; i++) {
    vec4 dr = drops[i];
    if (dr.w <= 0.0) continue;
    vec4 dv = dropV[i];
    vec2 p = (vUv - dr.xy) * vec2(aspect, 1.0);
    vec2 dir = dv.xy;
    vec2 nrm = vec2(-dir.y, dir.x);
    float al = dot(p, dir), ac = dot(p, nrm);
    float st = dv.z;
    // bakom huvudet: utdragen svans; framför: lite tillplattad
    float al2 = al < 0.0 ? al / st : al * (1.0 + 0.2 * (st - 1.0));
    float ac2 = ac * (1.0 + 0.15 * (st - 1.0)) * (1.0 + 0.35 * clamp(-al / (dr.z * st), 0.0, 1.0));
    vec2 q = vec2(al2, ac2);
    float r = length(q) / dr.z;
    if (r < 1.0) {
      float lens = (1.0 - r * r) * dr.w;
      vec2 lp = (dir * al2 + nrm * ac2);
      uv -= lp / vec2(aspect, 1.0) * lens * 1.5;
      rim += smoothstep(0.75, 1.0, r) * smoothstep(1.0, 0.94, r) * 2.0 * dr.w;
      spec += smoothstep(0.16, 0.0, length(q / dr.z - vec2(0.3, 0.38) * vec2(1.0, 1.0))) * dr.w;
      inDrop = max(inDrop, dr.w * smoothstep(1.0, 0.85, r));
    } else if (dv.w > 0.001 && al < 0.0) {
      // vått spår bakom droppen
      float t = -al / dv.w;
      if (t < 1.0) {
        float w = dr.z * 0.32 * (1.0 - t * 0.6);
        float wd = abs(ac) / w;
        if (wd < 1.0) {
          float k = (1.0 - wd * wd) * (1.0 - t) * dr.w;
          uv -= nrm * sign(ac) / vec2(aspect, 1.0) * w * k * 0.35;
          rim += smoothstep(0.7, 1.0, wd) * k * 0.5;
          inDrop = max(inDrop, k * 0.45);
        }
      }
    }
  }
  // störningsfält: rader som hoppar i sidled och stark färgdelning
  float gBand = 0.0;
  if (glit > 0.001) {
    float row = floor(vUv.y * 26.0 + floor(gT * 18.0) * 7.0);
    float h = fract(sin(row * 91.7 + floor(gT * 24.0) * 13.1) * 43758.5453);
    gBand = step(0.62, h) * glit;
    uv.x += (h - 0.81) * 0.16 * gBand;
  }
  vec2 dd = uv - 0.5;
  float ab = aberr + glit * 0.035;
  vec3 col;
  col.r = texture2D(tScene, uv + dd * ab + vec2(glit * 0.006, 0.0)).r;
  col.g = texture2D(tScene, uv).g;
  col.b = texture2D(tScene, uv - dd * ab - vec2(glit * 0.006, 0.0)).b;
  col = mix(col, col * vec3(1.25, 0.6, 1.3) + vec3(0.06, 0.0, 0.08), gBand * 0.5);
  // radiell rörelseoskärpa mot flyktpunkten (kanter suddas, mitten skarp)
  if (mblur > 0.001) {
    vec2 fc = uv - vec2(0.5, 0.56);
    float m = smoothstep(0.18, 0.75, length(fc * vec2(aspect * 0.6, 1.0))) * mblur;
    vec3 acc = col;
    for (int i = 1; i < 6; i++) acc += texture2D(tScene, uv - fc * m * 0.16 * float(i) / 5.0).rgb;
    col = acc / 6.0;
  }
  // lätt skärpning (unsharp mask) så kanter och skyltar blir tydligare
  vec3 nb = texture2D(tScene, uv + vec2(px.x, 0.0)).rgb + texture2D(tScene, uv - vec2(px.x, 0.0)).rgb
          + texture2D(tScene, uv + vec2(0.0, px.y)).rgb + texture2D(tScene, uv - vec2(0.0, px.y)).rgb;
  col += clamp(col - nb * 0.25, -0.15, 0.15) * 0.55 * grade;
  if (!(dot(col, vec3(1.0)) < 1.0e5)) col = vec3(0.0); // NaN/oändligt från scenen
  vec3 blm = texture2D(tBloom, uv).rgb;
  col += blm * strength;
  // linssmuts: syns bara där starkt ljus (bloom) träffar linsen – fläckar och fingeravtryck i motljus
  col += max(blm - 0.6, 0.0) * texture2D(tDirt, vUv).rgb * dirtK * strength;
  // linshalo (Kaiten Tokyo): bara de allra starkaste ljuspunkterna ger strimmor/ring – resten av neonet påverkar inte,
  // så effekten dyker upp ibland (när en stark lampa hamnar i bild) i stället för att ligga som dis över allt
  if (halo > 0.001) {
    vec3 st = vec3(0.0);
    for (int i = 1; i <= 8; i++) {
      float o = float(i) * 0.028;
      float w = 1.0 - float(i) / 9.0;
      vec3 a = texture2D(tBloom, uv + vec2(o, 0.0)).rgb, b = texture2D(tBloom, uv - vec2(o, 0.0)).rgb;
      st += (max(a - 0.9, 0.0) + max(b - 0.9, 0.0)) * w;
    }
    col += st * vec3(0.55, 0.75, 1.0) * 0.18 * halo;
    vec2 hv = (vec2(0.5) - uv) * vec2(aspect, 1.0);
    vec2 hd = normalize(hv + 1e-5) * 0.26 / vec2(aspect, 1.0);
    vec3 hr = vec3(texture2D(tBloom, uv + hd * 1.04).r, texture2D(tBloom, uv + hd).g, texture2D(tBloom, uv + hd * 0.96).b);
    col += max(hr - 0.9, 0.0) * 0.5 * halo;
  }
  // solstrålar (skärmrymd): ljusa delar av himlen smetas mot solen, hinder blockerar
  if (sunU.z > 0.01) {
    vec2 sd = (sunU.xy - uv) * 0.5 / 10.0;
    vec2 sp = uv;
    float acc = 0.0; float w = 1.0;
    for (int i = 0; i < 10; i++) {
      sp += sd;
      vec3 sc = texture2D(tBloom, sp).rgb;
      acc += dot(sc, vec3(0.299, 0.587, 0.114)) * w;
      w *= 0.9;
    }
    float fall = 1.0 - smoothstep(0.0, 1.1, length((uv - sunU.xy) * vec2(aspect, 1.0)));
    col += sunCol * acc * 0.36 * sunU.z * (0.35 + fall);
  }
  col *= 1.0 - rim * 0.1;
  col = mix(col, col * 1.06 + 0.012, inDrop * 0.5);
  col += spec * vec3(0.16, 0.18, 0.22);
  // regnmulet: lite avmättad och mörkare, blixt lyser upp allt
  float l = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(col, vec3(l), gloom * 0.35) * (1.0 - gloom * 0.12);
  col += vec3(0.55, 0.62, 0.95) * flash * 0.22 * (0.4 + l);
  col = mix(col, col * vec3(0.5, 0.95, 1.15) + vec3(0.0, 0.025, 0.045), under);
  // färgkorrigering: mjuk högdagerkurva, svag S-kurva, delad toning, lite mer färg
  float lg = dot(col, vec3(0.299, 0.587, 0.114));
  float sh = lg > 0.72 ? 0.72 + (1.0 - exp(-(lg - 0.72) * 2.2)) * 0.55 : lg;
  vec3 gcol = col * (sh / max(lg, 1e-4));
  float ll = clamp(sh, 0.0, 1.0);
  gcol = mix(gcol, gcol * gcol * (3.0 - 2.0 * min(gcol, vec3(1.0))) , 0.35);
  gcol = mix(vec3(sh), gcol, 1.12);
  gcol += mix(vec3(0.0, 0.012, 0.03), vec3(0.025, 0.006, 0.0), ll) * (1.0 - ll * 0.5);
  col = mix(col, max(gcol, 0.0), grade);
  // banans egen färgton (filmisk look): lyft skuggor mot en färg, tona högdagrar, mättnad och kontrast
  {
    vec3 cc = clamp(col, 0.0, 1.0);
    vec3 gc = col * gGain + gLift * (1.0 - cc) * (1.0 - cc);
    float gy = dot(gc, vec3(0.299, 0.587, 0.114));
    gc = max(mix(vec3(gy), gc, gSat), 0.0);
    vec3 sq = sqrt(gc);
    sq = (sq - 0.45) * gCon + 0.45;
    gc = max(sq, 0.0) * max(sq, 0.0);
    col = mix(col, gc, grade);
  }
  // dither mot bandning i mörka toningar
  col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * (1.5 / 255.0);
  col *= 1.0 - dot(d, d) * vignette;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

/** TV-läge: bara mjuk kantutjämning vid uppskalning (en billig enda pass, ingen bloom). */
const LITE = /* glsl */ `
uniform sampler2D tScene; uniform vec2 px;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tScene, vUv).rgb;
  vec3 n = texture2D(tScene, vUv + vec2(0.0, px.y) * 0.85).rgb;
  vec3 s = texture2D(tScene, vUv - vec2(0.0, px.y) * 0.85).rgb;
  vec3 e = texture2D(tScene, vUv + vec2(px.x, 0.0) * 0.85).rgb;
  vec3 w = texture2D(tScene, vUv - vec2(px.x, 0.0) * 0.85).rgb;
  vec3 avg = (n + s + e + w) * 0.25;
  vec3 lo = min(c, min(min(n, s), min(e, w)));
  vec3 hi = max(c, max(max(n, s), max(e, w)));
  float edge = clamp((dot(hi - lo, vec3(0.333))) * 3.0, 0.0, 1.0);
  vec3 col = mix(c, avg, 0.3 + 0.45 * edge);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

/** Linssmuts: mjuka fläckar i olika storlek och några svaga streck (procedurellt, ritas en gång). */
function dirtTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, 512, 256);
  let s = 77;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 70; i++) {
    const x = r() * 512, y = r() * 256, rad = 4 + Math.pow(r(), 2.5) * 46;
    const a = 0.05 + r() * 0.16;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    const tint = r();
    const col = tint < 0.5 ? '255,250,240' : tint < 0.8 ? '220,235,255' : '255,225,200';
    gr.addColorStop(0, `rgba(${col},${a})`);
    gr.addColorStop(0.65, `rgba(${col},${a * 0.6})`);
    gr.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = gr;
    g.beginPath();
    g.arc(x, y, rad, 0, Math.PI * 2);
    g.fill();
  }
  g.lineCap = 'round';
  for (let i = 0; i < 9; i++) {
    g.strokeStyle = `rgba(255,255,255,${0.03 + r() * 0.05})`;
    g.lineWidth = 3 + r() * 8;
    const x = r() * 512, y = r() * 256, a = r() * Math.PI, l = 40 + r() * 120;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + (r() - 0.5) * 30, y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

/**
 * Färgton per tema, som en filmisk "grade": lift = färg i skuggorna, gain = färg i ljuset,
 * sat = mättnad, con = kontrast. Hålls subtilt – det ska kännas, inte synas som ett filter.
 */
type Look = { lift: [number, number, number]; gain: [number, number, number]; sat: number; con: number };
const LOOKS: Record<string, Look> = {
  none: { lift: [0, 0, 0], gain: [1, 1, 1], sat: 1, con: 1 },
  // Neon City: kalla, blågröna skuggor och rosa-violett i ljuset
  night: { lift: [0.0, 0.012, 0.03], gain: [1.04, 0.98, 1.05], sat: 1.12, con: 1.07 },
  // Sun Coast (kvällskust): varmt guldljus, blå skuggor
  day: { lift: [0.0, 0.01, 0.028], gain: [1.07, 1.0, 0.9], sat: 1.08, con: 1.05 },
  // Ember Canyon: glödande orange, plommonfärgade skuggor
  dusk: { lift: [0.022, 0.0, 0.026], gain: [1.08, 0.95, 0.86], sat: 1.1, con: 1.09 },
  // Chrome Spire: kall krom och turkos
  cyber: { lift: [0.0, 0.016, 0.022], gain: [0.98, 1.02, 1.06], sat: 1.06, con: 1.06 },
  // The Deep: djupt grönblått
  water: { lift: [0.0, 0.02, 0.03], gain: [0.9, 1.02, 1.06], sat: 1.02, con: 1.04 },
  // Cryo Circuit: isigt, lite avmättat
  ice: { lift: [0.0, 0.008, 0.02], gain: [0.88, 0.92, 0.98], sat: 0.95, con: 1.08 },
  // Titan Works: industriellt, varmt stål och hårdare kontrast
  mecha: { lift: [0.012, 0.008, 0.0], gain: [1.05, 1.0, 0.94], sat: 0.95, con: 1.1 },
  // Kaiten Tokyo: magenta och cyan, mättat
  tokyo: { lift: [0.016, 0.0, 0.032], gain: [1.05, 0.97, 1.06], sat: 1.15, con: 1.06 },
};

/** Bloom (kvartsupplösning), lätt kromatisk aberration vid boost och vinjett. */
export class Post {
  readonly supported: boolean;
  enabled = true;
  /** Mjuk kantutjämning utan bloom (används när enabled=false, t.ex. på TV). */
  lite = false;
  /** Overdrive: glöd i halv upplösning (skarpare, mjukare) och alltid kantutjämning */
  ultra = false;
  private liteMat: THREE.ShaderMaterial;
  private rt!: THREE.WebGLRenderTarget;
  private a!: THREE.WebGLRenderTarget;
  private b!: THREE.WebGLRenderTarget;
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad: THREE.Mesh;
  private extract: THREE.ShaderMaterial;
  private blur: THREE.ShaderMaterial;
  private comp: THREE.ShaderMaterial;
  private size = new THREE.Vector2();

  /** Bloomstyrka (dagljus behöver mindre). */
  bloomK = 1;
  /** Linshalo (0–1). */
  halo = 0;
  /** Linssmuts i motljus (0 = av). */
  dirt = 0.6;
  /** Linssmutsen tänds bara ibland: en kort glimt med 8–22 s mellanrum, inte hela tiden. */
  private flareT = -1;
  private flareWait = 6 + Math.random() * 10;
  private flareLast = 0;
  private flareEnv(): number {
    const now = performance.now() / 1000;
    const dt = Math.min(0.1, this.flareLast ? now - this.flareLast : 0);
    this.flareLast = now;
    if (this.flareT < 0) {
      this.flareWait -= dt;
      if (this.flareWait <= 0) this.flareT = 0;
      return 0;
    }
    this.flareT += dt;
    // kort glimt (användaren: den gamla på 1,5 s kändes långdragen)
    const D = 0.6;
    if (this.flareT >= D) {
      this.flareT = -1;
      this.flareWait = 8 + Math.random() * 14;
      return 0;
    }
    const t = this.flareT;
    return Math.min(1, t / 0.1) * (1 - Math.max(0, (t - 0.15) / (D - 0.15)) ** 1.5);
  }

  setThreshold(v: number): void {
    this.extract.uniforms.threshold.value = v;
  }

  /** Banans färgton (se LOOKS). */
  setLook(theme: string): void {
    const l = LOOKS[theme] ?? LOOKS.night;
    const u = this.comp.uniforms;
    (u.gLift.value as THREE.Vector3).set(...l.lift);
    (u.gGain.value as THREE.Vector3).set(...l.gain);
    u.gSat.value = l.sat;
    u.gCon.value = l.con;
  }

  setDay(day: boolean): void {
    this.bloomK = day ? 0.3 : 1;
    this.extract.uniforms.threshold.value = day ? 0.85 : 0.55;
  }

  constructor(private renderer: THREE.WebGLRenderer) {
    const ext = renderer.extensions;
    this.supported = renderer.capabilities.isWebGL2 && (ext.has('EXT_color_buffer_float') || ext.has('EXT_color_buffer_half_float'));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    const mk = (frag: string, uniforms: Record<string, THREE.IUniform>) =>
      new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false });
    this.extract = mk(EXTRACT, { tDiffuse: { value: null }, texel: { value: new THREE.Vector2() }, threshold: { value: 0.55 } });
    this.blur = mk(BLUR, { tDiffuse: { value: null }, dir: { value: new THREE.Vector2() } });
    this.comp = mk(COMPOSITE, {
      tScene: { value: null },
      tBloom: { value: null },
      strength: { value: 0.85 },
      halo: { value: 0 },
      aberr: { value: 0.002 },
      glit: { value: 0 },
      gT: { value: 0 },
      vignette: { value: 0.55 },
      drops: { value: Array.from({ length: 32 }, () => new THREE.Vector4()) },
      dropV: { value: Array.from({ length: 32 }, () => new THREE.Vector4(0, -1, 1, 0)) },
      aspect: { value: 1.6 },
      flash: { value: 0 },
      gloom: { value: 0 },
      under: { value: 0 },
      px: { value: new THREE.Vector2(0.001, 0.001) },
      grade: { value: 1 },
      sunU: { value: new THREE.Vector3(0.5, 0.5, 0) },
      sunCol: { value: new THREE.Color(1, 0.9, 0.7) },
      mblur: { value: 0 },
      gLift: { value: new THREE.Vector3() },
      tDirt: { value: dirtTexture() },
      dirtK: { value: 0.6 },
      gGain: { value: new THREE.Vector3(1, 1, 1) },
      gSat: { value: 1 },
      gCon: { value: 1 },
    });
    this.liteMat = mk(LITE, { tScene: { value: null }, px: { value: new THREE.Vector2(0.001, 0.001) } });
    this.quad = new THREE.Mesh(geo, this.extract);
    this.quad.frustumCulled = false;
    if (this.supported) this.setSize(2, 2);
  }

  setSize(w: number, h: number): void {
    if (!this.supported) return;
    this.rt?.dispose();
    this.a?.dispose();
    this.b?.dispose();
    const opts = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
    // telefon med full skärpa (t.ex. 3×): kantutjämning syns knappt men kostar ca 150 MB grafikminne, vilket kan få iOS att stänga sidan
    this.rt = new THREE.WebGLRenderTarget(w, h, { ...opts, depthBuffer: true, samples: (window.devicePixelRatio < 2 || this.lite || this.ultra) && !(isTouch && w * h > 2e6) ? 4 : 0 });
    const bd = this.ultra ? 2 : 4;
    const bw = Math.max(2, Math.floor(w / bd));
    const bh = Math.max(2, Math.floor(h / bd));
    this.a = new THREE.WebGLRenderTarget(bw, bh, opts);
    this.b = new THREE.WebGLRenderTarget(bw, bh, opts);
    this.size.set(bw, bh);
  }

  private pass(mat: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null): void {
    this.quad.material = mat;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quad, this.cam);
  }

  /** Väderparametrar till slutpasset (linsdroppar, mörkare/avmättad bild, blixt). */
  setWeather(drops: THREE.Vector4[], aspect: number, flash: number, gloom: number, dropV?: THREE.Vector4[]): void {
    const u = this.comp.uniforms;
    u.drops.value = drops;
    if (dropV) u.dropV.value = dropV;
    u.aspect.value = aspect;
    u.flash.value = flash;
    u.gloom.value = gloom;
  }

  /** Rörelseoskärpa 0–1 (sätts per bildruta av spelet). */
  motionBlur = 0;
  /** störningsfältets skärmglitch 0–1 */
  glitch = 0;
  private gT = 0;
  /** Solens riktning i världen (null = inga solstrålar) och färg. */
  sunDir: THREE.Vector3 | null = null;
  sunStrength = 1;
  private sunV = new THREE.Vector3();
  setSunColor(c: number): void {
    (this.comp.uniforms.sunCol.value as THREE.Color).setHex(c);
  }
  /** 0–1: kameran är under vatten. */
  underwater = 0;

  render(scene: THREE.Scene, camera: THREE.Camera, boost: number): void {
    const r = this.renderer;
    if (!this.enabled && this.lite && this.supported) {
      r.setRenderTarget(this.rt);
      r.render(scene, camera);
      this.liteMat.uniforms.tScene.value = this.rt.texture;
      this.liteMat.uniforms.px.value.set(1 / this.rt.width, 1 / this.rt.height);
      this.pass(this.liteMat, null);
      return;
    }
    if (!this.enabled || !this.supported) {
      r.setRenderTarget(null);
      r.render(scene, camera);
      return;
    }
    r.setRenderTarget(this.rt);
    r.render(scene, camera);
    this.extract.uniforms.tDiffuse.value = this.rt.texture;
    this.extract.uniforms.texel.value.set(1 / this.rt.width, 1 / this.rt.height);
    this.pass(this.extract, this.a);
    // två blurrunder (horisontell + vertikal) i kvartsupplösning
    for (let i = 0; i < 3; i++) {
      this.blur.uniforms.tDiffuse.value = this.a.texture;
      this.blur.uniforms.dir.value.set(1 / this.size.x, 0).multiplyScalar((1 + i) * (this.ultra ? 2 : 1));
      this.pass(this.blur, this.b);
      this.blur.uniforms.tDiffuse.value = this.b.texture;
      this.blur.uniforms.dir.value.set(0, 1 / this.size.y).multiplyScalar((1 + i) * (this.ultra ? 2 : 1));
      this.pass(this.blur, this.a);
    }
    this.comp.uniforms.tScene.value = this.rt.texture;
    this.comp.uniforms.tBloom.value = this.a.texture;
    this.comp.uniforms.aberr.value = 0.0015 + boost * 0.012;
    this.gT += 1 / 60;
    this.comp.uniforms.glit.value = this.glitch;
    this.comp.uniforms.gT.value = this.gT;
    this.comp.uniforms.strength.value = (0.8 + boost * 0.35) * this.bloomK;
    const flare = this.flareEnv();
    this.comp.uniforms.halo.value = this.halo * flare;
    this.comp.uniforms.dirtK.value = this.dirt * flare;
    this.comp.uniforms.mblur.value = this.motionBlur;
    this.comp.uniforms.under.value = this.underwater;
    const su = this.comp.uniforms.sunU.value as THREE.Vector3;
    su.z = 0;
    if (this.sunDir) {
      const v = this.sunV.copy(this.sunDir).multiplyScalar(1000).add(camera.position).project(camera);
      const fwd = this.sunDir.dot(camera.getWorldDirection(new THREE.Vector3()));
      if (fwd > 0.05 && Math.abs(v.x) < 2.2 && Math.abs(v.y) < 2.2) su.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5, Math.min(1, fwd * 2.5) * this.sunStrength);
    }
    this.comp.uniforms.px.value.set(1 / this.rt.width, 1 / this.rt.height);
    this.pass(this.comp, null);
  }
}
