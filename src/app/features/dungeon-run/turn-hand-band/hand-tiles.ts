import { lineOfUse, lineOfWeapon } from '@axe/application/adventure/hand-about';
import type { HandTurn } from '@axe/application/adventure/hand-turn.service';
import { readBentKey } from '@axe/domain/rules5e/bent-keys';
import { minutesAside, secondsAside, usedUpAside } from '@axe/domain/rules5e/casting-aside';
import { HAND_STAND, type HandUse } from '@axe/domain/rules5e/hand';
import type { HandAgain } from '@axe/domain/rules5e/hand-again';
import { deedPicture, deedSlugOf, isToldDeed, pictureOfUse } from '@axe/features/dungeon-run/deed-tile/deed-picture';

const MINUTE_S = 60;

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
  /** How often it may still be done, or how many charges are left for it, where that is counted for itself. */
  readonly count: number | null;
  /** How many blows it comes to. */
  readonly times: number;
  /**
   * What it only waits for before it can be done, the minutes it may still go on for, or the magic item a spell is cast
   * with; or nothing.
   */
  readonly note: string;
  readonly isScroll: boolean;
  /** The icon of what it does with a spell that is still going on, or nothing for anything else. */
  readonly again: string;
  /** Whether it is struck with a weapon that is out of hand, or ruined, which it cannot be (see `HandUse.lost`). */
  readonly isLost: boolean;
}

/** What may be done more ways than one, or at more than one level: a spell, or something else that takes a slot. */
export interface SpellTile extends HandTile {
  readonly ways: readonly HandUse[];
  /** The level a spell is written at, nought for a cantrip and for what is no spell. */
  readonly level: number;
}

/**
 * The spells written at one level, under how often they may still be cast; or those of them asked for through something
 * (see `HandUse.from`), under how often that may still be done.
 */
export interface SpellShelf {
  /** What tells it from the rest. */
  readonly key: string;
  readonly level: number;
  readonly name: string;
  readonly left: string;
  readonly tiles: readonly SpellTile[];
}

/** Everything a turn offers, each where it is drawn. */
export interface HandSpread {
  /**
   * What the one whose turn it is does that not anybody could, with getting up, letting go of whom it holds and picking up
   * its weapons before it.
   */
  readonly own: readonly HandTile[];
  readonly spells: readonly SpellShelf[];
  /** The spells cast immediately after the hit just struck, on what it struck (see `HandUse.struck`). */
  readonly afterHit: readonly SpellTile[];
  readonly items: readonly HandTile[];
  /** What anybody may do. */
  readonly plain: readonly HandTile[];
}

export const NOTHING_SPREAD: HandSpread = { own: [], spells: [], afterHit: [], items: [], plain: [] };

/** Everything a turn offers to do now, or to get ready to do where that is being chosen (see `poisesOf`). */
export function spreadOf(whole: HandTurn, say: SayOfHand, isPoising = false): HandSpread {
  const turn = isPoising ? { ...whole, uses: whole.poises, mayStand: false } : whole;
  const of = (...sorts: readonly HandUse['sort'][]): HandTile[] =>
    turn.uses.filter(({ sort }) => sorts.includes(sort)).map((use) => tileOf(turn, use, say));
  const standing = turn.mayStand ? [standTile(say)] : [];
  const pickUps = turn.uses.filter(({ sort }) => sort === 'pickUp').map((use) => weaponTile(turn, use, say));
  const handles = turn.uses.filter(({ sort }) => sort === 'draw' || sort === 'stow');
  const atSomebody = turn.uses.filter(({ sort }) => sort === 'release' || sort === 'mount');
  const abouts = atSomebody.map((use) => somebodyTile(turn, use, say));
  return {
    own: [...standing, ...abouts, ...pickUps, ...deedTilesOf(turn, say)],
    spells: shelvesOf(turn, say),
    afterHit: spellTilesOf(
      turn,
      turn.uses.filter(({ asks }) => asks === 'hit'),
      say
    ),
    items: onceEach(turn, say, ({ sort, as, name }) => (sort === 'item' ? `${as}/${name}` : null)),
    plain: [
      ...onceEach(turn, say, ({ sort, as, name }) => (sort === 'plain' ? `${as}/${name}` : null)),
      ...of('poise', 'dismiss', 'gather', 'anoint', 'dress'),
      ...handles.map((use) => weaponTile(turn, use, say)),
    ],
  };
}

/** The sorts of things that are told of all alike, whatever each goes by. */
const TOLD_BY_SORT: readonly HandUse['sort'][] = [
  'pickUp',
  'draw',
  'stow',
  'gather',
  'release',
  'mount',
  'poise',
  'dismiss',
  'anoint',
  'dress',
];

