// One frame of the toy, as two lanes: what the CPU writes down and what the
// GPU then does. Plain HTML, so it reads with JavaScript off and to a screen
// reader as two ordered lists.

const CPU = [
  ["Time", "How long since the last frame, so how many steps are owed (240 a second)."],
  ["Wait?", "Two frames already queued: skip this one."],
  ["Write", "The sources and each step's phase into one uniform buffer."],
  ["Encode", "N compute passes, then one render pass, in one command buffer."],
  ["Submit", "And ask to be told when the GPU has finished."],
];
const GPU = [
  ["Step × N", "One invocation per cell, 8 × 8 to a workgroup. Read now, write next, swap."],
  ["Energy", "The same pass keeps a running mean of the height squared."],
  ["Print", "One full-screen triangle; each pixel reads the heights and the medium."],
  ["Done", "The queue's promise resolves; the CPU may queue one more frame."],
];

function Lane({ title, steps }: { title: string; steps: string[][] }) {
  return (
    <div className="essay-lane">
      <p className="essay-label mono">{title}</p>
      <ol>
        {steps.map(([name, what]) => (
          <li key={name}>
            <b className="mono">{name}</b> {what}
          </li>
        ))}
      </ol>
    </div>
  );
}

export function FrameDiagram() {
  return (
    <figure className="essay-frame">
      <div className="essay-lanes">
        <Lane title="CPU: writes the orders" steps={CPU} />
        <Lane title="GPU: carries them out" steps={GPU} />
      </div>
      <figcaption className="mdx-cap">
        <b>One frame.</b> The CPU never touches the water: it only decides how many steps to run and hands them over.
      </figcaption>
    </figure>
  );
}
