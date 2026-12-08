import type { TableRange } from '@axe/domain/ui/panel-dock';

/** A tool floating over the table, as it stands before it is moved down out of the way of another. */
export interface SpreadBox {
  readonly id: number;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  /**
   * Whether the tool stands where a hand put it, or is the menu button: it is never moved, and the
   * others keep out of its way.
   */
  readonly fixed: boolean;
}

/** How far down a tool is moved past the one it came over, in px. */
export const SPREAD_GAP_PX = 8;

/** How near one another down the screen the tops of two tools are for them to stand in one row, in px. */
export const SPREAD_ROW_PX = 16;

/**
 * How far down each tool that is not fixed is drawn from where it stands, so that it comes over no
 * fixed tool and no tool moved before it, keyed by its id; a tool left where it stands has none.
 *
 * The tools are moved in the order they stand down the screen, each to the gap below the lowest of
 * those it would come over, again until it comes over none. Of tools standing in one row the wider
 * goes first, as a toolbar does before a widget beside it, and then the one further left. A tool that would
 * then reach below the table's part of the screen is left where it stands, over the other, as no
 * place under it is left for it.
 */
export function spreadTools(boxes: readonly SpreadBox[], range: Pick<TableRange, 'bottom'>): Map<number, number> {
  const placed: Box[] = boxes.filter((box) => box.fixed);
  const moving = inPlacingOrder(boxes.filter((box) => !box.fixed));
  const offsets = new Map<number, number>();
  for (const box of moving) {
    let top = box.top;
    for (let guard = 0; guard <= placed.length; guard++) {
      const over = placed.filter((other) => overlaps({ ...box, top }, other));
      if (over.length === 0) break;
      top = Math.max(...over.map((other) => other.top + other.height)) + SPREAD_GAP_PX;
    }
    if (top + box.height > range.bottom || placed.some((other) => overlaps({ ...box, top }, other))) top = box.top;
    placed.push({ ...box, top });
    if (top !== box.top) offsets.set(box.id, top - box.top);
  }
  return offsets;
}

/**
 * The tools in the order they are moved: row by row down the screen, a row starting at the highest
 * tool not yet in one and taking in those whose tops are within `SPREAD_ROW_PX` below it, and in a
 * row the wider first, then the one further left.
 */
function inPlacingOrder(boxes: readonly SpreadBox[]): SpreadBox[] {
  const down = [...boxes].sort((a, b) => a.top - b.top || a.id - b.id);
  const order: SpreadBox[] = [];
  let at = 0;
  while (at < down.length) {
    const start = down[at].top;
    let end = at;
    while (end < down.length && down[end].top - start <= SPREAD_ROW_PX) end++;
    order.push(...down.slice(at, end).sort((a, b) => b.width - a.width || a.left - b.left || a.id - b.id));
    at = end;
  }
  return order;
}

interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

function overlaps(a: Box, b: Box): boolean {
  return a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;
}