/** How long some seconds are, as it is said: to the minute, but for those that are less. */
export function lastingName(seconds: number, say: SayOfHand): string {
  if (seconds < MINUTE_S) return say('aside.seconds', { count: seconds });
  const whole = Math.round(seconds / MINUTE_S);
  const hours = Math.floor(whole / 60);
  const minutes = whole % 60;
  if (hours < 1) return say('aside.minutes', { count: minutes });
  return minutes < 1 ? say('aside.hours', { count: hours }) : say('aside.hoursAndMinutes', { hours, minutes });
}

/** What something done with no fight on takes: the time that goes by, and what it uses up that has a price. */
export function takesAside(
  { battle, board: { words }, current: { fighter } }: HandTurn,
  { key }: HandUse,
  say: SayOfHand
): string {
  const dice = minutesAside(battle, fighter, key);
  const isRolled = dice !== undefined && Number.isNaN(Number(dice));
  const seconds = dice ? Number(dice) * MINUTE_S : secondsAside(battle, fighter, key);
  const time = isRolled ? say('aside.minutes', { count: dice }) : lastingName(seconds, say);
  const used = usedUpAside(battle, fighter, key).map((one) => words.material(one));
  return used.length > 0
    ? say('aside.takesMaterial', { time, what: used.join(say('listed')) })
    : say('aside.takes', { time });
}

/** What is told of a tile beside it: what it takes of the turn, what it does, and with what numbers. */
export function toldOfTile(turn: HandTurn, { use, count, times, note, isBonus }: HandTile, say: SayOfHand): string[] {
  if (!use) return [say('about.stand')];
  const takes = [
    turn.isAside ? takesAside(turn, use, say) : use.isFree ? '' : say(takenBy(use, isBonus)),
    note,
    count === null ? '' : say('uses', { count }),
  ];
  const slug = deedSlugOf(use.name);
  const isDeed = (use.sort === 'deed' || use.sort === 'plain') && isToldDeed(slug);
  return [
    takes.filter((one) => one !== '').join('・'),
    isDeed ? say(`about.${slug}`) : TOLD_BY_SORT.includes(use.sort) ? say(`about.${use.sort}`) : '',
    lineOfUse(turn, use),
    lineOfWeapon(turn, use),
    use.chants ? say('chantsNote') : '',
    times > 1 ? say('blows', { count: times }) : '',
  ].filter((line) => line !== '');
}

/** What of the turn something takes: the bonus action, the action more of one hastened, or the action. */
function takenBy({ hurried }: HandUse, isBonus: boolean): string {
  if (isBonus) return 'bonus';
  return hurried ? 'hurriedTakes' : 'action';
}

/**
 * The level a spell is cast at, or that it takes no slot, or that it is cast as a ritual, which takes none either; the
 * level it was cast into a thing at that it is cast out of, or the slot made of what a rod holds; or how many charges of
 * a thing go into it, with the level a spell is cast at by that; or how many of what is thrown go at once.
 */
export function slotName(use: HandUse, say: SayOfHand): string {
  const { sort, slot, ritual, charges, castWith, rod, keptAt, pact } = use;
  if (ritual) return say('ritual');
  if (charges && sort === 'item') return say('pieces', charges);
  if (charges) return say(castWith && charges.level > 0 ? 'chargesAt' : 'charges', charges);
  if (keptAt) return say('slotKept', { level: keptAt });
  if (rod && slot) return say('slotOfRod', { level: slot });
  if (pact && slot) return say('slotOfPact', { level: slot });
  return slot ? say('slot', { level: slot }) : say('noSlot');
}

/**
 * What a use is called, under the name of whoever does it where that is not the fighter itself: a mount it rides, a
 * chain it has brought to life or its familiar. What is `taken` up is told of in more words (see {@link deedOfUse}).
 */
export function nameOfUse(turn: HandTurn, use: HandUse, say: SayOfHand, taken = false): string {
  const what = deedOfUse(turn, use, say, taken);
  return use.by === undefined ? what : say('by', { who: pieceNameOf(turn, use.by), what });
}

/**
 * What is done in a use: a spell or an action by its name, and the pointing or the ending of a spell, the evoking again
 * of what one put in the hand, what is done with one still going on, or the one attack more of one hastened, as that. A
 * spell cast with a magic item is called by that as well where what is `taken` up is told.
 */
