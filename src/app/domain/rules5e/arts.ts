import { type ChoicesMade, type ClassPicks, idAtLevel, idOfNth, KEEP } from '@axe/domain/rules5e/class-choices';
import type { RulesEdition, Spell } from '@axe/domain/rules5e/rules-data';
import { firstRanked, type Ranking } from '@axe/domain/rules5e/spell-learning';

/** Something a calling is taught out of several, such as an invocation or a way of bending spells. */
export interface Art {
  readonly name: string;
  /** What it was taken for, by its id, where it asks for a cantrip or a feat. */
  readonly of?: string;
}

/** The same as somebody has it, and the level it came to it at. */
export interface ArtTaken extends Art {
  readonly at: number;
}

/** What is known of one who chooses an art, as it is at the level it does. */
export interface ArtAsked {
  readonly level: number;
  readonly edition: RulesEdition;
  /** Those it has so far. */
  readonly chosen: readonly Art[];
  /** The cantrips and spells of its calling it has learnt by then. */
  readonly known: readonly Spell[];
  /** The feats it has. */
  readonly feats: readonly string[];
  readonly picks: ClassPicks;
}

/** What a calling is taught a few of, more of them as it grows. */
export interface ArtsSheet {
  /** What one of them is chosen as (see `ChoicesMade`). */
  readonly id: string;
  /** All there are, by an edition. */
  readonly names: (edition: RulesEdition) => readonly string[];
  /** How many it has been taught by a level. */
  readonly countAt: (level: number, edition: RulesEdition) => number;
  /** Those open to it, one for each thing it may be taken for, the likeliest of these first. */
  readonly open: (asked: ArtAsked) => readonly Art[];
  /**
   * Whether it may put one aside for another as it gains a level, by the editions that let it: any it could be taught
   * then, or one that was open to it all along.
   */
  readonly trades?: Partial<Record<RulesEdition, 'better' | 'alike'>>;
  /** Which of those it has another rests on, so that it cannot be put aside. */
  readonly bears?: (art: Art, chosen: readonly Art[], edition: RulesEdition) => boolean;
  /** The feat one of them is, by its id, for one that lets it have a feat. */
  readonly featOf?: (art: Art) => string | undefined;
}

/** What puts an art aside for another, and what comes in its place. */
const GONE = '-out';
const COME = '-in';
/** What stands between an art and what it was taken for, as it is written. */
const FOR = '+';

/** What an art goes by among what an adventurer chose. */
export function idOfArt({ name, of }: Art): string {
  const own = name
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-');
  return of === undefined ? own : own + FOR + of;
}

/** The art something chosen is, out of the names of some, or nothing where it is none of them. */
export function artOf(id: string, names: readonly string[]): Art | undefined {
  const [own, of] = id.split(FOR);
  const name = names.find((one) => idOfArt({ name: one }) === own);
  return name === undefined ? undefined : { name, ...(of === undefined ? {} : { of }) };
}

/** What has to be known of one to have it taught its arts. */
export interface ArtsAsked extends Omit<ArtAsked, 'chosen' | 'known' | 'picks'> {
  /** The level it came to each cantrip and spell it has or had at, by the ids of them. */
  readonly since: ReadonlyMap<string, number>;
  /** All the spells of the edition. */
  readonly spells: readonly Spell[];
  /** What draws those nobody chose, by the names of them. */
  readonly rank: Ranking;
}

/**
 * The arts an adventurer has been taught by its level, chosen one at a time as it grew: at each level it first puts one
 * aside for another, where its book lets it and somebody said so, and then takes as many more as the level brings it.
 * None is had twice for the same thing; what nobody chose is drawn, of those it has none of yet while there are any.
 */
export function taughtArts(sheet: ArtsSheet, asked: ArtsAsked, made: ChoicesMade): ArtTaken[] {
  const { edition, level, since, spells, rank, feats } = asked;
  const { id: sort } = sheet;
  const how = sheet.trades?.[edition];
  const said = made.saidOfAny([sort, sort + COME]);
  let taken: ArtTaken[] = [];

  const openAt = (at: number, chosen: readonly Art[]): Art[] => {
    const known = spells.filter(({ id }) => (since.get(id) ?? Infinity) <= at);
    return [...sheet.open({ level: at, edition, chosen, known, feats, picks: made.picks })];
  };
  const drawnOf = (open: readonly Art[], chosen: readonly Art[]): string | undefined => {
    const spare = open.filter((art) => !said.has(idOfArt(art)));
    const fresh = spare.filter(({ name }) => !chosen.some((art) => art.name === name));
    const from = [fresh, spare, open].find((some) => some.length > 0) ?? [];
    const one = firstRanked(from, rank, ({ name }) => name);
    return one && idOfArt(one);
  };
  const take = (at: number, id: string, chosen: readonly Art[], more: { nth?: number; isTrade?: true }) => {
    const pool = openAt(at, chosen);
    const has = new Set(taken.map(idOfArt));
    const open = pool.filter((art) => !has.has(idOfArt(art)));
    const come = made.make({
      id,
      from: at,
      of: open.map(idOfArt),
      pool: pool.map(idOfArt),
      are: 'arts',
      among: sort,
      drawn: drawnOf(open, chosen),
      ...(how === 'better' && more.isTrade ? { lifts: true } : {}),
      ...more,
    });
    return open.find((art) => idOfArt(art) === come);
  };

  for (let at = 1; at <= level; at++) {
    const loose = taken.filter((art) => sheet.bears?.(art, taken, edition) !== true);
    if (how && loose.length > 0) {
      const put = made.make({
        id: idAtLevel(sort + GONE, at),
        from: at,
        of: [KEEP, ...loose.map(idOfArt)],
        are: 'arts',
        among: sort,
        isTrade: true,
        frees: true,
        ...(how === 'better' ? { lifts: true } : {}),
      });
      const gone = loose.find((art) => idOfArt(art) === put);
      const rest = taken.filter((art) => art !== gone);
      const come = gone && take(at, idAtLevel(sort + COME, at), rest, { isTrade: true });
      if (come) taken = taken.map((art) => (art === gone ? { ...come, at } : art));
    }
    const count = sheet.countAt(at, edition) - taken.length;
    for (let nth = 1; nth <= count; nth++) {
      const more = take(at, idOfNth(idAtLevel(sort, at), nth), taken, { nth });
      if (!more) break;
      taken = [...taken, { ...more, at }];
    }
  }
  return taken;
}
