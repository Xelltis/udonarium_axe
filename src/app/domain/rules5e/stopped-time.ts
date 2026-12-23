import { tellOf } from '@axe/domain/rules5e/harm';
import { throwFor } from '@axe/domain/rules5e/inspired-dice';
import { type Battle, type Beat, type Fighter, isUp } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { type Draw } from '@axe/domain/rules5e/rules-dice';

/** How many turns in a row somebody has that stops time for everybody else. */
const TURNS = '1d4+1';
/** How far from where it stopped time somebody may go before time goes on, in feet. */
const AS_FAR_AS = 1000;

/** How one stands that stopped time for all others: how many turns it takes yet, and where it stood as it did. */
export interface TimeStopped {
  readonly spell: string;
  readonly turns: number;
  readonly at: number;
}

/** Has somebody stop time for everybody else, who takes some turns in a row from then on. */
export function stopTime(battle: Battle, fighter: Fighter, spell: string, draw: Draw): Beat[] {
  const beats: Beat[] = [];
  const { total } = throwFor(battle, fighter, TURNS, spell, draw, tellOf(beats));
  fighter.stopsTime = { spell, turns: total, at: fighter.at };
  for (const other of battle.fighters) if (other !== fighter) other.frozen = true;
  return [...beats, { is: 'works', who: fighter.id, name: spell, wrought: { is: 'stopped', turns: total } }];
}

/** Whether somebody has another turn right after this one, time standing still for everybody else. */
export function hasTurnInStoppedTime(fighter: Fighter): boolean {
  return (fighter.stopsTime?.turns ?? 0) > 0 && isUp(fighter);
}

/** Counts a turn off those somebody has while time stands still, and tells how many are left after it. */
export function countStoppedTurn(fighter: Fighter): Beat[] {
  const { stopsTime } = fighter;
  if (!stopsTime) return [];
  const turns = stopsTime.turns - 1;
  fighter.stopsTime = { ...stopsTime, turns };
  return [{ is: 'works', who: fighter.id, name: stopsTime.spell, wrought: { is: 'stillStopped', turns } }];
}

/** Has time go on again for everybody, told where whoever stopped it is still about. */
export function startTime({ fighters }: Battle): Beat[] {
  const stopped = fighters.flatMap(({ id, stopsTime }) => (stopsTime ? [{ who: id, name: stopsTime.spell }] : []));
  for (const one of fighters) one.stopsTime = one.frozen = undefined;
  return stopped.map((by) => ({ is: 'works', ...by, wrought: { is: 'resumed' } }));
}

/**
 * Has time go on again where what somebody did while it stood still touched anybody else, whatever came of it, or took
 * them farther off than the spell lets them.
 */
export function minglesWithTime(battle: Battle, fighter: Fighter, beats: readonly Beat[]): Beat[] {
  const { stopsTime } = fighter;
  if (!stopsTime) return [];
  const others = new Set(battle.fighters.filter((one) => one !== fighter).map(({ id }) => id));
  const isFar = feetBetween(battle.ground.grid, { at: stopsTime.at, span: 1 }, fighter) > AS_FAR_AS;
  return isFar || beats.some((beat) => touches(beat, others)) ? startTime(battle) : [];
}

/** Whether something that happened is about any of some creatures, as the one it happened to or was meant for. */
function touches(beat: Beat, others: ReadonlySet<string>): boolean {
  const { who, target, targets } = beat as { who?: unknown; target?: unknown; targets?: unknown };
  return [who, target, ...(Array.isArray(targets) ? targets : [])].some(
    (one) => typeof one === 'string' && others.has(one)
  );
}