function deedOfUse({ board: { words } }: HandTurn, use: HandUse, say: SayOfHand, taken: boolean): string {
  const { sort, name, steers, evokes, again, hurried, castWith } = use;
  if (hurried === 'ahead') return say('hurried', { what: words.action(name) });
  if (sort === 'dismiss') return say('dismiss', { spell: words.spell(name) });
  if (sort !== 'spell') return words.action(name);
  if (evokes) return say('evoke', { spell: words.spell(name) });
  if (again) return say(`goesOn.${again}`, { spell: words.spell(name) });
  if (taken && castWith) return say('castWith', { spell: words.spell(name), what: words.action(castWith) });
  return steers ? say('steer', { spell: words.spell(name) }) : words.spell(name);
}

function tileOf(turn: HandTurn, use: HandUse, say: SayOfHand): HandTile {
  const { key, as, times, left, after, isReady, isFree, scroll, byMinutes, castWith } = use;
  return {
    key: `use-${key}`,
    name: nameOfUse(turn, use, say),
    picture: pictureOfUse(use),
    use,
    isBonus: as === 'bonus' && !isFree && !turn.isAside,
    isReady,
    count: byMinutes ? null : (left ?? null),
    times,
    note: use.lost
      ? say(use.ruined ? 'ruined' : 'lost')
      : use.lacks
        ? say('lacks', {
            what: use.lacks.map((one) => turn.board.words.material(one)).join(say('listed')),
          })
        : use.unsaddled
          ? say('unsaddled')
          : after
            ? say(after === 'blow' ? 'afterBlow' : 'afterAction')
            : use.awaits
              ? awaitedNote(use.awaits, say)
              : use.chants
                ? say('chants', { turns: use.chants })
                : byMinutes
                  ? say('minutesLeft', { count: left ?? 0 })
                  : castWith
                    ? turn.board.words.action(castWith)
                    : '',
    isScroll: scroll !== undefined,
    again: use.again ? AGAIN_ICONS[use.again] : '',
    isLost: use.lost === true,
  };
}

/** The little picture over that of a spell for what is done with it while it is still going on. */
const AGAIN_ICONS: Readonly<Record<HandAgain, string>> = {
  moves: 'open_with',
  turns: 'rotate_right',
  strikes: 'gavel',
  hurls: 'near_me',
  calls: 'flash_on',
  changes: 'swap_horiz',
  again: 'replay',
};

/** Picking up a weapon of the fighter's own, taking one in hand or putting it away, by what the weapon is called. */
function weaponTile(turn: HandTurn, use: HandUse, say: SayOfHand): HandTile {
  return { ...tileOf(turn, use, say), name: say(use.sort, { what: turn.board.words.action(use.name) }) };
}

/** The letting go of somebody the fighter holds, or the getting on somebody's back, by what that one is called. */
function somebodyTile(turn: HandTurn, use: HandUse, say: SayOfHand): HandTile {
  const does = use.sort === 'release' ? 'release' : use.leads ? 'leads' : 'rides';
  return { ...tileOf(turn, use, say), name: say(does, { who: pieceNameOf(turn, use.name) }) };
}

/** What the piece of somebody in the fight is called, by its mark. */
function pieceNameOf({ board }: HandTurn, mark: string): string {
  return board.cast.find((one) => one.mark === mark)?.piece.name ?? '';
}

/**
 * The spells among some uses, each with every way it may be cast, and those a magic item casts apart for each of those.
 * One is taken up the cheapest way it can be cast now: without a slot, at the lowest level there is a slot left for, or
 * with the fewest charges. One that somebody has by several of its callings is there for each of those, under its name.
 */
function spellTilesOf(turn: HandTurn, uses: readonly HandUse[], say: SayOfHand): SpellTile[] {
  const ways = new Map<string, HandUse[]>();
  for (const use of uses) {
    if (use.sort !== 'spell') continue;
    const isQuick = readBentKey(use.key).ids.includes('quickened');
    const by = use.castWith ?? use.from ?? use.calling ?? '';
    const key = `${isQuick ? 'action' : use.as}/${by}/${use.name}/${use.again ?? ''}`;
    ways.set(key, [...(ways.get(key) ?? []), use]);
  }
  const all = [...ways.values()];
  const isOfSeveral = ({ name, calling }: HandUse): boolean =>
    calling !== undefined && all.some(([one]) => one.name === name && (one.calling ?? calling) !== calling);
  return all.map((each): SpellTile => {
    const sorted = [...each].sort(byCost);
    const use = sorted.find(({ isReady }) => isReady) ?? sorted[0];
    const tile = tileOf(turn, use, say);
    const level = turn.board.shelf.spellOf(use.name)?.level ?? 0;
    const note = tile.note || (use.calling && isOfSeveral(use) ? turn.board.words.role(use.calling) : '');
    return { ...tile, note, count: use.slot || use.from ? null : tile.count, ways: sorted, level };
  });
}

