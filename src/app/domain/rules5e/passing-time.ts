import { wasteBy } from '@axe/domain/rules5e/ailing';
import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { isItsOwn } from '@axe/domain/rules5e/battle';
import { dryOut, stifleMeanwhile } from '@axe/domain/rules5e/breath';
import { bideInured, dropEffects } from '@axe/domain/rules5e/conditions';
import { type Bearing, bearPlace } from '@axe/domain/rules5e/exposure';
import { askSaves, hurt, saveFarOff } from '@axe/domain/rules5e/harm';
import { isInWater } from '@axe/domain/rules5e/immersion';
import { burnHeld } from '@axe/domain/rules5e/lamp-stock';
import { fadeConjured } from '@axe/domain/rules5e/made-by-magic';
import { strainPact } from '@axe/domain/rules5e/pact-bond';
import { ROUNDS_A_DAY, ROUNDS_A_MINUTE } from '@axe/domain/rules5e/rounds';
import { type Draw, rollDice } from '@axe/domain/rules5e/rules-dice';
import { catchNear, sickenOver } from '@axe/domain/rules5e/sicknesses';
import { sproutOver } from '@axe/domain/rules5e/sprouting';
import { feelMore } from '@axe/domain/rules5e/trades';
import { isMilesOff } from '@axe/domain/rules5e/travelling';

type Parched = EffectOn & Required<Pick<EffectOn, 'parches'>>;

/**
 * What so many rounds do to somebody just by going by, whether in a fight, a round of them as each turn of its own ends,
 * or between two: what wastes it away day by day does so (see `wasteBy`), a skin turned to slime parches (see `parchBy`),
 * one that is far from whoever holds its will may shake that off (see `saveAfar`), and one that has to be under water
 * every so often dries out (see `dryOut`); what waits for its hour in one comes to that (see `comeDue`); what sickness
 * one has comes on (see `sickenOver`); one inured to something for
 * a day is so no more once that is over (see `bideInured`); and one that becomes something else, or withers, as it stays
 * about does that in its time (see `sproutOver`); the light it holds burns down (see `burnHeld`); the weapon it has by
 * a pact is gone once that is too far from it for long (see `strainPact`); what it feels for that has come near is told
 * of (see `feelMore`); what it conjured up is gone again (see `fadeConjured`); and it bears what is
 * hard on it where it is (see `bearPlace`). With no fight on, one that cannot breathe where it is goes without air
 * as well, and one near a sick one may catch that, as they do in a fight turn by turn. What it is like where
 * they are on the board is nothing to those who are away from it (see `Away`).
 */
export function letTimePass(
  battle: Battle,
  fighter: Fighter,
  rounds: number,
  draw: Draw,
  { isFighting, isResting, away }: Bearing
): Beat[] {
  dryOut(battle, fighter, rounds);
  bideInured(fighter, rounds);
  return [
    ...wasteBy(battle, fighter, rounds, draw),
    ...comeDue(battle, fighter, rounds, draw),
    ...parchBy(battle, fighter, rounds, isFighting, draw),
    ...saveAfar(battle, fighter, rounds, draw),
    ...sickenOver(battle, fighter, rounds, draw),
    ...sproutOver(battle, fighter, rounds, draw),
    ...burnHeld(battle, fighter, rounds, isFighting),
    ...strainPact(battle, fighter, rounds),
    ...feelMore(battle, fighter),
    ...fadeConjured(battle, fighter, rounds),
    ...bearPlace(battle, fighter, rounds, draw, { isFighting, isResting, away }),
    ...(isFighting || away ? [] : stifleMeanwhile(battle, fighter, rounds, draw)),
    ...(isFighting ? [] : catchNear(battle, fighter, draw)),
  ];
}

/** Has what waits for its hour in somebody (see `EffectOn.due`) ask its save once that has come, and be over. */
function comeDue(battle: Battle, fighter: Fighter, rounds: number, draw: Draw): Beat[] {
  const beats: Beat[] = [];
  for (const one of fighter.effects.filter(({ due }) => due !== undefined)) {
    one.due = { ...one.due!, left: one.due!.left - rounds };
    if (one.due.left > 0 || fighter.dead) continue;
    beats.push(...dropEffects(fighter, (each) => each === one));
    beats.push(...askSaves(battle, fighter, [fighter], one.due.asks, { name: one.name }, draw));
  }
  return beats;
}

/**
 * Has a skin that has turned to slime parch the one it is on for as long as that is out of the water, harming it at the
 * end of every so many minutes. With no fight on, one that can act, or anybody of its side who can, moistens it before
 * that much time is over, as they carry water enough for that.
 */
function parchBy(battle: Battle, fighter: Fighter, rounds: number, isFighting: boolean, draw: Draw): Beat[] {
  const beats: Beat[] = [];
  const isMoist = isInWater(battle, fighter) || (!isFighting && isTended(battle, fighter));
  for (const one of fighter.effects.filter((each): each is Parched => each.parches !== undefined)) {
    const every = one.parches.minutes * ROUNDS_A_MINUTE;
    let dry = isMoist ? 0 : (one.parches.dry ?? 0) + rounds;
    for (; dry >= every && !fighter.dead && fighter.effects.includes(one); dry -= every) {
      const { dice, type } = one.parches;
      const thrown = rollDice(dice, draw);
      const from = { name: one.name, by: one.from };
      beats.push(...hurt(battle, fighter, [{ type, amount: thrown.total, thrown }], from, draw));
    }
    one.parches = { ...one.parches, dry };
  }
  return beats;
}

/** Whether somebody, or one of its side who is there, can see to it. */
function isTended({ fighters, about = [] }: Battle, { side }: Fighter): boolean {
  return [...fighters, ...about].some((one) => one.side === side && !one.dead && !one.gone && isItsOwn(one));
}

/**
 * Has somebody roll its save again against what one a mile or more away brought it, once a day (see
 * `ConditionGiven.onAfar`), or wherever it is where that is said. Everybody on the board is within a mile of one another; one it has set down miles off, or
 * that was left on another floor, is farther.
 */
function saveAfar(battle: Battle, fighter: Fighter, rounds: number, draw: Draw): Beat[] {
  const beats: Beat[] = [];
  for (const one of [...fighter.effects]) {
    if (!one.onAfar) continue;
    const isFar = one.onAfar.anywhere === true || isMilesOff(fighter) || isFarFrom(battle, one.from);
    let left = one.onAfar.left - (isFar || one.onAfar.atOnce ? rounds : 0);
    for (; isFar && left <= 0 && !fighter.dead && fighter.effects.includes(one); left += ROUNDS_A_DAY) {
      beats.push(...saveFarOff(battle, fighter, (each) => each === one, draw));
    }
    one.onAfar = { ...one.onAfar, left: Math.max(0, left) };
  }
  return beats;
}

/** Whether one is nowhere on the board, or has been set down miles away from it. */
function isFarFrom({ fighters, about = [] }: Battle, id: string): boolean {
  const other = [...fighters, ...about].find((one) => one.id === id);
  return !other || isMilesOff(other);
}
