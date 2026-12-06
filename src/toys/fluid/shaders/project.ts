// The projection's passes, one GLSL program each, written to match
// reference.ts line for line: the divergence, a relaxation pass (Jacobi,
// or one colour of red–black Gauss–Seidel), the residual, the operator A
// applied to a field (for conjugate gradients), the residual summed onto the
// coarser grid, the coarse correction added back, a linear combination
// whose coefficient can be a ratio of two numbers kept on the GPU (CG's α
// and β never leave it), the gradient subtraction, and the reductions
// (sums for CG's dot products, maxima for the instruments).
//
// Each level has a face-weight texture uW (red: the face left of the cell,
// green: below it, blue: 1 if the cell is solved for) and its size uSize.

import { ENFORCE, HEADER } from "./common";

const OPERATOR = `
uniform sampler2D uW;
uniform ivec2 uSize;
float at(sampler2D s, ivec2 c) {
  return (c.x < 0 || c.y < 0 || c.x >= uSize.x || c.y >= uSize.y) ? 0.0 : texelFetch(s, c, 0).r;
}
bool solved(ivec2 c) { return texelFetch(uW, c, 0).b > 0.5; }
// Σ w·p over the cell's four faces, and Σ w.
vec2 stencil(sampler2D p, ivec2 c) {
  vec4 here = texelFetch(uW, c, 0);
  float we = texelFetch(uW, c + ivec2(1, 0), 0).r;
  float wn = texelFetch(uW, c + ivec2(0, 1), 0).g;
  float s = we * at(p, c + ivec2(1, 0)) + here.r * at(p, c - ivec2(1, 0)) + wn * at(p, c + ivec2(0, 1)) + here.g * at(p, c - ivec2(0, 1));
  return vec2(s, we + here.r + wn + here.g);
}
`;

/** Each solved cell's net outflow; read from the velocity (N+1 × M+1). */
export const DIVERGENCE = `${HEADER}${OPERATOR}
uniform sampler2D uVel;
out vec4 outColor;
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  if (!solved(c)) { outColor = vec4(0.0); return; }
  vec2 v = texelFetch(uVel, c, 0).rg;
  float d = texelFetch(uVel, c + ivec2(1, 0), 0).r - v.x + texelFetch(uVel, c + ivec2(0, 1), 0).g - v.y;
  outColor = vec4(d, 0.0, 0.0, 0.0);
}
`;

/**
 * One relaxation pass: uParity −1 for Jacobi, else only the cells of that
 * parity. uZero treats uP as all zeros (a V-cycle's first pass on a level),
 * which saves clearing the texture first: on some GPUs every pass, a clear
 * included, costs a fixed few hundredths of a millisecond however small.
 */
export const RELAX = `${HEADER}${OPERATOR}
uniform sampler2D uP;
uniform sampler2D uRhs;
uniform int uParity;
uniform int uZero;
out vec4 outColor;
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  float p = uZero == 1 ? 0.0 : texelFetch(uP, c, 0).r;
  if (!solved(c)) { outColor = vec4(0.0); return; }
  if (uParity >= 0 && ((c.x + c.y) & 1) != uParity) { outColor = vec4(p, 0.0, 0.0, 0.0); return; }
  vec2 s = stencil(uP, c);
  if (uZero == 1) s.x = 0.0;
  outColor = vec4(s.y > 0.0 ? (s.x - texelFetch(uRhs, c, 0).r) / s.y : 0.0, 0.0, 0.0, 0.0);
}
`;

/** rhs − A p. */
export const RESIDUAL = `${HEADER}${OPERATOR}
uniform sampler2D uP;
uniform sampler2D uRhs;
out vec4 outColor;
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  if (!solved(c)) { outColor = vec4(0.0); return; }
  vec2 s = stencil(uP, c);
  outColor = vec4(texelFetch(uRhs, c, 0).r - (s.x - s.y * texelFetch(uP, c, 0).r), 0.0, 0.0, 0.0);
}
`;

/** A d (for conjugate gradients). */
export const APPLY = `${HEADER}${OPERATOR}
uniform sampler2D uP;
out vec4 outColor;
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  if (!solved(c)) { outColor = vec4(0.0); return; }
  vec2 s = stencil(uP, c);
  outColor = vec4(s.x - s.y * texelFetch(uP, c, 0).r, 0.0, 0.0, 0.0);
}
`;

/**
 * The coarsest grid's solve in one pass: e = −(−A)⁺ rhs (the pseudo-inverse), each cell
 * the dot product of its row of the inverse (uploaded by solver.ts) with the
 * right-hand side.
 */
export const COARSE = `${HEADER}
uniform sampler2D uInv;
uniform sampler2D uRhs;
uniform ivec2 uSize;
out vec4 outColor;
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  int row = c.y * uSize.x + c.x;
  float e = 0.0;
  for (int j = 0; j < uSize.y; j++)
    for (int i = 0; i < uSize.x; i++)
      e += texelFetch(uInv, ivec2(j * uSize.x + i, row), 0).r * texelFetch(uRhs, ivec2(i, j), 0).r;
  outColor = vec4(-e, 0.0, 0.0, 0.0);
}
`;

