import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { canAct, hasBoon, isUp } from '@axe/domain/rules5e/battle';
import type { Use } from '@axe/domain/rules5e/blows';
import { stopActing } from '@axe/domain/rules5e/conditions';
import type { HouseName } from '@axe/domain/rules5e/house-names';
import type { PlainAction, RulesEdition } from '@axe/domain/rules5e/rules-data';

/** What lies on whoever is worn out by having been hastened (see `BoonGiven.leaves`). */
export const LETHARGY: HouseName = 'lethargy';

/**
 * What of the actions anybody may take one hastened may take as its additional action: to run, to slip away, to hide,
 * or to use something, which by the newer rules a lock picked or a trap seen to with tools is as well.
 */
const HURRIED: Readonly<Record<RulesEdition, readonly PlainAction[]>> = {
  '5.1': ['dash', 'slip', 'hide', 'rope'],
  '5.2.1': ['dash', 'slip', 'hide', 'rope', 'disarm', 'unlock'],
};

/** Whether a fighter still has the action more that being hastened gives it on each of its turns. */
export function isHastened(fighter: Fighter): boolean {
  return hasBoon(fighter, 'extraAttack') && !fighter.spent.hasted;
}

/** Whether a fighter takes one of the actions anybody may as its additional action, its own left to it. */
export function isHurriedTo({ edition }: Pick<Battle, 'edition'>, fighter: Fighter, what: PlainAction): boolean {
  return isHastened(fighter) && HURRIED[edition].includes(what);
}

/**
 * Whether something is what the additional action of one hastened goes to: a single attack, by the older rules one with
 * a weapon alone, by the newer an unarmed strike of any kind too; or using something it has, as putting a light to a
 * keg is.
 */
export function isHurriedUse({ edition }: Pick<Battle, 'edition'>, { as, action, cast, pending }: Use): boolean {
  if (as !== 'action' || cast || pending) return false;
  if (action.gear !== undefined || action.kind === 'gear') return true;
  if (action.kind === 'save') return action.keg !== undefined || (action.anybodys === true && edition !== '5.1');
  if (action.kind !== 'attack' || action.offHand || action.stepOnly) return false;
  return edition !== '5.1' || !action.spell;
}

/**
 * Whether what a fighter does goes to its additional action: anything that does, but for the attacks it begins with its
 * own, that other being the one it can do more with.
 */
export function spendsHaste(battle: Pick<Battle, 'edition'>, fighter: Fighter, use: Use): boolean {
  return isHastened(fighter) && isHurriedUse(battle, use);
}

/** How one that was a wisp of cloud up in the air as the spell ended comes down: so many feet a round, for a minute. */
const SINKING = { feet: 60, rounds: 10 };
/** How far one that something worn had fly comes down in a round as that is over, till it lands. */
const SETTLING_FEET = 30;

/**
 * What a spell leaves those no longer under it, as it ends, by whatever it does: worn out till the end of their next
 * turn, having been hastened, or coming slowly down, having been up in the air as a wisp of cloud or by something worn
 * (see `BoonGiven.leaves`). The first is told of nobody who lies fallen.
 */
export function windDown(fighter: Fighter, over: readonly EffectOn[]): Beat[] {
  const on = over.find(({ boon }) => boon?.leaves);
  const left = on?.boon?.leaves;
  if (!on || !left || fighter.dead) return [];
  if (left === 'sinks') {
    const { name, from } = on;
    const isUpThere = (fighter.up ?? 0) > 0;
    if (isUpThere) fighter.effects.push({ name, from, turns: SINKING.rounds, boon: { sinks: SINKING.feet } });
    return [];
  }
  if (left === 'settles') {
    const { name, from } = on;
    const up = fighter.up ?? 0;
    if (up > 0) fighter.effects.push({ name, from, turns: roundsDown(up), boon: { sinks: SETTLING_FEET } });
    return [];
  }
  const laid = { name: LETHARGY, from: fighter.id, magic: true, until: 'targetEnd', fresh: true } as const;
  const told = { who: fighter.id, name: LETHARGY, on: true } as const;
  fighter.effects.push(
    left === 'still'
      ? { ...laid, boon: { oneOf: 'nothing' } }
      : { ...laid, condition: 'incapacitated', boon: { speedTimes: 0 } }
  );
  if (!isUp(fighter)) return [];
  return [left === 'still' ? { is: 'boon', ...told } : { is: 'condition', condition: 'incapacitated', ...told }];
}

/** The rounds it takes to come so many feet down slowly, and one more for the last of them to be over. */
function roundsDown(up: number): number {
  return Math.ceil(up / SETTLING_FEET) + 1;
}

/**
 * Has those worn out so that they can do nothing let go of all they kept up by being able to: what they concentrate on
 * among it, which may leave others so in their turn.
 */
export function settleWornOut(battle: Battle): Beat[] {
  const beats: Beat[] = [];
  const done = new Set<Fighter>();
  const next = (): Fighter | undefined =>
    battle.fighters.find((one) => !done.has(one) && !canAct(one) && one.effects.some(({ name }) => name === LETHARGY));
  for (let one = next(); one; one = next()) {
    done.add(one);
    beats.push(...stopActing(battle, one));
  }
  return beats;
}

/** Has what lasts till the end of a fighter's next turn, brought before this one of its own began, end with it. */
export function countThisTurn(fighter: Fighter): void {
  for (const one of fighter.effects) if (one.until === 'targetEnd') one.fresh = undefined;
}
