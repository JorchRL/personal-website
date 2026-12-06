// Water: the sea (one big plane at 0 m, out to the horizon) and the lakes
// (flat quads at each lake's level, built from stage 5's lake map), drawn
// with one material. The surface's ripples are a few travelling sine waves,
// used only for its normal. It reflects the sky (or, at the sea's level with
// reflections on, the mirrored scene), takes its colour from its depth over
// the ground below (read from the heightfield: shallow water is clear, deep
// water dark), shows a little foam at the shore, and fades where it is
// shallow, which also hides the depth buffer's fight at the waterline.

import * as THREE from "three";
import type { Grid } from "../core/field";
import { CELL } from "../core/field";
import { SEA_DEPTH } from "../core/shape";
import { HEIGHT_GLSL, NOISE_GLSL, SKY_GLSL, TONE_GLSL } from "./glsl";
import type { SharedUniforms } from "./terrain";

const VERTEX = /* glsl */ `
precision highp float;
in vec3 position;
uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
uniform mat4 modelMatrix;
out vec3 vWorld;
out vec4 vClip;
void main() {
  vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
  vClip = gl_Position;
}
`;

const FRAGMENT = /* glsl */ `
precision highp float;
precision highp int;
uniform vec3 cameraPosition;
uniform float uTime;
uniform sampler2D uShadow;
uniform sampler2D uReflection;
uniform float uReflect;
${HEIGHT_GLSL}
${NOISE_GLSL}
${SKY_GLSL}
${TONE_GLSL}
in vec3 vWorld;
in vec4 vClip;
out vec4 fragColor;

vec3 waveNormal(vec2 p, float fade) {
  vec2 g = vec2(0.0);
  // Direction, wavelength (m), amplitude (m): slopes add up into the normal.
  vec3 w[5] = vec3[5](vec3(0.8, 0.6, 31.0), vec3(-0.3, 0.95, 17.0), vec3(0.95, -0.3, 9.0), vec3(-0.7, -0.7, 5.3), vec3(0.2, -0.98, 3.1));
  for (int i = 0; i < 5; i++) {
    vec2 dir = normalize(w[i].xy);
    float k = 6.2831853 / w[i].z;
    float speed = sqrt(9.81 / k);
    float phase = k * dot(dir, p) - speed * k * uTime;
    g += dir * k * 0.035 * w[i].z * 0.06 * cos(phase);
  }
  g += 0.05 * vec2(gnoise(p * 0.11 + uTime * 0.05, 7u), gnoise(p * 0.11 - uTime * 0.04, 8u));
  return normalize(vec3(-g.x * fade, 1.0, -g.y * fade));
}

void main() {
  vec2 p = vWorld.xz;
  bool inside = p.x >= 0.0 && p.y >= 0.0 && p.x <= EXTENT && p.y <= EXTENT;
  float ground = inside ? heightAt(uHeight, p) : -${SEA_DEPTH.toFixed(1)};
  float depth = vWorld.y - ground;
  if (depth <= 0.0) discard;
  vec3 toEye = cameraPosition - vWorld;
  float dist = length(toEye);
  vec3 v = toEye / dist;
  float fade = 1.0 - smoothstep(600.0, 5000.0, dist);
  vec3 n = waveNormal(p, fade);
  vec3 r = reflect(-v, n);
  r.y = abs(r.y);
  float cosV = max(dot(v, n), 0.0);
  float fres = 0.02 + 0.98 * pow(1.0 - cosV, 5.0);
  float sun = inside ? texture(uShadow, p / EXTENT).r : 1.0;
  vec3 sunCol = sunLight();
  vec3 refl = skyColor(r);
  if (uReflect > 0.5 && vWorld.y < 0.5) {
    vec2 suv = vClip.xy / vClip.w * 0.5 + 0.5;
    suv += n.xz * 0.05 * fade;
    vec4 mirrored = texture(uReflection, suv);
    refl = mix(refl, mirrored.rgb * 0.85, mirrored.a);
  }
  float spec = pow(max(dot(r, uSunDir), 0.0), 600.0) * 18.0 + pow(max(dot(r, uSunDir), 0.0), 60.0) * 0.4;
  refl += sunCol * spec * sun;
  // The water's own colour: light scattered back from inside it, bluer and darker with depth.
  vec3 deep = vec3(0.004, 0.022, 0.032);
  vec3 shallow = vec3(0.03, 0.11, 0.11);
  vec3 body = mix(shallow, deep, 1.0 - exp(-depth * 0.06));
  body *= sunCol * max(uSunDir.y, 0.0) * (0.4 + 0.6 * sun) / 3.14159 + skyColor(vec3(0.0, 1.0, 0.0));
  vec3 col = mix(body, refl, fres);
  // Foam where the water thins out at the shore.
  float foam = (1.0 - smoothstep(0.0, 1.2, depth)) * smoothstep(0.35, 0.75, gnoise(p * 0.4 + uTime * 0.3, 9u) * 0.5 + 0.5 + 0.2);
  col = mix(col, (sunCol * max(uSunDir.y, 0.1) / 3.14159 + skyColor(vec3(0.0, 1.0, 0.0))) * 0.7, foam * 0.6);
  float alpha = clamp(1.0 - exp(-depth * 0.9), 0.0, 1.0);
  alpha = max(alpha, fres * smoothstep(0.0, 0.4, depth));
  col = aerial(col, -v, dist, cameraPosition.y, vWorld.y);
  fragColor = vec4(display(col), alpha);
}
`;

