// A star's colour from its B−V colour index, in three steps:
//   1. B−V to effective temperature: Ballesteros (2012), a fit that treats the
//      star as a black body seen through the Johnson B and V filters;
//   2. temperature to chromaticity (x, y) on the Planckian locus: the cubic
//      fits of Kim et al. (2002), good from 1667 K to 25 000 K;
//   3. (x, y) at unit luminance to linear sRGB (D65) with the standard matrix.
// The result is scaled so its largest channel is 1, then mixed toward white:
// stars at night look paler than their true chromaticity (the eye's cones see
// little at low light), so `saturation` (0.55 by default) keeps the hint of colour
// without painting the sky.

import type { Vec3 } from "./spherical";

/** Effective temperature in kelvin for a B−V index (Ballesteros 2012). */
export function bvToTemperature(bv: number): number {
  const b = Math.max(-0.4, Math.min(2.0, bv));
  return 4600 * (1 / (0.92 * b + 1.7) + 1 / (0.92 * b + 0.62));
}

/** CIE 1931 chromaticity of a black body at T kelvin (Kim et al. 2002), T clamped to 1667–25 000 K. */
export function planckianXY(kelvin: number): [number, number] {
  const T = Math.max(1667, Math.min(25000, kelvin));
  const x =
    T <= 4000
      ? -0.2661239e9 / T ** 3 - 0.2343589e6 / T ** 2 + 0.8776956e3 / T + 0.17991
      : -3.0258469e9 / T ** 3 + 2.1070379e6 / T ** 2 + 0.2226347e3 / T + 0.24039;
  const y =
    T <= 2222
      ? -1.1063814 * x ** 3 - 1.3481102 * x ** 2 + 2.18555832 * x - 0.20219683
      : T <= 4000
        ? -0.9549476 * x ** 3 - 1.37418593 * x ** 2 + 2.09137015 * x - 0.16748867
        : 3.081758 * x ** 3 - 5.8733867 * x ** 2 + 3.75112997 * x - 0.37001483;
  return [x, y];
}

/** Linear sRGB of a chromaticity at luminance Y = 1, negative channels clipped. */
export function xyToLinearRgb(x: number, y: number): Vec3 {
  const X = x / y;
  const Z = (1 - x - y) / y;
  return [
    Math.max(0, 3.2406 * X - 1.5372 - 0.4986 * Z),
    Math.max(0, -0.9689 * X + 1.8758 + 0.0415 * Z),
    Math.max(0, 0.0557 * X - 0.204 + 1.057 * Z),
  ];
}

/** The display colour (linear RGB, largest channel 1) for a B−V index; unknown B−V is white. */
export function bvToColour(bv: number, saturation = 0.55): Vec3 {
  if (!Number.isFinite(bv)) return [1, 1, 1];
  const rgb = xyToLinearRgb(...planckianXY(bvToTemperature(bv)));
  const max = Math.max(...rgb);
  return rgb.map((c) => 1 - saturation + (saturation * c) / max) as Vec3;
}

/** Linear to sRGB-encoded hex, for the catalogue card's swatch. */
export function linearToHex(rgb: Vec3): string {
  return (
    "#" +
    rgb
      .map((c) => {
        const v = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
        return Math.round(Math.max(0, Math.min(1, v)) * 255)
          .toString(16)
          .padStart(2, "0");
      })
      .join("")
  );
}
