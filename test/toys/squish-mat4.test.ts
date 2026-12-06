import { describe, expect, it } from "vitest";
import { cross, lookAt, multiply, perspective, transform, type Vec3 } from "@/toys/squish/mat4";

const near = (a: Vec3, b: Vec3) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 5));

describe("the camera's matrices", () => {
  it("crosses x with y to get z", () => {
    near(cross([1, 0, 0], [0, 1, 0]), [0, 0, 1]);
  });

  it("puts the eye at the origin and what it looks at straight down −z", () => {
    const eye: Vec3 = [3, 4, 5], target: Vec3 = [1, 1, -1];
    const view = lookAt(eye, target, [0, 1, 0]);
    near(transform(view, eye), [0, 0, 0]);
    near(transform(view, target), [0, 0, -7]); // |eye − target| = √(4 + 9 + 36) = 7
  });

  it("sends the near plane to −1 and the far plane to 1", () => {
    const projection = perspective(Math.PI / 2, 1, 0.5, 80);
    near(transform(projection, [0, 0, -0.5]), [0, 0, -1]);
    near(transform(projection, [0, 0, -80]), [0, 0, 1]);
    // at 90 degrees, a point as far to the right as it is ahead sits on the right edge
    near(transform(projection, [10, 0, -10]), [1, 0, transform(projection, [0, 0, -10])[2]]);
  });

  it("multiplies so that the right-hand matrix acts first", () => {
    const eye: Vec3 = [0, 0, 5];
    const view = lookAt(eye, [0, 0, 0], [0, 1, 0]);
    const projection = perspective(Math.PI / 2, 1, 1, 9);
    const both = multiply(projection, view);
    near(transform(both, [0, 0, 4]), transform(projection, transform(view, [0, 0, 4])));
  });
});
