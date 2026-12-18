// Copied from the toys project (src/shared/toy.ts) by its tools/sync-site.mjs: change it there.
// The contract every toy keeps, so that the same folder runs in this repo's
// shell and inside the site's live slot (decision 3). No framework: a toy is
// given an empty element, fills it, and takes everything away on dispose().

export interface ToyManifest {
  slug: string;
  title: string;
  /** One factual sentence: what it simulates or shows, and how. */
  description: string;
}

export interface MountOptions {
  /** The visitor asked for reduced motion: start paused on a still worth looking at. */
  reducedMotion: boolean;
  /** What the address carries after the toy's slug and a "?": a shared design, say. */
  params: URLSearchParams;
}

export interface Toy {
  /** Frames presented so far: the smoke test waits for this to pass 0. */
  readonly frames: number;
  /** Stops the loop, frees GPU resources and removes what mount() added. */
  dispose(): void;
}

/** A toy's whole surface: `src/toys/<slug>/index.ts` exports these two. */
export interface ToyModule {
  manifest: ToyManifest;
  mount(host: HTMLElement, options: MountOptions): Promise<Toy>;
}
