// The five looks. There is one shader, and a look is only a set of numbers for it.

export type Material = {
  name: string;
  /** The colour: of the matt part, or of the reflection itself for a metal. */
  base: [number, number, number];
  /** 1 for a metal, 0 for anything else. */
  metal: number;
  /** 0 is a mirror, 1 is chalk. */
  rough: number;
  /** A clear lacquer over everything: how much of one, and how rough it is. */
  coat: number;
  coatRough: number;
  /** A thin film: how much of one, and its thickness in nanometres. */
  irid: number;
  film: number;
  /** The glow of cloth at glancing angles: its colour, black for none. */
  sheen: [number, number, number];
  /** Bumps from noise: how tall, and how many per unit. */
  bump: number;
  bumpFreq: number;
  /** The length of the fur, in units: 0 for none. */
  fuzz: number;
};

export const MATERIALS: Material[] = [
  {
    name: "oil-slick chrome", base: [0.5, 0.5, 0.52], metal: 1, rough: 0.1,
    coat: 0, coatRough: 0, irid: 1, film: 450,
    sheen: [0, 0, 0], bump: 0, bumpFreq: 0, fuzz: 0,
  },
  {
    name: "felt", base: [0.8, 0.16, 0.22], metal: 0, rough: 0.95,
    coat: 0, coatRough: 0, irid: 0, film: 0,
    sheen: [1.0, 0.62, 0.62], bump: 0.012, bumpFreq: 60, fuzz: 0.05,
  },
  {
    name: "clay", base: [0.7, 0.38, 0.26], metal: 0, rough: 0.88,
    coat: 0, coatRough: 0, irid: 0, film: 0,
    sheen: [0, 0, 0], bump: 0.035, bumpFreq: 6, fuzz: 0,
  },
  {
    name: "candy lacquer", base: [0.01, 0.1, 0.55], metal: 0, rough: 0.5,
    coat: 1, coatRough: 0.05, irid: 0, film: 0,
    sheen: [0, 0, 0], bump: 0, bumpFreq: 0, fuzz: 0,
  },
  {
    name: "brushed gold", base: [1.0, 0.74, 0.32], metal: 1, rough: 0.32,
    coat: 0, coatRough: 0, irid: 0, film: 0,
    sheen: [0, 0, 0], bump: 0, bumpFreq: 0, fuzz: 0,
  },
];
