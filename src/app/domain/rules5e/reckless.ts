import { type AskOption, decide, decides, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { foesOf, friendsOf, isUp } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { type BlowRange, chanceToHit, modeOfBlow } from '@axe/domain/rules5e/battle-rolls';
import { ridersOf, withRiders } from '@axe/domain/rules5e/blow-riders';
import { isMagical, strikesWith } from '@axe/domain/rules5e/blows';
import { armourOf, speedOf, strikeShiftOf, traitOf } from '@axe/domain/rules5e/conditions';
import { coverFrom } from '@axe/domain/rules5e/cover';
import { averageHarm, inflict } from '@axe/domain/rules5e/harm';
import { likelyTimes } from '@axe/domain/rules5e/many-blows';
import type { AttackAction, BrutalEffect, CreatureTrait, HitEffect } from '@axe/domain/rules5e/rules-data';
import { ABILITIES, abilityOfBlow } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/** What it goes by to put aside the advantage of a blow for more harm. */
const BRUTAL = 'brutal';

/** The step a barbarian may take after the one it knocked back. */
export const FORCEFUL_BLOW = 'Forceful Blow';

/** What each of the things a brutal strike may do besides is called, and what it lays on the one struck. */
const BRUTAL_EFFECTS: Readonly<Record<BrutalEffect, { name: string; lays: readonly HitEffect[] }>> = {
  forceful: { name: FORCEFUL_BLOW, lays: [{ push: 15 }] },
  hamstring: { name: 'Hamstring Blow', lays: [{ gives: { speed: -15, until: 'sourceStart' } }] },
  staggering: {
    name: 'Staggering Blow',
    lays: [
      { gives: { savesBadly: [...ABILITIES], once: true, until: 'longRest' } },
      { gives: { noOpportunity: true, until: 'sourceStart' } },
    ],
  },
  sundering: { name: 'Sundering Blow', lays: [{ gives: { struckBetter: 5, once: true, until: 'sourceStart' } }] },
};

/** How often on the average one struck at the easier is hit where it would not be. */
const HIT_MORE = 0.2;

/** How many hit points what a brutal strike does besides is worth to who strikes it. */
const WORTH_OF_BRUTAL = 4;

/**
 * What somebody settles on as it rolls the first attack of its turn: whether it goes at it recklessly, where it may.
 * Nothing after that first roll has it do so till its next turn.
 */
export function goRecklessly(
  battle: Battle,
  attacker: Fighter,
  action: AttackAction,
  range: BlowRange,
  target?: Fighter
): Beat[] {
  const { spent } = attacker;
  const isFirst = !spent.swung && battle.turn === attacker.id;
  spent.swung = true;
  const trait = traitOf(attacker, 'reckless');
  if (!trait || !isFirst) return [];
  const about = { is: 'swings', who: attacker.id, at: target?.id, name: action.name } as const;
  const option = { id: 'reckless', name: trait.name };
  if (!decides(battle, attacker, about, option, () => !target || paysOff(battle, attacker, action, range, target))) {
    return [];
  }
  spent.reckless = true;
  return [{ is: 'use', who: attacker.id, name: trait.name, as: 'trait', targets: [] }];
}

/** Whether going at it recklessly is to deal more on the average than what it lays its doer open to costs. */
function paysOff(battle: Battle, attacker: Fighter, action: AttackAction, range: BlowRange, target: Fighter): boolean {
  const { spent } = attacker;
  const plain = promiseOf(battle, attacker, action, range, target);
  spent.reckless = true;
  const dice = brutalOf(attacker)?.brutal?.dice;
  const better = promiseOf(battle, attacker, action, range, target);
  const more = Math.max(better, dice ? brutalPromise(battle, attacker, action, range, target, dice) : 0) - plain;
  spent.reckless = undefined;
  const blows = 1 + (spent.pending ?? []).reduce((sum, step) => sum + likelyTimes(step), 0);
  const cost = foesOf(battle, attacker).reduce((sum, foe) => sum + harmOfTurn(battle, foe, attacker), 0);
  return more * blows > cost * HIT_MORE;
}

/** What a blow is to deal somebody on the average, hit or miss, as things stand; with the dice of a brutal strike. */
function promiseOf(
  battle: Battle,
  attacker: Fighter,
  action: AttackAction,
  range: BlowRange,
  target: Fighter,
  brutal?: string
): number {
  const mode = modeOfBlow(battle, attacker, target, range, { action, forgoes: brutal !== undefined });
  const shift = strikeShiftOf(attacker, action, battle.edition);
  const ac = armourOf(target, attacker) + coverFrom(battle, attacker, target);
  const riders = ridersOf(battle, attacker, target, action, { far: range.far, spell: false, mode, brutal });
  const when = {
    advantage: mode === 'advantage',
    far: range.far,
    magical: isMagical(attacker, action),
    struck: strikesWith(battle, action),
    plus: shift.harm,
  };
  const harm = averageHarm(battle, withRiders(action.hit ?? {}, riders), attacker, target, when);
  return chanceToHit(battle, attacker, action.bonus + shift.hit, ac, mode) * harm;
}

/** What a blow is to come to as a brutal strike, what that does besides counted in. */
function brutalPromise(
  battle: Battle,
  attacker: Fighter,
  action: AttackAction,
  range: BlowRange,
  target: Fighter,
  dice: string
): number {
  const mode = modeOfBlow(battle, attacker, target, range, { action, forgoes: true });
  const ac = armourOf(target, attacker) + coverFrom(battle, attacker, target);
  const chance = chanceToHit(battle, attacker, action.bonus, ac, mode);
  return promiseOf(battle, attacker, action, range, target, dice) + WORTH_OF_BRUTAL * chance;
}

/**
 * What somebody's blows are to deal another in one of its turns if they all hit, where it comes near enough for any.
 */
function harmOfTurn(battle: Battle, foe: Fighter, target: Fighter): number {
  if (!isUp(foe)) return 0;
  const feet = feetBetween(battle.ground.grid, foe, target);
  const near = speedOf(battle, foe);
  const actions = foe.creature.actions ?? [];
  const dealtBy = (name: string): number =>
    Math.max(
      0,
      ...actions.map((one) => {
        if (one.kind !== 'attack' || one.name !== name) return 0;
        const reach = Math.max(one.reach ?? 5, ...(one.range ?? []));
        return feet <= near + reach ? averageHarm(battle, one.hit ?? {}, foe, target, {}) : 0;
      })
    );
  return Math.max(
    0,
    ...actions.map((one) => {
      if (one.kind === 'attack') return dealtBy(one.name);
      if (one.kind !== 'multi') return 0;
      return one.steps.reduce((sum, step) => sum + likelyTimes(step) * Math.max(0, ...step.of.map(dealtBy)), 0);
    })
  );
}

/**
 * The dice somebody adds to a blow of its own turn by giving up the advantage on it that going at it recklessly gives,
 * once a turn and on a blow of strength nothing makes the worse; nothing where it does not.
 */
export function strikesBrutally(
  battle: Battle,
  attacker: Fighter,
  action: AttackAction,
  range: BlowRange,
  target: Fighter,
  worse: number
): string | undefined {
  const { spent } = attacker;
  const trait = brutalOf(attacker);
  if (!trait?.brutal || !spent.reckless || spent.brutal || battle.turn !== attacker.id) return undefined;
  if (abilityOfBlow(attacker.creature, action, battle.edition) !== 'str') return undefined;
  if (modeOfBlow(battle, attacker, target, range, { action, worse, forgoes: true }) !== 'plain') return undefined;
  const { dice } = trait.brutal;
  const about = { is: 'swings', who: attacker.id, at: target.id, name: action.name } as const;
  const isWorth = (): boolean =>
    brutalPromise(battle, attacker, action, range, target, dice) > promiseOf(battle, attacker, action, range, target);
  if (!decides(battle, attacker, about, { id: BRUTAL, name: trait.name, dice: `+${dice}` }, isWorth)) return undefined;
  spent.brutal = true;
  return dice;
}

function brutalOf({ creature: { traits = [] } }: Fighter): CreatureTrait | undefined {
  return traits.find(({ brutal }) => brutal !== undefined);
}

/**
 * What a brutal strike that hit does besides: one of the things its striker has learnt, or as many different ones as it
 * may, each of its picking, once what the blow dealt is dealt. One it knocked back it may go after at once.
 */
export function strikeHome(
  battle: Battle,
  attacker: Fighter,
  target: Fighter,
  action: AttackAction,
  draw: Draw
): Beat[] {
  const brutal = brutalOf(attacker)?.brutal;
  if (!brutal) return [];
  const beats: Beat[] = [];
  const left = [...brutal.effects];
  for (let nth = 0; nth < brutal.most && isUp(target); nth++) {
    const options = left.map((id): AskOption => ({ id, name: BRUTAL_EFFECTS[id].name }));
    const about = { is: 'struck', who: attacker.id, at: target.id, name: action.name } as const;
    const pick = decide(battle, attacker, about, options, () => likeliestOf(battle, attacker, target, left));
    const picked = left.find((id) => id === pick);
    if (pick === PASS || !picked) break;
    left.splice(left.indexOf(picked), 1);
    const { name, lays } = BRUTAL_EFFECTS[picked];
    beats.push({ is: 'use', who: attacker.id, name, as: 'trait', targets: [target.id] });
    for (const effect of lays) {
      beats.push(...inflict(battle, attacker, target, effect, { name, by: attacker.id }, { asked: true }, draw));
    }
    if (picked === 'forceful') attacker.spent.opened = [{ name: FORCEFUL_BLOW, toward: target.id }];
  }
  return beats;
}

/**
 * What a brutal strike does best besides: opens up one a friend is beside, knocks it back where several foes press on
 * whoever strikes, and otherwise shakes it, or keeps it from getting far.
 */
function likeliestOf(
  battle: Battle,
  attacker: Fighter,
  target: Fighter,
  left: readonly BrutalEffect[]
): BrutalEffect | typeof PASS {
  const { grid } = battle.ground;
  const isBeside = (one: Fighter, other: Fighter): boolean => isUp(one) && feetBetween(grid, one, other) <= 5;
  const isAided = friendsOf(battle, attacker).some((one) => one !== attacker && isBeside(one, target));
  const isPressed = foesOf(battle, attacker).filter((foe) => isBeside(foe, attacker)).length > 1;
  const wanted: BrutalEffect[] = [
    ...(isAided ? (['sundering'] as const) : []),
    ...(isPressed ? (['forceful'] as const) : []),
    'staggering',
    'hamstring',
    'forceful',
    'sundering',
  ];
  return wanted.find((one) => left.includes(one)) ?? PASS;
}
