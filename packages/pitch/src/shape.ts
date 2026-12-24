/**
 * Describes a pitch contour by its first four Legendre coefficients:
 * height, slope, bend and a cubic term. Three or four numbers capture a syllable's tone
 * and each has a meaning we can turn into advice.
 */
export type Shape = readonly [height: number, slope: number, bend: number, cubic: number];

const BASIS = [
  () => 1,
  (x: number) => x,
  (x: number) => (3 * x * x - 1) / 2,
  (x: number) => (5 * x ** 3 - 3 * x) / 2,
] as const;

/** Sample positions on (-1, 1), at the middle of each of `n` equal cells. */
const position = (i: number, n: number) => (2 * (i + 0.5)) / n - 1;

export function shapeOf(contour: number[]): Shape {
  const n = contour.length;
  const coef = (k: number) =>
    ((2 * k + 1) * contour.reduce((s, v, i) => s + v * BASIS[k]!(position(i, n)), 0)) / n;
  return [coef(0), coef(1), coef(2), coef(3)];
}

/** Rebuilds a smooth contour of `n` points from its shape. */
export function contourFromShape(shape: Shape, n: number): number[] {
  return Array.from({ length: n }, (_, i) =>
    shape.reduce((s, c, k) => s + c * BASIS[k]!(position(i, n)), 0),
  );
}
