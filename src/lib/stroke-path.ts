// Turns the points of a finger stroke into an SVG path. Pure, so it is tested.

export type Point = { x: number; y: number };

const round = (value: number) => Math.round(value * 10) / 10;

/**
 * A smooth line through the points: each point is a control point and the
 * curve passes through the midpoints, which hides the corners a finger makes.
 * A single tap becomes a dot.
 */
export function strokePath(points: readonly Point[]): string {
  if (points.length === 0) return '';
  const [first] = points;
  if (points.length === 1) return `M${round(first.x)} ${round(first.y)}l0.1 0`;
  let path = `M${round(first.x)} ${round(first.y)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const current = points[i];
    const next = points[i + 1];
    path += `Q${round(current.x)} ${round(current.y)} ${round((current.x + next.x) / 2)} ${round((current.y + next.y) / 2)}`;
  }
  const last = points[points.length - 1];
  return `${path}L${round(last.x)} ${round(last.y)}`;
}

/** Skips points closer than `minDistance` to the previous one: fewer, smoother segments. */
export function addPoint(points: readonly Point[], point: Point, minDistance = 2): readonly Point[] {
  const last = points[points.length - 1];
  if (last && Math.hypot(point.x - last.x, point.y - last.y) < minDistance) return points;
  return [...points, point];
}
