// Copied from the toys project (src/toys/paint-with-waves/targets.wgsl) by its tools/sync-site.mjs: change it there.
const code = `// The targets' meter: the mean energy over each target's circle, one
// workgroup a target. Each of the 256 invocations sums a share of the cells in
// the circle's bounding box, then the workgroup adds the 256 partial sums in
// halves (a tree reduction in workgroup memory), and invocation 0 writes the
// mean. The same mean as targets.ts's meanEnergy.

struct Meter {
  width: u32,
  height: u32,
  count: u32,          // targets in use, at most 4
  pad: u32,
  targets: array<vec4f, 4>, // x, y, r in cells; w unused
}

@group(0) @binding(0) var<uniform> meter: Meter;
@group(0) @binding(1) var<storage, read> energy: array<f32>;
@group(0) @binding(2) var<storage, read_write> means: array<f32, 4>;

const LANES = 256u;
var<workgroup> sums: array<f32, 256>;
var<workgroup> counts: array<f32, 256>;

@compute @workgroup_size(256)
fn measure(
  @builtin(workgroup_id) group: vec3u,
  @builtin(local_invocation_index) lane: u32,
) {
  let t = meter.targets[group.x];
  let w = i32(meter.width);
  let h = i32(meter.height);
  let x0 = max(0, i32(floor(t.x - t.z)));
  let x1 = min(w - 1, i32(ceil(t.x + t.z)));
  let y0 = max(0, i32(floor(t.y - t.z)));
  let y1 = min(h - 1, i32(ceil(t.y + t.z)));
  let span = max(0, x1 - x0 + 1);
  let box = span * max(0, y1 - y0 + 1);
  var sum = 0.0;
  var n = 0.0;
  for (var k = i32(lane); k < box; k += i32(LANES)) {
    let x = x0 + k % span;
    let y = y0 + k / span;
    let d = vec2f(f32(x) + 0.5, f32(y) + 0.5) - t.xy;
    if (dot(d, d) <= t.z * t.z) {
      sum += energy[y * w + x];
      n += 1.0;
    }
  }
  sums[lane] = sum;
  counts[lane] = n;
  workgroupBarrier();
  for (var half = LANES / 2u; half > 0u; half = half / 2u) {
    if (lane < half) {
      sums[lane] += sums[lane + half];
      counts[lane] += counts[lane + half];
    }
    workgroupBarrier();
  }
  if (lane == 0u) {
    means[group.x] = select(0.0, sums[0] / counts[0], counts[0] > 0.0);
  }
}
`;
export default code;
