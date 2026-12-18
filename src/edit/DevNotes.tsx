// Puts the bar for leaving notes on every page (the root layout). Under
// `pnpm dev` only, and in no build, as Editable.tsx.

export function DevNotes() {
  return process.env.NODE_ENV === "development" ? <Bar /> : null;
}

async function Bar() {
  if (process.env.NODE_ENV !== "development") return null;
  const { Notes } = await import("./Notes");
  return <Notes />;
}
