import type { Creature } from '@axe/domain/rules5e/rules-data';

/** What the hit dice one has spent are counted under. */
export const HIT_DICE = 'hitDice';

/** The dice of eight sides, which those that nothing tells the kind of are taken to have been first. */
const USUAL_SIDES = 8;

/** So many hit dice of so many sides. */
export interface HitDiceOfKind {
  readonly sides: number;
  readonly count: number;
}

/** The hit dice a creature has, those of each number of sides, the most sides first, as its book writes them. */
export function hitDiceKinds({
  hitDice,
  cr,
  hitDiceMany,
}: Pick<Creature, 'hitDice' | 'cr' | 'hitDiceMany'>): HitDiceOfKind[] {
  const kinds = [...hitDice.matchAll(/(\d+)d(\d+)/g)].map(([, count, sides]) => ({
    sides: Number(sides),
    count: Number(count),
  }));
  if (kinds.length > 1) return kinds.sort((a, b) => b.sides - a.sides);
  const [{ sides, count } = { sides: USUAL_SIDES, count: cr }] = kinds;
  return [{ sides, count: hitDiceMany ?? count }];
}

/** How many hit dice a creature has in all: as many as its hit points are thrown with, which one of a level has one a level of. */
export function hitDiceOf(creature: Pick<Creature, 'hitDice' | 'cr' | 'hitDiceMany'>): number {
  return hitDiceKinds(creature).reduce((sum, { count }) => sum + count, 0);
}

type Used = Readonly<Record<string, number>>;

/** What the hit dice of so many sides one has spent are counted under, for one who has some of more than one kind. */
function kindKey(sides: number): string {
  return `${HIT_DICE}:d${sides}`;
}

/** How many hit dice of each kind a creature has left by what it has used, those that are gone taken for the usual kind. */
export function hitDiceLeftOf(creature: Pick<Creature, 'hitDice' | 'cr' | 'hitDiceMany'>, used: Used): HitDiceOfKind[] {
  const kinds = hitDiceKinds(creature);
  const all = used[HIT_DICE] ?? 0;
  if (kinds.length < 2)
    return kinds.map(({ sides, count }) => ({ sides, count: Math.max(0, Math.floor(count) - all) }));
  const left = kinds.map(({ sides, count }) => ({ sides, count: Math.max(0, count - (used[kindKey(sides)] ?? 0)) }));
  let untold = Math.max(0, all - kinds.reduce((sum, { sides }) => sum + (used[kindKey(sides)] ?? 0), 0));
  const order = [...left].sort(
    (a, b) => Number(b.sides === USUAL_SIDES) - Number(a.sides === USUAL_SIDES) || a.sides - b.sides
  );
  for (const kind of order) {
    const taken = Math.min(untold, kind.count);
    kind.count -= taken;
    untold -= taken;
  }
  return left;
}

/** Counts one hit die of so many sides off what a creature has. */
export function spendHitDie(
  creature: Pick<Creature, 'hitDice' | 'cr' | 'hitDiceMany'>,
  used: Record<string, number>,
  sides: number
): void {
  used[HIT_DICE] = (used[HIT_DICE] ?? 0) + 1;
  if (hitDiceKinds(creature).length > 1) used[kindKey(sides)] = (used[kindKey(sides)] ?? 0) + 1;
}

/** What is spent yet of the hit dice of a creature that has so many of them back, those of the most sides first. */
export function hitDiceSpentAfter(
  creature: Pick<Creature, 'hitDice' | 'cr' | 'hitDiceMany'>,
  used: Used,
  back: number
): Record<string, number> {
  const kinds = hitDiceKinds(creature);
  const left = Math.max(0, (used[HIT_DICE] ?? 0) - back);
  if (left < 1) return {};
  if (kinds.length < 2) return { [HIT_DICE]: left };
  const had = hitDiceLeftOf(creature, used);
  let coming = back;
  const spent = kinds.map(({ sides, count }, at) => {
    const gone = count - had[at].count;
    const comes = Math.min(coming, gone);
    coming -= comes;
    return [kindKey(sides), gone - comes] as const;
  });
  return { [HIT_DICE]: left, ...Object.fromEntries(spent.filter(([, count]) => count > 0)) };
}
