// What every toy measures about itself, and how it adapts to what it measures.
//
// FrameMeter: the time between frames (what the viewer feels), the main
// thread's time inside the frame callback (CPU), and, where the browser exposes
// EXT_disjoint_timer_query_webgl2, the GPU's time on the frame's commands.
// GPU queries resolve a few frames late, so a small pool of them is kept in
// flight and polled each frame; a disjoint event (the GPU was interrupted or
// its clock changed) throws the results away rather than report a wrong number.
//
// Governor: a render scale that moves toward a frame budget. With a GPU timer,
// over budget it scales down by the square root of budget / GPU time (cost goes
// with pixels, pixels with scale squared), at most 30% at once; well under
// budget it steps up 6%. Without one it can only tell that frames run long, so
// it steps down when they do and creeps back up when they do not.

type TimerExt = { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number };

/** An exponential moving average that starts at its first sample. */
function ema(previous: number | null, sample: number, weight = 0.1): number {
  return previous === null ? sample : previous + (sample - previous) * weight;
}

export class FrameMeter {
  private gl: WebGL2RenderingContext;
  private ext: TimerExt | null;
  private free: WebGLQuery[] = [];
  private pending: WebGLQuery[] = [];
  private active: WebGLQuery | null = null;
  private last = 0;
  private cpuStarted = 0;
  /** Milliseconds between frames, averaged. */
  frameMs: number | null = null;
  /** Main-thread milliseconds inside the frame, averaged. */
  cpuMs: number | null = null;
  /** GPU milliseconds on the frame's commands, averaged; null until measured or without a timer. */
  gpuMs: number | null = null;
  /** The worst frame interval in the last second. */
  worstMs = 0;
  private worstWindow: number[] = [];

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.ext = gl.getExtension("EXT_disjoint_timer_query_webgl2") as TimerExt | null;
  }

  /** Whether this browser lets the page time the GPU. */
  get hasGpuTimer(): boolean {
    return this.ext !== null;
  }

  /** Call at the top of a frame that will draw. */
  begin(now: number) {
    if (this.last) {
      const interval = Math.min(now - this.last, 250);
      this.frameMs = ema(this.frameMs, interval);
      this.worstWindow.push(interval);
      if (this.worstWindow.length > 60) this.worstWindow.shift();
      this.worstMs = Math.max(...this.worstWindow);
    }
    this.last = now;
    this.cpuStarted = performance.now();
    this.poll();
    if (this.ext && !this.active && this.pending.length < 4) {
      const query = this.free.pop() ?? this.gl.createQuery();
      this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, query);
      this.active = query;
    }
  }

  /** Call after the frame's last GL command. */
  end() {
    if (this.ext && this.active) {
      this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
      this.pending.push(this.active);
      this.active = null;
    }
    this.cpuMs = ema(this.cpuMs, performance.now() - this.cpuStarted);
  }

  /** The loop stopped (off screen, paused): the next interval is not a frame time. */
  pause() {
    this.last = 0;
    this.worstWindow.length = 0;
  }

  private poll() {
    const { gl, ext } = this;
    if (!ext) return;
    const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT) as boolean;
    while (this.pending.length) {
      const query = this.pending[0];
      if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) break;
      this.pending.shift();
      if (!disjoint) this.gpuMs = ema(this.gpuMs, (gl.getQueryParameter(query, gl.QUERY_RESULT) as number) / 1e6, 0.15);
      this.free.push(query);
    }
  }

  dispose() {
    if (this.gl.isContextLost()) return;
    if (this.active && this.ext) this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    for (const q of [...this.free, ...this.pending, ...(this.active ? [this.active] : [])]) this.gl.deleteQuery(q);
    this.free = [];
    this.pending = [];
    this.active = null;
  }
}

/** "16.7 ms", or "—" before there is a number. */
export function ms(value: number | null, digits = 1): string {
  return value === null ? "—" : `${value.toFixed(digits)} ms`;
}

/** The GPU's name as WebGL reports it, shortened ("Apple M4", "Intel(R) UHD Graphics 620"). */
export function gpuName(gl: WebGL2RenderingContext): string {
  try {
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    let name = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    const angle = /^ANGLE \((.*)\)$/.exec(name);
    if (angle) {
      const parts = angle[1].split(", ");
      name = parts[1] ?? parts[0];
    }
    return (
      name
        .replace(/^ANGLE Metal Renderer: /, "")
        .replace(/ \(0x.*$/, "")
        .replace(/ (Direct3D|OpenGL|Vulkan).*$/, "")
        .replace(/\s*\(SwiftShader.*$/, " (software)")
        .trim() || "WebGL 2"
    );
  } catch {
    return "WebGL 2";
  }
}

/**
 * A render scale held near a frame budget. `update` takes the latest averages
 * and returns true when the scale changed (the caller resizes its target).
 */
export class Governor {
  scale: number;
  constructor(
    scale: number,
    private min: number,
    private max: number,
    /** GPU milliseconds a frame may take. */
    private budgetMs: number,
  ) {
    this.scale = scale;
  }
  private frames = 0;
  private coolDown = 0;
  enabled = true;

  setMax(max: number) {
    this.max = max;
    if (this.scale > max) this.scale = max;
  }

  update(meter: FrameMeter): boolean {
    if (!this.enabled) return false;
    // Judge every 20 frames, so one change has settled before the next.
    if (++this.frames < 20) return false;
    this.frames = 0;
    const before = this.scale;
    if (meter.gpuMs !== null) {
      const ratio = this.budgetMs / Math.max(meter.gpuMs, 0.05);
      if (ratio < 0.87) this.scale *= Math.max(0.7, Math.sqrt(ratio));
      else if (ratio > 1.6) this.scale *= 1.06;
    } else if (meter.frameMs !== null) {
      // Without a GPU timer: frames over 44 ms (under ~23 fps) step down;
      // a run of frames under 36 ms lets it creep back up.
      if (meter.frameMs > 44) {
        this.scale *= 0.84;
        this.coolDown = 6;
      } else if (meter.frameMs < 36) {
        if (this.coolDown > 0) this.coolDown--;
        else this.scale *= 1.04;
      }
    }
    this.scale = Math.min(this.max, Math.max(this.min, this.scale));
    return Math.abs(this.scale - before) > 0.005;
  }
}
