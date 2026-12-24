import type { Battle, StandingSpell } from '@axe/domain/rules5e/battle';
import { spellLeft } from '@axe/domain/rules5e/battle';
import { type Footing, footprintOf } from '@axe/domain/rules5e/battle-ground';
import type { SanctumWard } from '@axe/domain/rules5e/rules-data';

/** The places left that keep something of a kind from going over their edge (see `Spell.sanctum`). */
function sanctumsFor({ standing, spellOf }: Battle, ward: SanctumWard): StandingSpell[] {
  if (standing.length < 1) return [];
  return standing.filter((one) => spellLeft(spellOf, one)?.sanctum?.includes(ward));
}

/** Whether a space is in a place left. */
function isIn({ ground: { grid } }: Battle, { cells = [] }: StandingSpell, spot: Footing): boolean {
  return footprintOf(grid, spot).some((cell) => cells.includes(cell));
}

/**
 * The place left whose edge lies between two spaces, one in it and the other not, that lets nothing of a kind over it;
 * nothing where there is none. A space that is on no plane here is out of all of them.
 */
export function sanctumBetween(
  battle: Battle,
  ward: SanctumWard,
  from: Footing | null,
  to: Footing | null
): StandingSpell | undefined {
  return sanctumsFor(battle, ward).find((one) => {
    const [before, after] = [from, to].map((spot) => spot !== null && isIn(battle, one, spot));
    return before !== after;
  });
}

/** Whether a space is in a place left that keeps something of a kind out. */
export function isInSanctum(battle: Battle, ward: SanctumWard, spot: Footing): boolean {
  return sanctumsFor(battle, ward).some((one) => isIn(battle, one, spot));
}
