import { ObjectNode } from '@axe/core/sync/object-node';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Card } from '@axe/domain/card/card';
import { GameCharacter } from '@axe/domain/character/game-character';
import { SAID_HIDDEN_NAME, saidNameOf } from '@axe/domain/character/hidden-name';
import { DiceSymbol } from '@axe/domain/dice/dice-symbol';
import { isKeptFromAnyone } from '@axe/domain/disclosure/disclosure';
import { EffectField } from '@axe/domain/effect/effect-field';
import { EffectPreset } from '@axe/domain/effect/effect-preset';
import { cellsOfRect } from '@axe/domain/tabletop/board-switch/switch-reach';
import { cellColRow, CellGrid, cellIndexAt, cellIndexOf, forEachCellInBox } from '@axe/domain/tabletop/fog/cell-grid';
import { boardStandsOn, GameTable } from '@axe/domain/tabletop/game-table';
import { placedCentreOf, PlacedThing } from '@axe/domain/tabletop/move/piece-on-grid';
import { RangeArea } from '@axe/domain/tabletop/range';
import { Vec3 } from '@axe/domain/tabletop/surface-space';
import { TableRuler } from '@axe/domain/tabletop/table-ruler';
import { TableTrigger } from '@axe/domain/tabletop/table-trigger';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { TerrainBox, terrainBoxOf, turnedBoxBounds } from '@axe/domain/tabletop/terrain-box';
import { TextNote } from '@axe/domain/tabletop/text-note';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';

/**
 * The kinds of thing on the table a switch may hang under, by the names they are synced as: a block
 * and painted ground, which a click presses, and everything else laid on the table, which its menu
 * presses.
 */
export const SWITCH_HOST_KINDS = [
  'terrain',
  'table-trigger',
  'character',
  'card',
  'card-stack',
  'text-note',
  'dice-symbol',
  'coin',
  'table-mask',
  'floor-picture',
  'light-source',
  'white-board',
  'range',
  'table-ruler',
  'effect-field',
  'table-ambience',
] as const;

export type SwitchHostKind = (typeof SWITCH_HOST_KINDS)[number];

/** Whether a switch may hang under something. */
export function canCarrySwitch(node: ObjectNode | null | undefined): boolean {
  return node != null && (SWITCH_HOST_KINDS as readonly string[]).includes(node.aliasName);
}

/** Something laid on the table, as the cells it stands over are worked out from. */
export interface SwitchHostPlace extends PlacedThing {
  readonly rotate?: number;
}

/**
 * The cells of the grid given that a thing carrying a switch stands over, for how far a switch on it
 * is from a piece, whether the presser sees it and what a piece comes near: those whose middles lie
 * under it, as a block's cells are counted where it stands in a piece's way, so a thing set down off
 * the lines stands over the cells it is seen over.
 *
 * Painted ground stands over the cells it was painted on; a block over its width and depth from its
 * corner, turned as it is turned; a thing that measures a width and a height in cells, as a board or
 * a picture does, the same; one of a single size, as a piece or a card is, over that many cells each
 * way. A thing too small to take in the middle of any cell, and anything else, stands over the one
 * cell its middle is on. Empty where it stands off the table.
 */
export function switchHostCells(thing: SwitchHostPlace | Terrain | TableTrigger, grid: CellGrid): Set<number> {
  if (thing instanceof TableTrigger) return cellsOfRect(grid, thing.rect);
  const box = switchHostBoxOf(thing, grid.sizePx);
  const cells = new Set<number>();
  if (box) forEachCellInBox(grid, box.minX, box.minY, box.maxX, box.maxY, (index) => cells.add(index));
  if (cells.size > 0) return cells;
  const middle = box
    ? { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 }
    : placedCentreOf({ location: thing.location }, grid.sizePx);
  const cell = cellIndexAt(grid, middle.x, middle.y);
  if (cell >= 0) cells.add(cell);
  return cells;
}

/** The box a thing carrying a switch covers on the table, in table pixels, or null for one with no size. */
function switchHostBoxOf(thing: SwitchHostPlace | Terrain, cellPx: number): TerrainBox | null {
  if (thing instanceof Terrain) return terrainBoxOf(thing, cellPx);
  const { x, y } = thing.location;
  if (typeof thing.width === 'number' && typeof thing.height === 'number') {
    const width = Math.max(thing.width, 0) * cellPx;
    const depth = Math.max(thing.height, 0) * cellPx;
    return width > 0 && depth > 0 ? turnedBoxBounds(x, y, width, depth, Number(thing.rotate) || 0) : null;
  }
  const size = typeof thing.size === 'number' && thing.size > 0 ? thing.size * cellPx : 0;
  return size > 0 ? { minX: x, minY: y, maxX: x + size, maxY: y + size } : null;
}

