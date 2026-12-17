import { lineOfUse } from '@axe/application/adventure/hand-about';
import type { HandTurn } from '@axe/application/adventure/hand-turn.service';
import { HAND_STAND, type HandUse } from '@axe/domain/rules5e/hand';
import {
  deedPicture,
  deedSlugOf,
  isPicturedDeed,
  pictureOfUse,
} from '@axe/features/dungeon-run/turn-hand-band/deed-picture';

/** Says something of the turn in the language of the screen, by the end of its key. */
export type SayOfHand = (key: string, params?: Record<string, number | string>) => string;

/** Something to press in a turn, as it is drawn: a picture with its name under it. */
export interface HandTile {
  /** What tells it from the rest, and what its place on the page is known by. */
  readonly key: string;
  readonly name: string;
  readonly picture: string;
  /** What is taken up by it, or null for what is no use: getting up, or the opening of a list. */
  readonly use: HandUse | null;
  readonly isBonus: boolean;
  readonly isReady: boolean;
  /** How often it may still be done, where that is counted for itself. */
  readonly count: number | null;
  /** How many blows it comes to. */
  readonly times: number;
  /** What it only waits for before it can be done, or nothing. */
  readonly note: string;
  readonly isScroll: boolean;
}

/** A spell, with every way there is to cast it: without a slot, and at each level there is a slot for. */
export interface SpellTile extends HandTile {
  readonly ways: readonly HandUse[];
  /** The level it is written at. */
  readonly level: number;
}

/** The spells written at one level, under how often they may still be cast. */
export interface SpellShelf {
  readonly level: number;
  readonly name: string;
  readonly left: string;
  readonly tiles: readonly SpellTile[];
}

/** Everything a turn offers, each where it is drawn. */
export interface HandSpread {
  /** What the one whose turn it is does that not anybody could, with getting up before it. */
  readonly own: readonly HandTile[];
  readonly spells: readonly SpellShelf[];
  readonly items: readonly HandTile[];
  /** What anybody may do. */
  readonly plain: readonly HandTile[];
}

export const NOTHING_SPREAD: HandSpread = { own: [], spells: [], items: [], plain: [] };

export function spreadOf(turn: HandTurn, say: SayOfHand): HandSpread {
  const of = (...sorts: readonly HandUse['sort'][]): HandTile[] =>
    turn.uses.filter(({ sort }) => sorts.includes(sort)).map((use) => tileOf(turn, use, say));
  const standing = turn.mayStand ? [standTile(say)] : [];
  return {
    own: [...standing, ...of('blow', 'deed')],
    spells: shelvesOf(turn, say),
    items: of('item'),
    plain: of('plain'),
  };
}

/** What is told of a tile beside it: what it takes of the turn, what it does, and with what numbers. */
export function toldOfTile(turn: HandTurn, { use, count, times, note, isBonus }: HandTile, say: SayOfHand): string[] {
  if (!use) return [say('about.stand')];
  const takes = [
    use.isFree ? '' : say(isBonus ? 'bonus' : 'action'),
    note,
    count === null ? '' : say('uses', { count }),
  ];
  const slug = deedSlugOf(use.name);
  const isDeed = (use.sort === 'deed' || use.sort === 'plain') && isPicturedDeed(slug);
  return [
    takes.filter((one) => one !== '').join('・'),
    isDeed ? say(`about.${slug}`) : '',
    lineOfUse(turn, use),
    times > 1 ? say('blows', { count: times }) : '',
  ].filter((line) => line !== '');
}

/** The level a spell is cast at, or that it takes no slot. */
export function slotName({ slot }: HandUse, say: SayOfHand): string {
  return slot ? say('slot', { level: slot }) : say('noSlot');
}

function tileOf({ board: { words } }: HandTurn, use: HandUse, say: SayOfHand): HandTile {
  const { key, as, sort, name, times, left, after, isReady, isFree, scroll } = use;
  return {
    key: `use-${key}`,
    name: sort === 'spell' ? words.spell(name) : words.action(name),
    picture: pictureOfUse(use),
    use,
    isBonus: as === 'bonus' && !isFree,
    isReady,
    count: left ?? null,
    times,
    note: after ? say(after === 'blow' ? 'afterBlow' : 'afterAction') : '',
    isScroll: scroll !== undefined,
  };
}

function standTile(say: SayOfHand): HandTile {
  return {
    key: HAND_STAND,
    name: say('stand'),
    picture: deedPicture('stand'),
    use: null,
    isBonus: false,
    isReady: true,
    count: null,
    times: 1,
    note: '',
    isScroll: false,
  };
}

/**
 * The spells by the level each is written at. One is taken up the cheapest way it can be cast now: without
 * a slot, or at the lowest level there is a slot left for.
 */
function shelvesOf(turn: HandTurn, say: SayOfHand): SpellShelf[] {
  const ways = new Map<string, HandUse[]>();
  for (const use of turn.uses) {
    if (use.sort !== 'spell') continue;
    const key = `${use.as}/${use.name}`;
    ways.set(key, [...(ways.get(key) ?? []), use]);
  }
  const tiles = [...ways.values()].map((uses): SpellTile => {
    const sorted = [...uses].sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0));
    const use = sorted.find(({ isReady }) => isReady) ?? sorted[0];
    const tile = tileOf(turn, use, say);
    const level = turn.board.shelf.spellOf(use.name)?.level ?? 0;
    return { ...tile, count: use.slot ? null : tile.count, ways: sorted, level };
  });
  const levels = [...new Set(tiles.map(({ level }) => level))].sort((a, b) => a - b);
  return levels.map((level) => {
    const slot = turn.uses.find((use) => use.sort === 'spell' && use.slot === level && level > 0);
    return {
      level,
      name: level > 0 ? say('slot', { level }) : say('cantrips'),
      left: level < 1 ? say('always') : slot ? say('slotsLeft', { count: slot.left ?? 0 }) : '',
      tiles: tiles.filter((one) => one.level === level),
    };
  });
}
