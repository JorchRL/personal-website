// The Fourier transforms behind the ocean, on the CPU: the reference the GPU
// is checked against. A direct O(N²) transform (the definition), and a
// radix-2 decimation-in-time FFT written as the GPU runs it: log2(N) passes,
// each reading two inputs per output from a precomputed butterfly table
// (indices and twiddle factor), with the bit reversal folded into the first
// pass. The same table is uploaded to the GPU as a texture.
//
// Complex arrays are interleaved: [re0, im0, re1, im1, …]. The inverse
// transform here is unnormalised, x[j] = Σ X[k] e^{+2πi jk/N}: the spectrum
// carries physical amplitudes, so the sum is the surface itself.

export type ComplexArray = Float64Array;

/** The direct transform: the definition, O(N²). sign = +1 inverse, −1 forward. */
export function dft(input: ComplexArray, sign: 1 | -1 = 1): ComplexArray {
  const n = input.length / 2;
  const out = new Float64Array(2 * n);
  for (let j = 0; j < n; j++) {
    let re = 0;
    let im = 0;
    for (let k = 0; k < n; k++) {
      const a = (sign * 2 * Math.PI * ((j * k) % n)) / n;
      const c = Math.cos(a);
      const s = Math.sin(a);
      re += input[2 * k] * c - input[2 * k + 1] * s;
      im += input[2 * k] * s + input[2 * k + 1] * c;
    }
    out[2 * j] = re;
    out[2 * j + 1] = im;
  }
  return out;
}

export function log2Int(n: number): number {
  const bits = Math.round(Math.log2(n));
  if (1 << bits !== n) throw new Error(`Not a power of two: ${n}`);
  return bits;
}

export function bitReverse(i: number, bits: number): number {
  let r = 0;
  for (let b = 0; b < bits; b++) {
    r = (r << 1) | ((i >> b) & 1);
  }
  return r;
}

/**
 * The butterfly table: for every pass s and output index j, the two inputs
 * a and b it reads and the factor w, so that out[j] = in[a] + w · in[b].
 * Stored flat at [s * n + j]. Pass 0 reads its inputs in bit-reversed order.
 */
export type ButterflyTable = {
  n: number;
  passes: number;
  a: Int32Array;
  b: Int32Array;
  wr: Float64Array;
  wi: Float64Array;
};

export function butterflyTable(n: number, sign: 1 | -1 = 1): ButterflyTable {
  const passes = log2Int(n);
  const size = passes * n;
  const table: ButterflyTable = {
    n,
    passes,
    a: new Int32Array(size),
    b: new Int32Array(size),
    wr: new Float64Array(size),
    wi: new Float64Array(size),
  };
  for (let s = 0; s < passes; s++) {
    const span = 2 << s; // the size of the transforms this pass combines
    const half = span >> 1;
    for (let j = 0; j < n; j++) {
      const block = Math.floor(j / span) * span;
      const pos = j % span;
      const k = pos % half;
      let a = block + k;
      let b = a + half;
      if (s === 0) {
        a = bitReverse(a, passes);
        b = bitReverse(b, passes);
      }
      // The top half of a block adds w·in[b], the bottom half subtracts it.
      const angle = (sign * 2 * Math.PI * k) / span;
      const flip = pos < half ? 1 : -1;
      const i = s * n + j;
      table.a[i] = a;
      table.b[i] = b;
      table.wr[i] = flip * Math.cos(angle);
      table.wi[i] = flip * Math.sin(angle);
    }
  }
  return table;
}

/** One pass of the table: what one GPU butterfly pass computes for one row. */
export function butterflyPass(input: ComplexArray, table: ButterflyTable, pass: number, out: ComplexArray) {
  const { n } = table;
  for (let j = 0; j < n; j++) {
    const i = pass * n + j;
    const a = table.a[i];
    const b = table.b[i];
    const wr = table.wr[i];
    const wi = table.wi[i];
    const br = input[2 * b];
    const bi = input[2 * b + 1];
    out[2 * j] = input[2 * a] + wr * br - wi * bi;
    out[2 * j + 1] = input[2 * a + 1] + wr * bi + wi * br;
  }
}

/** The 1-D transform by the table's passes, ping-ponging between two buffers. */
export function fftByTable(input: ComplexArray, table: ButterflyTable): ComplexArray {
  let src = Float64Array.from(input);
  let dst = new Float64Array(input.length);
  for (let s = 0; s < table.passes; s++) {
    butterflyPass(src, table, s, dst);
    [src, dst] = [dst, src];
  }
  return src;
}

/**
 * The 2-D inverse transform of an n × n grid stored row by row (index
 * y * n + x): every row first (the GPU's horizontal passes), then every
 * column (its vertical passes).
 */
export function ifft2(input: ComplexArray, n: number, table = butterflyTable(n, 1)): ComplexArray {
  const out = Float64Array.from(input);
  const line = new Float64Array(2 * n);
  for (let y = 0; y < n; y++) {
    line.set(out.subarray(2 * y * n, 2 * (y + 1) * n));
    out.set(fftByTable(line, table), 2 * y * n);
  }
  for (let x = 0; x < n; x++) {
    for (let y = 0; y < n; y++) {
      line[2 * y] = out[2 * (y * n + x)];
      line[2 * y + 1] = out[2 * (y * n + x) + 1];
    }
    const col = fftByTable(line, table);
    for (let y = 0; y < n; y++) {
      out[2 * (y * n + x)] = col[2 * y];
      out[2 * (y * n + x) + 1] = col[2 * y + 1];
    }
  }
  return out;
}

/**
 * The butterfly table as the GPU reads it: an n × passes RGBA32F texture,
 * one texel per (j, pass): (w.re, w.im, a, b).
 */
export function butterflyTexels(table: ButterflyTable): Float32Array {
  const data = new Float32Array(table.n * table.passes * 4);
  for (let i = 0; i < table.n * table.passes; i++) {
    data[4 * i] = table.wr[i];
    data[4 * i + 1] = table.wi[i];
    data[4 * i + 2] = table.a[i];
    data[4 * i + 3] = table.b[i];
  }
  return data;
}
