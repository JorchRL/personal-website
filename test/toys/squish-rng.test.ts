import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/toys/squish/rng";

describe("mulberry32", () => {
  it("gives the same numbers for the same seed, all in [0, 1)", () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 1000; i++) {
      const x = a();
      expect(x).toBe(b());
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });

  it("gives different numbers for a different seed", () => {
    const a = mulberry32(1);
    const b = mulberry32(2);
    const same = Array.from({ length: 100 }, () => a() === b()).filter(Boolean).length;
    expect(same).toBe(0);
  });

  it("spreads its numbers evenly over ten bins", () => {
    const next = mulberry32(7);
    const bins = new Array(10).fill(0);
    for (let i = 0; i < 100_000; i++) bins[Math.floor(next() * 10)]++;
    // each bin should hold about 10,000, give or take about 95 by chance; 300 is three times that
    for (const n of bins) expect(Math.abs(n - 10_000)).toBeLessThan(300);
  });
});
