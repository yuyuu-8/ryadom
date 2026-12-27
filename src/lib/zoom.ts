export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;
/** What a double tap zooms to. */
export const DOUBLE_TAP_ZOOM = 2.5;

export function clamp(value: number, low: number, high: number): number {
  'worklet';
  return Math.min(Math.max(value, low), high);
}

/**
 * How far a picture of the given size may be moved at this zoom before an
 * empty edge would show. At zoom 1 it cannot be moved at all.
 */
export function maxShift(size: number, zoom: number): number {
  'worklet';
  return Math.max(0, (size * zoom - size) / 2);
}

/**
 * The shift that keeps the point under the fingers in place while the zoom
 * changes. `focal` and the shifts are measured from the middle of the screen.
 */
export function shiftAround(focal: number, shiftBefore: number, zoomBefore: number, zoomAfter: number): number {
  'worklet';
  return focal - (focal - shiftBefore) * (zoomAfter / zoomBefore);
}
