import type { FighterKept, RunBand } from '@axe/domain/adventure/run-records';
import { isTalkedOut } from '@axe/domain/rules5e/battle';
import { isKnockedOut } from '@axe/domain/rules5e/knocked-out';

/**
 * Whether a foe that is out of the fight is alive yet, having been knocked out in place of killed, by either edition, or
 * talked out of it.
 */
export function isSpared({ dead, steady, effects = [] }: Pick<FighterKept, 'dead' | 'steady' | 'effects'>): boolean {
  return !dead && (steady === true || isKnockedOut({ effects }) || isTalkedOut({ effects }));
}

/** Notes those of the bands beaten in a fight that were spared, by their marks, for when they come round. */
export function noteSpared(
  bands: readonly RunBand[],
  beaten: readonly string[],
  spared: ReadonlySet<string>
): RunBand[] {
  return bands.map((band) => {
    const out = beaten.includes(band.id) ? band.pieces.filter((mark) => spared.has(mark)) : [];
    return out.length > 0 ? { ...band, spared: out } : band;
  });
}

/**
 * Parts those of the bands beaten who were spared and are `up` again from the bands they were in, by their marks, or
 * answers null where there are none: they are a band of their own from then on, which nobody has roused yet, and which
 * is worth nothing any more, having been beaten once (see `RunBand.woken`). It is the floor's keeper where nobody else
 * of its band is left.
 */
export function partWoken(bands: readonly RunBand[], up: ReadonlySet<string>): RunBand[] | null {
  const isWoken = (mark: string): boolean => up.has(mark);
  if (!bands.some(({ spared }) => spared?.some(isWoken))) return null;
  return bands.flatMap((band): RunBand[] => {
    const { spared = [], halves: _halves, stung: _stung, fled: _fled, ...rest } = band;
    const woken = spared.filter(isWoken);
    if (woken.length < 1) return [band];
    const theirs: RunBand = { ...rest, pieces: woken, mood: 'guard', roused: false, woken: true };
    const pieces = band.pieces.filter((mark) => !woken.includes(mark));
    if (pieces.length < 1) return [theirs];
    const { spared: _spared, ...kept } = band;
    const out = spared.filter((mark) => !isWoken(mark));
    return [
      { ...kept, pieces, ...(out.length > 0 ? { spared: out } : {}) },
      { ...theirs, id: nameFor(band.id, bands), boss: false },
    ];
  });
}

/** A name for those of a band who came round that none of the bands has yet. */
function nameFor(id: string, bands: readonly RunBand[]): string {
  const taken = new Set(bands.map((one) => one.id));
  let name = `${id}/woken`;
  for (let nth = 2; taken.has(name); nth++) name = `${id}/woken${nth}`;
  return name;
}
