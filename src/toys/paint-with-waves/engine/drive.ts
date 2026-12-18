// Copied from the toys project (src/toys/paint-with-waves/drive.ts) by its tools/sync-site.mjs: change it there.
// How a design drives the tank: its sources in cells, kept clear of the
// sponge, at the height and frequency the toy runs them. One function, so the
// toy and the levels' proof (levels.check.ts) drive the water the same way.
import { type Design, sourcesInCells } from "./document";
import type { Tank, TankDrive } from "./tank";
import { omegaFor, type Source } from "./wave";

/** The height the sources move the water to. */
export const DRIVE_AMPLITUDE = 0.4;

export function driveFor(
  design: Design,
  tank: Tank,
): TankDrive & { sources: Source[] } {
  return {
    sources: sourcesInCells(
      design,
      tank.width,
      tank.height,
      design.absorb > 0 ? tank.spongeCells + 2 : 2,
      tank.steps,
    ),
    amplitude: DRIVE_AMPLITUDE,
    omega: omegaFor(design.wavelength),
  };
}
