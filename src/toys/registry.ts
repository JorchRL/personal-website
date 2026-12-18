import * as paintWithWaves from "./paint-with-waves";
import * as watercolour from "./watercolour";
import * as engineViewport from "./engine-viewport";
import * as moor from "./moor";
import * as tyreTelemetry from "./tyre-telemetry";
import * as netcodeLab from "./netcode-lab";
import * as dataDungeon from "./data-dungeon";
import * as walker from "./walker";
import * as ocean from "./ocean";
import * as constellations from "./constellations";
import * as orbits from "./orbits";
import * as collapse from "./collapse";
import * as terrain from "./terrain";
import * as fluid from "./fluid";
import * as pathTracer from "./path-tracer";
import * as cloth from "./cloth";
import * as squish from "./squish";
import * as dot from "./dot";
import { isReleased, released } from "./released";
import type { ToyModule } from "./types";

export type ToyLine = {
  toy: ToyModule;
  added: string;
  /** The slug of the toy's post (its write-up): its page links to it once the post is published. */
  post?: string;
  /** Only in pnpm dev, a local build and a preview: never on a production deploy. */
  devOnly?: true;
};

// The order on /toys: Paint with waves first (the first one up), then the order
// the with-toys branch's catalogue listed them in, squish last.
export const toys: ToyLine[] = [
  {toy: paintWithWaves, added: "2026-12-15", post: "paint-with-waves"},
  {toy: watercolour, added: "2026-12-06"},
  {toy: engineViewport, added: "2026-12-06"},
  {toy: moor, added: "2026-12-06"},
  {toy: tyreTelemetry, added: "2026-12-06"},
  {toy: netcodeLab, added: "2026-12-06"},
  {toy: dataDungeon, added: "2026-12-06"},
  {toy: walker, added: "2026-12-06"},
  {toy: ocean, added: "2026-12-06"},
  {toy: constellations, added: "2026-12-06"},
  {toy: orbits, added: "2026-12-06"},
  {toy: collapse, added: "2026-12-06"},
  {toy: terrain, added: "2026-12-06"},
  {toy: fluid, added: "2026-12-06"},
  {toy: pathTracer, added: "2026-12-06"},
  {toy: cloth, added: "2026-12-06"},
  {toy: squish, added: "2026-12-06"},
  {toy: dot, added: "2026-11-22", devOnly: true}
]

const slugOf = (line: ToyLine) => line.toy.manifest.slug;

/** The toys this build shows: a production deploy shows only the released ones (src/toys/released.ts), never a dev-only one. */
export function shownToys(env: Record<string, string | undefined> = process.env, list: readonly string[] = released): ToyLine[] {
  if (env.VERCEL_ENV !== "production") return toys;
  return toys.filter((line) => !line.devOnly && isReleased(slugOf(line), list));
}

/** The toys the machine forms list (sitemap, llms.txt): the released ones, never a dev-only one. */
export function publicToys(list: readonly string[] = released): ToyLine[] {
  return toys.filter((line) => !line.devOnly && isReleased(slugOf(line), list));
}

export function getToy(slug: string): ToyLine | undefined {
  return shownToys().find((line) => line.toy.manifest.slug === slug)
}
