import { decides } from '@axe/domain/rules5e/asking';
import { type Battle, type Beat, type Fighter, isUp } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween } from '@axe/domain/rules5e/battle-ground';
import { doSave } from '@axe/domain/rules5e/blows';
import { traitOf } from '@axe/domain/rules5e/conditions';
import { isFitFor, isNoLarger } from '@axe/domain/rules5e/fit-for';
import { bareHanded, freeAHand, GRAPPLE } from '@axe/domain/rules5e/grappling';
import { fightsOn } from '@axe/domain/rules5e/raging';
import type { AttackAction, SaveAction } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { turnAway, type TurnedAway } from '@axe/domain/rules5e/sanctuaries';
import { endByDoing } from '@axe/domain/rules5e/unmasking';
import { UNARMED } from '@axe/domain/rules5e/weapons';

/**
 * Whom one goes at that takes hold of somebody or shoves them. By the older rules that is an attack for all that is no
 * blow: whatever shelters that one is in the way of it (see `turnAway`), a rage goes on by it, and it puts an end to
 * what an attack does.
 */
export function wrestledAt(
  battle: Battle,
  fighter: Fighter,
  action: SaveAction,
  target: Fighter,
  draw: Draw
): TurnedAway {
  if (!action.contested) return { target, beats: [] };
  const others = (one: Fighter): boolean =>
    feetBetween(battle.ground.grid, fighter, one) <= FEET_A_CELL &&
    isNoLarger(one, action.maxSize) &&
    isFitFor(battle, fighter, one, action);
  const met = turnAway(battle, fighter, target, { goes: 'attack', name: action.name, others }, draw);
  if (!met.target) return met;
  if (met.target.side !== fighter.side) fightsOn(battle, fighter, 'attacks');
  return { ...met, beats: [...met.beats, ...endByDoing(fighter, 'attacks')] };
}

/**
 * Has one that has learnt to wrestle by the newer rules take hold of whom it hit with an unarmed strike of its Attack
 * action as well, once in its turn, where it has a hand for it and that one is not too large nor held by it already.
 */
export function grabToo(
  battle: Battle,
  fighter: Fighter,
  { name }: AttackAction,
  target: Fighter,
  came: readonly Beat[],
  draw: Draw
): Beat[] {
  const trait = name === UNARMED && !fighter.spent.grabbed ? traitOf(fighter, 'wrestles') : undefined;
  const isHit = came.some(
    (beat) => beat.is === 'attack' && beat.who === fighter.id && beat.target === target.id && beat.hit
  );
  if (!trait || !isHit || !isUp(target)) return [];
  const grapple = bareHanded(battle, fighter).find((one) => one.name === GRAPPLE);
  if (grapple?.kind !== 'save' || !isNoLarger(target, grapple.maxSize) || !isFitFor(battle, fighter, target, grapple))
    return [];
  const about = { is: 'hit', who: fighter.id, at: target.id, name } as const;
  if (!decides(battle, fighter, about, { id: trait.name, name: trait.name }, () => target.side !== fighter.side))
    return [];
  fighter.spent.grabbed = true;
  return [...freeAHand(battle, fighter), ...doSave(battle, fighter, grapple, { targets: [target.id] }, 'action', draw)];
}
