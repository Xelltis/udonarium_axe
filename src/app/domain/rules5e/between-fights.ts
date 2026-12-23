import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { burnOff } from '@axe/domain/rules5e/burning-webs';
import { settleTurning } from '@axe/domain/rules5e/cloud-forms';
import { allOn, bringBack, dropEffects, GONE, loosenHold } from '@axe/domain/rules5e/conditions';
import { missingOf } from '@axe/domain/rules5e/divided-healing';
import { leaveInPeace } from '@axe/domain/rules5e/drawn-through';
import type { Away } from '@axe/domain/rules5e/exposure';
import { remakeThings, restoreThings } from '@axe/domain/rules5e/had-things';
import { bearWorn, heal } from '@axe/domain/rules5e/harm';
import { LETHARGY } from '@axe/domain/rules5e/hastened';
import { countSeconds } from '@axe/domain/rules5e/interventions';
import { drawMinutes } from '@axe/domain/rules5e/item-charges';
import { isKnockedOut, KNOCKED_OUT } from '@axe/domain/rules5e/knocked-out';
import { burnLying } from '@axe/domain/rules5e/lamp-stock';
import { wearStanding } from '@axe/domain/rules5e/lasting-areas';
import { regrow } from '@axe/domain/rules5e/lopping';
import { bideEscaped } from '@axe/domain/rules5e/misty-escape';
import { letTimePass } from '@axe/domain/rules5e/passing-time';
import { lieDead } from '@axe/domain/rules5e/raising';
import { restShort } from '@axe/domain/rules5e/resting';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { rollDice } from '@axe/domain/rules5e/rules-dice';
import { runFull } from '@axe/domain/rules5e/save-holds';
import { wakeMeanwhile } from '@axe/domain/rules5e/slain-rise';
import { lastTillDispelled } from '@axe/domain/rules5e/till-dispelled';
import { closeOver, shakeOffMeanwhile } from '@axe/domain/rules5e/turn-bounds';
import { settleWellCast } from '@axe/domain/rules5e/well-cast';

/** The seconds a round is, and a rest is at the least. */
const ROUND_S = 6;
const REST_S = 60 * 60;

/** What one under a spell that has it regain hit points (see `BoonGiven.mends`) gets back over so many rounds. */
function mendMeanwhile(battle: Battle, fighter: Fighter, rounds: number): Beat[] {
  const [mending] = fighter.effects.filter(({ boon }) => boon?.mends);
  const missing = missingOf(fighter);
  if (!mending || missing <= 0) return [];
  const amount = (mending.boon?.mends ?? 0) * Math.min(rounds, mending.turns ?? rounds);
  return heal(battle, fighter, Math.min(missing, amount), mending.name, mending.from);
}

/**
 * What one who regenerates has got back after so many rounds, one that got away with no hit points left once it has come
 * to its resting place and lain there long enough (see `bideEscaped`).
 */
function regenerateMeanwhile(battle: Battle, fighter: Fighter, rounds: number, draw: Draw): Beat[] {
  const { beats, left } = fighter.escaped ? bideEscaped(battle, fighter, rounds, draw) : { beats: [], left: rounds };
  return fighter.hp > 0 && left > 0 ? [...beats, ...closeOver(battle, fighter, left)] : beats;
}

/** The rounds a minute and a day are. */
const MINUTE = 10;
const DAY = 14400;

/**
 * Has what somebody wears give them hit points back each so many minutes, while they have any left, and a part of the
 * body grow back that was cut off (see `CreatureTrait.closes`).
 */
function closeMeanwhile(battle: Battle, fighter: Fighter, rounds: number, draw: Draw): Beat[] {
  const beats: Beat[] = [];
  if (fighter.hp < 1) return beats;
  for (const { name, closes, limbs } of fighter.creature.traits ?? []) {
    if (closes) {
      const since = `${name}/since`;
      const gone = (fighter.used[since] ?? 0) + rounds;
      const each = closes.minutes * MINUTE;
      fighter.used[since] = gone % each;
      const times = Math.floor(gone / each);
      if (times > 0 && fighter.hp < fighter.maxHp) {
        const amount = Array.from({ length: times }, () => rollDice(closes.dice, draw).total).reduce(
          (a, b) => a + b,
          0
        );
        beats.push(...heal(battle, fighter, amount, name, fighter.id));
      }
    }
    const lost = limbs ? fighter.effects.find(({ boon }) => boon?.maimed !== undefined) : undefined;
    if (!lost?.boon || !limbs) continue;
    const left = (lost.boon.regrows ?? rollDice(limbs, draw).total * DAY) - rounds;
    lost.boon = { ...lost.boon, regrows: Math.max(1, left) };
    if (left <= 0) beats.push(...regrow(fighter, DAY));
  }
  return beats;
}

