import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { hasBoon } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { saveOddsOf } from '@axe/domain/rules5e/battle-rolls';
import { canSee, dropEffects } from '@axe/domain/rules5e/conditions';
import { isInBrightLight } from '@axe/domain/rules5e/light-sources';
import type { Ability, SaveAsked } from '@axe/domain/rules5e/rules-data';
import { type Draw, rollD20, rollDie } from '@axe/domain/rules5e/rules-dice';
import { sensesOf } from '@axe/domain/rules5e/sensing';

/** How many likenesses of itself a fighter has about it that nobody tells from it (see `BoonGiven.phantasms`). */
export function phantasmsOf({ effects }: Pick<Fighter, 'effects'>): number {
  return Math.max(0, ...effects.map(({ boon }) => boon?.phantasms ?? 0));
}

/** Whether one who turns something on another is taken in by its likenesses, as one is that makes it out by its eyes alone. */
function isTakenIn(battle: Battle, fighter: Fighter, other: Fighter): boolean {
  const { blindsight = 0, truesight = 0 } = sensesOf(fighter);
  const feet = feetBetween(battle.ground.grid, fighter, other);
  return canSee(battle, fighter, other) && feet > Math.max(blindsight, truesight);
}

/**
 * Whether what somebody turns on another, an attack or a spell that harms, goes at a likeness of that one instead: any
 * of those there are as likely as the one they are like, for one taken in by them.
 */
export function goesAtPhantasm(battle: Battle, fighter: Fighter, other: Fighter, draw: Draw): boolean {
  const left = phantasmsOf(other);
  return left > 0 && isTakenIn(battle, fighter, other) && rollDie(left + 1, draw) > 1;
}

/** Has so many of the likenesses of a fighter be gone, and what made them over as the last of them is. */
export function losePhantasms(fighter: Fighter, count = 1): Beat[] {
  const left = Math.max(0, phantasmsOf(fighter) - count);
  if (count < 1) return [];
  for (const one of fighter.effects) if (one.boon?.phantasms) one.boon = { ...one.boon, phantasms: left };
  const told: Beat = { is: 'phantasm', who: fighter.id, count, left };
  return [told, ...(left > 0 ? [] : dropEffects(fighter, isOfPhantasms).filter((beat) => beat.is !== 'boon'))];
}

function isOfPhantasms({ boon }: Fighter['effects'][number]): boolean {
  return boon?.phantasms !== undefined;
}

/** What is asked of a likeness of a fighter as of the fighter itself. */
type AskedOfPhantasm = Pick<SaveAsked, 'save' | 'fail'> & { dc: number; name: string; by: string; spell?: boolean };

/**
 * Has so many of the likenesses of a fighter save as it does against what harms whoever fails that, those that fail
 * being gone; one that harms nobody does nothing to them.
 */
export function askPhantasms(
  battle: Battle,
  fighter: Fighter,
  count: number,
  asked: AskedOfPhantasm,
  draw: Draw
): Beat[] {
  const { save, fail, dc, name, by, spell } = asked;
  if (count < 1 || !fail?.damage?.length) return [];
  const lost = Array.from({ length: count }).filter(
    () => !isSaved(battle, fighter, save, dc, { name, by, spell }, draw)
  );
  return losePhantasms(fighter, lost.length);
}

function isSaved(
  battle: Battle,
  fighter: Fighter,
  ability: Ability,
  dc: number,
  against: { name: string; by: string; spell?: boolean },
  draw: Draw
): boolean {
  const { mode, bonus, lost, sure } = saveOddsOf(battle, fighter, ability, against);
  if (lost || sure) return sure;
  return rollD20(mode, draw).face + bonus >= dc;
}

/** Ends what bright light puts an end to on a fighter whose turn begins or ends in it (see `BoonGiven.endsLit`). */
export function fadeAtTurn(battle: Battle, fighter: Fighter): Beat[] {
  const isOver = ({ boon }: Fighter['effects'][number]): boolean => boon?.endsLit === true;
  return fighter.effects.some(isOver) && isInBrightLight(battle, fighter) ? dropEffects(fighter, isOver) : [];
}

/** Ends the likenesses of everybody who has come into bright light, which shows them for what they are. */
export function fadeInLight(battle: Battle): Beat[] {
  return battle.fighters.flatMap((one) =>
    hasBoon(one, 'phantasms') && isInBrightLight(battle, one) ? dropEffects(one, isOfPhantasms) : []
  );
}