/** The fine residual, summed over each coarse cell's children. Drawn at the coarse size; uW and uSize are the fine level's. */
export const RESTRICT = `${HEADER}${OPERATOR}
uniform sampler2D uP;
uniform sampler2D uRhs;
uniform sampler2D uCoarseW;
out vec4 outColor;
void main() {
  ivec2 C = ivec2(gl_FragCoord.xy);
  float sum = 0.0;
  if (texelFetch(uCoarseW, C, 0).b > 0.5) {
    for (int b = 0; b < 2; b++)
      for (int a = 0; a < 2; a++) {
        ivec2 c = 2 * C + ivec2(a, b);
        if (c.x >= uSize.x || c.y >= uSize.y || !solved(c)) continue;
        vec2 s = stencil(uP, c);
        sum += texelFetch(uRhs, c, 0).r - (s.x - s.y * texelFetch(uP, c, 0).r);
      }
  }
  outColor = vec4(sum, 0.0, 0.0, 0.0);
}
`;

/** Adds the coarse correction: each solved fine cell takes its parent's value. */
export const PROLONG = `${HEADER}${OPERATOR}
uniform sampler2D uP;
uniform sampler2D uE;
out vec4 outColor;
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  float p = texelFetch(uP, c, 0).r;
  if (solved(c)) p += texelFetch(uE, c / 2, 0).r;
  outColor = vec4(p, 0.0, 0.0, 0.0);
}
`;

/**
 * a·A + b·k·B, where k is 1, or num / den read from two 1 × 1 textures (0
 * when den is 0, as in reference.ts's safeRatio).
 */
export const LINCOMB = `${HEADER}
uniform sampler2D uA;
uniform sampler2D uB;
uniform sampler2D uNum;
uniform sampler2D uDen;
uniform float uCa;
uniform float uCb;
uniform int uRatio;
out vec4 outColor;
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  float k = 1.0;
  if (uRatio == 1) {
    float num = texelFetch(uNum, ivec2(0), 0).r;
    float den = texelFetch(uDen, ivec2(0), 0).r;
    k = (den != 0.0 && !isinf(num / den) && !isnan(num / den)) ? num / den : 0.0;
  }
  outColor = uCa * texelFetch(uA, c, 0) + uCb * k * texelFetch(uB, c, 0);
}
`;

/** Subtracts w times the pressure difference across each face (zero beyond the grid). Drawn on the velocity. */
export const GRADIENT = `${HEADER}
uniform ivec2 uN;
${ENFORCE}
uniform sampler2D uVel;
uniform sampler2D uP;
float at(ivec2 c) {
  return (c.x < 0 || c.y < 0 || c.x >= uN.x || c.y >= uN.y) ? 0.0 : texelFetch(uP, c, 0).r;
}
out vec4 outColor;
void main() {
  ivec2 t = ivec2(gl_FragCoord.xy);
  vec2 vel = texelFetch(uVel, t, 0).rg;
  vec2 w = texelFetch(uW, t, 0).rg;
  float p = at(t);
  vel.x -= w.x * (p - at(t - ivec2(1, 0)));
  vel.y -= w.y * (p - at(t - ivec2(0, 1)));
  outColor = vec4(enforce(t, vel), 0.0, 0.0);
}
`;

/**
 * One level of a reduction: each output texel combines a 4 × 4 block of the
 * input, by sum (uOp 0) or max (uOp 1). The first level reads the field:
 * uFirst 0 as it is, 1 the product of two fields (a dot product's terms),
 * 2 (|x|, x, −x) of a scalar (its largest magnitude, maximum and minus its
 * minimum), 3 the largest velocity component of a MAC velocity. uOffset
 * moves the output, so the last level can write into a slot of a results row.
 */
export const REDUCE = `${HEADER}
uniform sampler2D uA;
uniform sampler2D uB;
uniform ivec2 uInSize;
uniform int uOp;
uniform int uFirst;
uniform ivec2 uOffset;
out vec4 outColor;
vec4 value(ivec2 c) {
  vec4 a = texelFetch(uA, c, 0);
  if (uFirst == 1) return vec4(a.r * texelFetch(uB, c, 0).r, 0.0, 0.0, 0.0);
  if (uFirst == 2) return vec4(abs(a.r), a.r, -a.r, 0.0);
  if (uFirst == 3) {
    float u = c.y < uInSize.y - 1 ? abs(a.r) : 0.0;
    float v = c.x < uInSize.x - 1 ? abs(a.g) : 0.0;
    return vec4(max(u, v), 0.0, 0.0, 0.0);
  }
  return a;
}
void main() {
  ivec2 base = (ivec2(gl_FragCoord.xy) - uOffset) * 4;
  vec4 acc = uOp == 0 ? vec4(0.0) : vec4(-3.0e38);
  for (int j = 0; j < 4; j++)
    for (int i = 0; i < 4; i++) {
      ivec2 c = base + ivec2(i, j);
      if (c.x >= uInSize.x || c.y >= uInSize.y) continue;
      vec4 v = value(c);
      acc = uOp == 0 ? acc + v : max(acc, v);
    }
  outColor = acc;
}
`;