/** Has one that was knocked out, and lay there for all the hour that takes, have had the short rest it began with that. */
function restedOut(fighter: Fighter, draw: Draw): Beat[] {
  const { hp, id: who } = fighter;
  const thrown = restShort(fighter, draw);
  if (!thrown || fighter.hp <= hp) return [];
  return [{ is: 'heal', who, name: KNOCKED_OUT, amount: fighter.hp - hp, hp: fighter.hp, thrown: [thrown] }];
}

/**
 * Has time go by with no fight on for what lies on everybody there, which nothing else counts down then: so many
 * rounds, at the end of which what has no time left ends, or becomes what it does with its whole time, those called up
 * go, those out of the world till then come back into it, and those in another shape take their own back; and by whose
 * days those wasting away go on doing so. The spells left on the ground go on and end with it as well (see
 * `wearStanding`), the lights left on the floor burn down, and what is on fire is burnt up. One who concentrates on what is over so on all of them concentrates
 * no more, what is saved against as a turn ends is so round after round, and what lasts but a turn after something is
 * over by then as well. What of its own a creature had broken is whole again where that comes back with the days gone
 * by, or with a rest and there was time for one (see `ThingHad`). A rest is told apart, as those who sleep are out of the
 * cold in what they sleep in, and so is time the party is away from the board (see `Away`).
 */
export function wearBetweenFights(battle: Battle, rounds: number, draw: Draw, isResting = false, away?: Away): Beat[] {
  const fighters = [...battle.fighters, ...(battle.about ?? [])];
  const beats: Beat[] = [];
  for (const fighter of fighters) {
    countSeconds(fighter, rounds * ROUND_S);
    if (fighter.dead) {
      beats.push(...lieDead(fighter, rounds));
      continue;
    }
    beats.push(...letTimePass(battle, fighter, rounds, draw, { isFighting: false, isResting, away }));
    if (fighter.dead) continue;
    beats.push(...mendMeanwhile(battle, fighter, rounds), ...regrow(fighter, rounds));
    beats.push(...regenerateMeanwhile(battle, fighter, rounds, draw), ...closeMeanwhile(battle, fighter, rounds, draw));
    beats.push(...shakeOffMeanwhile(battle, fighter, rounds, draw));
    const timed = allOn(fighter).filter(({ turns }) => turns !== undefined);
    for (const one of timed) {
      one.turns = one.turns! - rounds;
      if (one.from === fighter.id) drawMinutes(fighter, one.name, one.turns, battle.edition);
    }
    const over = new Set(timed.filter((one) => one.turns! <= 0));
    beats.push(...lastTillDispelled(fighter, over));
    beats.push(...dropEffects(fighter, (one) => over.has(one)), ...runFull(battle, fighter, over, draw));
    if (isKnockedOut({ effects: [...over] })) beats.push(...restedOut(fighter, draw));
    if ([...over].some(({ name }) => name === GONE)) beats.push(...bringBack(battle, fighter));
    dropEffects(fighter, ({ name }) => name === LETHARGY);
    beats.push(...bearWorn(battle, fighter, draw), ...burnOff(fighter), ...remakeThings(fighter));
    if (rounds * ROUND_S >= REST_S) beats.push(...restoreThings(fighter, 'rest'));
  }
  beats.push(...wearStanding(battle, rounds, draw), ...settleTurning(battle), ...wakeMeanwhile(battle, rounds, draw));
  beats.push(...burnLying(battle, rounds), ...leaveInPeace(battle));
  for (const fighter of fighters) loosenHold(fighter, fighters, battle.standing);
  settleWellCast(battle);
  return beats;
}
