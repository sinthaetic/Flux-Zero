import * as THREE from 'three';

/**
 * Vägspegel: ritar scenen speglad i vägbanans plan där spelaren är (lokalt nästan plant),
 * och vägens material blandar in bilden där vägen är blank/blöt. Längre bort, där vägen
 * böjer av från planet, tonas spegelbilden ut.
 */
export class RoadMirror {
  readonly rt: THREE.WebGLRenderTarget;
  readonly uniforms = {
    tMirror: { value: null as THREE.Texture | null },
    mirrorMatrix: { value: new THREE.Matrix4() },
    mirrorPlane: { value: new THREE.Vector4(0, 1, 0, 0) },
    mirrorK: { value: 0 },
  };
  private cam = new THREE.PerspectiveCamera();
  private n = new THREE.Vector3();
  private p = new THREE.Vector3();
  private v = new THREE.Vector3();
  private look = new THREE.Vector3();
  private tgt = new THREE.Vector3();
  private rot = new THREE.Matrix4();
  private plane = new THREE.Plane();
  private clip = new THREE.Vector4();
  private q = new THREE.Vector4();
  /** Lägre upplösning än skärmen (spegelbilden suddas ändå av vägens struktur). */
  scale = 0.5;

  constructor() {
    this.rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 0 });
    this.rt.texture.colorSpace = THREE.LinearSRGBColorSpace;
    this.uniforms.tMirror.value = this.rt.texture;
  }

  setSize(w: number, h: number): void {
    this.rt.setSize(Math.max(2, Math.floor(w * this.scale)), Math.max(2, Math.floor(h * this.scale)));
  }

  /** Koppla in spegeln i ett vägmaterial (MeshStandardMaterial). */
  attach(mat: THREE.MeshStandardMaterial): void {
    const u = this.uniforms;
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform mat4 mirrorMatrix;\nvarying vec4 vMirror;\nvarying vec3 vMirrorW;')
        .replace(
          '#include <fog_vertex>',
          '#include <fog_vertex>\n{ vec4 mw = modelMatrix * vec4(transformed, 1.0); vMirrorW = mw.xyz; vMirror = mirrorMatrix * mw; }',
        );
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D tMirror;\nuniform float mirrorK;\nuniform vec4 mirrorPlane;\nvarying vec4 vMirror;\nvarying vec3 vMirrorW;')
        .replace(
          '#include <opaque_fragment>',
          `{
            float mk = mirrorK;
            if (mk > 0.001) {
              // ytans struktur (bump) bryter upp spegelbilden lite
              // vägytans struktur får bara rubba spegelbilden lite (annars sprids starka ljus, t.ex. motorlågor, ut till färgade prickar)
              #ifdef PV_ASPH
              vec2 muv = vMirror.xy / vMirror.w + normal.xy * 0.003;
              float rgh = clamp(pvMirRough, 0.0, 1.0);
              #else
              vec2 muv = vMirror.xy / vMirror.w + normal.xy * 0.008;
              // blank asfalt: ljuskällor dras ut på höjden till mjuka strimmor; strävare yta = längre och suddigare
              float rgh = clamp(roughnessFactor, 0.0, 1.0);
              #endif
              float spr = 0.004 + 0.034 * rgh;
              vec3 mc = texture2D(tMirror, muv).rgb * 0.3;
              mc += (texture2D(tMirror, muv + vec2(0.0, spr)).rgb + texture2D(tMirror, muv - vec2(0.0, spr)).rgb) * 0.21;
              mc += (texture2D(tMirror, muv + vec2(spr * 0.18, spr * 2.4)).rgb + texture2D(tMirror, muv - vec2(spr * 0.18, spr * 2.4)).rgb) * 0.14;
              mc = min(mc, vec3(1.6));
              float off = abs(dot(vMirrorW, mirrorPlane.xyz) - mirrorPlane.w);
              float fade = 1.0 - smoothstep(1.5, 6.0, off);
              vec3 vd = normalize(vViewPosition);
              float fres = 0.35 + 0.65 * pow(1.0 - clamp(abs(dot(normal, vd)), 0.0, 1.0), 3.0);
              float gloss = 1.0 - smoothstep(0.35, 0.95, rgh);
              float k = mk * fade * fres * (0.35 + 0.65 * gloss);
              outgoingLight = mix(outgoingLight, outgoingLight * 0.55 + mc, k);
            }
          }
          #include <opaque_fragment>`,
        );
    };
    mat.customProgramCacheKey = () => 'roadmirror';
    mat.needsUpdate = true;
  }

  /**
   * Rita spegelbilden. `point`/`normal`: vägbanans plan vid spelaren.
   * `hide`: objekt som inte ska synas i spegeln (själva vägen).
   */
  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, point: THREE.Vector3, normal: THREE.Vector3, hide: THREE.Object3D[]): void {
    const n = this.n.copy(normal).normalize();
    const p = this.p.copy(point);
    this.uniforms.mirrorPlane.value.set(n.x, n.y, n.z, n.dot(p));
    const camPos = this.v.setFromMatrixPosition(camera.matrixWorld);
    // kameran under vägen (t.ex. i loopar/hål): ingen spegling
    if (camPos.clone().sub(p).dot(n) < 0.2) {
      this.uniforms.mirrorK.value = 0;
      return;
    }
    const view = camPos.sub(p).reflect(n).negate().add(p);
    this.rot.extractRotation(camera.matrixWorld);
    this.look.set(0, 0, -1).applyMatrix4(this.rot).add(this.tgt.setFromMatrixPosition(camera.matrixWorld));
    const target = this.tgt.copy(p).sub(this.look).reflect(n).negate().add(p);
    const rc = this.cam;
    rc.position.copy(view);
    rc.up.set(0, 1, 0).applyMatrix4(this.rot).reflect(n);
    rc.lookAt(target);
    rc.far = camera.far;
    rc.updateMatrixWorld();
    rc.projectionMatrix.copy(camera.projectionMatrix);
    rc.projectionMatrix.elements[8] *= -1;
    rc.projectionMatrix.elements[12] *= -1;
    const tm = this.uniforms.mirrorMatrix.value;
    tm.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    tm.multiply(rc.projectionMatrix).multiply(rc.matrixWorldInverse);
    // sned klippning: allt under vägbanan (och dekaler precis på den) skärs bort
    this.plane.setFromNormalAndCoplanarPoint(n, this.look.copy(p).addScaledVector(n, 0.3));
    this.plane.applyMatrix4(rc.matrixWorldInverse);
    this.clip.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant);
    const pm = rc.projectionMatrix.elements;
    this.q.set((Math.sign(this.clip.x) + pm[8]) / pm[0], (Math.sign(this.clip.y) + pm[9]) / pm[5], -1, (1 + pm[10]) / pm[14]);
    this.clip.multiplyScalar(2 / this.clip.dot(this.q));
    pm[2] = this.clip.x;
    pm[6] = this.clip.y;
    pm[10] = this.clip.z + 1;
    pm[14] = this.clip.w;
    rc.projectionMatrixInverse.copy(rc.projectionMatrix).invert();

    const vis = hide.map((o) => o.visible);
    hide.forEach((o) => (o.visible = false));
    const prevRT = renderer.getRenderTarget();
    const prevShadow = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.rt);
    renderer.state.buffers.depth.setMask(true);
    if (renderer.autoClear === false) renderer.clear();
    renderer.render(scene, rc);
    renderer.setRenderTarget(prevRT);
    renderer.shadowMap.autoUpdate = prevShadow;
    hide.forEach((o, i) => (o.visible = vis[i]));
  }
}
