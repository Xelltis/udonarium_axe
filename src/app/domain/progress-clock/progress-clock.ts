import { SyncObject, SyncVar } from '@axe/core/sync/decorator';
import { GameObject } from '@axe/core/sync/game-object';
import { clamp } from '@axe/core/util/clamp';

export const MIN_CLOCK_SEGMENTS = 2;
export const MAX_CLOCK_SEGMENTS = 12;
/** The numbers of segments offered first, before any other within the limits. */
export const USUAL_CLOCK_SEGMENTS = [4, 6, 8, 12] as const;
/** The colours a new clock takes in turn. */
export const CLOCK_COLORS = ['#d9534f', '#8a63d2', '#2f9e6e', '#c98a1b', '#3f78b8', '#b5487f'] as const;
/** As many letters as a clock's name may have. */
export const MAX_CLOCK_NAME = 40;

/**
 * A clock of progress: a circle parted into segments that fill one at a time until what it is named for
 * comes about, as the guard arriving or a rite being done.
 *
 * The game master makes and moves it, and the players as well where it is open to them. One kept to the game
 * master is drawn on no other screen, and a room server hands it to nobody else.
 */
@SyncObject('progress-clock')
export class ProgressClock extends GameObject {
  @SyncVar() name: string = '';
  @SyncVar() segments: number = 6;
  @SyncVar() filled: number = 0;
  @SyncVar() color: string = CLOCK_COLORS[0];
  /** Whether it is kept to the game master. */
  @SyncVar() masterOnly: boolean = false;
  /** Whether the players may move it too. */
  @SyncVar() openToPlayers: boolean = false;
  /** Whether moving it is said in the chat. */
  @SyncVar() announces: boolean = true;
  @SyncVar() order: number = 0;

  /** How many segments it has, within the limits whatever was handed over. */
  get size(): number {
    const segments = Math.round(Number(this.segments));
    return Number.isFinite(segments) ? clamp(segments, MIN_CLOCK_SEGMENTS, MAX_CLOCK_SEGMENTS) : 6;
  }

  /** How many of them are filled. */
  get progress(): number {
    const filled = Math.round(Number(this.filled));
    return Number.isFinite(filled) ? clamp(filled, 0, this.size) : 0;
  }

  get isFull(): boolean {
    return this.progress >= this.size;
  }
}

/** The clocks in the order they stand in, those made at one moment by their identifiers. */
export function inClockOrder(clocks: readonly ProgressClock[]): ProgressClock[] {
  return [...clocks].sort((a, b) => a.order - b.order || a.identifier.localeCompare(b.identifier));
}

/** The clock a switch names, the first in order where several go by the name; null for none. Ends are trimmed. */
export function clockNamed(clocks: readonly ProgressClock[], name: string): ProgressClock | null {
  const called = name.trim();
  return called ? (inClockOrder(clocks).find((clock) => clock.name.trim() === called) ?? null) : null;
}

/**
 * The outlines of the segments of a clock drawn about a middle, clockwise from the top, as an SVG path takes
 * them.
 */
export function clockSegmentPaths(size: number, middle: number, radius: number): string[] {
  const at = (index: number): string => {
    const angle = (2 * Math.PI * index) / size;
    return `${(middle + radius * Math.sin(angle)).toFixed(2)} ${(middle - radius * Math.cos(angle)).toFixed(2)}`;
  };
  const large = size < 2 ? 1 : 0;
  return Array.from(
    { length: size },
    (_, index) => `M${middle} ${middle}L${at(index)}A${radius} ${radius} 0 ${large} 1 ${at(index + 1)}Z`
  );
}
