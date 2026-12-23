import { recordOf } from '@axe/domain/adventure/run-text';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';

const HOUR_S = 3600;
/** How long a long rest is, in seconds. */
const WHOLE_S = 8 * HOUR_S;

/**
 * A long rest that was broken off and has yet to be gone on with or begun anew.
 *
 * By SRD 5.1 it goes on as if nothing had been, unless what broke it off was an hour of walking, fighting, casting or
 * the like, after which it has to be begun again. By 5.2.1 it may be gone on with after anything, and takes an hour more
 * for each time it was broken off, an hour of walking or other exertion being one such time.
 */
export interface BrokenRest {
  /** When it began, in the seconds of the story. */
  readonly began: number;
  /** How many seconds of it have been had. */
  readonly rested: number;
  /** How many fights have broken it off, or kept it from being gone on with. */
  readonly cuts: number;
  /** The seconds spent on anything but rest since it was broken off last. */
  readonly strained: number;
  /** Those who had had the whole of theirs before it was broken off, by their marks. */
  readonly done: readonly string[];
}

/** How many times a rest was broken off, whole hours of exertion among them, each of which asks an hour more of it. */
function timesCut({ cuts, strained }: BrokenRest): number {
  return cuts + Math.floor(strained / HOUR_S);
}

/**
 * How many seconds of rest are left before a long rest is over: all of one where none was broken off, or where the one
 * that was is not worth going on with, or may not be.
 */
export function restLeft(rest: BrokenRest | undefined, edition: RulesEdition): number {
  if (!rest) return WHOLE_S;
  if (edition === '5.1') return rest.strained >= HOUR_S ? WHOLE_S : Math.max(0, WHOLE_S - rest.rested);
  return Math.max(0, Math.min(WHOLE_S, WHOLE_S + timesCut(rest) * HOUR_S - rest.rested));
}

/** Whether a long rest that was broken off is gone on with, and not begun anew. */
export function goesOnResting(rest: BrokenRest | undefined, edition: RulesEdition): rest is BrokenRest {
  return rest !== undefined && restLeft(rest, edition) < WHOLE_S;
}

/** A long rest broken off once more after so many seconds of it, having begun then where it was none that went on. */
export function brokenOff(
  going: BrokenRest | undefined,
  { began, slept, done }: { readonly began: number; readonly slept: number; readonly done: readonly string[] }
): BrokenRest {
  return {
    began: going?.began ?? began,
    rested: (going?.rested ?? 0) + slept,
    cuts: going?.cuts ?? 0,
    strained: 0,
    done: [...new Set([...(going?.done ?? []), ...done])],
  };
}

/** A long rest that is broken off as so many seconds go by that are none of rest, with a fight that is over or none. */
export function strained(rest: BrokenRest, seconds: number, fought: boolean): BrokenRest {
  return { ...rest, strained: rest.strained + seconds, cuts: rest.cuts + (fought ? 1 : 0) };
}

/** Reads a long rest broken off, or nothing for text that does not say when it began or how much of it was had. */
export function readBrokenRest(raw: unknown): BrokenRest | undefined {
  const read = recordOf(raw);
  const count = (key: string): number | undefined => {
    const value = read[key];
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
  };
  const [began, rested] = [count('began'), count('rested')];
  if (began === undefined || rested === undefined) return undefined;
  const done = Array.isArray(read['done']) ? read['done'].filter((one): one is string => typeof one === 'string') : [];
  return { began, rested, cuts: Math.floor(count('cuts') ?? 0), strained: count('strained') ?? 0, done };
}
