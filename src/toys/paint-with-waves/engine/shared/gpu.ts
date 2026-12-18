// Copied from the toys project (src/shared/gpu.ts) by its tools/sync-site.mjs: change it there.
// The GPU side every toy shares: a device, and a canvas that fills its host at
// the screen's pixel ratio. A browser or machine without WebGPU gets an
// Unavailable error whose message is for the visitor; the host shows it.

export class Unavailable extends Error {
  override name = "Unavailable";
}

export interface Plate {
  readonly device: GPUDevice;
  readonly context: GPUCanvasContext;
  readonly format: GPUTextureFormat;
  readonly canvas: HTMLCanvasElement;
  /** Applies the host's latest size to the canvas; true when it changed. */
  fit(): boolean;
  /** Called once if the device is lost (a driver reset, the GPU process gone). */
  onLost(handler: (message: string) => void): void;
  dispose(): void;
}

export async function openPlate(
  host: HTMLElement,
  label: string,
): Promise<Plate> {
  if (!navigator.gpu)
    throw new Unavailable(
      "This toy needs WebGPU, which this browser does not have. It runs in current Chrome, Edge and Safari.",
    );
  const adapter = await navigator.gpu
    .requestAdapter({ powerPreference: "high-performance" })
    .catch(() => null);
  if (!adapter)
    throw new Unavailable(
      "This toy needs WebGPU, and this browser offered no GPU to run it on.",
    );
  const device = await adapter.requestDevice({ label }).catch(() => null);
  if (!device)
    throw new Unavailable(
      "This toy needs WebGPU, and the GPU refused to start it.",
    );

  const canvas = document.createElement("canvas");
  canvas.style.cssText = "display:block;width:100%;height:100%";
  host.append(canvas);
  const context = canvas.getContext("webgpu");
  if (!context) {
    canvas.remove();
    device.destroy();
    throw new Unavailable(
      "This toy needs WebGPU, and the page could not draw with it.",
    );
  }
  const format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({ device, format, alphaMode: "opaque" });

  // The size in device pixels, recorded by the observer and applied by fit()
  // at the start of a frame: setting canvas.width clears it.
  let wanted = { width: 1, height: 1 };
  const observer = new ResizeObserver(([entry]) => {
    const exact = entry?.devicePixelContentBoxSize?.[0];
    const box = entry?.contentRect;
    wanted = exact
      ? { width: exact.inlineSize, height: exact.blockSize }
      : {
          width: Math.round((box?.width ?? 1) * devicePixelRatio),
          height: Math.round((box?.height ?? 1) * devicePixelRatio),
        };
  });
  try {
    observer.observe(canvas, { box: "device-pixel-content-box" });
  } catch {
    observer.observe(canvas);
  }

  let disposed = false;
  let lostHandler: ((message: string) => void) | null = null;
  void device.lost.then((info) => {
    if (!disposed)
      lostHandler?.(
        `The GPU stopped (${info.message || info.reason}). Reload the page to start again.`,
      );
  });

  const max = device.limits.maxTextureDimension2D;
  return {
    device,
    context,
    format,
    canvas,
    fit() {
      const width = Math.max(1, Math.min(max, wanted.width));
      const height = Math.max(1, Math.min(max, wanted.height));
      if (canvas.width === width && canvas.height === height) return false;
      canvas.width = width;
      canvas.height = height;
      return true;
    },
    onLost(handler) {
      lostHandler = handler;
    },
    dispose() {
      disposed = true;
      observer.disconnect();
      context.unconfigure();
      device.destroy();
      canvas.remove();
    },
  };
}

/** Compiles WGSL and fails with its errors, readable, file and line first. */
export async function shader(
  device: GPUDevice,
  code: string,
  label: string,
): Promise<GPUShaderModule> {
  const compiled = device.createShaderModule({ label, code });
  const info = await compiled.getCompilationInfo();
  const errors = info.messages.filter((m) => m.type === "error");
  if (errors.length > 0)
    throw new Error(
      `WGSL compile failed\n${errors.map((m) => `${label}.wgsl:${m.lineNum}:${m.linePos} ${m.message}`).join("\n")}`,
    );
  return compiled;
}

/** A colour from the host page's CSS variable (or the fallback), 0..1 a channel: the
 * canvas format is not an sRGB one, so the values are written as they are. */
export function cssColour(
  host: HTMLElement,
  name: string,
  fallback: string,
): [number, number, number] {
  const value =
    getComputedStyle(host).getPropertyValue(name).trim() || fallback;
  const hex = /^#([0-9a-f]{6})$/i.exec(value)?.[1] ?? fallback.slice(1);
  const n = parseInt(hex, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
