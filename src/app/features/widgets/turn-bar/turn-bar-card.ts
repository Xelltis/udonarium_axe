import type { RosterGauge } from '@axe/domain/character/character-roster';
import type { GameCharacter } from '@axe/domain/character/game-character';

/** The colour the frame of whoever is up stands in, and the ring about the piece a face points at. */
export const NOW_COLOUR = '#ffd166';
/** The colour a piece of no party is framed in. */
export const PLAIN_COLOUR = '#8b95a5';

/** How much taller than wide a picture is from which it is taken for a whole figure, whose head is to be shown. */
const FIGURE_RATIO = 1.3;

/** A mark of something lasting on a piece, as small as a face has room for. */
export interface TurnMark {
  readonly identifier: string;
  readonly icon: string;
  readonly iconUrl: string;
  readonly name: string;
  readonly color: string;
  /** The rounds left, or null where they say nothing. */
  readonly rounds: number | null;
}

/** One piece as the turn order draws it. */
export interface TurnCard {
  readonly piece: GameCharacter;
  readonly name: string;
  readonly initial: string;
  readonly image: string;
  /** The colour of the party it belongs to, empty for none. */
  readonly color: string;
  readonly gauges: readonly RosterGauge[];
  readonly marks: readonly TurnMark[];
  /** Whether the first of its bars has run out. */
  readonly isDown: boolean;
}

/** How large a face stands, in pixels. */
export interface FaceSize {
  readonly width: number;
  readonly height: number;
}

const WIDE: Record<'now' | 'other', FaceSize> = {
  now: { width: 60, height: 80 },
  other: { width: 46, height: 60 },
};
const NARROW: Record<'now' | 'other', FaceSize> = {
  now: { width: 48, height: 62 },
  other: { width: 38, height: 48 },
};
/** In a column at the edge of the screen, where each has a line of its own with its name beside it. */
const IN_COLUMN: FaceSize = { width: 34, height: 42 };

export function faceSizeOf(isNow: boolean, isNarrow: boolean, isInColumn: boolean): FaceSize {
  if (isInColumn) return IN_COLUMN;
  return (isNarrow ? NARROW : WIDE)[isNow ? 'now' : 'other'];
}

/** The colour a face is framed in: gold for whoever is up, the colour of its party otherwise. */
export function frameColourOf(card: TurnCard | null, isNow: boolean): string {
  return isNow ? NOW_COLOUR : card?.color || PLAIN_COLOUR;
}

/** What a face is laid on: dark, and tinted with the colour of its party. */
export function faceGroundOf(card: TurnCard | null): string {
  const colour = card?.color || PLAIN_COLOUR;
  return `linear-gradient(color-mix(in srgb, ${colour} 42%, #14171d), color-mix(in srgb, ${colour} 12%, #0b0d11))`;
}

/**
 * How a picture is drawn in its frame: one of a whole figure drawn near to its head, which is what tells
 * one from another at this size, and any other filling the frame from its middle.
 */
export function pictureLookOf(ratio: number | undefined): { readonly position: string; readonly transform: string } {
  const isFigure = ratio !== undefined && ratio >= FIGURE_RATIO;
  return isFigure ? { position: '50% 4%', transform: 'scale(1.7)' } : { position: '50% 50%', transform: 'none' };
}
