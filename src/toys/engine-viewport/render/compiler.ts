// Compiling the scene shader without freezing the page. With
// KHR_parallel_shader_compile, the driver compiles on its own thread: the
// program is submitted, and each frame asks whether it is done
// (COMPLETION_STATUS_KHR) before touching its status, which would block.
// Without the extension the status call blocks; it is made a frame after the
// request, so the panels can say "compiling" first. Either way the previous
// program keeps drawing until the new one has linked, and a failure leaves it
// in place and reports the driver's log.

export type Linked = {
  program: WebGLProgram;
  uniform: (name: string) => WebGLUniformLocation | null;
  source: string;
  /** Milliseconds from submission until the editor saw it linked (one frame's resolution with the extension). */
  ms: number;
  /** Whatever the caller attached when it submitted (the layout the program reads). */
  tag: unknown;
};

export type CompileOutcome =
  | { kind: "linked"; linked: Linked; previous: Linked | null }
  | { kind: "failed"; log: string; ms: number; source: string };

type Pending = {
  program: WebGLProgram;
  shaders: WebGLShader[];
  source: string;
  started: number;
  tag: unknown;
  polls: number;
};

export function shaderCompiler(gl: WebGL2RenderingContext, vertex: string) {
  const parallel = gl.getExtension("KHR_parallel_shader_compile") as { COMPLETION_STATUS_KHR: number } | null;
  let pending: Pending | null = null;
  let active: Linked | null = null;

  const drop = (p: Pending) => {
    if (gl.isContextLost()) return;
    p.shaders.forEach((s) => gl.deleteShader(s));
    gl.deleteProgram(p.program);
  };

  return {
    parallel: !!parallel,
    get active() {
      return active;
    },
    get busy() {
      return pending !== null;
    },
    /** Starts compiling; a compile already under way is abandoned (only the newest scene matters). */
    submit(source: string, tag: unknown) {
      if (pending) drop(pending);
      const program = gl.createProgram();
      const shaders: WebGLShader[] = [];
      for (const [type, src] of [
        [gl.VERTEX_SHADER, vertex],
        [gl.FRAGMENT_SHADER, source],
      ] as const) {
        const s = gl.createShader(type)!;
        gl.shaderSource(s, src);
        gl.compileShader(s);
        gl.attachShader(program, s);
        shaders.push(s);
      }
      gl.linkProgram(program);
      pending = { program, shaders, source, started: performance.now(), tag, polls: 0 };
    },
    /** Called once a frame: reports the outcome when the pending program is done. */
    poll(): CompileOutcome | null {
      const p = pending;
      if (!p) return null;
      p.polls++;
      if (parallel) {
        if (!gl.getProgramParameter(p.program, parallel.COMPLETION_STATUS_KHR)) return null;
      } else if (p.polls < 2) return null;
      pending = null;
      const ms = performance.now() - p.started;
      if (!gl.getProgramParameter(p.program, gl.LINK_STATUS)) {
        const log = [gl.getShaderInfoLog(p.shaders[1]), gl.getShaderInfoLog(p.shaders[0]), gl.getProgramInfoLog(p.program)]
          .filter(Boolean)
          .join("\n")
          .trim();
        drop(p);
        return { kind: "failed", log: log || "The program did not link.", ms, source: p.source };
      }
      const locations = new Map<string, WebGLUniformLocation | null>();
      const program = p.program;
      const linked: Linked = {
        program,
        source: p.source,
        ms,
        tag: p.tag,
        uniform: (name) => {
          if (!locations.has(name)) locations.set(name, gl.getUniformLocation(program, name));
          return locations.get(name) ?? null;
        },
      };
      const block = gl.getUniformBlockIndex(program, "Nodes");
      if (block !== gl.INVALID_INDEX) gl.uniformBlockBinding(program, block, 0);
      p.shaders.forEach((s) => {
        gl.detachShader(program, s);
        gl.deleteShader(s);
      });
      const previous = active;
      active = linked;
      if (previous && !gl.isContextLost()) gl.deleteProgram(previous.program);
      return { kind: "linked", linked, previous };
    },
    dispose() {
      if (pending) drop(pending);
      pending = null;
      if (active && !gl.isContextLost()) gl.deleteProgram(active.program);
      active = null;
    },
  };
}

/** The line of the generated source a driver error points at ("ERROR: 0:123: …"), for the console. */
export function errorExcerpt(log: string, source: string): string | null {
  const m = /ERROR:\s*\d+:(\d+):/.exec(log);
  if (!m) return null;
  const n = Number(m[1]);
  const lines = source.split("\n");
  return lines[n - 1]?.trim() ?? null;
}
