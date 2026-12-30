import { Injectable } from '@angular/core';
import type { PaletteDesk } from '@axe/features/chat/chat-palette/palette-desk';

/** The names of the palettes out in a window, as one carried over them knows them. */
export interface PaletteNameRow {
  /** Where the palettes are drawn, in whichever window that is. */
  readonly pane: HTMLElement;
  desk(): PaletteDesk;
  /** The names as they are drawn, in their order; none where the window names a piece alone by its title. */
  names(): readonly HTMLElement[];
  /** Shows where a name let go of now would stand, by how many names are before it; null for nowhere. */
  mark(at: number | null): void;
}

/** Where a name is over: a window of palettes, and the place among its names, or null away from those of its own. */
export interface PaletteNamePlace {
  readonly row: PaletteNameRow;
  readonly at: number | null;
}

/** How far off the names of its own window a name still counts as being over them, in px. */
const NEAR_PX = 18;

/** The rows of names there are to carry a name to: one to each window that shows palettes. */
@Injectable({ providedIn: 'root' })
export class PaletteNameRowsService {
  private readonly rows = new Set<PaletteNameRow>();

  /** Takes a row in. Answers what lets go of it. */
  add(row: PaletteNameRow): () => void {
    this.rows.add(row);
    return () => {
      row.mark(null);
      this.rows.delete(row);
    };
  }

  /**
   * What a name carried from a row is over at a point of its window, or null over no window of palettes. Another
   * window than its own takes it wherever it is let go of there, last where that is away from the names.
   */
  under(x: number, y: number, from: PaletteNameRow): PaletteNamePlace | null {
    const view = from.pane.ownerDocument;
    const over = view.elementFromPoint(x, y);
    const row = [...this.rows].find(({ pane }) => pane.ownerDocument === view && windowOf(pane).contains(over));
    if (!row) return null;
    return { row, at: placeAmong(row, x, y) ?? (row === from ? null : row.desk().out().length) };
  }

  /** Shows where a name would stand in the row it is over, and nowhere in the others. */
  mark(place: PaletteNamePlace | null): void {
    for (const row of this.rows) row.mark(row === place?.row ? place.at : null);
  }
}

/** The whole of the window palettes stand in: a chat window with its log and box, or the palettes alone. */
function windowOf(pane: HTMLElement): Element {
  return pane.closest('ui-panel') ?? pane;
}

/** The place among the names a point comes to: before the first whose middle is past it, in the row it is in or above. */
function placeAmong(row: PaletteNameRow, x: number, y: number): number | null {
  const boxes = row.names().map((name) => name.getBoundingClientRect());
  if (boxes.length === 0) return 0;
  const isNear =
    y > Math.min(...boxes.map(({ top }) => top)) - NEAR_PX &&
    y < Math.max(...boxes.map(({ bottom }) => bottom)) + NEAR_PX;
  if (!isNear) return null;
  const before = boxes.findIndex((box) => y < box.top || (y < box.bottom && x < box.left + box.width / 2));
  return before < 0 ? boxes.length : before;
}
