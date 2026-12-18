// Copied from the toys project (src/toys/paint-with-waves/print.wgsl) by its tools/sync-site.mjs: change it there.
const code = `// Prints the water in ink on paper, in one of three ways, with the medium
// drawn over it. One full-screen triangle; each pixel reads the heights (and
// the wave speeds) at its place on the grid, filtered by hand.
//
//   halftone: a screen of dots turned 45°, one dot per screen cell; the dot's
//             area is the tone, read at the dot's centre, so it stays a dot.
//   contours: lines at equal heights, as on a map, dashed below rest; each
//             line keeps its width on screen however steep the water is.
//   tones:    five flat steps of ink, crests darker than troughs.
//   intensity: the halftone's screen, its tone the wave's strength (the
//             running mean of u², from tank.wgsl) instead of its height:
//             a steady pattern stands still, bright where waves add up.
//
// Walls print solid; slower water (the lens) is hatched and ruled round.

struct Frame {
  canvas: vec2f,    // the canvas in device pixels
  grid: vec2f,      // the grid in cells
  pixelRatio: f32,
  gain: f32,        // heights times this before they become ink
  mode: f32,        // 0 halftone, 1 contours, 2 tones, 3 intensity
  _pad: f32,
  paper: vec4f,     // rgb, a unused
  ink: vec4f,
}

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read> heights: array<f32>; // row by row, y down
@group(0) @binding(2) var<storage, read> speed: array<f32>;   // the medium, as tank.wgsl
@group(0) @binding(3) var<storage, read> energy: array<f32>;  // the mean of u², as tank.wgsl

const SCREEN_CELL = 4.6;      // the halftone's dot pitch, in CSS pixels
const SCREEN_ANGLE = 0.7853982; // 45°

@vertex
fn vertexMain(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let xy = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0;
  return vec4f(xy, 0.0, 1.0);
}

fn cellIndex(cell: vec2i) -> i32 {
  let c = clamp(cell, vec2i(0), vec2i(frame.grid) - 1);
  return c.y * i32(frame.grid.x) + c.x;
}

// Bilinear between the four cell centres around g (in cells).
fn heightAt(g: vec2f) -> f32 {
  let f = g - 0.5;
  let i = vec2i(floor(f));
  let w = f - floor(f);
  let top = mix(heights[cellIndex(i)], heights[cellIndex(i + vec2i(1, 0))], w.x);
  let bottom = mix(heights[cellIndex(i + vec2i(0, 1))], heights[cellIndex(i + vec2i(1, 1))], w.x);
  return mix(top, bottom, w.y);
}

fn energyAt(g: vec2f) -> f32 {
  let f = g - 0.5;
  let i = vec2i(floor(f));
  let w = f - floor(f);
  let top = mix(energy[cellIndex(i)], energy[cellIndex(i + vec2i(1, 0))], w.x);
  let bottom = mix(energy[cellIndex(i + vec2i(0, 1))], energy[cellIndex(i + vec2i(1, 1))], w.x);
  return mix(top, bottom, w.y);
}

// A strength's tone: sqrt(2 E) is the amplitude of a steady wave whose mean
// of u² is E, so the dots grow with how high the water swings there.
fn strengthTone(e: f32) -> f32 {
  return 0.04 + 0.96 * tanh(sqrt(2.0 * max(e, 0.0)) * frame.gain * 0.9);
}

fn speedAt(g: vec2f) -> f32 {
  let f = g - 0.5;
  let i = vec2i(floor(f));
  let w = f - floor(f);
  let top = mix(speed[cellIndex(i)], speed[cellIndex(i + vec2i(1, 0))], w.x);
  let bottom = mix(speed[cellIndex(i + vec2i(0, 1))], speed[cellIndex(i + vec2i(1, 1))], w.x);
  return mix(top, bottom, w.y);
}

// A height's tone, 0 (paper) to 1 (ink): crests darken fast, troughs fade to
// a small dot, rest is a small dot too, so the screen shows everywhere.
fn toneOf(u: f32) -> f32 {
  return select(0.16 * (1.0 + tanh(1.6 * u)), 0.16 + 0.84 * tanh(u), u > 0.0);
}

@fragment
fn fragmentMain(@builtin(position) p: vec4f) -> @location(0) vec4f {
  // Framebuffer coordinates start at the top left, like the grid's rows.
  let css = p.xy / frame.pixelRatio;                       // CSS pixels
  let toGrid = frame.grid / (frame.canvas / frame.pixelRatio); // cells per CSS pixel
  let g = css * toGrid;
  let aa = 0.75 / frame.pixelRatio;                         // a soft edge, in CSS pixels
  let u = heightAt(g) * frame.gain;

  // Halftone: turn the page into the screen's frame, find this pixel's
  // screen cell and its centre, and read the tone there, turned back.
  let turn = mat2x2f(cos(SCREEN_ANGLE), sin(SCREEN_ANGLE), -sin(SCREEN_ANGLE), cos(SCREEN_ANGLE));
  let r = turn * css;
  let centre = (floor(r / SCREEN_CELL) + 0.5) * SCREEN_CELL;
  let gc = (transpose(turn) * centre) * toGrid;
  let dotTone = select(toneOf(heightAt(gc) * frame.gain), strengthTone(energyAt(gc)), frame.mode == 3.0);
  let radius = SCREEN_CELL * sqrt(dotTone / 3.14159) * 1.04; // the dot's area is the tone
  let halftone = 1.0 - smoothstep(radius - aa, radius + aa, length(r - centre));

  // Contours: three levels per unit of height. fwidth is how much f changes
  // from this pixel to the next, so dividing by it measures in pixels.
  let f = u * 3.0;
  let fw = max(fwidth(f), 1e-5);
  let level = round(f);
  let pixelsAway = abs(f - level) / fw;
  let width = select(select(1.25, 0.9, abs(level) == 1.0), 0.0, level == 0.0) * frame.pixelRatio;
  var contour = 1.0 - smoothstep(width * 0.5 - 0.5, width * 0.5 + 0.5, pixelsAway);
  if (level < 0.0) { contour *= step(0.45, fract((css.x + css.y) / 7.0)); } // dashed below rest
  contour *= 1.0 - smoothstep(0.35, 0.7, fw);   // lines closer than a pixel fade out

  // Tones: five steps.
  let tone = floor(tanh(abs(u)) * 5.0 + 0.35) / 5.0 * select(0.42, 0.95, u > 0.0);

  var ink = select(select(tone, contour, frame.mode == 1.0), halftone, frame.mode == 0.0 || frame.mode == 3.0);

  // The medium over the water: walls solid, slower water hatched and ruled.
  let c = speedAt(g);
  let fc = max(fwidth(c), 1e-4);
  let wall = 1.0 - smoothstep(0.3 - fc * 0.6, 0.3 + fc * 0.6, c);
  let slow = (1.0 - smoothstep(0.85, 0.95, c)) * (1.0 - wall);
  let h = abs(fract((css.x - css.y) / 5.0) - 0.5) * 5.0;
  let hatch = 1.0 - smoothstep(0.45 - aa, 0.45 + aa, h);
  let outline = (1.0 - smoothstep(0.5, 1.5, abs(c - 0.8) / fc)) * step(0.45, c);
  ink = max(ink * (1.0 - slow * 0.25), slow * hatch * 0.5);
  ink = max(max(ink, outline), wall);
  return vec4f(mix(frame.paper.rgb, frame.ink.rgb, ink), 1.0);
}
`;
export default code;
