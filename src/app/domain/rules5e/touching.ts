import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { boonsOf, fighterOf } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween } from '@axe/domain/rules5e/battle-ground';
import type { Aim, Use } from '@axe/domain/rules5e/blows';
import { isWeaponBlow, stickTo } from '@axe/domain/rules5e/dropped-weapons';
import { GRAPPLE, PIN, SHOVE, TOPPLE } from '@axe/domain/rules5e/grappling';
import { askSaves, inflict } from '@axe/domain/rules5e/harm';
import { isUnderwater } from '@axe/domain/rules5e/immersion';
import type { AttackAction, CreatureTrait } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/**
 * What whoever strikes a creature from near takes for that: what the body of the creature does to one within five feet
 * of it, or at whatever reach, or to one alone that strikes with its own body, the weapon of any other sticking to it
 * (see `CreatureTrait.touched`); and what a spell on the creature does to the striker.
 */
export function burnToucher(
  battle: Battle,
  attacker: Fighter,
  target: Fighter,
  action: AttackAction,
  draw: Draw
): Beat[] {
  if (attacker.dead) return [];
  const beside = feetBetween(battle.ground.grid, attacker, target) <= FEET_A_CELL;
  const item = action.struckWith ?? action.name;
  const isArmed = isWeaponBlow(battle.edition, item);
  const beats = (target.creature.traits ?? []).flatMap((trait) => {
    if (isArmed && trait.atTouch === 'only') return stickTo(battle, attacker, target, item);
    return beside || trait.touchedAtReach ? feel(battle, attacker, target, trait, draw) : [];
  });
  if (!beside) return beats;
  for (const boon of boonsOf(target)) {
    if (!boon.burnsToucher) continue;
    const type = boon.resists?.[0] === 'fire' ? 'cold' : 'fire';
    const burnt = { damage: [{ dice: boon.burnsToucher, type } as const] };
    const from = { name: 'fire-shield', by: target.id };
    beats.push(...inflict(battle, target, attacker, burnt, from, { magical: true }, draw));
  }
  return beats;
}

/**
 * What whoever has done something to others takes for having touched them by it (see `CreatureTrait.atTouch`): taking
 * hold of one, or shoving it; and a spell, or anything else of its own, that reaches no farther than its touch.
 */
export function feelTouched(
  battle: Battle,
  by: Fighter,
  use: Use,
  aim: Aim,
  done: readonly Beat[],
  draw: Draw
): Beat[] {
  const byHand: readonly string[] = [GRAPPLE, SHOVE, TOPPLE, PIN];
  const seized = done.flatMap((beat) =>
    beat.is === 'save' && byHand.includes(beat.name) && !beat.made ? [beat.who] : []
  );
  const touched = new Set([...seized, ...(isByTouch(use) ? (aim.targets ?? []) : [])]);
  const toucher = (use.through && fighterOf(battle, use.through)) || by;
  return [...touched].flatMap((id) => {
    const one = fighterOf(battle, id);
    if (!one || one === toucher || toucher.dead) return [];
    const traits = one.creature.traits ?? [];
    return traits.filter(({ atTouch }) => atTouch).flatMap((trait) => feel(battle, toucher, one, trait, draw));
  });
}

/** Whether something is done to others by touching them, and is no attack, which touches them only where it hits. */
function isByTouch({ action, cast }: Use): boolean {
  if (cast) return cast.spell.range === FEET_A_CELL && cast.spell.kind !== 'attack' && /\btouch/i.test(cast.spell.text);
  if (action.kind === 'attack' || !('range' in action) || action.range !== FEET_A_CELL) return false;
  return /\btouch/i.test(action.text);
}

/** What the body of a creature does to one that touches it; nothing more to one it holds on to for that already. */
function feel(battle: Battle, by: Fighter, target: Fighter, trait: CreatureTrait, draw: Draw): Beat[] {
  const { name, touched, whileUnder, save, dc, atTouch } = trait;
  if (!touched || by.dead || (whileUnder && !isUnderwater(battle, target))) return [];
  if (atTouch === 'only' && by.effects.some((one) => one.condition === 'grappled' && one.from === target.id)) return [];
  if (save) return askSaves(battle, target, [by], { save, dc, fail: touched }, { name, origin: target }, draw);
  return inflict(battle, target, by, touched, { name, by: target.id }, { magical: true }, draw);
}
