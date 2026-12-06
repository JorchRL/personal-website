// Spectral dispersion, the one place the renderer leaves RGB. When a path
// first meets dispersive glass it picks one wavelength λ uniformly in
// [380, 720] nm, multiplies its throughput by w(λ), the linear-sRGB colour of
// that wavelength (the CIE 1931 observer by Wyman, Sloan and Shirley's 2013
// fit, through the XYZ → sRGB matrix, negatives clipped), scaled per channel
// so that its mean over λ is exactly (1, 1, 1), and from then on the glass's
// index of refraction depends on λ by Cauchy's equation. Averaged over many
// paths, white stays white; one path carries one colour.

export const LAMBDA_MIN = 380;
export const LAMBDA_MAX = 720;

const g = (x: number, mu: number, s1: number, s2: number) => {
  const t = (x - mu) / (x < mu ? s1 : s2);
  return Math.exp(-0.5 * t * t);
};

export function cieXyz(lambda: number): [number, number, number] {
  const x = 1.056 * g(lambda, 599.8, 37.9, 31.0) + 0.362 * g(lambda, 442.0, 16.0, 26.7) - 0.065 * g(lambda, 501.1, 20.4, 26.2);
  const y = 0.821 * g(lambda, 568.8, 46.9, 40.5) + 0.286 * g(lambda, 530.9, 16.3, 31.1);
  const z = 1.217 * g(lambda, 437.0, 11.8, 36.0) + 0.681 * g(lambda, 459.0, 26.0, 13.8);
  return [x, y, z];
}

/** Linear sRGB of a wavelength, before normalisation, negatives clipped. */
export function wavelengthRgbRaw(lambda: number): [number, number, number] {
  const [x, y, z] = cieXyz(lambda);
  return [
    Math.max(0, 3.2406 * x - 1.5372 * y - 0.4986 * z),
    Math.max(0, -0.9689 * x + 1.8758 * y + 0.0415 * z),
    Math.max(0, 0.0557 * x - 0.204 * y + 1.057 * z),
  ];
}

/** Per-channel means of wavelengthRgbRaw over [380, 720] nm (midpoint rule, 4096 steps): the shader divides by these. */
export const SPECTRAL_MEAN: [number, number, number] = (() => {
  const n = 4096;
  const s = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const c = wavelengthRgbRaw(LAMBDA_MIN + ((i + 0.5) / n) * (LAMBDA_MAX - LAMBDA_MIN));
    s[0] += c[0];
    s[1] += c[1];
    s[2] += c[2];
  }
  return [s[0] / n, s[1] / n, s[2] / n];
})();

export function wavelengthWeight(lambda: number): [number, number, number] {
  const c = wavelengthRgbRaw(lambda);
  return [c[0] / SPECTRAL_MEAN[0], c[1] / SPECTRAL_MEAN[1], c[2] / SPECTRAL_MEAN[2]];
}

/** Cauchy: n(λ) = n_d + B (1/λ² − 1/λ_d²), λ in µm, λ_d = 587.6 nm; B = 0.02 µm² × dispersion. */
export function iorAt(ior: number, dispersion: number, lambdaNm: number): number {
  const l = lambdaNm / 1000;
  return ior + 0.02 * dispersion * (1 / (l * l) - 1 / (0.5876 * 0.5876));
}
