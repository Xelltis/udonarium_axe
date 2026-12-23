import type { Battle, Beat, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { fighterOf, othersAbout } from '@axe/domain/rules5e/battle';
import { feetBetween, footprintOf, hasRoom, isUnshut } from '@axe/domain/rules5e/battle-ground';
import { canSeeAt } from '@axe/domain/rules5e/conditions';
import { endSpell } from '@axe/domain/rules5e/save-holds';
import { cellsOfStanding } from '@axe/domain/rules5e/standing-spells';
import { cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';

/** Whether a creature is under a condition an area a spell left laid on it, so that the area has hold of it. */
export function isHeldIn({ spell, from }: StandingSpell, { effects }: Pick<Fighter, 'effects'>): boolean {
  return effects.some((one) => one.name === spell && one.from === from && one.condition !== undefined);
}

/**
 * Takes those an area has hold of along with it as its middle goes from a cell to another (see `StaysAsked.carries`):
 * each as far and the same way, where there is room for it there; one that has none stays where it was.
 */
export function carryAlong(battle: Battle, standing: StandingSpell, from: number, to: number): Beat[] {
  const { grid } = battle.ground;
  const across = (to % grid.cols) - (from % grid.cols);
  const down = Math.floor(to / grid.cols) - Math.floor(from / grid.cols);
  const ahead = ({ at }: Fighter): number => (at % grid.cols) * across + Math.floor(at / grid.cols) * down;
  const held = battle.fighters
    .filter((one) => !one.gone && isHeldIn(standing, one))
    .sort((one, other) => ahead(other) - ahead(one));
  return held.flatMap((one): Beat[] => {
    const was = one.at;
    if (!shiftAlong(battle, one, across, down)) return [];
    return [{ is: 'walk', who: one.id, way: [was, one.at], feet: 0, how: 'along' }];
  });
}

/** Has somebody be so many cells across and down the board from where it is, where there is room for it there. */
export function shiftAlong(battle: Battle, one: Fighter, across: number, down: number): boolean {
  const { ground } = battle;
  const { grid } = ground;
  const at = cellIndexOf(grid, (one.at % grid.cols) + across, Math.floor(one.at / grid.cols) + down);
  const spot = { at, span: one.span };
  if (at < 0 || !hasRoom(ground, spot) || !isUnshut(ground, one, spot)) return false;
  const taken = new Set(othersAbout(battle, one).flatMap((other) => footprintOf(grid, other)));
  if (footprintOf(grid, spot).some((cell) => taken.has(cell))) return false;
  one.at = at;
  return true;
}

/**
 * Ends what lasts only while its caster sees it (see `StaysAsked.inSight`), where that one sees none of it any more, and
 * what its caster may be but so far from (see `StaysAsked.tether`), where that one is farther.
 */
export function loseSight(battle: Battle): Beat[] {
  return [...battle.standing].flatMap((standing): Beat[] => {
    const caster = fighterOf(battle, standing.from);
    const { inSight, tether } = battle.spellOf(standing.spell)?.stays ?? {};
    if (!caster || (!inSight && tether === undefined)) return [];
    const sees = (): boolean =>
      [...cellsOfStanding(battle, standing)].some((at) => canSeeAt(battle, caster, { at, span: 1 }));
    const middle = { at: standing.centre ?? caster.at, span: 1 };
    const isFar = tether !== undefined && feetBetween(battle.ground.grid, caster, middle) > tether;
    if (!isFar && (!inSight || sees())) return [];
    const over: Beat = { is: 'fade', who: caster.id, spell: standing.spell };
    return [over, ...endSpell(battle, caster.id, standing.spell, standing)];
  });
}
