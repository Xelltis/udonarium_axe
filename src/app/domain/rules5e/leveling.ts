import { ADVENTURER_ROLES, type AdventurerRole } from '@axe/domain/rules5e/adventurer-features';
import type { RoleSheet } from '@axe/domain/rules5e/adventurer-kit';
import {
  type ChoicesMade,
  GROWS,
  idAtLevel,
  idOfNth,
  LAST_LEVEL,
  MOST_BEYOND,
} from '@axe/domain/rules5e/class-choices';
import type { InitiateAsked } from '@axe/domain/rules5e/initiates';
import { CALLING, callingsOpen } from '@axe/domain/rules5e/multiclass';
import type { FeatOfBirth } from '@axe/domain/rules5e/origins/origin-kit';
import type { Practice } from '@axe/domain/rules5e/proficiencies';
import { type Feat, FEATS, type FollowedSoFar } from '@axe/domain/rules5e/roles/feats';
import { ABILITIES, type RulesEdition } from '@axe/domain/rules5e/rules-data';

/** What an adventurer takes in place of a feat, by the id a feat would have: to raise its abilities. */
export const SCORES = 'scores';
/** Which ability it raises by that. */
export const RAISES = 'raises';
/**
 * How it comes by the hit points of the levels it gains: the number the books fix, or a roll of its hit die. It is
 * settled for all of them at first, and for each as it comes to it.
 */
export const HIT_POINTS = 'hp';
export const FIXED = 'fixed';
export const ROLLED = 'rolled';
/** How many feats an adventurer has besides for what it lived through at the highest level (see `BEYOND_XP`). */
export const FEATS_BEYOND = 'feats-beyond';

/** The levels at which an adventurer may raise its abilities or take a feat, beyond those of its calling. */
const GROWTH_LEVELS: readonly number[] = [4, 8, 12, 16, 19];
/** The level the boons of the newer book are open from. */
const EPIC_LEVEL = 19;

/** The highest an ability may be raised to, and to which by a boon of the nineteenth level. */
const MOST_SCORE = 20;
const MOST_EPIC_SCORE = 30;

/** What an adventurer has grown to. */
export interface Grown {
  /** Its scores at each level, from the first. */
  readonly scoresAt: readonly (readonly number[])[];
  /** The feats it took, by their ids, in the order it did. */
  readonly feats: readonly string[];
  /** Which ability each feat raised, by the id of the feat. */
  readonly raised: ReadonlyMap<string, number>;
  /** Those that let it learn some spells out of the list of a calling: the levels, and what its birth settles of them. */
  readonly initiated: readonly Pick<InitiateAsked, 'from' | 'list' | 'tag'>[];
  /** What it rolled for the hit points of the levels it did, by the level. */
  readonly rolled: ReadonlyMap<number, number>;
  /**
   * The level at which it was said to go on in a calling that is not open to it there, where it was: nothing it came to
   * from there on is right then (see `built`).
   */
  readonly refused?: number;
}

/** One of the callings an adventurer follows, as it grows in it. */
export interface CallingGrown {
  readonly role: AdventurerRole;
  readonly sheet: RoleSheet;
  /** Whether it is the one it set out in. */
  readonly isFirst: boolean;
  /** What has it choose what the calling brings. */
  readonly made: ChoicesMade;
}

/** One level of an adventurer: the calling it went on in, and the level it came to in that. */
export interface LevelGained {
  readonly calling: CallingGrown;
  readonly level: number;
}

/** What an adventurer grows by. */
export interface GrowthAsked {
  /** The levels it gained, one after another from the first. */
  readonly levels: readonly LevelGained[];
  readonly edition: RulesEdition;
  /** The scores it sets out with, and the feats it has by its birth. */
  readonly scores: readonly number[];
  readonly feats: readonly FeatOfBirth[];
  /** What draws what it takes where nobody chose, asked once at each level that lets it take anything. */
  readonly draw: () => number;
  /** What its hit die of a level comes up as, where it is rolled. */
  readonly faceOf: (level: number) => number;
  /** Whether nothing of it is left to chance: it raises what its birth has it raise, and takes no feat. */
  readonly isUndrawn: boolean;
}

