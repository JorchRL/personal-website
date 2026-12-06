// Reductions on the GPU: a field folded to one number by passes that each
// combine 4 × 4 texels, until one texel is left; the last pass writes it
// into a destination texel (a 1 × 1 scalar that later passes read, such as
// CG's dot products, or a slot of the instruments' results row). Nothing
// is read back to the CPU here; see readback.ts.

import { int, ivec, pass, type Value } from "./pass";
import { drop, target, type Target } from "./targets";
import type { Owned } from "../kit/webgl";

type Program = { program: WebGLProgram; uniform: (name: string) => WebGLUniformLocation | null };

/** What the first pass reads: the field as it is, a product of two, (|x|, x, −x), or a MAC velocity's largest component. */
export const FIRST = { plain: 0, product: 1, range: 2, speed: 3 } as const;
export const OP = { sum: 0, max: 1 } as const;

export class Reducer {
  private chain: Target[] = [];
  private sizes: [number, number][] = [];

  constructor(
    private gl: WebGL2RenderingContext,
    private owned: Owned,
    private program: Program,
    readonly w: number,
    readonly h: number,
    internal: number,
  ) {
    let [cw, ch] = [w, h];
    while (cw > 1 || ch > 1) {
      cw = Math.ceil(cw / 4);
      ch = Math.ceil(ch / 4);
      this.sizes.push([cw, ch]);
    }
    // The last level is the destination's texel, not a texture of its own.
    for (const [a, b] of this.sizes.slice(0, -1)) this.chain.push(target(gl, owned, a, b, internal));
  }

  /** Folds `a` (and `b`, for a product) into the texel `at` of `dest`. */
  run(a: WebGLTexture, first: number, op: number, dest: Target, at: [number, number] = [0, 0], b?: WebGLTexture) {
    let input = a;
    let size: [number, number] = [this.w, this.h];
    for (let k = 0; k < this.sizes.length; k++) {
      const last = k === this.sizes.length - 1;
      const uniforms: Record<string, Value> = {
        uA: input,
        uB: b ?? input,
        uInSize: ivec(size[0], size[1]),
        uOp: int(op),
        uFirst: int(k === 0 ? first : FIRST.plain),
        uOffset: last ? ivec(at[0], at[1]) : ivec(0, 0),
      };
      if (last) pass(this.gl, this.program, dest, uniforms, at);
      else pass(this.gl, this.program, this.chain[k], uniforms);
      if (!last) input = this.chain[k].tex;
      size = this.sizes[k];
    }
  }

  dispose() {
    for (const t of this.chain) drop(this.owned, t);
    this.chain = [];
  }
}
