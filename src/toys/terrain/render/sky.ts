// The sky: one triangle over the whole screen, at the far plane, drawn
// behind everything. Each pixel turns back into a view direction and takes
// the sky's colour (glsl.ts), the sun's disc, and a thin layer of high cloud
// lit from the sun's side.

import * as THREE from "three";
import { NOISE_GLSL, SKY_GLSL, TONE_GLSL } from "./glsl";
import type { SharedUniforms } from "./terrain";

const VERTEX = /* glsl */ `
precision highp float;
in vec3 position;
out vec2 vNdc;
void main() {
  vNdc = position.xy;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
precision highp float;
precision highp int;
uniform mat4 uInvViewProj;
uniform vec3 cameraPosition;
uniform float uTime;
${NOISE_GLSL}
${SKY_GLSL}
${TONE_GLSL}
in vec2 vNdc;
out vec4 fragColor;

float clouds(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += a * gnoise(p, uint(41 + i));
    p = mat2(1.6, 1.2, -1.2, 1.6) * p;
    a *= 0.5;
  }
  return s;
}

void main() {
  vec4 far = uInvViewProj * vec4(vNdc, 1.0, 1.0);
  vec3 d = normalize(far.xyz / far.w - cameraPosition);
  vec3 col = skyColor(d) + sunDisc(d);
  if (d.y > 0.01) {
    // A cloud deck 4 km up, drifting.
    vec2 q = (cameraPosition.xz + d.xz * (4000.0 - cameraPosition.y) / d.y) / 9000.0 + vec2(uTime * 0.002, 0.0);
    float c = smoothstep(0.05, 0.55, clouds(q) + 0.12);
    c *= smoothstep(0.01, 0.12, d.y);
    vec3 lit = sunLight() * (0.06 + 0.1 * pow(max(dot(d, uSunDir), 0.0), 6.0)) + skyColor(vec3(0.0, 1.0, 0.0)) * 0.9;
    col = mix(col, lit, c * 0.55);
  }
  fragColor = vec4(display(col), 1.0);
}
`;

export class Sky {
  readonly mesh: THREE.Mesh;
  readonly uniforms: Record<string, THREE.IUniform>;
  constructor(shared: SharedUniforms) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.uniforms = { ...shared, uInvViewProj: { value: new THREE.Matrix4() } };
    const material = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: this.uniforms,
      depthWrite: false,
      depthTest: true,
      depthFunc: THREE.LessEqualDepth,
    });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10; // after the opaque ground, so the depth test skips covered pixels
  }

  update(camera: THREE.Camera) {
    (this.uniforms.uInvViewProj.value as THREE.Matrix4).multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
