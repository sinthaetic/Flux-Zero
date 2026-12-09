import * as THREE from 'three';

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
  float l = max(c.r, max(c.g, c.b));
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
uniform float strength; uniform float aberr; uniform float vignette;
varying vec2 vUv;
void main() {
  vec2 d = vUv - 0.5;
  vec3 col;
  col.r = texture2D(tScene, vUv + d * aberr).r;
  col.g = texture2D(tScene, vUv).g;
  col.b = texture2D(tScene, vUv - d * aberr).b;
  col += texture2D(tBloom, vUv).rgb * strength;
  col *= 1.0 - dot(d, d) * vignette;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

/** Bloom (kvartsupplösning), lätt kromatisk aberration vid boost och vinjett. */
export class Post {
  readonly supported: boolean;
  enabled = true;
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
      aberr: { value: 0.002 },
      vignette: { value: 0.55 },
    });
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
    this.rt = new THREE.WebGLRenderTarget(w, h, { ...opts, depthBuffer: true, samples: window.devicePixelRatio < 2 ? 4 : 0 });
    const bw = Math.max(2, Math.floor(w / 4));
    const bh = Math.max(2, Math.floor(h / 4));
    this.a = new THREE.WebGLRenderTarget(bw, bh, opts);
    this.b = new THREE.WebGLRenderTarget(bw, bh, opts);
    this.size.set(bw, bh);
  }

  private pass(mat: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null): void {
    this.quad.material = mat;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quad, this.cam);
  }

  render(scene: THREE.Scene, camera: THREE.Camera, boost: number): void {
    const r = this.renderer;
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
    for (let i = 0; i < 2; i++) {
      this.blur.uniforms.tDiffuse.value = this.a.texture;
      this.blur.uniforms.dir.value.set(1 / this.size.x, 0).multiplyScalar(1 + i);
      this.pass(this.blur, this.b);
      this.blur.uniforms.tDiffuse.value = this.b.texture;
      this.blur.uniforms.dir.value.set(0, 1 / this.size.y).multiplyScalar(1 + i);
      this.pass(this.blur, this.a);
    }
    this.comp.uniforms.tScene.value = this.rt.texture;
    this.comp.uniforms.tBloom.value = this.a.texture;
    this.comp.uniforms.aberr.value = 0.0015 + boost * 0.012;
    this.comp.uniforms.strength.value = (0.8 + boost * 0.35) * this.bloomK;
    this.pass(this.comp, null);
  }
}
