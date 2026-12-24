import { type AskAbout, type AskOption, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, DieRolledAgain, Fighter, RollAid } from '@axe/domain/rules5e/battle';
import { canReact, takeReaction } from '@axe/domain/rules5e/battle';
import { isAtHand } from '@axe/domain/rules5e/grips';
import type { DamageThrown, OnRolls } from '@axe/domain/rules5e/harm';
import { INSPIRATION, isInspired, spendInspiration } from '@axe/domain/rules5e/inspiration';
import { chargedFor } from '@axe/domain/rules5e/item-charges';
import type { ConditionName, CreatureTrait } from '@axe/domain/rules5e/rules-data';
import { type Draw, rollDice, rollDie, type RollMode } from '@axe/domain/rules5e/rules-dice';
import { decideTillNever } from '@axe/domain/rules5e/standing-answers';

/**
 * What some dice somebody throws are for: the damage it deals, or anything else, by its English name; and whether it is
 * better off the lower they come up.
 */
export type DiceFor = Pick<AskAbout, 'name' | 'at'> & { readonly is: 'damage' | 'dice'; readonly low?: boolean };

/**
 * Some dice as they stand once whoever threw them has rolled one of them again, right as they have come up, where it has
 * the inspiration of the newer rules to spend on that and would: any die that could come up better, one for all those
 * of a kind that show the same. One left to itself keeps it for a roll that fails.
 */
export function rolledInspired(
  battle: Battle,
  roller: Fighter,
  throws: readonly DamageThrown[],
  { is, name, at, low = false }: DiceFor,
  draw: Draw
): { throws: readonly DamageThrown[]; again?: DieRolledAgain } {
  if (battle.edition !== '5.2.1' || !isInspired(battle, roller)) return { throws };
  const by = INSPIRATION[battle.edition];
  const dice = throws.flatMap(({ faces, sides }, roll) => faces.map((face, nth) => ({ roll, nth, face, sides })));
  const idOf = ({ sides, face }: (typeof dice)[number]): string => `d${sides}/${face}`;
  const short = ({ sides, face }: (typeof dice)[number]): number => (low ? face - 1 : sides - face);
  const open = [...new Map(dice.filter((one) => short(one) > 0).map((one) => [idOf(one), one])).values()];
  if (open.length < 1) return { throws };
  open.sort((one, other) => short(other) - short(one));
  const about = {
    is,
    who: roller.id,
    ...(name === undefined ? {} : { name }),
    ...(at === undefined ? {} : { at }),
    faces: dice.map(({ face }) => face),
    total: throws.reduce((sum, { total }) => sum + total, 0),
  };
  const options = open.map((one): AskOption => ({ id: idOf(one), name: by, dice: `d${one.sides}`, face: one.face }));
  const pick = decideTillNever(battle, roller, by, about, options, () => PASS);
  const picked = open.find((one) => idOf(one) === pick);
  if (!picked) return { throws };
  spendInspiration(battle, roller);
  const { roll, nth, face, sides } = picked;
  const to = rollDie(sides, draw);
  const anew = throws.map((one, index) =>
    index === roll
      ? { ...one, faces: one.faces.map((was, each) => (each === nth ? to : was)), total: one.total + to - face }
      : one
  );
  return { throws: anew, again: { by, sides, from: face, to } };
}

/** What whoever throws the dice of some damage does about them by its inspiration (see {@link rolledInspired}). */
export function inspiring(
  battle: Battle,
  roller: Fighter,
  about: Omit<DiceFor, 'is'>,
  draw: Draw,
  tell: (beat: Beat) => void
): OnRolls {
  return (throws) => {
    const { throws: stands, again } = rolledInspired(battle, roller, throws, { is: 'damage', ...about }, draw);
    if (again) tell({ is: 'rerolls', who: roller.id, ...again });
    return stands;
  };
}

/**
 * Dice somebody throws for anything but damage, as they stand once it has done about them what it would, where it is
 * better off the higher they come up, or the `low`er.
 */
export function throwFor(
  battle: Battle,
  roller: Fighter,
  dice: string,
  name: string,
  draw: Draw,
  tell: (beat: Beat) => void,
  low = false
): DamageThrown {
  const { throws, again } = rolledInspired(battle, roller, [rollDice(dice, draw)], { is: 'dice', name, low }, draw);
  if (again) tell({ is: 'rerolls', who: roller.id, ...again });
  return throws[0];
}

/** What a d20 test about to be rolled is, for what somebody may do to roll it with advantage. */
export interface AheadOfRoll {
  /** Whether failing it is bad enough for one left to itself to spend its inspiration on it. */
  readonly grave?: boolean;
  /** The conditions failing it brings, for a save. */
  readonly brings?: readonly ConditionName[];
  /** Whether it is a check to escape a grapple. */
  readonly grappled?: boolean;
}

/** The first thing somebody has that lets it roll a test with advantage for what it costs (see `CreatureTrait.eases`). */
function easingOf(fighter: Fighter, { brings = [], grappled }: AheadOfRoll): CreatureTrait | undefined {
  return fighter.creature.traits?.find((trait) => {
    const { eases, perDay = 0, name, pool = name, cost = 1 } = trait;
    if (!eases || !isAtHand(fighter, trait) || perDay - (fighter.used[pool] ?? 0) < cost) return false;
    const isForSave = eases.saves?.some((one) => brings.includes(one)) === true && canReact(fighter);
    return isForSave || (grappled === true && eases.grapples === true);
  });
}

/**
 * How somebody rolls a d20 test, asked right before the roll whether it spends something for advantage on that, where
 * one reason more to be the better makes any difference to it: a charge of something it holds, or the inspiration of
 * the older rules; and what is told of it with the roll. One left to itself spends the charge every time, and its
 * inspiration on a save that is grave.
 */
export function easedForRoll(
  battle: Battle,
  fighter: Fighter,
  about: AskAbout,
  modeWith: (more: 0 | 1) => RollMode,
  draw: Draw,
  test: AheadOfRoll = {}
): { mode: RollMode; aids?: readonly RollAid[] } {
  const mode = modeWith(0);
  const isOfOld = battle.edition === '5.1' && isInspired(battle, fighter);
  const easing = easingOf(fighter, test);
  if (!easing && !isOfOld) return { mode };
  const eased = modeWith(1);
  if (eased === mode) return { mode };
  if (easing) {
    const { name, pool = name, cost = 1, perDay = 0 } = easing;
    const isSave = (test.brings?.length ?? 0) > 0;
    const left = perDay - (fighter.used[pool] ?? 0);
    const option = { id: name, name, eases: true, left, ...(isSave ? { reaction: true } : {}) } as const;
    if (decideTillNever(battle, fighter, name, about, [option], () => name) === name) {
      if (isSave) takeReaction(fighter);
      return { mode: eased, aids: [{ by: name, eased: true, ...chargedFor(battle, fighter, pool, cost, draw) }] };
    }
  }
  if (!isOfOld) return { mode };
  const by = INSPIRATION[battle.edition];
  const option = { id: by, name: by, eases: true } as const;
  const pick = decideTillNever(battle, fighter, by, about, [option], () => (test.grave ? by : PASS));
  if (pick !== by) return { mode };
  spendInspiration(battle, fighter);
  return { mode: eased, aids: [{ by, eased: true }] };
}
