import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { vanish } from '@axe/domain/rules5e/conditions';
import { type Draw, rollDie } from '@axe/domain/rules5e/rules-dice';
import { bringIn } from '@axe/domain/rules5e/summons';

/** The rounds of an hour. */
const ROUNDS_AN_HOUR = 600;

/**
 * Has so many rounds go by for one that becomes something else, or nothing, as it stays about (see `Creature.sprouts`):
 * once it has been there for as long as that takes, the die is thrown, and what it turns into stands where it was, under
 * nobody.
 */
export function sproutOver(battle: Battle, fighter: Fighter, rounds: number, draw: Draw): Beat[] {
  const { sprouts } = fighter.creature;
  if (!sprouts || fighter.dead || fighter.gone) return [];
  const lived = (fighter.lived ?? 0) + rounds;
  fighter.lived = lived;
  if (lived < sprouts.hours * ROUNDS_AN_HOUR) return [];
  const { name, sides, as } = sprouts;
  const { id: who, at } = fighter;
  const face = rollDie(sides, draw);
  const creature = face === sides ? battle.bestiary?.of({ id: as }) : undefined;
  const told: Beat = { is: 'sprouts', who, name, die: sides, face, ...(creature ? { into: as } : {}) };
  const left = vanish(fighter);
  if (!creature) return [told, ...left];
  const initiative = rollDie(20, draw) + creature.initiative;
  const called = { id: as };
  const { fighter: grown, beat } = bringIn(
    battle,
    { id: who, side: 'foes' },
    { called, creature },
    { at, initiative, spell: name },
    draw
  );
  grown.called = called;
  return [told, ...left, { ...beat, wild: true }];
}
