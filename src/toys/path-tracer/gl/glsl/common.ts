// What every pass's fragment shader starts with: the version, precision,
// constants, and fetching a texel of a scene texture by its index (the
// textures are TEX_W texels wide, indexed row by row).

import { TEX_W } from "../../core/pack";

export const HEADER = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

#define TEX_W ${TEX_W}
#define PI 3.14159265358979
#define TWO_PI 6.28318530717959
#define INV_PI 0.318309886183791
#define INF 1e30

vec4 fetchAt(sampler2D t, int i) {
  return texelFetch(t, ivec2(i % TEX_W, i / TEX_W), 0);
}

float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float maxc(vec3 c) { return max(c.r, max(c.g, c.b)); }
`;
