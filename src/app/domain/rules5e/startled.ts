import { react } from '@axe/domain/rules5e/answering';
import { type AskAbout, decides } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { foesOf, isUp, takeReaction } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween, type Footing } from '@axe/domain/rules5e/battle-ground';
import { optionOfCast, reactionSpells } from '@axe/domain/rules5e/blows';
import { canSee, canSeeAt } from '@axe/domain/rules5e/conditions';
import { cryOut } from '@axe/domain/rules5e/cries';
import { goOff, waysOff } from '@axe/domain/rules5e/going';
import type { Spell } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { enterWhereMoved } from '@axe/domain/rules5e/standing-spells';
import { optionOfReaction, reactionOf, spendOn } from '@axe/domain/rules5e/stood-by';
import { mayStepTo, stepTo } from '@axe/domain/rules5e/walking';

/**
 * What those near do with their reactions as somebody ends a move, or a piece of it: cry out at them (see `cryOut`), or
 * come after them (see `pursue`).
 */
export function endedMove(battle: Battle, mover: Fighter, draw: Draw): Beat[] {
  if (!isUp(mover)) return [];
  return [...cryOut(battle, { who: mover }), ...battle.fighters.flatMap((one) => pursue(battle, one, mover, draw))];
}

/**
 * Has a creature teleport after another that ended a move in its sight, near enough and with somewhere near that one to
 * come to. One left to itself goes after an enemy none of its side has come up to it for: one farther off than it would
 * land, and with no other enemy as near to it.
 */
function pursue(battle: Battle, fighter: Fighter, mover: Fighter, draw: Draw): Beat[] {
  const found = fighter === mover || !isUp(fighter) ? undefined : reactionOf(fighter, 'pursue');
  if (!found || !canSee(battle, fighter, mover)) return [];
  const { action, reacting } = found;
  const { grid } = battle.ground;
  const distance = (fighter.creature.actions ?? []).flatMap((one) =>
    one.kind === 'step' && one.name === reacting.by ? [one.distance ?? 0] : []
  )[0];
  if (distance === undefined || feetBetween(grid, fighter, mover) > reacting.feet) return [];
  const spot = (at: number): Footing => ({ at, span: fighter.span });
  const off = (at: number): number => feetBetween(grid, spot(at), mover);
  const cells = [...battle.ground.cells.keys()]
    .filter((at) => off(at) <= reacting.within && mayStepTo(battle, fighter, at, distance))
    .filter((at) => canSeeAt(battle, fighter, spot(at)))
    .sort((a, b) => off(a) - off(b) || feetBetween(grid, fighter, spot(a)) - feetBetween(grid, fighter, spot(b)));
  if (cells.length < 1) return [];
  const isWorth = (): boolean =>
    mover.side !== fighter.side &&
    foesOf(battle, fighter).every((foe) => feetBetween(grid, fighter, foe) > reacting.within);
  const about: AskAbout = { is: 'stops', who: mover.id };
  if (!decides(battle, fighter, about, optionOfReaction(fighter, action), isWorth)) return [];
  const beats = [spendOn(fighter, action, [mover.id]), ...stepTo(battle, fighter, cells[0], draw)];
  return [...beats, ...enterWhereMoved(battle, beats, draw)];
}

/**
 * What a creature lets out about itself with its reaction to something that is done (see `Spell.setOff`), and then goes
 * where that lets it: one left to itself lets it out at an enemy, and goes as far from all of those as it gets.
 */
export function letOut(
  battle: Battle,
  fighter: Fighter,
  setOff: NonNullable<Spell['setOff']>,
  about: AskAbout,
  draw: Draw
): Beat[] {
  if (!isUp(fighter)) return [];
  const [use] = reactionSpells(battle, fighter, (spell) => spell.setOff === setOff);
  if (!use) return [];
  const by = battle.fighters.find(({ id }) => id === about.who);
  if (!decides(battle, fighter, about, optionOfCast(use), () => by?.side !== fighter.side)) return [];
  takeReaction(fighter);
  const beats = react(battle, fighter, use, { at: fighter.at }, draw);
  const { onward } = use.cast.spell;
  if (!onward || !isUp(fighter)) return beats;
  const foes = foesOf(battle, fighter);
  const away = (at: number): number =>
    Math.min(...foes.map((foe) => feetBetween(battle.ground.grid, { at, span: fighter.span }, foe)));
  const [to] = [...waysOff(battle, fighter, onward).keys()].sort((a, b) => away(b) - away(a));
  if (to === undefined || away(to) <= away(fighter.at)) return beats;
  return [...beats, ...goOff(battle, fighter, use.action.name, onward, to, draw)];
}

/** What those beside somebody who ends a turn let out at that (see `letOut`). */
export function endedBeside(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  if (!isUp(fighter)) return [];
  const { grid } = battle.ground;
  return battle.fighters.flatMap((one) =>
    one === fighter || feetBetween(grid, one, fighter) > FEET_A_CELL
      ? []
      : letOut(battle, one, 'endsBeside', { is: 'stops', who: fighter.id }, draw)
  );
}
