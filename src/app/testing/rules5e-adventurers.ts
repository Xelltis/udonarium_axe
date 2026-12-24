import { adventurerOf, type AdventurerRole, choicesMadeBy } from '@axe/domain/rules5e/adventurers';
import { type Asked, AskedNow, askingWith } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import type { ChoiceMade, ClassPicks } from '@axe/domain/rules5e/class-choices';
import { doByHand, type HandOrder, type HandUse, handUsesOf } from '@axe/domain/rules5e/hand';
import type { Creature, RulesEdition, SpellKnown } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

/**
 * An adventurer of a calling, with the books of its edition to choose its spells out of, and with what it has chosen;
 * and with what a seed draws for it, where one is given.
 */
export function heroOf(
  role: AdventurerRole,
  level: number,
  edition: RulesEdition = '5.2.1',
  picks: ClassPicks = {},
  seed?: string
): Creature {
  return adventurerOf(role, level, edition, {
    spells: rulesShelf(edition).spells,
    ...(seed === undefined ? {} : { seed }),
    picks,
  });
}

/** What draws what nobody chose for an adventurer of several callings. */
export const FOLLOWERS_SEED = 'k2x9';

/** Scores of thirteen at least in all but one ability, for one who is to follow whatever calling a test has it follow. */
const GIFTED: ClassPicks = {
  'scores-by': 'points',
  'point.1': '13',
  'point.2': '13',
  'point.3': '10',
  'point.4': '13',
  'point.5': '13',
  'point.6': '13',
  people: 'human',
};

/** What one so gifted chose that goes on in some callings from the levels told on. */
export function followersPicks(others: Readonly<Record<number, AdventurerRole>>, more: ClassPicks = {}): ClassPicks {
  const callings = Object.entries(others).map(([at, role]) => [`calling@${at}`, role]);
  return { ...GIFTED, ...Object.fromEntries(callings), ...more };
}

/** One who sets out in a calling and goes on in others from the levels told on, having the scores for all of them. */
export function followerOf(
  edition: RulesEdition,
  first: AdventurerRole,
  level: number,
  others: Readonly<Record<number, AdventurerRole>>,
  more: ClassPicks = {}
): Creature {
  return heroOf(first, level, edition, followersPicks(others, more), FOLLOWERS_SEED);
}

/** All that adventurer was asked to choose, by the names of the choices. */
export function choicesFor(
  role: AdventurerRole,
  level: number,
  edition: RulesEdition = '5.2.1',
  picks: ClassPicks = {},
  seed?: string
): readonly ChoiceMade[] {
  const { spells } = rulesShelf(edition);
  return choicesMadeBy(role, level, edition, { spells, ...(seed === undefined ? {} : { seed }), picks });
}

/** A warlock of a level that has learnt an invocation, by the first seed that draws it that. */
export function warlockWith(invocation: string, level: number, edition: RulesEdition = '5.2.1'): Creature {
  for (let seed = 0; seed < 200; seed++) {
    const one = heroOf('warlock', level, edition, {}, `${seed}`);
    if (one.traits?.some(({ name }) => name === invocation)) return one;
  }
  throw new Error(`no warlock learns ${invocation}`);
}

/** A fight of `me`, whose turn it is, with a `foe` hard to bring down on one side of it and a `friend` on the other. */
export interface Faced {
  battle: Battle;
  me: Fighter;
  foe: Fighter;
  friend: Fighter;
}

/** An adventurer between a foe and a friend, the numbers of either as given. */
export function facing(
  me: Creature,
  edition: RulesEdition = '5.2.1',
  foe: Partial<Creature> = {},
  friend: Partial<Creature> = {}
): Faced {
  const battle = battleOf(
    [
      ['me', me, 5, 5],
      ['foe', dummy({ hp: 200, ...foe }), 6, 5],
      ['friend', dummy(friend), 4, 5],
    ],
    { edition }
  );
  return { battle, me: fighterIn(battle, 'me'), foe: fighterIn(battle, 'foe'), friend: fighterIn(battle, 'friend') };
}

/** What a hand is offered by a name, ready or not. */
export function offered(battle: Battle, who: Fighter, name: string): HandUse[] {
  return handUsesOf(battle, who).filter((use) => use.name === name);
}

/** Has a hand do the first thing of a name that is ready, or that a test picks out. */
export function handDoes(
  battle: Battle,
  who: Fighter,
  name: string,
  order: Omit<HandOrder, 'key'> = {},
  draw: Draw = rolls(),
  isOne: (use: HandUse) => boolean = () => true
): Beat[] {
  const use = offered(battle, who, name).find((one) => one.isReady && isOne(one));
  if (!use) throw new Error(`no ${name} to do`);
  const beats = doByHand(battle, who, { key: use.key, ...order }, draw);
  if (!beats) throw new Error(`${name} cannot be done so`);
  return beats;
}

/**
 * What somebody is asked in the middle of a fight that is done with a hand, the party being asked for all it settles.
 */
export function askedBy(battle: Battle, run: () => unknown): Asked {
  battle.asking = askingWith(({ side }) => side !== 'party', []);
  try {
    run();
  } catch (thrown) {
    if (thrown instanceof AskedNow) return thrown.asked;
    throw thrown;
  } finally {
    battle.asking = undefined;
  }
  throw new Error('nobody was asked');
}

/** The same caster with some spells and slots to cast, and no others. */
export function knowing(
  me: Creature,
  spells: readonly SpellKnown[],
  slots: Readonly<Record<string, number>> = {}
): Creature {
  return {
    ...me,
    actions: me.actions?.map((one) =>
      one.kind === 'spells' && one.name === 'Spellcasting' ? { ...one, spells: [...spells], slots: { ...slots } } : one
    ),
  };
}
