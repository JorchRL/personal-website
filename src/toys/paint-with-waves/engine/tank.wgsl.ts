// Copied from the toys project (src/toys/paint-with-waves/tank.wgsl) by its tools/sync-site.mjs: change it there.
const code = `// The wave on the GPU: the same step as wave.ts, one invocation a cell. Two
// buffers take turns: \`now\` is read (the cell and its four neighbours),
// \`next\` holds the height one step ago and is overwritten with the height one
// step ahead. Only this invocation touches next[i], so reading and writing it
// in one pass is safe; then the two swap roles (tank.ts).
//
// Each step has its own Params, at its own offset in one uniform buffer
// (a dynamic offset): the drive's phase moves on from one step to the next.

struct Params {
  width: u32,
  height: u32,
  courant2: f32,        // C²
  spongeCells: f32,     // how deep the sponge reaches in from each edge
  absorb: f32,          // 1: the sponge swallows waves; 0: the edges reflect
  sourceCount: u32,     // how many of \`sources\` are in use
  amplitude: f32,       // the height the sources move the water to
  phase: f32,           // ω × this step's number, within one turn
  strike: vec4f,        // x, y (cells), radius (cells), strength
}

// A driven source, as wave.ts's Source: a segment from ends.xy to ends.zw
// (cells; a pin when they are the same) and its delay behind the drive's
// phase (radians). 32 bytes, as tank.ts writes them.
struct Source {
  ends: vec4f,
  delay: f32,
}

const WALL_BELOW = 0.3;       // as wave.ts
const SPONGE_DAMPING = 0.16;
const SPONGE_PULL = 0.02;

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read_write> now: array<f32>;
@group(0) @binding(2) var<storage, read_write> next: array<f32>;
@group(0) @binding(3) var<storage, read> speed: array<f32>;   // 0 wall … 1 open water
@group(0) @binding(4) var<storage, read> sources: array<Source, 16>;
@group(0) @binding(5) var<storage, read_write> energy: array<f32>; // the mean of u², as wave.ts

const ENERGY_RATE = 1.0 / 240.0; // wave.ts's ENERGY_RATE

fn at(x: i32, y: i32) -> f32 {
  let cx = clamp(x, 0, i32(params.width) - 1);   // the edges reflect, as on the CPU
  let cy = clamp(y, 0, i32(params.height) - 1);
  return now[cy * i32(params.width) + cx];
}

fn spongeAt(x: f32, y: f32) -> f32 {
  let fromEdge = min(min(x, f32(params.width) - 1.0 - x), min(y, f32(params.height) - 1.0 - y));
  let s = clamp(1.0 - fromEdge / params.spongeCells, 0.0, 1.0);
  return s * s;
}

// How much of a cell a source sets: the bell of the distance to its segment.
fn sourceWeight(p: vec2f, source: Source) -> f32 {
  let a = source.ends.xy;
  let along = source.ends.zw - a;
  let length2 = dot(along, along);
  let t = select(0.0, clamp(dot(p - a, along) / length2, 0.0, 1.0), length2 > 1e-6);
  let d = p - a - along * t;
  let r2 = dot(d, d);
  return select(exp(-r2 / 2.25), 0.0, r2 > 16.0);
}

@compute @workgroup_size(8, 8)
fn stepWave(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= params.width || id.y >= params.height) { return; }
  let x = i32(id.x);
  let y = i32(id.y);
  let i = id.y * params.width + id.x;
  let c = speed[i];
  if (c < WALL_BELOW) { next[i] = 0.0; energy[i] = 0.0; return; }
  let centre = now[i];
  let laplacian = at(x - 1, y) + at(x + 1, y) + at(x, y - 1) + at(x, y + 1) - 4.0 * centre;
  let sponge = params.absorb * spongeAt(f32(x), f32(y));
  let damping = SPONGE_DAMPING * sponge;
  var value = (2.0 - damping) * centre - (1.0 - damping) * next[i]
    + params.courant2 * c * c * laplacian - SPONGE_PULL * sponge * centre;
  for (var k = 0u; k < params.sourceCount; k += 1u) {
    let source = sources[k];
    let w = sourceWeight(vec2f(f32(x), f32(y)), source);
    if (w > 0.0) { value += w * (params.amplitude * sin(params.phase - source.delay) - value); }
  }
  next[i] = value;
  energy[i] += (value * value - energy[i]) * ENERGY_RATE;
}

// A Mexican hat added to both time levels, as wave.ts's strike().
@compute @workgroup_size(8, 8)
fn addStrike(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= params.width || id.y >= params.height) { return; }
  let s = params.strike;
  let d = vec2f(f32(id.x), f32(id.y)) - s.xy;
  let r2 = dot(d, d) / (s.z * s.z);
  if (r2 > 9.0) { return; }                      // past three radii, as the CPU's
  let bump = s.w * (1.0 - r2) * exp(-r2);
  let i = id.y * params.width + id.x;
  now[i] += bump;
  next[i] += bump;
}
`;
export default code;
