import type { BendWay, Creature, CreatureTrait } from '@axe/domain/rules5e/rules-data';

/** What the sorcerers of the books bend their spells with. */
export const BENDING_POOL = 'Sorcery Points';

/** What each way costs by the newer rules, where it is more than a point. */
const COSTS: Partial<Record<BendWay, number>> = { heightened: 2, quickened: 2 };

/** What lets a creature bend its spells one way. */
export function bendingTrait(way: BendWay, uses: number | 'level' = COSTS[way] ?? 1): CreatureTrait {
  return {
    name: `${way}`,
    text: '',
    bends: { way, pool: BENDING_POOL, uses },
    ...(way === 'seeking'
      ? {
          pool: BENDING_POOL,
          mends: [{ tests: ['attack'], how: 'again', oneDie: true, spells: true } as const],
        }
      : {}),
  };
}

/** A creature that bends its spells some ways and no others, with what it has to pay for it. */
export function bendsBy(me: Creature, ...ways: readonly BendWay[]): Creature {
  const others = (me.traits ?? []).filter(({ bends }) => !bends);
  return { ...me, traits: [...others, ...ways.map((way) => bendingTrait(way))] };
}
