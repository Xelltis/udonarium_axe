import type { RosterGauge } from '@axe/domain/character/character-roster';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { creatureCoinUrl } from '@axe/domain/media/creature-coins';
import type { CreatureType } from '@axe/domain/rules5e/creature-types';

/** The colour the frame of whoever is up stands in, and the ring about the piece a face points at. */
export const NOW_COLOUR = '#ffd166';
/** The colour a piece of no party is framed in. */
export const PLAIN_COLOUR = '#8b95a5';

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
  /** The kind of creature it is by the rules, or null for none, and for one whose name is kept from this reader. */
  readonly creatureType: CreatureType | null;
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
 * The coin of the kind of creature a card is of, as it is laid on its face: none for one of no kind, nor for
 * one whose face is that coin already.
 */
export function faceCoinOf(card: TurnCard | null): string | null {
  if (!card?.creatureType) return null;
  const coin = creatureCoinUrl(card.creatureType);
  return card.image === coin ? null : coin;
}

/** How wide the coin laid on a face stands: about half as wide as the face, in pixels. */
export function faceCoinSizeOf({ width }: FaceSize): number {
  return Math.round(width * 0.48);
}
