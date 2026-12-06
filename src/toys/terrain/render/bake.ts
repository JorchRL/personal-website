// Baked lighting, in the heightfield's own top-down space, on the GPU.
//
// Normals and occlusion: each texel takes its normal from central
// differences of the height, and its ambient occlusion from the horizon:
// in 8 directions it walks out to 900 m and keeps the highest elevation
// angle it sees; the more sky the horizon hides, the darker.
//
// Sun shadow: each texel marches toward the sun over the heightfield
// (steps growing from 8 m to a few hundred) and keeps the narrowest clearance
// relative to distance, so a ridge that nearly hides the sun gives a soft
// edge (the penumbra estimate from Quilez's soft shadows, on a heightfield).
// Re-baked when the sun moves or the ground changes, not every frame.

import * as THREE from "three";
import { HEIGHT_GLSL } from "./glsl";

const VERTEX = /* glsl */ `
precision highp float;
in vec3 position;
out vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const NORMAL_AO = /* glsl */ `
precision highp float;
precision highp int;
${HEIGHT_GLSL}
in vec2 vUv;
out vec4 fragColor;
void main() {
  vec2 p = vUv * EXTENT;
  float e = CELL;
  float hl = heightAt(uHeight, p - vec2(e, 0.0));
  float hr = heightAt(uHeight, p + vec2(e, 0.0));
  float hd = heightAt(uHeight, p - vec2(0.0, e));
  float hu = heightAt(uHeight, p + vec2(0.0, e));
  vec3 n = normalize(vec3(hl - hr, 2.0 * e, hd - hu));
  float h0 = heightAt(uHeight, p) + 1.0;
  float occ = 0.0;
  for (int k = 0; k < 8; k++) {
    float a = float(k) * 0.7853981634 + 0.3;
    vec2 dir = vec2(cos(a), sin(a));
    float best = 0.0;
    float s = 15.0;
    for (int i = 0; i < 10; i++) {
      float t = (heightAt(uHeight, p + dir * s) - h0) / s;
      best = max(best, t);
      s *= 1.45;
    }
    occ += best / sqrt(1.0 + best * best);
  }
  float ao = clamp(1.0 - occ / 8.0 * 1.15, 0.0, 1.0);
  fragColor = vec4(n, ao * ao);
}
`;

const SHADOW = /* glsl */ `
precision highp float;
precision highp int;
${HEIGHT_GLSL}
uniform vec3 uSunDir;
in vec2 vUv;
out vec4 fragColor;
void main() {
  vec2 p = vUv * EXTENT;
  if (uSunDir.y <= -0.02) { fragColor = vec4(0.0); return; }
  vec2 dir = normalize(uSunDir.xz + vec2(1e-6));
  float tanE = uSunDir.y / max(length(uSunDir.xz), 1e-4);
  float h0 = heightAt(uHeight, p) + 2.0;
  float lit = 1.0;
  float t = 8.0;
  for (int i = 0; i < 56; i++) {
    vec2 q = p + dir * t;
    if (q.x < 0.0 || q.y < 0.0 || q.x > EXTENT || q.y > EXTENT) break;
    float clearance = h0 + t * tanE - heightAt(uHeight, q);
    lit = min(lit, 10.0 * clearance / t);
    if (lit < 0.0) break;
    t *= 1.11;
  }
  lit = clamp(lit, 0.0, 1.0);
  fragColor = vec4(lit * lit * (3.0 - 2.0 * lit), 0.0, 0.0, 1.0);
}
`;

export class Baker {
  private scene = new THREE.Scene();
  private camera = new THREE.Camera();
  private quad: THREE.Mesh;
  private normalMat: THREE.RawShaderMaterial;
  private shadowMat: THREE.RawShaderMaterial;
  readonly normalAO: THREE.WebGLRenderTarget;
  readonly shadow: THREE.WebGLRenderTarget;
  readonly normalAOPre: THREE.WebGLRenderTarget;
  readonly shadowPre: THREE.WebGLRenderTarget;

  constructor(
    private renderer: THREE.WebGLRenderer,
    size: number,
    shared: { uSunDir: { value: THREE.Vector3 }; uHeightScale: { value: number } },
  ) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const common = { glslVersion: THREE.GLSL3, vertexShader: VERTEX, depthTest: false, depthWrite: false };
    this.normalMat = new THREE.RawShaderMaterial({
      ...common,
      fragmentShader: NORMAL_AO,
      uniforms: { uHeight: { value: null }, uHeightScale: shared.uHeightScale },
    });
    this.shadowMat = new THREE.RawShaderMaterial({
      ...common,
      fragmentShader: SHADOW,
      uniforms: { uHeight: { value: null }, uHeightScale: shared.uHeightScale, uSunDir: shared.uSunDir },
    });
    this.quad = new THREE.Mesh(geometry, this.normalMat);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    const target = (type: THREE.TextureDataType) =>
      new THREE.WebGLRenderTarget(size, size, {
        type,
        format: THREE.RGBAFormat,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: false,
        wrapS: THREE.ClampToEdgeWrapping,
        wrapT: THREE.ClampToEdgeWrapping,
      });
    this.normalAO = target(THREE.HalfFloatType);
    this.normalAOPre = target(THREE.HalfFloatType);
    this.shadow = target(THREE.UnsignedByteType);
    this.shadowPre = target(THREE.UnsignedByteType);
  }

  private run(material: THREE.RawShaderMaterial, height: THREE.Texture, target: THREE.WebGLRenderTarget) {
    material.uniforms.uHeight.value = height;
    this.quad.material = material;
    const before = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(before);
  }

  bakeGround(height: THREE.Texture, pre = false) {
    this.run(this.normalMat, height, pre ? this.normalAOPre : this.normalAO);
  }

  bakeShadow(height: THREE.Texture, pre = false) {
    this.run(this.shadowMat, height, pre ? this.shadowPre : this.shadow);
  }

  dispose() {
    this.quad.geometry.dispose();
    this.normalMat.dispose();
    this.shadowMat.dispose();
    for (const t of [this.normalAO, this.normalAOPre, this.shadow, this.shadowPre]) t.dispose();
  }
}