/** How many feats an adventurer of the highest level has for what it lived through at it, where that was written. */
function beyondOf(made: ChoicesMade, edition: RulesEdition, level: number): number {
  if (level < LAST_LEVEL || edition === '5.1') return 0;
  const of = Array.from({ length: MOST_BEYOND + 1 }, (_, count) => String(count));
  return Number(made.make({ id: FEATS_BEYOND, from: LAST_LEVEL, of, isKept: true }));
}

/**
 * Has an adventurer grow level by level as far as it has come, choosing at each what the books have it choose: what it
 * is proficient in, a feat or some abilities to raise, and how it comes by its hit points.
 *
 * Nobody having chosen, it draws between raising its abilities and the feats it may take. Raising them, it adds a point
 * at a time to the first of its main abilities that is odd, or else to the first, short of the highest. At the
 * nineteenth level of the newer edition it draws one of the boons, which raise one ability past that. At the twentieth
 * its calling may raise some more; and past that come the feats its room hands out besides.
 *
 * At each level past the first it goes on in one of the callings it follows, or takes up another, and has what the level
 * it comes to in that alone brings (see `callingsOpen`).
 */
export function grow(
  { levels, edition, scores: first, feats: born, draw, faceOf, isUndrawn }: GrowthAsked,
  made: ChoicesMade,
  practice: Practice
): Grown {
  const level = levels.length;
  const callings = [...new Set(levels.map(({ calling }) => calling))];
  const { grows = [] } = callings[0].sheet.born[edition];
  const scores = [...first];
  const feats = born.map(({ id }) => id);
  const raised = new Map<string, number>();
  const rolled = new Map<number, number>();
  const initiated: Pick<InitiateAsked, 'from' | 'list' | 'tag'>[] = [];
  const scoresAt: number[][] = [];
  const names = new Set(callings.flatMap(({ sheet }) => sheet.features[edition].map(({ trait }) => trait.name)));
  const orderOf = ({ main }: RoleSheet): number[] => [
    ...main,
    ...scores.map((_, at) => at).filter((at) => !main.includes(at)),
  ];

  const raise = (at: number, nth: number, among: readonly number[], most: number, birthright?: number): number => {
    const open = orderOf(reached(at).calling.sheet).filter((one) => among.includes(one) && scores[one] < most);
    const drawn = birthright ?? open.find((one) => scores[one] % 2 === 1) ?? open[0];
    const chosen = made.make({
      id: idOfNth(idAtLevel(RAISES, at), nth),
      from: at,
      nth,
      of: ABILITIES.filter((_, one) => open.includes(one)),
      are: 'abilities',
      ...(drawn === undefined ? {} : { drawn: ABILITIES[drawn] }),
    });
    const which = ABILITIES.findIndex((one) => one === chosen);
    if (which >= 0) scores[which]++;
    return which;
  };

  const reached = (at: number): LevelGained => levels[Math.min(at, level) - 1];
  const followedAt = (at: number): FollowedSoFar[] =>
    callings.flatMap((calling) => {
      const count = levels.slice(0, at).filter((one) => one.calling === calling).length;
      return count > 0 ? [{ role: calling.role, level: count, picks: calling.made.picks }] : [];
    });
  const castsAt = (at: number): boolean =>
    levels.slice(0, at).some(({ calling }) => calling.sheet.casting !== undefined);
  const mayTake = (feat: Feat, at: number): boolean =>
    (feat.repeats || (!feats.includes(feat.id) && !names.has(feat.trait.name))) &&
    (feat.kind !== 'epic' || at >= EPIC_LEVEL) &&
    (feat.may?.(scores, castsAt(at), followedAt(at)) ?? true);

  const takeSomething = (at: number): void => {
    const chance = isUndrawn ? 0 : draw();
    const open = FEATS[edition].filter((feat) => mayTake(feat, at));
    const isEpic = edition === '5.2.1' && at <= level && reached(at).level === EPIC_LEVEL;
    const byChance = open.filter(({ kind }) => (isEpic ? kind === 'epic' : kind === 'general')).map(({ id }) => id);
    const pool = isEpic ? byChance : [SCORES, ...byChance];
    const taken = made.make({
      id: idAtLevel(GROWS, at),
      from: at,
      of: [SCORES, ...open.map(({ id }) => id)],
      are: 'feats',
      drawn: pool[Math.floor(chance * pool.length)],
    });
    const feat = open.find(({ id }) => id === taken);
    if (!feat) {
      const all = scores.map((_, one) => one);
      const gifts = isUndrawn ? grows.flatMap((more, one) => Array.from({ length: more }, () => one)) : [];
      raise(at, 1, all, MOST_SCORE, gifts[0]);
      raise(at, 2, all, MOST_SCORE, gifts[1]);
      return;
    }
    feats.push(feat.id);
    if (feat.raises)
      raised.set(feat.id, raise(at, 1, feat.raises, feat.kind === 'epic' ? MOST_EPIC_SCORE : MOST_SCORE));
    gives(feat, { from: at });
  };

  const gives = ({ id, learns, initiates }: Feat, by: Pick<InitiateAsked, 'from' | 'list' | 'tag'>): void => {
    if (learns) practice.learn({ ...learns, id: idAtLevel(id, by.from) + (by.tag ?? ''), from: by.from });
    if (initiates) initiated.push(by);
  };

  const usual = made.make({ id: HIT_POINTS, from: 1, of: [FIXED, ROLLED] });
  let refused: number | undefined;
  for (let at = 1; at <= level; at++) {
    const { calling, level: of } = reached(at);
    const { role, sheet, made: own } = calling;
    if (at > 1) {
      const followed = levels.slice(0, at - 1).map((one) => one.calling.role);
      const goesOnIn = made.make({
        id: idAtLevel(CALLING, at),
        from: at,
        of: callingsOpen(ADVENTURER_ROLES, followed, scores),
        are: 'callings',
      });
      if (goesOnIn !== role) {
        refused = at;
        break;
      }
      const how = made.make({
        id: idAtLevel(HIT_POINTS, at),
        from: at,
        of: [FIXED, ROLLED],
        drawn: usual,
        settled: [ROLLED],
      });
      if (how === ROLLED) rolled.set(at, faceOf(at));
      sheet.trades?.(own, edition, of);
    }
    if (GROWTH_LEVELS.includes(of) || sheet.moreGrowth?.includes(of)) takeSomething(at);
    practice.reach(of, calling);
    if (at === 1)
      for (const { id, ...by } of born)
        for (const feat of FEATS[edition].filter((one) => one.id === id)) gives(feat, { from: at, ...by });
    const champion = of === LAST_LEVEL ? sheet.champion?.[edition] : undefined;
    if (champion) {
      champion.scores.forEach(
        (more, one) => (scores[one] = Math.max(scores[one], Math.min(champion.most, scores[one] + more)))
      );
    }
    scoresAt.push([...scores]);
  }
  if (refused !== undefined) return { scoresAt, feats, raised, initiated, rolled, refused };
  for (let more = 1; more <= beyondOf(made, edition, level); more++) takeSomething(LAST_LEVEL + more);
  scoresAt[scoresAt.length - 1] = [...scores];
  return { scoresAt, feats, raised, initiated, rolled };
}

/**
 * The hit points of an adventurer by the hit die of each of its levels: all of its first, and for each level after that
 * the number its book fixes or what it rolled, with its modifier for constitution, no roll coming to less than one with
 * that.
 */
export function hitPointsOf(dice: readonly number[], con: number, rolled: ReadonlyMap<number, number>): number {
  let hp = dice[0] + con;
  for (let at = 2; at <= dice.length; at++) {
    const face = rolled.get(at);
    const die = dice[at - 1];
    hp += face === undefined ? die / 2 + 1 + con : Math.max(1, face + con);
  }
  return hp;
}
