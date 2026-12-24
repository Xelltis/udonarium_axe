import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import type { BattleGround } from '@axe/domain/rules5e/battle-ground';
import type { Use } from '@axe/domain/rules5e/blows';
import type { ConditionName, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

/** The faces a die of twenty comes up with, as `rolls` takes them: the best, the worst, and one that lands a blow. */
export const TWENTY = [20, 20] as const;
export const ONE = [1, 20] as const;
export const HIT = [15, 20] as const;

type Die = readonly [face: number, sides: number];

/** A monster of the books and the two it met: `a` stands beside it, and `friend`, of the side of `a`, beside both. */
export interface Met {
  battle: Battle;
  foe: Fighter;
  a: Fighter;
  friend: Fighter;
}

/**
 * A monster of the books beside two with a great many hit points, where `a` and `friend` are as given. Nobody takes it
 * for a thing of the place: all of them have stirred.
 */
export function met(
  edition: RulesEdition,
  monster: string,
  a: Partial<Creature> = {},
  { friend = {}, ground }: { friend?: Partial<Creature>; ground?: BattleGround } = {}
): Met {
  const battle = battleOf(
    [
      ['foe', rulesShelf(edition).monster(monster), 8, 5],
      ['a', dummy({ hp: 500, ...a }), 7, 5],
      ['friend', dummy({ hp: 500, ...friend }), 7, 6],
    ],
    { edition, ...(ground ? { ground } : {}) }
  );
  for (const one of battle.fighters) one.stirred = true;
  return { battle, foe: fighterIn(battle, 'foe'), a: fighterIn(battle, 'a'), friend: fighterIn(battle, 'friend') };
}

/** What the monster may do of a name right now: on its turn, or at the end of another's where it is legendary. */
export function useOf({ battle, foe }: Met, name: string, as: 'turn' | 'legendary' = 'turn'): Use | undefined {
  const ways = as === 'legendary' ? (['legendary'] as const) : (['action', 'bonus'] as const);
  return ways.flatMap((way) => usesOf(battle, foe, way)).find(({ action }) => action.name === name);
}

/** Has the monster do something of its own to one it met, its action and its bonus action its own again. */
export function doesTo(at: Met, target: Fighter, name: string, ...dice: Die[]): Beat[] {
  at.foe.spent = { ...at.foe.spent, action: false, bonus: false };
  const use = useOf(at, name);
  if (!use) throw new Error(`no ${name}`);
  return perform(at.battle, at.foe, use, { targets: [target.id], at: target.at }, rolls(...dice));
}

/** Has the monster do something of its own to `a` (see `doesTo`). */
export function does(at: Met, name: string, ...dice: Die[]): Beat[] {
  return doesTo(at, at.a, name, ...dice);
}

/** Has the one met be under a condition of the monster's bringing, as what it does to that one alone asks. */
export function brought(at: Met, condition: ConditionName): Met {
  at.a.effects.push({ name: 'x', from: 'foe', condition });
  return at;
}

/** The conditions a fighter is under, in the order of their names, each as often as something has it under it. */
export function under({ effects }: Fighter): string[] {
  return effects.flatMap(({ condition }) => (condition ? [condition] : [])).sort();
}
