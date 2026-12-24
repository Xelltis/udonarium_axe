import { type AskOption, decide } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { fighterOf, flies, friendsOf, isUp, othersAbout } from '@axe/domain/rules5e/battle';
import { feetBetween, footprintOf, hasRoom } from '@axe/domain/rules5e/battle-ground';
import { bringBack } from '@axe/domain/rules5e/conditions';

/**
 * Has one taken out of the fight come back where whoever took it out has it (see `HitEffect.backWithin`): at any space
 * with room for it that nobody stands in, within so many feet of that one, which picks as far from the friends of the
 * one coming back as there is where it is left to itself. One whose taker is gone comes back as anybody does.
 */
export function comeBackNear(battle: Battle, fighter: Fighter, { from, back }: EffectOn): Beat[] {
  const by = fighterOf(battle, from);
  if (!back || !by || by.dead || by.gone) return bringBack(battle, fighter);
  const cells = cellsNear(battle, by, fighter, back.within);
  const { at: was } = fighter;
  const about = { is: 'comesBack', who: by.id, at: fighter.id, name: back.name } as const;
  const options = cells.map((cell): AskOption => ({ id: `${cell}`, name: back.name, cell }));
  const picked =
    cells.length > 0 ? decide(battle, by, about, options, () => `${loneliest(battle, by, fighter, cells)}`) : '';
  fighter.at = cells.find((cell) => `${cell}` === picked) ?? was;
  const beats = bringBack(battle, fighter);
  if (beats.length < 1) fighter.at = was;
  return beats.length < 1 || fighter.at === was
    ? beats
    : [...beats, { is: 'walk', who: fighter.id, way: [was, fighter.at], feet: 0, how: 'out' }];
}

/** The cells a fighter may be put at within so many feet of another, with room for it and nobody there. */
function cellsNear(battle: Battle, by: Fighter, fighter: Fighter, feet: number): number[] {
  const { ground } = battle;
  const { grid } = ground;
  const taken = new Set(othersAbout(battle, fighter).flatMap((one) => footprintOf(grid, one)));
  return Array.from({ length: grid.cols * grid.rows }, (_, at) => at).filter((at) => {
    const spot = { at, span: fighter.span };
    if (feetBetween(grid, by, spot) > feet || !hasRoom(ground, spot, flies(fighter))) return false;
    return !footprintOf(grid, spot).some((cell) => taken.has(cell));
  });
}

/** Of some cells the one farthest from the friends of a fighter that are up, and of those the farthest from another. */
function loneliest(battle: Battle, by: Fighter, fighter: Fighter, cells: readonly number[]): number {
  const { grid } = battle.ground;
  const friends = friendsOf(battle, fighter).filter((one) => one !== fighter && isUp(one));
  const feetTo = (one: Fighter, at: number): number => feetBetween(grid, one, { at, span: fighter.span });
  const alone = (at: number): number => Math.min(1000, ...friends.map((one) => feetTo(one, at)));
  return [...cells].sort((a, b) => alone(b) - alone(a) || feetTo(by, b) - feetTo(by, a) || a - b)[0];
}
