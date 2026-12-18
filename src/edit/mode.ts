// One tool is on at a time, the text editor or the notes: the one that turns
// on says so, and the other turns off.

const EVENT = "dev-mode";
export type Mode = "text" | "notes";

export const announce = (mode: Mode) => window.dispatchEvent(new CustomEvent<Mode>(EVENT, { detail: mode }));

export function onMode(heard: (mode: Mode) => void): () => void {
  const listen = (event: Event) => heard((event as CustomEvent<Mode>).detail);
  window.addEventListener(EVENT, listen);
  return () => window.removeEventListener(EVENT, listen);
}
