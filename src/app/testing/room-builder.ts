import type { Fitter } from '@axe/domain/map-editor/room-fitting';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';

/** What builds and fits out the rooms of a spec: ids counted up, and names and pictures told by what they are of. */
export function roomBuilder(gridType = GridType.SQUARE, cols = 24, rows = 18): Fitter {
  let count = 0;
  return {
    grid: cellGridOf(cols, rows, 50, gridType),
    newId: () => `n${++count}`,
    nameOf: (part) => part,
    pictures: { wall: (texture) => ({ side: texture, top: `${texture}-top` }), door: (prop) => prop },
    nameOfPiece: (piece) => piece,
    nameOfLight: (light) => light,
  };
}
