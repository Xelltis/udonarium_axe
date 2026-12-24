import type { Battle, StandingSpell } from '@axe/domain/rules5e/battle';
import { type Spell, spellInWay } from '@axe/domain/rules5e/rules-data';

/** Whether what a spell left holds water apart still, for it to run back as that ends. */
function parts(spellOf: Battle['spellOf'], { spell, way, refill }: StandingSpell): boolean {
  const found: Spell | undefined = refill ? undefined : spellOf(spell);
  return found !== undefined && spellInWay(found, way).tide?.does === 'parts';
}

/**
 * What the spells that held water apart, and do so no more, leave where they did: a trench the water fills again over
 * the next round, a share of it with each of so many turns, which is of no spell any more.
 */
export function trenchesLeft(
  spellOf: Battle['spellOf'],
  gone: readonly StandingSpell[],
  turns: number
): StandingSpell[] {
  return gone
    .filter((one) => one.cells && parts(spellOf, one))
    .map(({ spell, from, way, cells, level, dc, bonus, plus }) => ({
      spell,
      from,
      way,
      cells: [...cells!],
      level,
      dc,
      bonus,
      plus,
      turns: 2,
      forGood: true as const,
      refill: { done: 0, of: Math.max(1, turns) },
    }));
}

/** How much of the water there is in a trench by now stands in it again, as a share of all of it. */
export function filledShare({ refill }: Pick<StandingSpell, 'refill'>): number {
  return refill ? Math.min(1, refill.done / refill.of) : 0;
}

/** Has the water run back for a turn into the trenches spells have left, those now full being trenches no more. */
export function fillTrenches(battle: Battle): void {
  if (!battle.standing.some(({ refill }) => refill)) return;
  for (const { refill } of battle.standing) if (refill) refill.done++;
  battle.standing = battle.standing.filter(({ refill }) => !refill || refill.done < refill.of);
}
