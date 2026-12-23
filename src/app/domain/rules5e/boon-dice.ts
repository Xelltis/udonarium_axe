import { boonsOf, type Fighter, type RollShown } from '@axe/domain/rules5e/battle';
import type { BoonGiven, TestKind } from '@axe/domain/rules5e/rules-data';
import { averageOf, diceOf, type DiceThrown, type Draw, rollDice } from '@axe/domain/rules5e/rules-dice';

/** The tests the dice of a boon bear on where it does not say (see `BoonGiven.rollsFor`). */
const BORNE_ON: readonly TestKind[] = ['attack', 'save'];

/** Whether a boon adds dice to a d20 test, or takes some off it: a check, by the skill it is made with. */
export function bearsOn({ rolls, rollsFor = BORNE_ON, rollsAt }: BoonGiven, test: TestKind, skill?: string): boolean {
  return rolls !== undefined && rollsFor.includes(test) && (rollsAt === undefined || rollsAt === skill);
}

/**
 * What boons that add or take away a die come to for one test, with a die it has `led` by another, and the dice of
 * them.
 */
export function boonDice(
  fighter: Fighter,
  test: TestKind,
  draw: Draw,
  led?: string,
  skill?: string
): { sum: number; told: Pick<RollShown, 'boons'> } {
  let sum = 0;
  const boons: DiceThrown[] = [];
  for (const boon of boonsOf(fighter)) {
    if (!boon.rolls || !bearsOn(boon, test, skill)) continue;
    const less = boon.rolls.startsWith('-');
    const { total, sides, faces, plus } = rollDice(boon.rolls.replace(/^[+-]/, ''), draw);
    sum += less ? -total : total;
    boons.push({ sides, faces, plus, ...(less ? { less } : {}) });
  }
  if (led !== undefined) {
    const { total, sides, faces, plus } = rollDice(led, draw);
    sum += total;
    boons.push({ sides, faces, plus });
  }
  return { sum, told: boons.length > 0 ? { boons } : {} };
}

/** What boons that add or take away a die come to for a test on the average, with a die it has `led` by another. */
export function boonAverage(fighter: Fighter, test: TestKind, led?: string, skill?: string): number {
  let sum = led === undefined ? 0 : averageOf(led);
  for (const boon of boonsOf(fighter)) {
    const dice = boon.rolls && bearsOn(boon, test, skill) ? diceOf(boon.rolls.replace(/^[+-]/, '')) : null;
    if (dice) sum += ((boon.rolls?.startsWith('-') ? -1 : 1) * (dice.count * (dice.sides + 1))) / 2;
  }
  return sum;
}
