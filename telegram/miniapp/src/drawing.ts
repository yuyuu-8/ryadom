// Drawing model: a list of strokes in normalized coordinates (0..1 on both
// axes), so the same drawing renders identically on the on-screen canvas and
// on the 1024px export canvas. No DOM types are needed to build a drawing.

export type Point = { x: number; y: number };

export type Stroke = {
  color: string;
  /** Line width as a fraction of the canvas side. */
  width: number;
  points: Point[];
};

export const BACKGROUND = '#ffffff';

export class Drawing {
  private strokes: Stroke[] = [];
  private current: Stroke | null = null;

  get isEmpty(): boolean {
    return this.strokes.length === 0 && this.current === null;
  }

  get strokeCount(): number {
    return this.strokes.length + (this.current ? 1 : 0);
  }

  all(): readonly Stroke[] {
    return this.current ? [...this.strokes, this.current] : this.strokes;
  }

  /** Strokes that are complete and will not change any more. */
  finished(): readonly Stroke[] {
    return this.strokes;
  }

  /** The stroke being drawn right now, if any. */
  inProgress(): Stroke | null {
    return this.current;
  }

  begin(point: Point, color: string, width: number): void {
    this.current = { color, width, points: [clamp(point)] };
  }

  /** Adds a point to the stroke in progress; ignores sub-pixel jitter. */
  extend(point: Point): boolean {
    if (!this.current) return false;
    const next = clamp(point);
    const last = this.current.points[this.current.points.length - 1];
    if (Math.hypot(next.x - last.x, next.y - last.y) < 0.001) return false;
    this.current.points.push(next);
    return true;
  }

  end(): void {
    if (!this.current) return;
    this.strokes.push(this.current);
    this.current = null;
  }

  undo(): void {
    if (this.current) this.current = null;
    else this.strokes.pop();
  }

  clear(): void {
    this.strokes = [];
    this.current = null;
  }
}

function clamp(point: Point): Point {
  return { x: Math.min(1, Math.max(0, point.x)), y: Math.min(1, Math.max(0, point.y)) };
}

/** The subset of CanvasRenderingContext2D that rendering uses. */
export type Context2D = Pick<
  CanvasRenderingContext2D,
  | 'fillStyle'
  | 'strokeStyle'
  | 'lineWidth'
  | 'lineCap'
  | 'lineJoin'
  | 'fillRect'
  | 'beginPath'
  | 'moveTo'
  | 'lineTo'
  | 'quadraticCurveTo'
  | 'stroke'
  | 'arc'
  | 'fill'
  | 'drawImage'
>;

/** Paints the whole drawing onto a square canvas with the given side in pixels. */
export function render(context: Context2D, side: number, strokes: readonly Stroke[]): void {
  context.fillStyle = BACKGROUND;
  context.fillRect(0, 0, side, side);
  renderStrokes(context, side, strokes);
}

/** Paints strokes on top of whatever the canvas already shows. */
export function renderStrokes(context: Context2D, side: number, strokes: readonly Stroke[]): void {
  context.lineCap = 'round';
  context.lineJoin = 'round';

  for (const stroke of strokes) {
    const points = stroke.points;
    const lineWidth = Math.max(1, stroke.width * side);

    if (points.length === 1) {
      // A tap leaves a dot.
      context.fillStyle = stroke.color;
      context.beginPath();
      context.arc(points[0].x * side, points[0].y * side, lineWidth / 2, 0, Math.PI * 2);
      context.fill();
      continue;
    }

    context.strokeStyle = stroke.color;
    context.lineWidth = lineWidth;
    context.beginPath();
    context.moveTo(points[0].x * side, points[0].y * side);
    // Smooth the polyline: curve through the midpoints, using the real points
    // as control points.
    for (let i = 1; i < points.length - 1; i++) {
      const midX = ((points[i].x + points[i + 1].x) / 2) * side;
      const midY = ((points[i].y + points[i + 1].y) / 2) * side;
      context.quadraticCurveTo(points[i].x * side, points[i].y * side, midX, midY);
    }
    const last = points[points.length - 1];
    context.lineTo(last.x * side, last.y * side);
    context.stroke();
  }
}
