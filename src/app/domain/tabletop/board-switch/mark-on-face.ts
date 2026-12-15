/** A point of the screen, in pixels. */
export interface ScreenPoint2 {
  readonly x: number;
  readonly y: number;
}

/**
 * Whether a mark this wide and tall, centred on a point of the screen, lies wholly inside a face as
 * the screen draws it, the margin clear of its edges. The face is convex, as the screen draws any
 * face of a block it sees, and its corners may run either way round; a face drawn edge on, with no
 * room inside it, has room for no mark.
 */
export function markFitsInside(
  outline: readonly ScreenPoint2[],
  centre: ScreenPoint2,
  width: number,
  height: number,
  margin = 2
): boolean {
  const area = twiceAreaOf(outline);
  if (outline.length < 3 || Math.abs(area) < 1e-6) return false;
  const across = width / 2 + margin;
  const down = height / 2 + margin;
  const corners = [
    { x: centre.x - across, y: centre.y - down },
    { x: centre.x + across, y: centre.y - down },
    { x: centre.x + across, y: centre.y + down },
    { x: centre.x - across, y: centre.y + down },
  ];
  return outline.every((a, i) => {
    const b = outline[(i + 1) % outline.length];
    return corners.every((c) => Math.sign(area) * ((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) >= 0);
  });
}

/** Twice the area an outline goes round, above nought one way round and below it the other. */
function twiceAreaOf(outline: readonly ScreenPoint2[]): number {
  let area = 0;
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i];
    const b = outline[(i + 1) % outline.length];
    area += a.x * b.y - b.x * a.y;
  }
  return area;
}
