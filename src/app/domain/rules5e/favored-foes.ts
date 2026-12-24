import { decides } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { isUp } from '@axe/domain/rules5e/battle';
import { isOfKind } from '@axe/domain/rules5e/blows';
import { CREATURE_TYPES } from '@axe/domain/rules5e/creature-types';
import type { OnRolls } from '@axe/domain/rules5e/harm';
import { type AttackAction, type CreatureTrait } from '@axe/domain/rules5e/rules-data';
import { diceOf } from '@axe/domain/rules5e/rules-dice';

/** The peoples a ranger may have two of as its foes in place of a kind of creature, as the books tag them. */
const PEOPLES = [
  'human',
  'elf',
  'dwarf',
  'gnome',
  'orc',
  'goblinoid',
  'gnoll',
  'kobold',
  'lizardfolk',
  'grimlock',
  'merfolk',
  'sahuagin',
] as const;
/** What the books tag those of a people of anybody's choosing, who are taken for humans here. */
const ANY_PEOPLE = 'any race';
/** What stands between the two peoples of a choice. */
const AND = '+';

/** Everything a ranger may have as its foes: a kind of creature, or two peoples. */
export const FAVORED_FOES: readonly string[] = [
  ...CREATURE_TYPES.filter((kind) => kind !== 'humanoid'),
  ...PEOPLES.flatMap((one, at) => PEOPLES.slice(at + 1).map((other) => `${one}${AND}${other}`)),
];

/** All of them with one put first, which one who has said nothing has. */
export function favoredFrom(first: string): readonly string[] {
  return [first, ...FAVORED_FOES.filter((one) => one !== first)];
}

/** The kinds and the peoples a choice of foes stands for. */
export function foesOfChoice(choice: string): readonly string[] {
  return choice.split(AND);
}

/** Whether somebody is one of those another has learnt to hunt before all others (see `CreatureTrait.favors`). */
export function isFavoredFoe({ creature: { traits = [] } }: Fighter, target: Fighter): boolean {
  return traits.some(({ favors }) =>
    favors?.some((kind) => isOfKind(target, kind) || (kind === 'human' && isOfKind(target, ANY_PEOPLE)))
  );
}

/** What lets somebody add to what it does to those, and what of it is about them. */
function slaysBy({ creature: { traits = [] } }: Fighter): { trait: CreatureTrait; dice: string } | undefined {
  for (const trait of traits) {
    const dice = trait.mends?.find(({ favored }) => favored)?.dice;
    if (dice) return { trait, dice };
  }
  return undefined;
}

/**
 * Has a ranger add to the damage of a blow at one of those it hunts before all others, as the dice of it have come up
 * and before anything comes of them, once on each of its turns and not in one it added to an attack roll in. One left
 * to itself keeps that for a blow that misses as long as it has any left to strike in the turn, but where it is enough
 * to bring down whom it hit.
 */
export function slaying(
  battle: Battle,
  attacker: Fighter,
  target: Fighter,
  { name }: AttackAction,
  tell: (beat: Beat) => void
): OnRolls | undefined {
  const by = slaysBy(attacker);
  if (!by || battle.turn !== attacker.id || !isFavoredFoe(attacker, target)) return undefined;
  const { trait, dice } = by;
  return (throws) => {
    const [first, ...rest] = throws;
    if (!first || (attacker.used[trait.name] ?? 0) > 0 || !isUp(target)) return throws;
    const more = diceOf(dice)?.plus ?? 0;
    const total = throws.reduce((sum, one) => sum + one.total, 0);
    const left = target.hp + target.tempHp;
    const about = { is: 'damage', who: attacker.id, at: target.id, name, total } as const;
    const isLast = (attacker.spent.pending?.length ?? 0) < 1;
    const itself = (): boolean => total < left && (isLast || total + more >= left);
    if (!decides(battle, attacker, about, { id: trait.name, name: trait.name, dice: `+${more}` }, itself))
      return throws;
    attacker.used[trait.name] = 1;
    tell({ is: 'use', who: attacker.id, name: trait.name, as: 'trait', targets: [target.id] });
    return [{ ...first, plus: first.plus + more, total: first.total + more }, ...rest];
  };
}

/** Several things done about the dice of the same roll, one after another. */
export function oneAfterAnother(...each: readonly (OnRolls | undefined)[]): OnRolls | undefined {
  const all = each.filter((one) => one !== undefined);
  if (all.length < 1) return undefined;
  return (throws, at) => all.reduce((done, one) => one(done, at), throws);
}
