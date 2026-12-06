// Draws the pile with WebGL2: two depth pictures first (one from the lamp, one from
// under the floor), then the floor, the tubes, and the particles as balls on request.

import { createProgram } from "../kit/webgl";
import type { Camera } from "./camera";
import { MATERIALS } from "./materials";
import { lookAt, multiply, ortho, type Mat4 } from "./mat4";
import type { Pile } from "./pile";
import {
  DEPTH_FRAGMENT, DEPTH_VERTEX, DOT_FRAGMENT, DOT_VERTEX, FLOOR_FRAGMENT, FLOOR_VERTEX, LETTER_FRAGMENT, LETTER_VERTEX,
} from "./shaders";
import { STRIDE, Tubes } from "./tube";

/** A linked program and its uniforms (the kit's createProgram). */
type Program = ReturnType<typeof createProgram>;

/** How many times a furry letter is drawn again, each copy a little further out. */
const SHELLS = 14;
/** The side of the lamp's depth picture, and of the one taken from under the floor. */
const SHADOW_SIZE = 2048, HEIGHT_SIZE = 512;
/** The unit vector from the scene towards the key lamp: the shaders' KEY_DIRECTION. */
const KEY_DIRECTION = [0.45, 0.8, 0.4].map((v) => v / Math.hypot(0.45, 0.8, 0.4));

/** A depth texture to draw into, and the framebuffer that writes it. */
type DepthTarget = { framebuffer: WebGLFramebuffer; texture: WebGLTexture };

/**
 * A WebGL2 context for a scene in 3D. Unlike the grid toys' getGL2, it keeps the depth
 * buffer (nearer surfaces must hide further ones) and antialiased edges.
 */
export function getGL3D(canvas: HTMLCanvasElement): WebGL2RenderingContext {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: true, depth: true });
  if (!gl) throw new Error("WebGL2 is not available in this browser");
  return gl;
}

export class Renderer {
  readonly gl: WebGL2RenderingContext;
  /** The clear colour: the page's paper. */
  paper: [number, number, number] = [0.93, 0.95, 0.95];
  readonly tubes: Tubes;
  /** Draw the particles over the tubes. */
  showParticles = false;
  /** Which of MATERIALS each letter wears. */
  look = [0, 1, 2, 3, 4];
  /** What the last frame cost, for the readout: triangles drawn, and the mesh's rebuild. */
  triangles = 0;
  meshMs = 0;
  private pile: Pile;
  private dots: Program;
  private dotArray: WebGLVertexArrayObject;
  private dotCentres: WebGLBuffer;
  private dotData: Float32Array;
  private dotIndices = 0;
  private letters: Program;
  private tubeArray: WebGLVertexArrayObject;
  private tubeVertices: WebGLBuffer;
  private depth: Program;
  private floor: Program;
  private floorArray: WebGLVertexArrayObject;
  private shadow: DepthTarget;
  private height: DepthTarget;
  private lightViewProjection: Mat4;
  private heightViewProjection: Mat4;

  constructor(canvas: HTMLCanvasElement, pile: Pile) {
    const gl = (this.gl = getGL3D(canvas));
    this.pile = pile;

    // the particles: one small ball, drawn once per particle (instancing)
    this.dots = createProgram(gl, DOT_VERTEX, DOT_FRAGMENT);
    const ball = makeBall(8, 12);
    this.dotIndices = ball.indices.length;
    // a vertex array remembers which buffer feeds which attribute, and how
    this.dotArray = gl.createVertexArray();
    gl.bindVertexArray(this.dotArray);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, ball.corners, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    this.dotCentres = gl.createBuffer();
    this.dotData = new Float32Array(pile.world.n * 3);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dotCentres);
    gl.bufferData(gl.ARRAY_BUFFER, this.dotData, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    // attribute 1 moves on once per ball, not once per vertex
    gl.vertexAttribDivisor(1, 1);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ball.indices, gl.STATIC_DRAW);

