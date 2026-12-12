import type { SicboSpot, SicboSpotKind } from '@axe/domain/sicbo/sicbo-rules';

/**
 * The sic bo layout as it lies on the cloth: where each of its 52 spots is drawn on the picture of it,
 * and where that falls on the table. The picture is LAYOUT_WIDTH by LAYOUT_HEIGHT, its top towards the
 * dealer, laid over BOARD on the cloth's top.
 *
 * Four rows: small, odd, the doubles of 1 to 3, the triples of 1 to 3, any triple, the triples of 4 to
 * 6, the doubles of 4 to 6, even and big; the totals 4 to 17; the fifteen pairs of two faces; the six
 * single faces.
 */

export const LAYOUT_WIDTH = 2400;
export const LAYOUT_HEIGHT = 900;

/** Where the layout lies on the cloth, in the table's units. */
export const BOARD = { x0: -2.0, x1: 2.0, z0: -0.22, z1: 1.24 } as const;

/** A spot's box on the layout's picture, in its pixels, and the faces or total it is drawn with. */
export interface SicboCell {
  readonly spot: SicboSpot;
  readonly kind: SicboSpotKind;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** The face of a triple, a double or a single; the total of a total; the two faces of a pair. */
  readonly face?: number;
  readonly total?: number;
  readonly pair?: readonly [number, number];
}

const MARGIN = 20;
const GAP = 8;
const ROWS = [330, 170, 170, 166] as const;
const INNER = LAYOUT_WIDTH - 2 * MARGIN;

/** The first row's columns, left to right, and how wide each is against the others. */
const FIRST_ROW: readonly (readonly [string, number])[] = [
  ['small', 1.7],
  ['odd', 0.95],
  ['double-1', 0.6],
  ['double-2', 0.6],
  ['double-3', 0.6],
  ['triples-low', 1.05],
  ['anyTriple', 1.5],
  ['triples-high', 1.05],
  ['double-4', 0.6],
  ['double-5', 0.6],
  ['double-6', 0.6],
  ['even', 0.95],
  ['big', 1.7],
];

function layOut(): readonly SicboCell[] {
  const cells: SicboCell[] = [];
  const weight = FIRST_ROW.reduce((sum, [, share]) => sum + share, 0);
  const unit = (INNER - GAP * (FIRST_ROW.length - 1)) / weight;
  let x = MARGIN;
  const y1 = MARGIN;
  for (const [column, share] of FIRST_ROW) {
    const w = unit * share;
    if (column.startsWith('triples-')) {
      const first = column === 'triples-low' ? 1 : 4;
      const h = (ROWS[0] - 2 * GAP) / 3;
      for (let i = 0; i < 3; i++) {
        const face = first + i;
        cells.push({ spot: `triple-${face}` as SicboSpot, kind: 'triple', face, x, y: y1 + i * (h + GAP), w, h });
      }
    } else if (column.startsWith('double-')) {
      const face = Number(column.slice(7));
      cells.push({ spot: column as SicboSpot, kind: 'double', face, x, y: y1, w, h: ROWS[0] });
    } else {
      cells.push({ spot: column as SicboSpot, kind: column as SicboSpotKind, x, y: y1, w, h: ROWS[0] });
    }
    x += w + GAP;
  }
  const y2 = y1 + ROWS[0] + GAP;
  const totalWidth = (INNER - GAP * 13) / 14;
  for (let total = 4; total <= 17; total++) {
    const left = MARGIN + (total - 4) * (totalWidth + GAP);
    cells.push({
      spot: `total-${total}` as SicboSpot,
      kind: 'total',
      total,
      x: left,
      y: y2,
      w: totalWidth,
      h: ROWS[1],
    });
  }
  const y3 = y2 + ROWS[1] + GAP;
  const pairWidth = (INNER - GAP * 14) / 15;
  let index = 0;
  for (let low = 1; low <= 6; low++) {
    for (let high = low + 1; high <= 6; high++) {
      const left = MARGIN + index * (pairWidth + GAP);
      cells.push({
        spot: `combo-${low}${high}` as SicboSpot,
        kind: 'combo',
        pair: [low, high],
        x: left,
        y: y3,
        w: pairWidth,
        h: ROWS[2],
      });
      index++;
    }
  }
  const y4 = y3 + ROWS[2] + GAP;
  const singleWidth = (INNER - GAP * 5) / 6;
  for (let face = 1; face <= 6; face++) {
    const left = MARGIN + (face - 1) * (singleWidth + GAP);
    cells.push({
      spot: `single-${face}` as SicboSpot,
      kind: 'single',
      face,
      x: left,
      y: y4,
      w: singleWidth,
      h: ROWS[3],
    });
  }
  return cells;
}

/** Every spot's box on the layout, row by row. */
export const SICBO_CELLS: readonly SicboCell[] = layOut();

const CELL_OF: ReadonlyMap<SicboSpot, SicboCell> = new Map(SICBO_CELLS.map((cell) => [cell.spot, cell]));

/** A spot's box on the layout. */
export function cellOf(spot: SicboSpot): SicboCell {
  const cell = CELL_OF.get(spot);
  if (!cell) throw new Error(`no cell for ${spot}`);
  return cell;
}

/**
 * Where a point of a spot falls on the cloth: `across` and `down` its share of the way over the box from
 * its left and from its top (towards the seats).
 */
export function pointOnCloth(spot: SicboSpot, across = 0.5, down = 0.5): { readonly x: number; readonly z: number } {
  const cell = cellOf(spot);
  return {
    x: BOARD.x0 + ((cell.x + cell.w * across) / LAYOUT_WIDTH) * (BOARD.x1 - BOARD.x0),
    z: BOARD.z0 + ((cell.y + cell.h * down) / LAYOUT_HEIGHT) * (BOARD.z1 - BOARD.z0),
  };
}

/**
 * The spot a point on the cloth's top falls in, reaching half the gap between two spots into it, so
 * that a point moving across the layout always falls in one; null off the layout.
 */
export function spotAt(x: number, z: number): SicboSpot | null {
  const across = ((x - BOARD.x0) / (BOARD.x1 - BOARD.x0)) * LAYOUT_WIDTH;
  const down = ((z - BOARD.z0) / (BOARD.z1 - BOARD.z0)) * LAYOUT_HEIGHT;
  const reach = GAP / 2;
  const cell = SICBO_CELLS.find(
    (each) =>
      across >= each.x - reach &&
      across <= each.x + each.w + reach &&
      down >= each.y - reach &&
      down <= each.y + each.h + reach
  );
  return cell?.spot ?? null;
}

/** A spot's box on the cloth's top, in the table's units. */
export function boxOnCloth(spot: SicboSpot): {
  readonly x0: number;
  readonly x1: number;
  readonly z0: number;
  readonly z1: number;
} {
  const from = pointOnCloth(spot, 0, 0);
  const to = pointOnCloth(spot, 1, 1);
  return { x0: from.x, x1: to.x, z0: from.z, z1: to.z };
}
