// The lab's first frame, one picture per canvas (public/toys/netcode-lab-*.png),
// captured from the live part with reduced motion, which holds the opening
// frame: runOpening (presets.ts), which the live part also runs before it
// shows its canvases, so the swap moves nothing.
//
// Two captures of each. The arenas are 16:10 at every width; the narrow ones
// (a phone's) are captured at 390 px, where their labels are larger against
// the arena. A timeline has a fixed height and a fixed scale in time (one for
// wide, one for narrow, draw.ts), so a narrower one shows the newest part of
// the widest picture of its scale (object-fit: cover, anchored right): the
// wide one at 1360 px, the narrow one at 599 px.
//
// Plain <picture>s, not next/image: the files are already the sizes they show at.

import { st, type Slot } from "./Plate";

const ALT: Record<Slot, string> = {
  p1: "Player 1's view: its own disc, and player 2 drawn a little in the past between buffered snapshots.",
  server: "The server's view: both players where the server has them, with the positions of its last ticks.",
  p2: "Player 2's view of the same moment.",
  line0: "A timeline of the packets between player 1 and the server: inputs slanting down, snapshots slanting up.",
  line1: "A timeline of the packets between player 2 and the server.",
};

/** [wide width, wide height, narrow width, narrow height, the narrow media query]. */
const ARENA = [876, 546, 1068, 665, "(max-width: 700px)"] as const;
const LINE = [2720, 172, 1797, 258, "(max-width: 631px)"] as const;

export function Still({ slot }: { slot: Slot }) {
  const [ww, wh, nw, nh, media] = slot.startsWith("line") ? LINE : ARENA;
  return (
    <picture>
      <source media={media} srcSet={`/toys/netcode-lab-${slot}-narrow.png`} width={nw} height={nh} />
      <img
        className="nl-still"
        src={`/toys/netcode-lab-${slot}.png`}
        width={ww}
        height={wh}
        alt={ALT[slot]}
        decoding="async"
        style={slot.startsWith("line") ? { ...st.still, ...st.traceStill } : st.still}
      />
    </picture>
  );
}

export const STILLS: Record<Slot, React.ReactNode> = {
  p1: <Still slot="p1" />,
  server: <Still slot="server" />,
  p2: <Still slot="p2" />,
  line0: <Still slot="line0" />,
  line1: <Still slot="line1" />,
};
