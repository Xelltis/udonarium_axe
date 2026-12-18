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

/** The classes each part of the bar is drawn with, which differ by where it stands. */
export interface TurnBarLook {
  readonly bar: string;
  readonly round: string;
  /** The small word over a number of the round, in its box and between the rounds alike. */
  readonly roundWord: string;
  readonly line: string;
  /** The mark where the next round begins. */
  readonly nextRound: string;
  /** Each of the two strokes beside the number of the next round. */
  readonly stroke: string;
  /** The name of a side whose phase it is. */
  readonly side: string;
  readonly face: string;
  /** The frame about a body and the parts listed along it, which act in its turn. */
  readonly parts: string;
  readonly aim: string;
}

/**
 * The classes of the bar's parts where it stands: floating over the table, written light on dark with a
 * shadow; docked, written in the island's own colours; and docked in a column, with a line for each face.
 * They are chosen here rather than by variants of the page's style sheet, as no other tool draws them.
 */
export function turnBarLookOf(isDocked: boolean, isInColumn: boolean): TurnBarLook {
  return {
    bar:
      (isDocked
        ? 'pointer-events-auto text-ui-text text-shadow-none'
        : 'pointer-events-none text-white [text-shadow:0_0_2px_#000,0_0_2px_#000,0_0_4px_#000,0_1px_6px_#000]') +
      (isInColumn ? ' w-48 flex-col items-stretch' : ' items-start'),
    round: isInColumn
      ? 'size-auto! flex-row items-baseline justify-start gap-1.5 px-2 pt-1'
      : 'flex-col items-center justify-center',
    roundWord: isInColumn ? 'text-[11px]' : 'text-[10px]',
    line: isInColumn
      ? 'flex-col items-stretch gap-0.5 overflow-visible'
      : 'items-start gap-1.5 overflow-x-auto overflow-y-hidden',
    nextRound: isInColumn ? 'flex-row py-1' : 'flex-col',
    stroke:
      (isDocked ? 'bg-ui-border-panel' : 'bg-white/60 [box-shadow:0_0_3px_#000]') + (isInColumn ? ' h-px' : ' w-px'),
    side: isInColumn ? 'my-0.5 ml-1 max-w-none' : 'max-w-18',
    face: isInColumn
      ? 'w-full flex-row gap-2 rounded-none px-2 py-0.5 hover:bg-ui-menu-hover'
      : 'flex-col gap-1 rounded-md p-0',
    parts:
      (isDocked ? 'border-ui-border-panel' : 'border-white/60 [box-shadow:0_0_3px_#000]') +
      (isInColumn
        ? ' flex-col items-stretch gap-0.5 border-0 border-l-2 border-solid'
        : ' items-start gap-1.5 rounded-[10px] border border-solid p-1'),
    aim: isDocked ? 'text-ui-accent' : 'text-[#8fd0ff]',
  };
}
