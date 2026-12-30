import type { GameObject } from '@axe/core/sync/game-object';
import { attributeField, type JournalRules } from '@axe/core/sync/object-journal';
import { isWithheldHere } from '@axe/domain/tabletop/withheld';

/** The kinds of thing that stand or lie on the table, by alias: what an action is said to be done to. */
export const TABLE_THING_ALIASES: readonly string[] = [
  'character',
  'card',
  'card-stack',
  'coin',
  'dice-symbol',
  'range',
  'terrain',
  'table-mask',
  'table-scratch-mask',
  'text-note',
  'light-source',
  'white-board',
  'floor-picture',
  'table-ruler',
  'effect-field',
  'table-ambience',
];

/** What belongs to a thing on the table: what its sheet holds, its palettes, and the switch on it. */
const PARTS_OF_THINGS = ['data', 'node', 'chat-palette', 'buff-palette', 'sub-palette', 'board-switch'];

/** The tables themselves, and what is laid on one to make up its board. */
const BOARD_PARTS = [
  'game-table',
  'table-background-layer',
  'table-trigger',
  'table-move-cost',
  'move-block-map',
  'engagement-zone',
  'ground-field',
  'ground-chunk',
];

/** The fields that say where a thing is, which go back together or not at all. */
export const PLACE_FIELDS: readonly string[] = [
  attributeField('location'),
  attributeField('posZ'),
  'parentIdentifier',
  'majorIndex',
  'minorIndex',
];

/**
 * What follows from handling things rather than being what was done: how they are stacked, what a trap
 * or a switch remembers of having gone off, which table was last looked at, how the move being made
 * is to be walked, and which of its colours a piece speaks in, chosen over the chat and not the table.
 */
const INCIDENTAL = [
  'zindex',
  'spent',
  'spentBy',
  'spentRound',
  'found',
  'retired',
  'on',
  'selected',
  'followingCounterDummy',
  'unstoppableMove',
  'chatColorSlot',
];

/**
 * What is kept of an action on the table so it can be taken back.
 *
 * The table, what is on it and what that holds are kept, and so are parties. What is said in the
 * chat, whose turn it is, the music and the room's settings are not. A thing this seat holds only in
 * the shape a room server withholds could be made again only in that shape, so one deleted is not kept.
 */
export const TABLE_JOURNAL_RULES: JournalRules = {
  aliases: new Set([...TABLE_THING_ALIASES, ...PARTS_OF_THINGS, ...BOARD_PARTS, 'party']),
  inPlace: { aliases: TABLE_THING_ALIASES, fields: [attributeField('location')] },
  incidental: new Set(INCIDENTAL.map(attributeField)),
  together: [PLACE_FIELDS],
  canMakeAgain: (object: GameObject) => !isWithheldHere(object),
};
