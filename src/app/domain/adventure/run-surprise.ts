import { seededRandom, seedOf } from '@axe/core/util/seeded-random';
import type { AdventureZone } from '@axe/domain/adventure/adventure-zone';
import { isTooHard, levelOf } from '@axe/domain/adventure/run-snares';
import type { OpenedKind, RunThing } from '@axe/domain/adventure/run-things';
import { type BattleGround, footprintOf, hasRoom, reachOf } from '@axe/domain/rules5e/battle-ground';
import { budgetOf, pickEncounter } from '@axe/domain/rules5e/encounter';
import { sizeMet } from '@axe/domain/rules5e/own-shapes';
import { CELLS_OF_SIZE, type Creature, type RulesEdition } from '@axe/domain/rules5e/rules-data';

/** What may wait in something besides what it holds: a needle in its lock, or somebody in it. */
export type Surprise = 'needle' | 'ambush';

/** How likely each is to wait in a thing of a kind; in what is not here nothing ever does. */
const ODDS: Partial<Readonly<Record<OpenedKind, Readonly<Record<Surprise, number>>>>> = {
  treasureChest: { needle: 0.06, ambush: 0.04 },
  sarcophagus: { needle: 0.05, ambush: 0.15 },
  coffin: { needle: 0, ambush: 0.15 },
};

/** Whether a needle may wait in the lock of a thing of a kind for whoever opens it. */
export function mayHoldNeedle(kind: string | undefined): boolean {
  return Object.entries(ODDS).some(([one, { needle }]) => one === kind && needle > 0);
}

/** The thing a monster takes the shape of, which is met in its place and not beside it. */
const SHAPED_AS_A_CHEST = 'mimic';

/** Of what an easy fight is worth, how much lies in a coffin, and how many at the most. */
const COFFIN_SHARE = 0.5;
const MOST_IN_A_COFFIN = 2;

/** A thing to be opened, and where. */
export interface SurpriseAsked {
  readonly thing: Pick<RunThing, 'id'> & { readonly kind: OpenedKind };
  readonly floor: number;
  readonly seed: number;
  /** How many traps a floor is set with: where none are asked for, nothing waits in anything either. */
  readonly traps: number;
  readonly edition: RulesEdition;
  /** The levels of the party. */
  readonly levels: readonly number[];
}

/**
 * What waits in a thing as it is opened, or null for nothing. It is worked out only then, as what it holds is,
 * so that nothing the seats share tells of it, and comes to the same each time.
 */
export function surpriseIn({ thing, floor, seed, traps, edition, levels }: SurpriseAsked): Surprise | null {
  const odds = ODDS[thing.kind];
  if (!odds || traps < 1) return null;
  const drawn = seededRandom(seedOf(`${seed}/${floor}/${thing.id}/surprise`))();
  if (drawn < odds.needle) return isTooHard(edition, 'needle', levelOf(levels)) ? null : 'needle';
  return drawn < odds.needle + odds.ambush ? 'ambush' : null;
}

/**
 * Who waits in a thing, nobody where none of the monsters would and is a match for the party: the dead in a
 * coffin, and for a chest what only looks like one.
 */
export function lurkersIn(
  { thing, floor, seed, levels }: SurpriseAsked,
  { monsters, zone }: { monsters: readonly Creature[]; zone: AdventureZone }
): Creature[] {
  const draw = seededRandom(seedOf(`${seed}/${floor}/${thing.id}/lurkers`));
  const isChest = thing.kind === 'treasureChest';
  const budget = isChest ? budgetOf(levels, 'high') : budgetOf(levels, 'low') * COFFIN_SHARE;
  return pickEncounter(
    monsters,
    {
      budget,
      levels,
      types: isChest ? [] : zone.types.filter((type) => type === 'undead'),
      also: isChest ? [SHAPED_AS_A_CHEST] : [],
      span: 1,
      most: isChest ? 1 : MOST_IN_A_COFFIN,
      boss: false,
    },
    draw
  );
}

/** The cells those who come out of a thing stand on, each as near it as there is room, fewer where there is none. */
export function standsBeside(
  ground: BattleGround,
  { x, y, w, h }: Pick<RunThing, 'x' | 'y' | 'w' | 'h'>,
  from: number,
  taken: ReadonlySet<number>,
  lurkers: readonly Creature[]
): { creature: Creature; at: number; span: number }[] {
  const { grid } = ground;
  const { feet } = reachOf(ground, { at: from, span: 1 }, Infinity);
  const free = new Set([...feet.keys()].filter((cell) => feet[cell] < Infinity && !taken.has(cell)));
  const far = (cell: number): number =>
    Math.hypot((cell % grid.cols) - (x + (w - 1) / 2), Math.floor(cell / grid.cols) - (y + (h - 1) / 2));
  return lurkers.flatMap((creature) => {
    const span = CELLS_OF_SIZE[sizeMet(creature)];
    const fits = (at: number): boolean =>
      hasRoom(ground, { at, span }) && footprintOf(grid, { at, span }).every((cell) => free.has(cell));
    const [at] = [...free].filter(fits).sort((a, b) => far(a) - far(b) || a - b);
    if (at === undefined) return [];
    for (const cell of footprintOf(grid, { at, span })) free.delete(cell);
    return [{ creature, at, span }];
  });
}
