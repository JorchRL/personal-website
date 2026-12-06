// Shader programs compiled without freezing the page. With
// KHR_parallel_shader_compile the driver compiles on its own threads and the
// page asks, frame by frame, whether a program is done; only then does it
// read the link status (which would otherwise block until compilation ends).
// Without the extension it still compiles, but the first status read blocks.

import { FULLSCREEN_VERTEX } from "../../kit/webgl";

const COMPLETION_STATUS_KHR = 0x91b1;

export type Program = {
  program: WebGLProgram;
  /** A uniform's location, cached. */
  u: (name: string) => WebGLUniformLocation | null;
};

export type PendingProgram = {
  /** True once the driver has finished (or at once, without the extension). */
  done: () => boolean;
  /** The linked program; throws with the info log if it failed. */
  finish: () => Program;
  program: WebGLProgram;
};

export function compileAsync(gl: WebGL2RenderingContext, fragment: string, vertex = FULLSCREEN_VERTEX): PendingProgram {
  const parallel = gl.getExtension("KHR_parallel_shader_compile") !== null;
  const program = gl.createProgram();
  const shaders = ([
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const).map(([type, source]) => {
    const s = gl.createShader(type);
    if (!s) throw new Error("Could not create a shader");
    gl.shaderSource(s, source);
    gl.compileShader(s);
    gl.attachShader(program, s);
    return s;
  });
  gl.linkProgram(program);
  return {
    program,
    done: () => !parallel || gl.isContextLost() || (gl.getProgramParameter(program, COMPLETION_STATUS_KHR) as boolean),
    finish: () => {
      if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
        const logs = shaders.map((s) => gl.getShaderInfoLog(s)).filter(Boolean).join("\n");
        throw new Error(`Path tracer shader failed: ${logs || gl.getProgramInfoLog(program)}`);
      }
      shaders.forEach((s) => gl.deleteShader(s));
      const cache = new Map<string, WebGLUniformLocation | null>();
      return {
        program,
        u: (name) => {
          if (!cache.has(name)) cache.set(name, gl.getUniformLocation(program, name));
          return cache.get(name) ?? null;
        },
      };
    },
  };
}
