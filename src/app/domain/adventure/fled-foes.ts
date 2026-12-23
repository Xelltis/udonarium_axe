import type { RunBand } from '@axe/domain/adventure/run-records';

/** The bands of a floor once a fight on it is won, and those of them that are beaten, by their names. */
export interface FightParted {
  readonly bands: RunBand[];
  readonly beaten: string[];
}

/**
 * Parts those who got away from a fight that is won from the bands they were in, by their marks: each lot of them is a
 * band of its own from then on, which has fled and is roused no more, worth what it is once it is beaten itself, and
 * the floor's keeper where the band was. A band of which nobody got away is beaten.
 */
export function partFled(bands: readonly RunBand[], fought: readonly string[], fled: ReadonlySet<string>): FightParted {
  const beaten: string[] = [];
  const parted = bands.flatMap((band): RunBand[] => {
    if (!fought.includes(band.id)) return [band];
    const away = band.pieces.filter((mark) => fled.has(mark));
    const left = band.pieces.filter((mark) => !fled.has(mark));
    if (left.length > 0) beaten.push(band.id);
    if (away.length < 1) return [band];
    const { halves = [], ...rest } = band;
    const among = (marks: readonly string[]): Pick<RunBand, 'halves'> => {
      const found = halves.filter((mark) => marks.includes(mark));
      return found.length > 0 ? { halves: found } : {};
    };
    const gone: RunBand = { ...rest, ...among(away), pieces: away, roused: false, fled: true };
    if (left.length < 1) return [gone];
    return [
      { ...rest, ...among(left), pieces: left, boss: false },
      { ...gone, id: `${band.id}/fled` },
    ];
  });
  return { bands: parted, beaten };
}
