// Tyre telemetry, built with Claude Code (src/widgets/tyre-telemetry/ on the
// with-toys branch), brought into this section as it is: a planar four-wheel
// car on a short circuit, and what each tyre is doing. The face is a still of
// the live part's first frame in the figure's plate; the live part (Live.tsx)
// mounts over it when the visitor presses Run. The simulation is in
// model.ts, car.ts, track.ts and sim.ts, with no DOM, and is tested in
// test/toys/tyre-telemetry.test.ts.

import { RunSlot } from "../kit/RunSlot";
import type { FaceProps, ToyManifest } from "../types";
import { live } from "./load";
import { Controls, INITIAL, Plate } from "./Plate";
import { Still } from "./Still";

export { live };

export const manifest: ToyManifest = {
  slug: "tyre-telemetry",
  title: "Tyre telemetry",
  description:
    "A car to drive round a short circuit while each of its four tyres is plotted live: Pacejka’s Magic Formula, load transfer and combined slip. Built with Claude Code.",
};

function StillFace({ no }: FaceProps) {
  return (
    <Plate no={no} readout="Still frame · the auto-driver’s first lap" placeholder controls={<Controls state={INITIAL} />}>
      <Still />
    </Plate>
  );
}

export function Face({ no = "Fig. 1" }: FaceProps) {
  return <RunSlot label={manifest.title} load={live} face={<StillFace no={no} />} props={{ full: true, no }} />;
}
