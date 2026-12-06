// What the toy measures about itself: the interval between frames, the main
// thread's time in a frame, and the GPU's time on each section of it (the
// FFT, the rest), from EXT_disjoint_timer_query_webgl2 where the browser
// has it. Only one timer query may run at a time, so sections are timed one
// after another, never nested, once each a frame; results arrive a few
// frames late and are dropped if the GPU reports a disjoint event.

type TimerExt = { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number };

const ema = (prev: number | null, x: number, w = 0.1) => (prev === null ? x : prev + (x - prev) * w);

export class Instruments {
  private ext: TimerExt | null;
  private pool: WebGLQuery[] = [];
  private inFlight: { section: string; query: WebGLQuery }[] = [];
  private active: { section: string; query: WebGLQuery } | null = null;
  private last = 0;
  private cpuStart = 0;
  frameMs: number | null = null;
  cpuMs: number | null = null;
  gpu = new Map<string, number>();

  constructor(private gl: WebGL2RenderingContext) {
    this.ext = gl.getExtension("EXT_disjoint_timer_query_webgl2") as TimerExt | null;
  }

  get hasGpuTimer() {
    return this.ext !== null;
  }

  /** Total GPU time a frame, ms, or null before a measurement. */
  get gpuMs(): number | null {
    if (!this.gpu.size) return null;
    let s = 0;
    for (const v of this.gpu.values()) s += v;
    return s;
  }

  /** The median of the last 30 frame intervals: steady against a single hitch. */
  get frameMedian(): number | null {
    if (this.window.length < 10) return null;
    const sorted = [...this.window].sort((a, b) => a - b);
    return sorted[sorted.length >> 1];
  }
  private window: number[] = [];

  beginFrame(now: number) {
    if (this.last) {
      const interval = Math.min(now - this.last, 250);
      this.frameMs = ema(this.frameMs, interval);
      this.window.push(interval);
      if (this.window.length > 30) this.window.shift();
    }
    this.last = now;
    this.cpuStart = performance.now();
    this.poll();
  }

  endFrame() {
    this.end();
    this.cpuMs = ema(this.cpuMs, performance.now() - this.cpuStart);
  }

  /** Starts timing a section (ending the one before). */
  section(name: string) {
    this.end();
    if (!this.ext || this.inFlight.length > 12) return;
    const query = this.pool.pop() ?? this.gl.createQuery();
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, query);
    this.active = { section: name, query };
  }

  private end() {
    if (this.ext && this.active) {
      this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
      this.inFlight.push(this.active);
      this.active = null;
    }
  }

  /** The loop stopped: the next interval is not a frame time. */
  pause() {
    this.last = 0;
    this.window.length = 0;
  }

  private poll() {
    const { gl, ext } = this;
    if (!ext) return;
    const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT) as boolean;
    while (this.inFlight.length) {
      const { section, query } = this.inFlight[0];
      if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) break;
      this.inFlight.shift();
      if (!disjoint) {
        const ms = (gl.getQueryParameter(query, gl.QUERY_RESULT) as number) / 1e6;
        this.gpu.set(section, ema(this.gpu.get(section) ?? null, ms, 0.15));
      }
      this.pool.push(query);
    }
  }

  /** Forgets a section that stopped running (the FFT, in Gerstner mode). */
  forget(section: string) {
    this.gpu.delete(section);
  }

  dispose() {
    if (this.gl.isContextLost()) return;
    if (this.active && this.ext) this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    for (const q of [...this.pool, ...this.inFlight.map((x) => x.query), ...(this.active ? [this.active.query] : [])]) {
      this.gl.deleteQuery(q);
    }
    this.pool = [];
    this.inFlight = [];
    this.active = null;
  }
}
