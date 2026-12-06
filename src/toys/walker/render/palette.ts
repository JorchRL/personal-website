// The scene's colours, in one place: a moor at dusk (cold sky, a low warm sun,
// heather, sedge, peat and lichened stone), the creature (soot-dark shell, bone
// joints, a lamp of warm light), and the overlays in the site's print colours
// (paper, ink, signal orange). Hex values are sRGB; three.js converts them.

export const SKY = {
  zenith: 0x1a2138,
  upper: 0x3b4262,
  horizon: 0xc88c74,
  sunGlow: 0xffb27a,
  /** The haze the distance fades into: the sky just above the horizon. */
  fog: 0x6e6676,
};

export const LIGHT = {
  sun: 0xffb98a,
  hemiSky: 0x6d79a3,
  hemiGround: 0x2b2119,
  lamp: 0xffb44d,
};

export const GROUND = {
  heather: 0x4d3a45,
  heatherDry: 0x6a4f4c,
  sedge: 0x86774b,
  moss: 0x4d5734,
  peat: 0x2b221c,
  stone: 0x8e908c,
  lichen: 0xa59d68,
};

export const CREATURE = {
  shell: 0x17161c,
  shellSheen: 0x2c2733,
  bone: 0xd8cfbd,
  limb: 0x1d1b21,
  eye: 0xffc46b,
  lamp: 0xffcf7a,
};

/** The print colours, for the overlays drawn over the scene. */
export const PRINT = {
  paper: 0xeef1f2,
  ink: 0x0b0c0e,
  accent: 0xff3f0f,
  /** A cool blue for what the planner rejects, readable on the dusk ground. */
  blue: 0x7fb4ff,
};