    // the tubes: one buffer of vertices, rewritten every frame, and their triangles
    this.tubes = new Tubes(pile);
    this.letters = createProgram(gl, LETTER_VERTEX, LETTER_FRAGMENT);
    this.tubeArray = gl.createVertexArray();
    gl.bindVertexArray(this.tubeArray);
    this.tubeVertices = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.tubeVertices);
    gl.bufferData(gl.ARRAY_BUFFER, this.tubes.vertices, gl.DYNAMIC_DRAW);
    // position, normal and uv share each vertex's 8 floats: where each starts, in floats
    for (const [location, size, offset] of [[0, 3, 0], [1, 3, 3], [2, 2, 6]]) {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, STRIDE * 4, offset * 4);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, this.tubes.indices, gl.STATIC_DRAW);

    // the floor: four corners of a square, stretched in its shader
    this.floor = createProgram(gl, FLOOR_VERTEX, FLOOR_FRAGMENT);
    this.floorArray = gl.createVertexArray();
    gl.bindVertexArray(this.floorArray);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    // the two depth pictures, and the camera each is taken with
    this.depth = createProgram(gl, DEPTH_VERTEX, DEPTH_FRAGMENT);
    this.shadow = this.depthTarget(SHADOW_SIZE, true);
    this.height = this.depthTarget(HEIGHT_SIZE, false);
    // the lamp: 12 units out along its direction, looking at the middle of the floor,
    // through a box 13 wide that holds the whole stage
    const lamp = KEY_DIRECTION.map((v) => v * 12) as [number, number, number];
    this.lightViewProjection = multiply(ortho(-6.5, 6.5, -6.5, 6.5, 1, 24), lookAt(lamp, [0, 0, 0], [0, 1, 0]));
    // from one unit under the floor, looking straight up, with z as the picture's "up".
    // Depth 0 to 1 covers heights −0.5 to 5.5
    this.heightViewProjection = multiply(ortho(-6, 6, -6, 6, 0.5, 6.5), lookAt([0, -1, 0], [0, 0, 0], [0, 0, 1]));
    gl.bindVertexArray(null);
  }

  /**
   * A square depth texture and its framebuffer, with no colour at all. `compare` makes
   * it a shadow sampler: reading it answers "is this depth nearer than what is stored",
   * blended over the four texels round the point.
   */
  private depthTarget(size: number, compare: boolean): DepthTarget {
    const gl = this.gl;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
    const filter = compare ? gl.LINEAR : gl.NEAREST;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (compare) {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    }
    const framebuffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, texture, 0);
    // nothing to draw colour into, and nothing to read it from
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { framebuffer, texture };
  }

  /** One picture of the pile as it is now. */
  draw(camera: Camera) {
    const gl = this.gl, canvas = gl.canvas as HTMLCanvasElement;
    const before = performance.now();
    this.tubes.update();
    this.meshMs = performance.now() - before;
    this.triangles = 0;
    gl.bindVertexArray(this.tubeArray);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.tubeVertices);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.tubes.vertices);
    gl.enable(gl.DEPTH_TEST);

    // 1 and 2: the tubes' depth as the lamp sees it, and as seen from under the floor
    gl.useProgram(this.depth.program);
    for (const [target, size, viewProjection] of [
      [this.shadow, SHADOW_SIZE, this.lightViewProjection],
      [this.height, HEIGHT_SIZE, this.heightViewProjection],
    ] as const) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
      gl.viewport(0, 0, size, size);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.uniformMatrix4fv(this.depth.uniform("uViewProjection"), false, viewProjection);
      gl.drawElements(gl.TRIANGLES, this.tubes.indices.length, gl.UNSIGNED_SHORT, 0);
      this.triangles += this.tubes.triangles;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // 3: the picture
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(this.paper[0], this.paper[1], this.paper[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const viewProjection = camera.viewProjection(canvas.width / canvas.height);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadow.texture);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.height.texture);

    gl.useProgram(this.floor.program);
    gl.uniformMatrix4fv(this.floor.uniform("uViewProjection"), false, viewProjection);
    gl.uniformMatrix4fv(this.floor.uniform("uLightViewProjection"), false, this.lightViewProjection);
    gl.uniform1i(this.floor.uniform("uShadow"), 0);
    gl.uniform1i(this.floor.uniform("uHeight"), 1);
    gl.uniform3fv(this.floor.uniform("uPaper"), this.paper);
    gl.bindVertexArray(this.floorArray);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    this.triangles += 2;

    const u = this.letters.uniform;
    gl.useProgram(this.letters.program);
    gl.uniformMatrix4fv(u("uViewProjection"), false, viewProjection);
    gl.uniform3fv(u("uEye"), camera.eye());
    gl.uniform1f(u("uRadius"), this.pile.world.p.radius);
    gl.uniformMatrix4fv(u("uLightViewProjection"), false, this.lightViewProjection);
    gl.uniform1i(u("uShadow"), 0);
    gl.bindVertexArray(this.tubeArray);
    this.tubes.letterRange.forEach((range, li) => {
      // a letter's look is a handful of uniforms, set before its triangles are drawn
      const look = MATERIALS[this.look[li]];
      gl.uniform3fv(u("uBase"), look.base);
      gl.uniform1f(u("uMetal"), look.metal);
      gl.uniform1f(u("uRough"), look.rough);
      gl.uniform1f(u("uCoat"), look.coat);
      gl.uniform1f(u("uCoatRough"), look.coatRough);
      gl.uniform1f(u("uIrid"), look.irid);
      gl.uniform1f(u("uFilm"), look.film);
      gl.uniform3fv(u("uSheen"), look.sheen);
      gl.uniform1f(u("uBump"), look.bump);
      gl.uniform1f(u("uBumpFreq"), look.bumpFreq);
      gl.uniform1f(u("uFuzz"), look.fuzz);
      // the offset is in bytes, and an index is two
      // fur: the same triangles again and again, each shell pushed further out along the
      // normals and cut into finer fibres. Shell 0 is the skin itself
      const shells = look.fuzz > 0 ? SHELLS : 0;
      for (let s = 0; s <= shells; s++) {
        gl.uniform1f(u("uShell"), shells ? s / shells : 0);
        gl.drawElements(gl.TRIANGLES, range.count, gl.UNSIGNED_SHORT, range.start * 2);
        this.triangles += range.count / 3;
      }
    });

    if (this.showParticles) this.drawDots(viewProjection);
    gl.bindVertexArray(null);
  }

  /** The particles as balls: their centres go up in one buffer, and one call draws all. */
  private drawDots(viewProjection: Float32Array) {
    const gl = this.gl, { pos, n, p, helper } = this.pile.world;
    let count = 0;
    for (let i = 0; i < n; i++) {
      if (helper[i]) continue;
      this.dotData.set([pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], count * 3);
      count++;
    }
    gl.useProgram(this.dots.program);
    gl.uniformMatrix4fv(this.dots.uniform("uViewProjection"), false, viewProjection);
    gl.uniform1f(this.dots.uniform("uRadius"), p.radius * 1.02);
    gl.bindVertexArray(this.dotArray);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dotCentres);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.dotData, 0, count * 3);
    gl.drawElementsInstanced(gl.TRIANGLES, this.dotIndices, gl.UNSIGNED_SHORT, 0, count);
  }
}

/** A unit ball as triangles: `rings` bands from pole to pole, `sides` round each. */
function makeBall(rings: number, sides: number) {
  const corners: number[] = [], indices: number[] = [];
  for (let a = 0; a <= rings; a++) {
    for (let b = 0; b <= sides; b++) {
      const down = (a / rings) * Math.PI, round = (b / sides) * 2 * Math.PI;
      corners.push(Math.sin(down) * Math.cos(round), Math.cos(down), Math.sin(down) * Math.sin(round));
    }
  }
  for (let a = 0; a < rings; a++) {
    for (let b = 0; b < sides; b++) {
      const i = a * (sides + 1) + b;
      indices.push(i, i + 1, i + sides + 1, i + 1, i + sides + 2, i + sides + 1);
    }
  }
  return { corners: new Float32Array(corners), indices: new Uint16Array(indices) };
}
