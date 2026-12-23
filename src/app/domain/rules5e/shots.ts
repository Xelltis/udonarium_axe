/** How many of the shots of a spell, its rays or its darts, go at each of those they are shared out among, by id. */
export type ShotsShared = ReadonlyMap<string, number>;

/** So little that it only tells two sharings apart that come to the same. */
const HARDLY = 1e-6;

/**
 * How many of so many shots go at one of those they are aimed at: they go at those named one after another, in the
 * order they are named and round again, somebody named more than once getting one each time.
 */
export function shotsAt(shots: number, aimed: readonly string[], id: string): number {
  return Array.from({ length: shots }, (_, nth) => aimed[nth % aimed.length]).filter((one) => one === id).length;
}

/** Shots shared out evenly among some, those named first getting one more where they do not come out even. */
export function sharedEvenly(shots: number, among: readonly string[]): ShotsShared {
  return new Map(among.map((id) => [id, shotsAt(shots, among, id)]));
}

/** Whom each of the shots shared out goes at, in the order they go. */
export function aimedAs(shares: ShotsShared): string[] {
  return [...shares].flatMap(([id, shots]) => Array.from({ length: shots }, () => id));
}

/**
 * Shots shared out with one more at somebody, taken from whoever else has the most of them, or with one fewer, given
 * to whoever else has the fewest; null where that would leave anybody without one, as there is nobody to take it from
 * or to give it to.
 */
export function sharedAnew(shares: ShotsShared, id: string, by: 1 | -1): ShotsShared | null {
  const others = [...shares].filter(([other]) => other !== id);
  if (others.length === 0) return null;
  const counts = others.map(([, shots]) => shots);
  const wanted = by > 0 ? Math.max(...counts) : Math.min(...counts);
  const other = others.filter(([, shots]) => shots === wanted).at(-1)?.[0];
  const moved = new Map([...shares].map(([one, shots]) => [one, shots + (one === id ? by : one === other ? -by : 0)]));
  return [...moved.values()].every((shots) => shots > 0) ? moved : null;
}

/**
 * How so many shots are best shared out among some, by what so many of them at one of those are worth: the sharing
 * worth the most altogether, and of those worth the same the one that goes at the fewest. Whoever gets the most out of
 * theirs is named first.
 */
export function sharedBest(
  shots: number,
  among: readonly string[],
  worthOf: (id: string, shots: number) => number
): { readonly worth: number; readonly shares: ShotsShared } {
  type Shared = { readonly worth: number; readonly each: readonly { id: string; shots: number; worth: number }[] };
  let best: (Shared | undefined)[] = [{ worth: 0, each: [] }];
  for (const id of among) {
    const worths = Array.from({ length: shots + 1 }, (_, count) => (count > 0 ? worthOf(id, count) : 0));
    best = Array.from({ length: shots + 1 }, (_, total) => {
      let found = best[total];
      for (let count = 1; count <= total; count++) {
        const before = best[total - count];
        if (!before || worths[count] <= 0) continue;
        const worth = before.worth + worths[count] - (before.each.length > 0 ? HARDLY : 0);
        if (!found || worth > found.worth + HARDLY / 2)
          found = { worth, each: [...before.each, { id, shots: count, worth: worths[count] }] };
      }
      return found;
    });
  }
  const { worth, each } = best[shots] ?? { worth: 0, each: [] };
  const inOrder = [...each].sort((a, b) => b.worth / b.shots - a.worth / a.shots);
  return { worth, shares: new Map(inOrder.map((one) => [one.id, one.shots])) };
}

/** What so many shots at one come to, each of them landing so likely, by what so many of them landing are worth. */
export function worthOfShots(shots: number, chance: number, worthOf: (landed: number) => number): number {
  let odds: number[] = Array.from({ length: shots + 1 }, (_, landed) => (landed === 0 ? 1 : 0));
  for (let shot = 0; shot < shots; shot++) {
    odds = odds.map((one, landed) => one * (1 - chance) + (landed > 0 ? odds[landed - 1] * chance : 0));
  }
  return odds.reduce((sum, one, landed) => sum + (landed > 0 ? one * worthOf(landed) : 0), 0);
}