/** The ways of casting a spell by the level of slot they take, and by how many charges after that. */
function byCost(one: HandUse, other: HandUse): number {
  const ofPact = Number(one.pact === true) - Number(other.pact === true);
  return (one.slot ?? 0) - (other.slot ?? 0) || ofPact || (one.charges?.count ?? 0) - (other.charges?.count ?? 0);
}

/**
 * The blows and the deeds a turn offers, each once however many ways it may be done: taken up the first way it can be
 * done now, at the lowest level of slot where it takes one.
 */
function deedTilesOf(turn: HandTurn, say: SayOfHand): HandTile[] {
  const ways = new Map<string, HandUse[]>();
  for (const use of turn.uses) {
    if (use.sort !== 'blow' && use.sort !== 'deed') continue;
    const key = `${use.as}/${use.by ?? ''}/${use.hurried === 'ahead' ? 'hurried' : use.sort}/${use.name}`;
    ways.set(key, [...(ways.get(key) ?? []), use]);
  }
  return [...ways.values()].map((each): HandTile => {
    if (each.length < 2 && each[0].slot === undefined) return tileOf(turn, each[0], say);
    const sorted = [...each].sort(byCost);
    const use = sorted.find(({ isReady }) => isReady) ?? sorted[0];
    const tile: SpellTile = { ...tileOf(turn, use, say), ways: sorted, level: 0 };
    return tile;
  });
}

/**
 * Those of the uses that go by something, each once however many ways it may be done: what the party carries, as a
 * scroll whose spell is cast one of several, and what anybody may do, as helping at one thing or another.
 */
function onceEach(turn: HandTurn, say: SayOfHand, goesBy: (use: HandUse) => string | null): HandTile[] {
  const ways = new Map<string, HandUse[]>();
  for (const use of turn.uses) {
    const key = goesBy(use);
    if (key !== null) ways.set(key, [...(ways.get(key) ?? []), use]);
  }
  return [...ways.values()].map((each): HandTile => {
    const tile = tileOf(turn, each.find(({ isReady }) => isReady) ?? each[0], say);
    if (each.length < 2) return tile;
    const several: SpellTile = { ...tile, ways: each, level: 0 };
    return several;
  });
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
    again: '',
    isLost: false,
  };
}

/** The spells by the level each is written at, but those cast immediately after a hit, which are drawn apart. */
function shelvesOf(turn: HandTurn, say: SayOfHand): SpellShelf[] {
  const tiles = spellTilesOf(
    turn,
    turn.uses.filter(({ asks }) => asks !== 'hit'),
    say
  );
  const own = levelled(tiles.filter(({ use }) => use?.from === undefined)).map(([level, among]): SpellShelf => {
    const isOfLevel = (use: HandUse): boolean => use.sort === 'spell' && use.slot === level && level > 0;
    const slot = turn.uses.find((use) => isOfLevel(use) && !use.pact);
    const ofPact = turn.uses.find((use) => isOfLevel(use) && use.pact);
    return {
      key: `${level}`,
      level,
      name: level > 0 ? say('slot', { level }) : say('cantrips'),
      left:
        level < 1
          ? say('always')
          : [
              slot ? say('slotsLeft', { count: slot.left ?? 0 }) : '',
              ofPact ? say('pactLeft', { count: ofPact.left ?? 0 }) : '',
            ]
              .filter((one) => one)
              .join(' '),
      tiles: among,
    };
  });
  const through = [...new Set(tiles.flatMap(({ use }) => use?.from ?? []))];
  const asked = through.flatMap((from) =>
    levelled(tiles.filter(({ use }) => use?.from === from)).map(([level, among]): SpellShelf => {
      const { use } = among[0];
      const what = turn.board.words.action(from);
      return {
        key: `${from}/${level}`,
        level,
        name: say('askedThrough', { what, level: level > 0 ? say('slot', { level }) : say('cantrips') }),
        left: use?.awaits
          ? awaitedNote(use.awaits, say)
          : use?.isFree
            ? ''
            : say('slotsLeft', { count: use?.left ?? 0 }),
        tiles: among,
      };
    })
  );
  return [...own, ...asked];
}

/** Some spells by the level each is written at, the lowest first. */
function levelled(tiles: readonly SpellTile[]): [level: number, among: SpellTile[]][] {
  const levels = [...new Set(tiles.map(({ level }) => level))].sort((a, b) => a - b);
  return levels.map((level) => [level, tiles.filter((one) => one.level === level)]);
}

/** What it takes for something to come back that one long rest does not give back. */
function awaitedNote({ rests, days }: NonNullable<HandUse['awaits']>, say: SayOfHand): string {
  return rests === undefined ? say('awaitsDays', { count: days ?? 0 }) : say('awaitsRests', { count: rests });
}
