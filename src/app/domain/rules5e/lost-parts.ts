import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { headsLeft, isBloodied, isUp } from '@axe/domain/rules5e/battle';
import { bring, headsLost, heal } from '@axe/domain/rules5e/harm';
import type { LimbShed } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { bringIn, rightAfter, roomFor } from '@axe/domain/rules5e/summons';

/**
 * Has heads grow on a creature of several as its turn ends, for each that has died since its last, and gives it hit
 * points back for them, unless what keeps them from it was dealt to it since then (see `ManyHeads`).
 */
export function growHeads(battle: Battle, fighter: Fighter): Beat[] {
  const { creature, heads: had } = fighter;
  const trait = creature.traits?.find(({ heads }) => heads);
  if (!trait?.heads || !isUp(fighter)) return [];
  const { grows, heals, each } = trait.heads;
  const isStopped = had?.of === creature.id && had.stopped === true;
  const count = isStopped ? 0 : headsLost(fighter) * grows;
  const left = headsLeft(fighter) + count;
  fighter.heads = { of: creature.id, left, lost: 0 };
  if (count === 0) return [];
  const healed = heal(battle, fighter, each ? heals * count : heals, trait.name, fighter.id);
  return [{ is: 'headsGrown', who: fighter.id, count, left }, ...healed];
}

/**
 * Has each creature a limb is cut off by the damage of the turn that ends lose one (see `LimbShed`): it comes into the
 * fight beside it, a creature of its own on its side that acts right after it, where there is room.
 */
export function severLimbs(battle: Battle, draw: Draw): Beat[] {
  return [...battle.fighters].flatMap((one) => {
    const trait = one.creature.traits?.find(({ sheds }) => sheds);
    return trait?.sheds && isSevered(one, trait.name, trait.sheds)
      ? sever(battle, one, trait.name, trait.sheds, draw)
      : [];
  });
}

/** Whether a creature loses a limb now that a turn ends: bloodied, dealt enough in it, and with one left to lose. */
function isSevered(fighter: Fighter, name: string, { kind, least, most }: LimbShed): boolean {
  if (fighter.dead || fighter.gone || !isBloodied(fighter) || (fighter.harmed?.[kind] ?? 0) < least) return false;
  return fighter.effects.filter((one) => one.name === name).length < most;
}

function sever(battle: Battle, fighter: Fighter, name: string, { creature: id }: LimbShed, draw: Draw): Beat[] {
  const beats: Beat[] = [
    { is: 'limbLost', who: fighter.id, count: 1 },
    ...bring(battle, fighter, { is: 'exhaustion' }, { name, by: fighter.id }),
  ];
  const creature = battle.bestiary?.of({ id });
  if (!creature) return beats;
  const limb = { called: { id }, creature };
  const [at] = roomFor(battle, fighter, [limb], fighter.at);
  if (at === undefined) return beats;
  return [...beats, bringIn(battle, fighter, limb, { at, initiative: rightAfter(fighter), spell: name }, draw).beat];
}
