// Compiling the toy's twenty-odd programs without freezing the page: all
// are handed to the driver at once, and where the browser offers
// KHR_parallel_shader_compile the frame loop polls them until they are done
// instead of blocking on the first status query. Until then the still stays
// on screen. Every program is deleted on dispose (the context is lost then
// too, which frees them anyway).

import { FULLSCREEN_VERTEX } from "../kit/webgl";

export type Program = { program: WebGLProgram; uniform: (name: string) => WebGLUniformLocation | null };

export function compileAll<K extends string>(gl: WebGL2RenderingContext, fragments: Record<K, string>) {
  const parallel = gl.getExtension("KHR_parallel_shader_compile") as { COMPLETION_STATUS_KHR: number } | null;
  const made: { name: K; program: WebGLProgram; shaders: WebGLShader[] }[] = [];
  const vertex = gl.createShader(gl.VERTEX_SHADER)!;
  gl.shaderSource(vertex, FULLSCREEN_VERTEX);
  gl.compileShader(vertex);
  for (const name of Object.keys(fragments) as K[]) {
    const fragment = gl.createShader(gl.FRAGMENT_SHADER)!;
    gl.shaderSource(fragment, fragments[name]);
    gl.compileShader(fragment);
    const program = gl.createProgram();
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    made.push({ name, program, shaders: [fragment] });
  }
  let done: Record<K, Program> | null = null;

  return {
    /** The programs once all have linked; null while the driver is still at work. Throws on an error. */
    poll(): Record<K, Program> | null {
      if (done) return done;
      if (parallel && !made.every((m) => gl.getProgramParameter(m.program, parallel.COMPLETION_STATUS_KHR))) return null;
      const out = {} as Record<K, Program>;
      for (const m of made) {
        if (!gl.getProgramParameter(m.program, gl.LINK_STATUS) && !gl.isContextLost()) {
          throw new Error(
            `Fluid program "${m.name}" did not link: ${gl.getShaderInfoLog(m.shaders[0]) || gl.getProgramInfoLog(m.program)}`,
          );
        }
        const cache = new Map<string, WebGLUniformLocation | null>();
        const program = m.program;
        out[m.name] = {
          program,
          uniform: (u) => {
            if (!cache.has(u)) cache.set(u, gl.getUniformLocation(program, u));
            return cache.get(u) ?? null;
          },
        };
      }
      done = out;
      return out;
    },
    dispose() {
      if (gl.isContextLost()) return;
      for (const m of made) {
        m.shaders.forEach((s) => gl.deleteShader(s));
        gl.deleteProgram(m.program);
      }
      gl.deleteShader(vertex);
    },
  };
}
