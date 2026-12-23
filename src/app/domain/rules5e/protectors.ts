import { type Battle, type Fighter, homeOf } from '@axe/domain/rules5e/battle';
import type { CreatureTrait } from '@axe/domain/rules5e/rules-data';

/** The trait of somebody whose book keeps those whose names are in it on their feet, and how many it has room for. */
export interface NamesKept {
  readonly trait: CreatureTrait;
  readonly most: number;
}

/** What of somebody keeps those named in its book on their feet (see `CreatureTrait.keepsNamed`), where it has that. */
export function namesKeptBy({ creature }: Fighter): NamesKept | undefined {
  const trait = creature.traits?.find(({ keepsNamed }) => keepsNamed !== undefined);
  return trait && { trait, most: trait.keepsNamed! };
}

/**
 * Those whose names are in the book of somebody: whom it was said to hold, or, where nobody ever said, as many of its
 * party as it has room for, those that take the least to bring down first.
 */
export function namesIn({ fighters }: Pick<Battle, 'fighters'>, by: Fighter): string[] {
  const { most } = namesKeptBy(by) ?? { most: 0 };
  if (by.named) return by.named.slice(0, most);
  return fighters
    .filter((one) => homeOf(one) === homeOf(by) && !one.called)
    .sort((a, b) => a.maxHp - b.maxHp)
    .slice(0, most)
    .map(({ id }) => id);
}

/** Has somebody write a name into its book, or take it out of that; whether anything came of it. */
export function writeName(battle: Pick<Battle, 'fighters'>, by: Fighter, id: string): boolean {
  const kept = namesKeptBy(by);
  const names = namesIn(battle, by);
  const isIn = names.includes(id);
  const one = battle.fighters.find((each) => each.id === id);
  if (!kept || (!isIn && (names.length >= kept.most || !one || homeOf(one) !== homeOf(by)))) return false;
  by.named = isIn ? names.filter((each) => each !== id) : [...names, id];
  return true;
}

/**
 * Whose book keeps somebody on its feet as things stand, and by what: one that has done so for nobody since its rest.
 */
export function keeperOf(battle: Battle, target: Fighter): { by: Fighter; trait: CreatureTrait } | undefined {
  for (const by of battle.fighters) {
    const kept = by.dead ? undefined : namesKeptBy(by);
    if (kept && !by.used[kept.trait.name] && namesIn(battle, by).includes(target.id)) return { by, trait: kept.trait };
  }
  return undefined;
}
