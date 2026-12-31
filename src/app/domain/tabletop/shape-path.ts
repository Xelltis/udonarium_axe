/** Anything the outline of a shape can be traced onto: a canvas context, or a Path2D kept to draw later. */
export interface ShapePathSink {
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
}

/**
 * Adds a shape to a path that may hold many: round its corners, and by a line back to the first.
 *
 * It is not closed with `closePath`. A browser measures the whole path over again each time it is told to close one, so
 * a path of some thousand cells closed one by one takes whole seconds to trace. Filling and clipping need no more than
 * the line back; a single outline to be stroked with a wide line is closed by whoever strokes it, for its first corner
 * to be joined as the others are.
 */
export function traceShape(sink: ShapePathSink, corners: readonly { readonly x: number; readonly y: number }[]): void {
  if (corners.length < 1) return;
  sink.moveTo(corners[0].x, corners[0].y);
  for (let at = 1; at < corners.length; at++) sink.lineTo(corners[at].x, corners[at].y);
  sink.lineTo(corners[0].x, corners[0].y);
}
