// A frame profiler with named scopes: each pass of a frame (scene,
// accumulate, bloom, composite) is timed on the GPU with
// EXT_disjoint_timer_query_webgl2 where the browser offers it. Queries
// resolve a few frames late, so each scope keeps a small pool in flight and
// reads whichever have finished; a disjoint event (the GPU was interrupted)
// discards them. Results are smoothed averages, in milliseconds.

type TimerExt = { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number };

const ema = (prev: number | null, x: number, w = 0.12) => (prev === null ? x : prev + (x - prev) * w);

export class Profiler {
  private ext: TimerExt | null;
  private free: WebGLQuery[] = [];
  private pending: { scope: string; query: WebGLQuery }[] = [];
  private open: WebGLQuery | null = null;
  /** GPU ms per scope, smoothed. */
  gpu = new Map<string, number>();
  private resolved = new Map<string, { ms: number; n: number }>();
  cpuMs: number | null = null;
  frameMs: number | null = null;
  worstMs = 0;
  private window: number[] = [];
  private last = 0;
  private cpuStart = 0;

  constructor(private gl: WebGL2RenderingContext) {
    this.ext = gl.getExtension("EXT_disjoint_timer_query_webgl2") as TimerExt | null;
  }

  get hasGpuTimer() {
    return this.ext !== null;
  }

  /** Total GPU ms of the last measured frames, or null without a timer. */
  get gpuMs(): number | null {
    if (!this.gpu.size) return null;
    const v = [...this.gpu.values()];
    return this.cumulative ? Math.max(...v) : v.reduce((a, b) => a + b, 0);
  }

  /**
   * Some drivers (Apple's Metal through ANGLE, measured) time the whole command buffer for
   * every query, so each pass reports about the frame's total. Seen when the light passes
   * after the scene report nearly as much as it: then only the first pass and the total are
   * real, and the panel says so.
   */
  get cumulative(): boolean {
    const scene = this.gpu.get("scene");
    const rest = [...this.gpu.entries()].filter(([k]) => k !== "scene").map(([, v]) => v);
    return !!scene && scene > 1 && rest.length > 0 && rest.every((v) => v > scene * 0.7);
  }

  beginFrame(now: number) {
    if (this.last) {
      const dt = Math.min(now - this.last, 250);
      this.frameMs = ema(this.frameMs, dt, 0.1);
      this.window.push(dt);
      if (this.window.length > 60) this.window.shift();
      this.worstMs = Math.max(...this.window);
    }
    this.last = now;
    this.cpuStart = performance.now();
    this.poll();
  }

  endFrame() {
    this.cpuMs = ema(this.cpuMs, performance.now() - this.cpuStart, 0.1);
  }

  /** The loop stopped: the next interval is not a frame time. */
  pause() {
    this.last = 0;
    this.window.length = 0;
  }

  scope(name: string, run: () => void) {
    const { gl, ext } = this;
    if (!ext || this.open || this.pending.length > 24) {
      run();
      return;
    }
    const q = this.free.pop() ?? gl.createQuery();
    gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
    this.open = q;
    run();
    gl.endQuery(ext.TIME_ELAPSED_EXT);
    // Some drivers (Metal through ANGLE) time whole command buffers: without a flush, every
    // pass of the frame would report the frame's total. Flushing ends the buffer at the pass.
    gl.flush();
    this.open = null;
    this.pending.push({ scope: name, query: q });
  }

  private poll() {
    const { gl, ext } = this;
    if (!ext) return;
    const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT) as boolean;
    this.resolved.clear();
    while (this.pending.length) {
      const { scope, query } = this.pending[0];
      if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) break;
      this.pending.shift();
      if (!disjoint) {
        const ms = (gl.getQueryParameter(query, gl.QUERY_RESULT) as number) / 1e6;
        const r = this.resolved.get(scope) ?? { ms: 0, n: 0 };
        this.resolved.set(scope, { ms: r.ms + ms, n: r.n + 1 });
      }
      this.free.push(query);
    }
    // Several frames' queries can resolve at once: each scope takes their mean.
    for (const [scope, r] of this.resolved) this.gpu.set(scope, ema(this.gpu.get(scope) ?? null, r.ms / r.n));
  }

  /** Forgets a scope that no longer runs (bloom switched off), so totals stay honest. */
  drop(scope: string) {
    this.gpu.delete(scope);
  }

  dispose() {
    if (this.gl.isContextLost()) return;
    for (const q of [...this.free, ...this.pending.map((p) => p.query)]) this.gl.deleteQuery(q);
    this.free = [];
    this.pending = [];
  }
}

/**
 * Dynamic resolution: a render scale held near a GPU budget. Every 20 frames,
 * over budget by more than 15% it scales down by the square root of
 * budget / time (cost goes with pixels, pixels with the scale squared), at
 * most 30% at once; under 60% of budget it steps up 6%. Without a GPU timer it
 * can only see long frames: over 44 ms it steps down, under 36 ms it creeps up.
 */
export class ResolutionGovernor {
  private frames = 0;
  private coolDown = 0;
  constructor(
    public scale: number,
    public min: number,
    public max: number,
    public budgetMs: number,
  ) {}

  update(gpuMs: number | null, frameMs: number | null): boolean {
    if (++this.frames < 20) return false;
    this.frames = 0;
    const before = this.scale;
    if (gpuMs !== null) {
      const ratio = this.budgetMs / Math.max(gpuMs, 0.05);
      if (ratio < 0.87) this.scale *= Math.max(0.7, Math.sqrt(ratio));
      else if (ratio > 1.6) this.scale *= 1.06;
    } else if (frameMs !== null) {
      if (frameMs > 44) {
        this.scale *= 0.84;
        this.coolDown = 6;
      } else if (frameMs < 36) {
        if (this.coolDown > 0) this.coolDown--;
        else this.scale *= 1.04;
      }
    }
    this.scale = Math.min(this.max, Math.max(this.min, this.scale));
    return Math.abs(this.scale - before) > 0.005;
  }
}
