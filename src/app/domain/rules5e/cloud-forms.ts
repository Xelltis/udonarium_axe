import { type Battle, type Beat, boonsOf, type EffectOn, type Fighter } from '@axe/domain/rules5e/battle';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import { bring, grant } from '@axe/domain/rules5e/harm';
import type { HouseName } from '@axe/domain/rules5e/house-names';
import type { CreatureAction, SmallAction } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/** The rounds, and the seconds, it takes to turn into a wisp of cloud or out of one. */
const TURNING_ROUNDS = 10;
const TURNING_S = 60;

/** What one that is a wisp of cloud does to be itself again, and one that was does to be one again. */
const TO_ITSELF: HouseName = 'regain-form';
const TO_CLOUD: HouseName = 'become-cloud';
/** What lies on somebody while they turn. */
const TURNING: HouseName = 'turning-form';

/** Whether somebody is a wisp of cloud, which does nothing but dash and turn back (see `BoonGiven.cloud`). */
export function isCloud(fighter: Fighter): boolean {
  return boonsOf(fighter).some(({ cloud }) => cloud === 'in');
}

/** Whether what somebody does is to turn into a wisp of cloud, or out of one. */
export function turnsForm({ name, magic }: Pick<CreatureAction, 'name' | 'magic'>, fighter: Fighter): boolean {
  return magic === true && turningsOf(fighter).some((one) => one.name === name);
}

/**
 * What a spell that has somebody go as a wisp of cloud lets them do with an action: begin to turn back, or into the
 * cloud once more, but for one in the midst of it.
 */
export function turningsOf({ effects }: Pick<Fighter, 'effects'>): SmallAction[] {
  return effects.flatMap(({ name, boon, turning }): SmallAction[] => {
    if (!boon?.cloud || turning) return [];
    const into = boon.cloud === 'in' ? TO_ITSELF : TO_CLOUD;
    return [{ kind: 'ends', name: into, text: '', ends: [name], magic: true, seconds: TURNING_S }];
  });
}

/**
 * Has somebody begin to turn into a wisp of cloud or out of one, over a minute they can do nothing in: incapacitated
 * and unable to move by the older rules, and stunned by the newer. With no fight on the minute goes by at once, and
 * those of its side left to themselves turn along with it.
 */
export function beginTurning(battle: Battle, fighter: Fighter, on: EffectOn, draw: Draw): Beat[] {
  if (battle.leisure) {
    const isWith = (one: EffectOn): boolean =>
      one.name === on.name && one.from === on.from && one.boon?.cloud === on.boon?.cloud && !one.turning;
    const along = battle.fighters.filter(
      (one) => one !== fighter && one.side === fighter.side && (battle.asking?.byItself(one) ?? true)
    );
    const pairs = along.flatMap((one) => one.effects.filter(isWith).map((effect) => [one, effect] as const));
    return [turned(battle, fighter, on), ...pairs.map(([one, effect]) => turned(battle, one, effect))];
  }
  on.turning = true;
  const from = { name: TURNING, by: fighter.id, turns: TURNING_ROUNDS, magic: true } as const;
  const isOlder = battle.edition === '5.1';
  return [
    ...grant(battle, fighter, isOlder ? { speedTimes: 0 } : {}, from, draw),
    ...bring(battle, fighter, { is: isOlder ? 'incapacitated' : 'stunned', until: 'spell' }, from),
  ];
}

/** Has somebody be a wisp of cloud, or themselves again, as the spell on them has it. */
function turned(battle: Battle, fighter: Fighter, on: EffectOn): Beat {
  const isOut = on.boon?.cloud === 'in';
  on.boon = isOut ? { cloud: 'out' } : { ...battle.spellOf(on.name)?.gives };
  on.turning = undefined;
  return { is: 'works', who: fighter.id, name: on.name, wrought: { is: isOut ? 'unclouded' : 'clouded' } };
}

/**
 * Has those whose minute of turning into a wisp of cloud or out of one is over be what they turned into, and those
 * whose spell is over in the midst of it no longer turn.
 */
export function settleTurning(battle: Battle): Beat[] {
  return battle.fighters.flatMap((one) => {
    const at = one.effects.filter(({ turning }) => turning);
    const isTurning = one.effects.some(({ name }) => name === TURNING);
    if (!isTurning) return at.map((effect) => turned(battle, one, effect));
    return at.length > 0 ? [] : dropEffects(one, ({ name }) => name === TURNING);
  });
}
