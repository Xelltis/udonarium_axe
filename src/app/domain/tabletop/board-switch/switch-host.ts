import { ObjectNode } from '@axe/core/sync/object-node';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Card } from '@axe/domain/card/card';
import { GameCharacter } from '@axe/domain/character/game-character';
import { SAID_HIDDEN_NAME, saidNameOf } from '@axe/domain/character/hidden-name';
import { DiceSymbol } from '@axe/domain/dice/dice-symbol';
import { isKeptFromAnyone } from '@axe/domain/disclosure/disclosure';
import { EffectField } from '@axe/domain/effect/effect-field';
import { EffectPreset } from '@axe/domain/effect/effect-preset';
import { CellRect } from '@axe/domain/tabletop/cell-rectangles';
import { cellColRow, CellGrid, cellIndexAt } from '@axe/domain/tabletop/fog/cell-grid';
import { placedCentreOf, PlacedThing } from '@axe/domain/tabletop/move/piece-on-grid';
import { paintedBlockFootprintOf } from '@axe/domain/tabletop/painted-block-footprint';
import { Vec3 } from '@axe/domain/tabletop/surface-space';
import { TableTrigger } from '@axe/domain/tabletop/table-trigger';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { TextNote } from '@axe/domain/tabletop/text-note';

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
 * The cells a thing laid on the table stands over, on the grid given, for how far a switch on it is
 * from the presser and whether the presser sees it; null where it stands off the table.
 *
 * A thing that measures a width and a height in cells, as a board or a picture does, stands over
 * them from its corner, turned as it is turned; one of a single size, as a piece or a card is, over
 * that many cells each way; and anything else over the one cell its middle is on.
 */
export function switchHostRect(thing: SwitchHostPlace, grid: CellGrid): CellRect | null {
  const across = typeof thing.width === 'number' && typeof thing.height === 'number';
  const size = typeof thing.size === 'number' && thing.size > 0 ? thing.size : null;
  if (across || size !== null) {
    const width = across ? Math.max(thing.width as number, 0) : (size as number);
    const depth = across ? Math.max(thing.height as number, 0) : (size as number);
    if (width > 0 && depth > 0) return paintedBlockFootprintOf(thing, width, depth, grid)?.rect ?? null;
  }
  const middle = placedCentreOf({ location: thing.location }, grid.sizePx);
  const cell = cellIndexAt(grid, middle.x, middle.y);
  if (cell < 0) return null;
  const { col, row } = cellColRow(grid, cell);
  return { col, row, width: 1, height: 1 };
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
 * Whether a thing that may carry a switch stands on the table given: hung under it, as a block or a
 * picture is, or laid on the table where nothing else holds it, as a piece, a card or a note is,
 * which stands on whichever table is looked at.
 */
export function hostStandsOn(host: ObjectNode, table: ObjectNode): boolean {
  if (!canCarrySwitch(host)) return false;
  if (host.parent === table) return true;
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
