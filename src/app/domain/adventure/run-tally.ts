import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import type { RunBand } from '@axe/domain/adventure/run-records';
import { parsed, recordOf, whole } from '@axe/domain/adventure/run-text';
import { GRAVEYARD_LOCATION } from '@axe/domain/character/character-control';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { piecesByKey } from '@axe/domain/scene/scene-cast';

/** What a party has done on an adventure, on the floors it has left behind it. */
export interface RunTally {
  /** The foes it has felled, its bosses among them. */
  readonly foes: number;
  /** The bands with a boss it has felled whole. */
  readonly bosses: number;
  /** How many floors it has gone down. */
  readonly floors: number;
  /** How long it has played, in ms. */
  readonly ms: number;
}

/** How often the time played is written down, in ms. */
export const BEAT_MS = 60_000;
/** The longest there may be between one writing down and the next for it to have been played, in ms. */
const LONGEST_BEAT_MS = 3 * BEAT_MS;

/** Reads what a party has done, nothing where nothing is written. */
export function readRunTally(raw: unknown): RunTally {
  const read = recordOf(parsed(raw));
  const count = (key: keyof RunTally): number => whole(read[key], 0, Number.MAX_SAFE_INTEGER, 0);
  return { foes: count('foes'), bosses: count('bosses'), floors: count('floors'), ms: count('ms') };
}

/**
 * Those of the bands of a floor who have been felled, whether they lie in the graveyard yet or not, but for those who
 * got `away` as they were brought down, by their marks. Those `spared` with a hit point left were felled too, and are
 * once they have come round again.
 */
export function felledOf(
  bands: readonly RunBand[],
  pieces: readonly GameCharacter[],
  away: ReadonlySet<string> = new Set(),
  spared: ReadonlySet<string> = new Set()
): Pick<RunTally, 'foes' | 'bosses'> {
  const named = piecesByKey(pieces);
  const isFelled = (mark: string): boolean => {
    const piece = named.get(mark);
    if (!piece || (away.has(mark) && piece.location.name !== GRAVEYARD_LOCATION)) return false;
    if (spared.has(mark)) return true;
    const left = `${rulesFieldOf(piece, 'hp')?.currentValue ?? ''}`.trim();
    return piece.location.name === GRAVEYARD_LOCATION || (left !== '' && Number(left) <= 0);
  };
  return {
    foes: bands.reduce((sum, { pieces: marks, woken }) => sum + (woken ? marks : marks.filter(isFelled)).length, 0),
    bosses: bands.filter(({ boss, pieces: marks, woken }) => boss && (woken || marks.every(isFelled))).length,
  };
}

/**
 * The time played with that gone by since it was last written down counted in, unless too much has: nobody
 * plays in a room that stands empty, nor in one kept in a file.
 */
export function playedUntil(ms: number, since: number, now: number): number {
  const gap = now - since;
  return since > 0 && gap > 0 && gap <= LONGEST_BEAT_MS ? ms + gap : ms;
}

/** A time as the whole hours and the minutes of it, any of it at all being a minute at the least. */
export function hoursAndMinutes(ms: number): { readonly hours: number; readonly minutes: number } {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  return { hours: Math.floor(minutes / 60), minutes: minutes % 60 };
}
