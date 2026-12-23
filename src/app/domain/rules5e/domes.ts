import { type Battle, type Fighter, fighterOf, isHere, type StandingSpell } from '@axe/domain/rules5e/battle';
import { cellsOfArea, type Footing, footprintOf } from '@axe/domain/rules5e/battle-ground';
import { CREATURE_SIZES, type Spell } from '@axe/domain/rules5e/rules-data';

/** How many besides its caster are in a dome at the most, and how large each of them is, by the older rules. */
const MOST_BESIDES = 9;
const LARGEST = 'medium';

/** The seconds a round of a spell that is left on the floor lasts. */
const ROUND_S = 6;

/** What makes a party safe as it rests: a dome nobody else comes into, or a dwelling out of the world. */
export type Shelter = 'dome' | 'dwelling';

/** The cells of the area a spell put about its caster is to stay on. */
function cellsAbout({ ground }: Battle, caster: Footing, { area }: Spell): Set<number> {
  const own = footprintOf(ground.grid, caster);
  return new Set(area ? [...own, ...cellsOfArea(ground, area, caster, caster.at)] : own);
}

/** Those standing, with any of their space, on some cells. */
function thoseOn({ fighters, ground: { grid } }: Battle, cells: ReadonlySet<number>): Fighter[] {
  return fighters.filter((one) => isHere(one) && footprintOf(grid, one).some((cell) => cells.has(cell)));
}

/**
 * Whether a dome may be put up about a caster (see `Spell.dome`), which is all or nothing: by the older rules with no
 * more in it than it holds, none of them larger than those it is made for; and by the newer with nobody half out of it.
 */
export function mayRaiseDome(battle: Battle, caster: Fighter, spell: Spell): boolean {
  const cells = cellsAbout(battle, caster, spell);
  const those = thoseOn(battle, cells).filter((one) => one !== caster);
  if (battle.edition === '5.2.1') {
    return those.every((one) => footprintOf(battle.ground.grid, one).every((cell) => cells.has(cell)));
  }
  const sizeOf = ({ creature: { size } }: Fighter): number => CREATURE_SIZES.indexOf(size);
  return those.length <= MOST_BESIDES && those.every((one) => sizeOf(one) <= CREATURE_SIZES.indexOf(LARGEST));
}

/** Those a dome lets go in and out of it from then on: whoever is in it as it is put up. */
export function admittedInto(battle: Battle, cells: readonly number[]): string[] {
  return thoseOn(battle, new Set(cells)).map(({ id }) => id);
}

/** The domes left that keep somebody from going into them, or out of them. */
export function domesShutTo(battle: Battle, { id }: Pick<Fighter, 'id'>): StandingSpell[] {
  return battle.standing.filter((one) => battle.spellOf(one.spell)?.dome && !one.admits?.includes(id));
}

/** Whether a dome that lets nothing of somebody through is between them and another. */
export function isShutByDome(battle: Battle, by: Fighter, target: Footing): boolean {
  const { grid } = battle.ground;
  return domesShutTo(battle, by).some(({ cells = [] }) => {
    const [from, to] = [by, target].map((one) => footprintOf(grid, one).some((cell) => cells.includes(cell)));
    return from !== to;
  });
}

/** Whether a place is in a dome one who looks at it is outside of, which nobody sees into, and everybody out of. */
export function isHiddenByDome(battle: Battle, looker: Footing, spot: Footing): boolean {
  const { grid } = battle.ground;
  const isIn = ({ cells = [] }: StandingSpell, one: Footing): boolean =>
    footprintOf(grid, one).some((cell) => cells.includes(cell));
  return battle.standing.some((one) => battle.spellOf(one.spell)?.dome && isIn(one, spot) && !isIn(one, looker));
}

/** The domes whose casters have gone out of them, which ends them. */
export function domesLeft(battle: Battle): StandingSpell[] {
  const { grid } = battle.ground;
  return battle.standing.filter(({ spell, from, cells = [] }) => {
    if (!battle.spellOf(spell)?.dome) return false;
    const caster = fighterOf(battle, from);
    return !caster || !isHere(caster) || !footprintOf(grid, caster).some((cell) => cells.includes(cell));
  });
}

/** What shelters a party at rest (see `shelterOf`): by which spell, and for how many seconds from now on. */
export interface Sheltering {
  readonly as: Shelter;
  readonly spell: string;
  readonly seconds: number;
}

/**
 * What shelters a party that rests where it is, the longest of what does: a dwelling open to it, or a dome all of it is
 * in; nothing where there is neither.
 */
export function shelterOf(battle: Battle, party: readonly Fighter[]): Sheltering | undefined {
  const { grid } = battle.ground;
  const here = party.filter(isHere);
  const isIn = (cells: readonly number[], one: Fighter): boolean =>
    footprintOf(grid, one).every((cell) => cells.includes(cell));
  const found = battle.standing.flatMap(({ spell, turns, cells = [], dwelling }): Sheltering[] => {
    const seconds = turns * ROUND_S;
    if (dwelling) return [{ as: 'dwelling', spell, seconds }];
    const isDome = battle.spellOf(spell)?.dome && here.length > 0 && here.every((one) => isIn(cells, one));
    return isDome ? [{ as: 'dome', spell, seconds }] : [];
  });
  return found.sort((one, other) => other.seconds - one.seconds)[0];
}
