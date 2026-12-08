import { ObjectFactory } from '@axe/core/sync/object-factory';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ChatPalette } from '@axe/domain/chat/chat-palette';
import { DataElement } from '@axe/domain/data/data-element';
import type { LimitSubject, Making } from '@axe/domain/peer/play-limits';
import { FloorPicture } from '@axe/domain/tabletop/floor-picture';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { GameTableMask } from '@axe/domain/tabletop/game-table-mask';
import { GameTableScratchMask } from '@axe/domain/tabletop/game-table-scratch-mask';
import { GroundChunk, GroundField } from '@axe/domain/tabletop/ground/ground-field';
import { LightSource } from '@axe/domain/tabletop/light-source';
import { MoveBlockMap } from '@axe/domain/tabletop/move/move-block-map';
import { RangeArea } from '@axe/domain/tabletop/range';
import { partBodyOf } from '@axe/domain/tabletop/ride/ride-rules';
import { TableAmbience } from '@axe/domain/tabletop/table-ambience';
import { TableBackgroundLayer } from '@axe/domain/tabletop/table-background-layer';
import { TableMoveCost } from '@axe/domain/tabletop/table-move-cost';
import { TableTrigger } from '@axe/domain/tabletop/table-trigger';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { Terrain } from '@axe/domain/tabletop/terrain';

/** Finds an object of the room by its identifier. */
export type FindObject = (identifier: string) => unknown;

/** A kind of object of the room, by its class, which names what it is synced under. */
type ObjectKind = (abstract new (...args: never[]) => object) & { readonly aliasName: string };

/**
 * The kinds the board is made of: the tables themselves, with their backgrounds and the BGM they play;
 * the terrain, doors, walls and terrain with a switch on included; the masks, scratched or not; the
 * ground; what is painted on the floor to do something, to cost more to cross or to block the way;
 * the ambience laid over it; and the pictures laid on the floor.
 */
const BOARD_KINDS: readonly ObjectKind[] = [
  GameTable,
  TableBackgroundLayer,
  Terrain,
  GameTableMask,
  GameTableScratchMask,
  GroundField,
  GroundChunk,
  TableTrigger,
  TableMoveCost,
  MoveBlockMap,
  TableAmbience,
  FloorPicture,
];

const BOARD: LimitSubject = { kind: 'board' };
const OTHER: LimitSubject = { kind: 'other' };

/** The names the kinds of the board are synced under, a light among them. */
const BOARD_ALIASES: ReadonlySet<string> = new Set([...BOARD_KINDS, LightSource].map((kind) => kind.aliasName));

/**
 * What an object is to the limits a room puts on its players (`mayHandle`).
 *
 * A piece is a piece, and a part of one answers as its body does, as does a light or a range following
 * a piece. The board is the kinds it is made of and a light laid on it. What a sheet holds, and a
 * palette a piece keeps, answer as what they are the sheet or the palette of. Anything else, and anything this does not know, is held to no limit past
 * the reader's role: a room's rule left out here costs a player nothing they had, where one put here
 * in error would stop what the game master set up or the rules of play write from a player's seat.
 * Using the board as the game plays it, as opening a door, pressing a switch or walking onto what is
 * painted on the floor, is not changing it, and is not asked of this.
 */
export function limitSubjectOf(
  object: unknown,
  find: FindObject = (identifier) => ObjectStore.instance.get(identifier)
): LimitSubject {
  const held = sheetHolderOf(object);
  if (held instanceof GameCharacter) return pieceSubject(held, find);
  if (held instanceof LightSource || held instanceof RangeArea) {
    const followed = held.followingCharacterIdentifier ? find(held.followingCharacterIdentifier) : null;
    if (followed instanceof GameCharacter) return pieceSubject(followed, find);
    return held instanceof LightSource ? BOARD : OTHER;
  }
  return BOARD_KINDS.some((kind) => held instanceof kind) ? BOARD : OTHER;
}

/**
 * What a thing of a kind, named as it is synced, is to the limits before there is one to read: the
 * board for the kinds the board is made of and a light, as a file brings one in, the AI makes one or
 * covers a stretch with them; anything else for every other kind, which what makes it answers for.
 * Once there is one, {@link limitSubjectOf} answers for it, as a light following a piece does.
 */
export function limitSubjectOfKind(aliasName: string): LimitSubject {
  return BOARD_ALIASES.has(aliasName) ? BOARD : OTHER;
}

/**
 * What bringing a thing of a kind, named as it is synced, into the room makes, as a file brings one in
 * or the AI makes one (`mayMake`): a character of one's own for a character, a range for a range, and
 * any other thing for every other kind that is laid on the table. Null for what is not laid on the
 * table, as the room itself, its settings, its chat and its lists, which what makes them answers for.
 */
export function makingOfKind(aliasName: string): Making | null {
  if (aliasName === GameCharacter.aliasName) return 'own-character';
  if (aliasName === RangeArea.aliasName) return 'range';
  const kind = ObjectFactory.instance.typeOf(aliasName);
  return kind && kind.prototype instanceof TabletopObject ? 'thing' : null;
}

/** A piece as the limits read it, which for a part is its body. */
function pieceSubject(piece: GameCharacter, find: FindObject): LimitSubject {
  const body = partBodyOf(piece, (identifier) => {
    const found = find(identifier);
    return found instanceof GameCharacter ? found : null;
  });
  return { kind: 'piece', piece: body ?? piece };
}

/**
 * What a data element is part of the sheet of, however deep it sits, and what a palette, the chat
 * palette or the remote controller's, is kept by; anything else is itself.
 */
function sheetHolderOf(object: unknown): unknown {
  let node = object;
  while (node instanceof DataElement || node instanceof ChatPalette) node = node.parent;
  return node;
}
