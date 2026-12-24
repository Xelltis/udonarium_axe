import type { RunBand } from '@axe/domain/adventure/run-records';

/** What the band of those goes by who were called up for the party and are under nobody any more. */
const LOOSE = 'loosened';

/**
 * The bands of a floor with one more foe that was called up for the party with no fight on and is under nobody any more:
 * it is one of a band of such, awake and roused by nobody yet, and worth nothing (see `RunBand.woken`).
 */
export function withLoosened(bands: readonly RunBand[], mark: string): RunBand[] {
  const isTheirs = ({ id, roused }: RunBand): boolean => id.startsWith(LOOSE) && !roused;
  if (bands.some(isTheirs)) {
    return bands.map((band) => (isTheirs(band) ? { ...band, pieces: [...band.pieces, mark] } : band));
  }
  const taken = new Set(bands.map(({ id }) => id));
  let id = LOOSE;
  for (let nth = 2; taken.has(id); nth++) id = `${LOOSE}${nth}`;
  const loose: RunBand = {
    id,
    room: bands[0]?.room ?? 0,
    mood: 'guard',
    boss: false,
    pieces: [mark],
    roused: false,
    woken: true,
  };
  return [...bands, loose];
}
