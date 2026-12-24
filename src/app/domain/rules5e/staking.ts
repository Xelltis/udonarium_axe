import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { makesHelpless } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL } from '@axe/domain/rules5e/battle-ground';
import { scoreOf } from '@axe/domain/rules5e/conditions';
import { isWeaponBlow } from '@axe/domain/rules5e/dropped-weapons';
import { hasHands } from '@axe/domain/rules5e/grappling';
import { bring, die } from '@axe/domain/rules5e/harm';
import { isAtRest } from '@axe/domain/rules5e/misty-escape';
import type { AttackAction, CreatureTrait, DamageRoll } from '@axe/domain/rules5e/rules-data';
import { modifierOf } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

type Staked = NonNullable<CreatureTrait['staked']>;

/** What driving a stake through the heart of a creature is called in the books. */
export const STAKE = 'Stake to the Heart';

/** What a stake driven through the heart of a creature does to it as things stand (see `CreatureTrait.staked`). */
export function stakedOf(battle: Battle, target: Fighter): Staked | undefined {
  const staked = target.creature.traits?.find((one) => one.staked)?.staked;
  if (!staked || target.dead || target.gone || !target.effects.some(makesHelpless)) return undefined;
  if (staked.atRest && !isAtRest(battle, target)) return undefined;
  return target.effects.some(({ name, condition }) => name === STAKE && condition) ? undefined : staked;
}

/**
 * The blow a fighter with hands may drive a stake through the heart of somebody with, where there is one of those it is
 * against to do that to: with a weapon of its own that pierces, where one of steel will do and is not to be left there,
 * or else with a stake of wood, a makeshift weapon nobody is practised with.
 */
export function stakesOf(battle: Battle, fighter: Fighter): AttackAction[] {
  const found = battle.fighters.flatMap((one) => (one.side === fighter.side ? [] : (stakedOf(battle, one) ?? [])));
  if (found.length < 1 || !hasHands(battle, fighter)) return [];
  const isOwn = found.every(({ does, wooden }) => does === 'destroyed' && !wooden);
  return [(isOwn ? piercingOf(battle, fighter) : undefined) ?? makeshift(fighter)];
}

function pierces({ type }: DamageRoll): boolean {
  return Array.isArray(type) ? type.includes('piercing') : type === 'piercing';
}

/** The best blow of its own a fighter strikes up close with a weapon that pierces, driven through the heart. */
function piercingOf({ edition }: Battle, { creature: { actions = [] } }: Fighter): AttackAction | undefined {
  const own = actions.filter(
    (one): one is AttackAction =>
      one.kind === 'attack' &&
      one.to !== 'ranged' &&
      !one.offHand &&
      (one.weapon === true || isWeaponBlow(edition, one.name)) &&
      one.hit?.damage?.some(pierces) === true
  );
  const [best] = own.sort((a, b) => b.bonus - a.bonus);
  if (!best) return undefined;
  const { masteries: _masteries, stepOnly: _stepOnly, ...blow } = best;
  return { ...blow, name: STAKE, to: 'melee', needs: ['staked'], hit: { ...best.hit, stakes: true } };
}

function makeshift(fighter: Fighter): AttackAction {
  const bonus = modifierOf(scoreOf(fighter, 'str'));
  const dice = bonus === 0 ? '1d4' : `1d4${bonus > 0 ? '+' : ''}${bonus}`;
  return {
    kind: 'attack',
    name: STAKE,
    text: '',
    to: 'melee',
    reach: FEET_A_CELL,
    by: 'str',
    bonus,
    needs: ['staked'],
    hit: { damage: [{ dice, type: 'piercing' }], stakes: true },
  };
}

/**
 * Drives a stake through the heart of a creature: it is destroyed by that, or paralysed for as long as the stake is in
 * it, which anybody beside it may pull out with an action (see `Tending`).
 */
export function driveStake(battle: Battle, by: Fighter, target: Fighter, draw: Draw): Beat[] {
  const staked = stakedOf(battle, target);
  if (!staked) return [];
  if (staked.does === 'destroyed') return die(battle, target, draw);
  const beats = bring(battle, target, { is: 'paralyzed' }, { name: STAKE, by: by.id });
  const on = target.effects.find(({ name, condition }) => name === STAKE && condition === 'paralyzed');
  if (on) Object.assign(on, { until: 'cured', festers: { damage: [], tended: { how: 'pull', others: true } } });
  return beats;
}
