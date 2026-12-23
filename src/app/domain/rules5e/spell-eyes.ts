import { type Battle, type Fighter, homeOf, type StandingSpell } from '@axe/domain/rules5e/battle';
import { feetBetween, type Footing, footprintOf, GROUND, groundIs, hasSight } from '@axe/domain/rules5e/battle-ground';
import { isUnfound } from '@axe/domain/rules5e/closed-minds';
import { cellsWithin } from '@axe/domain/rules5e/light-sources';

/** How far past what its party has seen an eye may be put, in feet: behind a door, or around a corner. */
const PAST_KNOWN_FEET = 10;

/**
 * Whether an eye may be put on a cell by one who sees by it from afar (see `Spell.eye`): on open ground its party has
 * been to or seen, or no farther past that than the other side of a door or of a corner.
 */
export function mayWatchFrom({ ground, floor }: Battle, at: number): boolean {
  if (at < 0 || at >= ground.cells.length || groundIs(ground, at, GROUND.solid)) return false;
  if (!floor || floor.isKnown(at)) return true;
  return cellsWithin(ground.grid, { at, span: 1 }, PAST_KNOWN_FEET).some((cell) => floor.isKnown(cell));
}

/** An eye a spell sees by, the cell it is at, and whose it is and by which spell. */
export interface SpellEye {
  readonly at: number;
  readonly eye: StandingSpell['eye'] & {};
  readonly by: string;
  readonly name: string;
}

/** The eyes the spells of a party see by. */
export function eyesOf({ standing, fighters }: Battle): SpellEye[] {
  return standing.flatMap(({ eye, centre, from, spell: name }) => {
    const caster = fighters.find(({ id }) => id === from);
    return eye && centre !== undefined && caster && homeOf(caster) === 'party'
      ? [{ at: centre, eye, by: from, name }]
      : [];
  });
}

/**
 * Whether an eye of the party's spells has somebody in sight, by its darkvision where they stand in the dark; which
 * none has that no such spell watches (see `isUnfound`).
 */
export function isWatched(battle: Battle, who: Fighter | Footing): boolean {
  const { ground } = battle;
  const isKept = (eye: SpellEye): boolean => 'effects' in who && isUnfound(battle, who, eye, ['sight']);
  const isDark = footprintOf(ground.grid, who).every((cell) => groundIs(ground, cell, GROUND.dark));
  return eyesOf(battle).some((one) => {
    const { at, eye } = one;
    const { dark = 0 } = eye;
    const spot = { at, span: 1 };
    return !isKept(one) && hasSight(ground, spot, who) && (!isDark || feetBetween(ground.grid, spot, who) <= dark);
  });
}
