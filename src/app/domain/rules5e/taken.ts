import type { DamageKind } from '@axe/domain/rules5e/rules-data';

/** What somebody has about damage of a kind: nothing of it does it harm, or it is halved, or doubled, or both. */
export interface Taken {
  readonly none?: boolean;
  readonly half?: boolean;
  readonly twice?: boolean;
}

/** How what became of a damage is told of: none taken, half, twice, or half of it twice. */
export type TakenAs = 'none' | 'half' | 'twice' | 'both';

/**
 * How much is taken of so much damage: resistance halves it, rounded down, before vulnerability doubles what that
 * leaves, so that 23 comes to 22 where both are there.
 */
export function amountTaken({ none, half, twice }: Taken, amount: number): number {
  if (none) return 0;
  const left = Math.floor(half ? amount / 2 : amount);
  return twice ? left * 2 : left;
}

/** The share of damage that is taken on the whole, for reckoning with averages. */
export function shareTaken({ none, half, twice }: Taken): 0 | 0.5 | 1 | 2 {
  if (none) return 0;
  if (half && twice) return 1;
  return twice ? 2 : half ? 0.5 : 1;
}

/** How a kind of damage is told to have been taken, where it is not as it came. */
export function takenAs({ none, half, twice }: Taken): TakenAs | undefined {
  if (none) return 'none';
  if (half && twice) return 'both';
  return twice ? 'twice' : half ? 'half' : undefined;
}

/**
 * Takes the parts of one damage in turn, all those of a kind taken alike as one: what each adds to what is taken of
 * them, so that two halves of a kind are not each rounded down.
 */
export function takingInTurn(): (how: Taken, type: DamageKind, amount: number) => number {
  const come = new Map<string, number>();
  return (how, type, amount) => {
    const kind = `${type}/${takenAs(how)}`;
    const before = come.get(kind) ?? 0;
    come.set(kind, before + amount);
    return amountTaken(how, before + amount) - amountTaken(how, before);
  };
}
