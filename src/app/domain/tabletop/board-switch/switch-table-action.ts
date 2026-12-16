import { resourceCommandSites } from '@axe/domain/data/resource-command-words';
import type { SwitchAreaSide, SwitchMove } from '@axe/domain/tabletop/board-switch/switch-effect-action';
import { cellColRow, CellGrid, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { isHexGrid } from '@axe/domain/tabletop/hex-geometry';

/** The mark that aims a line at all of its targets at once, as `t:範囲` does typed into the chat. */
export const AREA_AT_ONCE_MARK = 't:範囲';

/**
 * The line each piece within an area says of itself, written to be said once at them all with the dice
 * thrown once for them all: every resource and buff command in it that acts on whoever says it turned
 * on the pieces it is aimed at (`:HP-2d6` to `t:HP-2d6`, a secret `s:` to `st:`), one run on after
 * another in a word set apart, and the mark that aims it at them all at once after it.
 */
export function areaLineAtOnce(line: string): string {
  const words = resourceCommandSites(line);
  const sites = [...words.resources, ...words.buffs]
    .filter((site) => !/^t/i.test(site.command))
    .sort((left, right) => right.from - left.from);
  let aimed = line;
  for (const site of sites) {
    const runsOn = site.markFrom === site.from && site.from > 0 && !/\s/.test(aimed[site.from - 1]);
    aimed = `${aimed.slice(0, site.from)}${runsOn ? ' t' : 't'}${aimed.slice(site.from)}`;
  }
  return `${aimed.trim()} ${AREA_AT_ONCE_MARK}`;
}

/**
 * Whether a piece within an area is one of those it reaches: anybody's, those on the presser's side
 * and its allies, the rest, the master's pieces, or the players'. A presser on no side has no allies,
 * and every piece is of the rest to it.
 */
export function areaReaches(
  side: SwitchAreaSide,
  piece: { readonly isNpc: boolean; readonly side: string | null },
  presserSide: string | null
): boolean {
  switch (side) {
    case 'all':
      return true;
    case 'allies':
      return presserSide !== null && piece.side === presserSide;
    case 'others':
      return presserSide === null || piece.side !== presserSide;
    case 'npc':
      return piece.isNpc;
    case 'pc':
      return !piece.isNpc;
  }
}

/**
 * The cell a thing standing on a cell is moved to: the one it stands on where it is left in place, the
 * cell named, or the one so many across and down from where it stands. -1 where that lies off the
 * board, or where it stands on none and is not set on a cell named.
 */
export function movedCellOf(
  grid: CellGrid,
  from: number,
  move: Pick<SwitchMove, 'place' | 'col' | 'row' | 'dx' | 'dy'>
): number {
  if (move.place === 'to') return cellIndexOf(grid, move.col, move.row);
  if (from < 0) return -1;
  if (move.place === 'keep') return from;
  const { col, row } = cellColRow(grid, from);
  return cellIndexOf(grid, col + move.dx, row + move.dy);
}

/** How far one step of a switch's turn turns a thing, in degrees: a quarter on squares, a sixth on hexes. */
export function switchTurnStep(grid: CellGrid): number {
  return isHexGrid(grid.type) ? 60 : 90;
}

/** A turn in degrees, brought round to between nought and a whole turn. */
export function wholeTurn(degrees: number): number {
  return ((degrees % 360) + 360) % 360;
}
