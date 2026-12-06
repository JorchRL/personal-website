// The plugin API: all a plugin can see of the runtime and all it can do.
// Plugins import this file and nothing else from the runtime.

export interface Plugin {
  id: string;
  name: string;
  attach?(ctx: Context): void; // switched on
  detach?(ctx: Context): void; // switched off: free what attach made
  onTick?(ctx: Context, dt: number): void; // every fixed step, 60 a second
  onEvent?(ctx: Context, event: WorldEvent): void; // after the step that caused it
  onInteract?(ctx: Context, target: Target): void; // the player pressed Use
  onRenderOverlay?(ctx: Context, g: CanvasRenderingContext2D, view: View): void; // each frame
}

export interface Context {
  readonly world: World; // read only
  readonly commands: { say(text: string): void }; // a line on the HUD
}

export interface World {
  readonly name: string;
  readonly width: number; // in cells
  readonly height: number;
  cell(x: number, y: number): Cell; // outside the map: a wall
  readonly player: { readonly x: number; readonly y: number; readonly angle: number };
  readonly things: readonly Thing[];
  readonly gems: number; // picked up so far
  readonly keys: number;
  readonly time: number; // seconds of simulation
}

export type Cell =
  | { kind: "open"; light: number }
  | { kind: "wall"; material: string }
  | { kind: "door"; material: string; open: number; locked: boolean };

export type Thing = { type: string; x: number; y: number; taken: boolean; pickup: boolean };

export type WorldEvent =
  | { type: "step" }
  | { type: "bump" }
  | { type: "door"; x: number; y: number; opening: boolean }
  | { type: "locked"; x: number; y: number }
  | { type: "pickup"; thing: string }
  | { type: "level"; name: string };

/** What the player faces when pressing Use: the centre ray's hit. */
export type Target = { x: number; y: number; cell: Cell; distance: number };

export interface View {
  readonly width: number; // the overlay, in CSS pixels
  readonly height: number;
  readonly rays: readonly Ray[]; // one a column of the last frame, left to right
  /** A world point (z: height above the floor, 0–1) on the overlay; null if behind the eye. */
  project(x: number, y: number, z: number): { x: number; y: number; depth: number; occluded: boolean } | null;
  readonly frameMs: number; // the time between this frame and the last
  readonly renderMs: number; // the runtime's time on the frame before
}

export type Ray = { x: number; y: number; distance: number; side: 0 | 1 };
