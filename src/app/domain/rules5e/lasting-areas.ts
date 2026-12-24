import type { Battle, Beat, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { dropStanding, fighterOf, isUp } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { burnDown } from '@axe/domain/rules5e/burning-webs';
import { untieCalled } from '@axe/domain/rules5e/called-out-of';
import { trailBehind } from '@axe/domain/rules5e/conjured-helpers';
import { settleStone } from '@axe/domain/rules5e/lasting-stone';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { driftStanding, enterStanding, leftBehind } from '@axe/domain/rules5e/standing-spells';
import { unmaskByMoving } from '@axe/domain/rules5e/unmasking';

/** One who has gone from a cell to where it stands now, with no fight on. */
export interface Strolled {
  readonly fighter: Fighter;
  readonly from: number;
}

/**
 * Has the spells a fight left on the ground last on past it, as many rounds of it gone by since its last turn: those
 * with time left stay, but for one a strong wind is about to disperse, and one whose caster concentrates on it no more.
 * A wall of stone among them stays for good only once its caster has concentrated on it for the whole of its time, in
 * the fight and after it (see `settleStone`).
 * The next fight counts its rounds from the first, so nothing of them is told by a round of this one any more.
 */
export function outlastFight(battle: Battle, rounds: number): Beat[] {
  const isKept = (one: StandingSpell): boolean => !one.held || fighterOf(battle, one.from)?.holding === one.spell;
  const beats = dropStanding(battle, isKept);
  for (const one of battle.standing) {
    one.round = undefined;
    one.caught = undefined;
  }
  return [...beats, ...ageStanding(battle, rounds)];
}

/**
 * Takes so many rounds off the time of each spell left, those with none left, or about to be blown away, going, and the
 * webs on fire with them (see `burnDown`).
 */
function ageStanding(battle: Battle, rounds: number): Beat[] {
  for (const one of battle.standing) {
    one.turns -= rounds;
    if (one.stage !== undefined) one.stage += Math.floor(rounds);
    if (one.charge) one.charge.grown = (one.charge.grown ?? 0) + Math.floor(rounds);
  }
  const lasting = settleStone(battle);
  return [
    ...lasting,
    ...dropStanding(battle, ({ turns, fadesAt }) => turns > 0 && !fadesAt),
    ...burnDown(battle, true),
  ];
}

/**
 * Has time go by with no fight on for the spells left on the ground, so many rounds: those that drift go as far as they
 * would on the turns of their casters, and those with no time left go, with what they kept on whoever was in them.
 */
export function wearStanding(battle: Battle, rounds: number, draw: Draw): Beat[] {
  if (battle.standing.length < 1) return [];
  const beats: Beat[] = [];
  const isDrifting = ({ spell }: StandingSpell): boolean => battle.spellOf(spell)?.stays?.drifts !== undefined;
  const longest = Math.max(0, ...battle.standing.filter(isDrifting).map(({ turns }) => turns));
  const casters = new Set(battle.standing.filter(isDrifting).map(({ from }) => from));
  for (let round = 1; round <= Math.min(longest, rounds); round++) {
    for (const one of battle.standing) one.caught = undefined;
    for (const id of casters) {
      const caster = fighterOf(battle, id);
      if (caster) beats.push(...driftStanding(battle, caster, draw));
    }
  }
  return [...beats, ...ageStanding(battle, rounds), ...leftBehind(battle), ...settleStanding(battle, draw)];
}

/**
 * What comes of having walked with no fight on: what is over on somebody as they move ends, and the spells left on the
 * ground do what they do to those who came into them.
 */
export function strollInto(battle: Battle, strolled: readonly Strolled[], draw: Draw): Beat[] {
  const bared = strolled.flatMap(({ fighter }) => unmaskByMoving(fighter));
  for (const { fighter } of strolled) fighter.afresh = undefined;
  if (battle.standing.length < 1) return [...bared, ...trailBehind(battle), ...untieCalled(battle)];
  for (const one of battle.standing) one.caught = undefined;
  return [
    ...bared,
    ...strolled.flatMap(({ fighter, from }) => enterStanding(battle, fighter, { at: from, up: fighter.up }, draw)),
    ...settleStanding(battle, draw),
  ];
}

/** How far from the ground a spell lies on nobody has to be for it to do nothing in a fight, in feet. */
const OUT_OF_IT_FEET = 60;

/**
 * Whether what a creature concentrates on does nothing in the fight as it stands: it left something on the ground, and
 * nobody is anywhere near that, as where it lies in a room fought in before.
 */
export function holdsForNothing(battle: Battle, fighter: Fighter): boolean {
  const left = battle.standing.filter(({ held, from }) => held === true && from === fighter.id);
  if (left.length < 1) return false;
  const { grid } = battle.ground;
  const isNear = (cells: readonly number[]): boolean =>
    battle.fighters.some(
      (one) => isUp(one) && cells.some((at) => feetBetween(grid, one, { at, span: 1 }) <= OUT_OF_IT_FEET)
    );
  return left.every(({ cells }) => cells !== undefined && !isNear(cells));
}

/**
 * What of the spells left goes on with those who go to another place: what goes about with somebody, and nothing else,
 * as a wall, a way opened or force that shuts somewhere in.
 */
export function goneAlong(standing: readonly StandingSpell[]): StandingSpell[] {
  return standing.filter(
    ({ cells, wall, passage, shell, carried }) => carried !== undefined || !(cells ?? wall ?? passage ?? shell)
  );
}
