// The settings the visitor can switch: the drawing's techniques and its
// quality preset. Shared by the views (which obey them), the engine and the
// panels (which show them).

export type Quality = "low" | "medium" | "high";

export const QUALITY: Record<Quality, { stars: number; segments: number; maxRatio: number }> = {
  low: { stars: 2500, segments: 48, maxRatio: 1 },
  medium: { stars: 5000, segments: 72, maxRatio: 1.5 },
  high: { stars: 9000, segments: 96, maxRatio: 2 },
};

export type Techniques = {
  atmosphere: boolean;
  rings: boolean;
  stars: boolean;
  plume: boolean;
  floatingOrigin: boolean;
  adaptive: boolean;
};

export const DEFAULT_TECHNIQUES: Techniques = {
  atmosphere: true,
  rings: true,
  stars: true,
  plume: true,
  floatingOrigin: true,
  adaptive: true,
};

export const TECHNIQUE_LIST: { key: keyof Techniques; label: string; note: string }[] = [
  { key: "atmosphere", label: "Atmosphere", note: "single scattering, 10 samples" },
  { key: "rings", label: "Rings", note: "with planet and ring shadows" },
  { key: "stars", label: "Star field", note: "points at infinity" },
  { key: "plume", label: "Engine plume", note: "two additive cones" },
  { key: "floatingOrigin", label: "Floating origin", note: "off: 32-bit world positions" },
  { key: "adaptive", label: "Adaptive resolution", note: "holds 11 ms of GPU" },
];