export class Water {
  readonly group = new THREE.Group();
  readonly material: THREE.RawShaderMaterial;
  readonly uniforms: Record<string, THREE.IUniform>;
  private sea: THREE.Mesh;
  private lakes: THREE.Mesh | null = null;

  constructor(shared: SharedUniforms, height: THREE.Texture, shadow: THREE.Texture, reflection: THREE.Texture) {
    this.uniforms = {
      ...shared,
      uHeight: { value: height },
      uShadow: { value: shadow },
      uReflection: { value: reflection },
      uReflect: { value: 0 },
    };
    this.material = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
    });
    // The sea: denser near the island, out to 120 km.
    const sea = new THREE.PlaneGeometry(240_000, 240_000, 48, 48);
    sea.rotateX(-Math.PI / 2);
    this.sea = new THREE.Mesh(sea, this.material);
    this.sea.position.set(5120, 0, 5120);
    this.sea.frustumCulled = false;
    this.group.add(this.sea);
  }

  set seaVisible(on: boolean) {
    this.sea.visible = on;
  }

  private lakesShown = true;
  setLakesVisible(on: boolean) {
    this.lakesShown = on;
    if (this.lakes) this.lakes.visible = on;
  }

  /** Rebuilds the lakes' mesh: a quad per lake cell (and one cell round it), at the lake's level. */
  setLakes(level: Grid | null, lake: Grid | null, n: number) {
    if (this.lakes) {
      this.group.remove(this.lakes);
      this.lakes.geometry.dispose();
      this.lakes = null;
    }
    if (!level || !lake) return;
    const positions: number[] = [];
    const indices: number[] = [];
    for (let y = 0; y < n - 1; y++) {
      for (let x = 0; x < n - 1; x++) {
        // The cell's square spans samples (x, y) to (x+1, y+1): water if any corner (or a neighbour) is lake.
        let surface = -Infinity;
        for (let dy = -1; dy <= 2; dy++) {
          for (let dx = -1; dx <= 2; dx++) {
            const cx = x + dx;
            const cy = y + dy;
            if (cx < 0 || cy < 0 || cx >= n || cy >= n) continue;
            const i = cy * n + cx;
            if (lake[i] > 0) surface = Math.max(surface, level[i]);
          }
        }
        if (surface === -Infinity) continue;
        const k = positions.length / 3;
        positions.push(x * CELL, surface, y * CELL, (x + 1) * CELL, surface, y * CELL);
        positions.push(x * CELL, surface, (y + 1) * CELL, (x + 1) * CELL, surface, (y + 1) * CELL);
        indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
      }
    }
    if (!positions.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    g.setIndex(indices);
    this.lakes = new THREE.Mesh(g, this.material);
    this.lakes.frustumCulled = false;
    this.lakes.visible = this.lakesShown;
    this.group.add(this.lakes);
  }

  get triangles(): number {
    const count = (m: THREE.Mesh | null) => (m && m.visible ? (m.geometry.index?.count ?? 0) / 3 : 0);
    return count(this.sea) + count(this.lakes);
  }

  dispose() {
    this.sea.geometry.dispose();
    this.lakes?.geometry.dispose();
    this.material.dispose();
  }
}