/**
 * The cell in the middle of some cells, where what a switch sets down gathers round it: across and
 * down from the first of them by half as many as they run, so of an even number the later of the
 * two in the middle. -1 for none.
 */
export function middleCellOf(grid: CellGrid, cells: ReadonlySet<number>): number {
  let fromCol = Infinity;
  let toCol = -Infinity;
  let fromRow = Infinity;
  let toRow = -Infinity;
  for (const cell of cells) {
    const { col, row } = cellColRow(grid, cell);
    fromCol = Math.min(fromCol, col);
    toCol = Math.max(toCol, col);
    fromRow = Math.min(fromRow, row);
    toRow = Math.max(toRow, row);
  }
  if (fromCol > toCol) return -1;
  return cellIndexOf(
    grid,
    fromCol + Math.floor((toCol - fromCol + 1) / 2),
    fromRow + Math.floor((toRow - fromRow + 1) / 2)
  );
}

/**
 * The middle of a thing laid on the table, in table pixels: over the middle of the cells it covers,
 * as far up as it is raised off the floor. Where the master's mark of a switch on it is hung, for a
 * thing the table draws no box round, as an effect left standing or the air over the table.
 */
export function switchHostMiddleOf(thing: SwitchHostPlace & { readonly posZ?: number }, gridSize: number): Vec3 {
  const middle = placedCentreOf(thing, gridSize);
  return { x: middle.x, y: middle.y, z: Number(thing.posZ) || 0 };
}

/**
 * Where the mark of a thing put out of sight that is drawn by no shape of its own hangs for a seat
 * shown it faint: a ruler's halfway between its ends, a range's where it stands as high as it floats,
 * and anything else's at its middle ({@link switchHostMiddleOf}).
 */
export function concealedMarkMiddleOf(thing: TabletopObject, gridSize: number): Vec3 {
  const line = thing instanceof TableRuler ? thing.rulerLine : null;
  if (line) {
    return { x: (line.from.x + line.to.x) / 2, y: (line.from.y + line.to.y) / 2, z: (line.from.z + line.to.z) / 2 };
  }
  if (thing instanceof RangeArea) {
    return { x: thing.location.x, y: thing.location.y, z: (Number(thing.posZ) || 0) + thing.altitude * gridSize };
  }
  return switchHostMiddleOf(thing, gridSize);
}

/**
 * Whether a thing that may carry a switch stands on the table given: hung under it, as a block or a
 * picture is, a board set to stand on every table too (`boardStandsOn`), or laid on the table where
 * nothing else holds it, as a piece, a card or a note is, which stands on whichever table is looked at.
 */
export function hostStandsOn(host: ObjectNode, table: ObjectNode): boolean {
  if (!canCarrySwitch(host)) return false;
  if (host.parent === table) return true;
  if (host instanceof WhiteBoard && table instanceof GameTable) return boardStandsOn(host, table);
  return host.parent === null && host instanceof TabletopObject && host.location.name === 'table';
}

/**
 * The name the master knows something carrying a switch by, who is kept from nothing: a note by its
 * title, an effect left standing by the name of the preset it plays, and anything else by its own
 * name. Empty for what has none.
 */
export function switchHostNameOf(host: ObjectNode): string {
  if (host instanceof TextNote) return host.title;
  if (host instanceof EffectField) return presetOf(host)?.name ?? '';
  if (host instanceof TabletopObject || host instanceof TableTrigger) return host.name;
  return '';
}

/**
 * The name a line said as something carrying a switch gives it, which every seat reads whoever
 * presses the switch: {@link SAID_HIDDEN_NAME} where its name is kept from any seat, as for a piece or
 * a die whose name is hidden, a die someone holds, a card lying face down, a note kept from someone
 * and an effect whose preset is kept for the master; else the name {@link switchHostNameOf} gives.
 */
export function switchHostSaidNameOf(host: ObjectNode): string {
  if (host instanceof GameCharacter) return saidNameOf(host);
  return keepsNameBack(host) ? SAID_HIDDEN_NAME : switchHostNameOf(host);
}

function keepsNameBack(host: ObjectNode): boolean {
  if (host instanceof DiceSymbol) return host.hideName || host.hasOwner;
  if (host instanceof Card) return !host.isFront;
  if (host instanceof TextNote) return isKeptFromAnyone(host);
  if (host instanceof EffectField) return presetOf(host)?.gmOnly ?? false;
  return false;
}

function presetOf(field: EffectField): EffectPreset | null {
  const preset = ObjectStore.instance.get(field.presetIdentifier);
  return preset instanceof EffectPreset ? preset : null;
}
