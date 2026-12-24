/**
 * Which lines come up in a balloon over the portraits standing at the foot of the table while a chat
 * is docked at an edge of the screen, the plain novel mode of a docked chat, and what each shows.
 *
 * A balloon is for what a character with a portrait says aloud, and for the result of the dice it
 * rolls: a line said to everyone in the open as that character, from the place its portrait stands,
 * and the tool's answer to such a line's roll, over the same place. A whisper, a secret roll, a
 * notice, a line said by somebody with no portrait, and the narration, places and scene changes of
 * novel mode do not come up.
 */
import { type BalloonShape, balloonShapeFor } from '@axe/domain/chat/balloon-shape';
import type { ChatMessage } from '@axe/domain/chat/chat-message';
import { isSpeechLine, type ReadsLine, rollAnswerTextOf, speechTextOf } from '@axe/domain/chat/speech-bubble';
import {
  vnBodyOf,
  type VnBubbleAnimation,
  vnEmoteOf,
  type VnEmotionMark,
  type VnPortraitEmote,
} from '@axe/domain/visual-novel/vn-emote';
import { toPortraitSlot } from '@axe/domain/visual-novel/vn-portrait-position';

/** How long a balloon stays over its speaker, counted from when its line was said. */
export const STAGED_LINE_MS = 10_000;

/** A line as its balloon shows it over the place its speaker stands. */
export interface StagedLine {
  /** The place across the stage the speaker stands in, from 0 at the left. */
  readonly pos: number;
  /** Who says it, by the name it is said under: one balloon each, the latest line's. */
  readonly name: string;
  /** The words, cut short; empty where a stamp alone was sent. */
  readonly text: string;
  /** The stamp sent with the words, or null. */
  readonly stamp: string | null;
  /** The shape of the balloon: the one picked for the line, or the one its words are said in. */
  readonly shape: BalloonShape;
  /** How the balloon moves, as novel mode moves the line's. */
  readonly animation: VnBubbleAnimation;
  /** How the speaker's portrait moves while the balloon stands, as novel mode moves it. */
  readonly portraitEmote: VnPortraitEmote;
  /** The mark on the balloon, as novel mode puts it on the line's. */
  readonly emotionMark: VnEmotionMark;
  /** The bubble the line asked for on a light page, empty for the shape's own. */
  readonly messBubbleLight: string;
  /** The bubble the line asked for on a dark page, empty for the shape's own. */
  readonly messBubbleDark: string;
}

/** The place a line stood its speaker's portrait in, or null where it stood none there. */
function placeOf(line: ChatMessage): number | null {
  if (`${line.imageIdentifier ?? ''}`.length < 1) return null;
  return toPortraitSlot(line.imagePos);
}

/** Whether a line is said by a character standing in a place, in the open and as speech. */
function spokenInPlace(line: ChatMessage): boolean {
  if (!isSpeechLine(line) || placeOf(line) === null) return false;
  return vnEmoteOf(line.vnEmote, `${line.text ?? ''}`).kind === 'normal';
}

/**
 * What the balloon of a line shows, or null where the line gets none.
 *
 * A line said aloud by a character standing in a place shows its words, or its stamp, as a bubble
 * over a piece does. The tool's answer to a roll shows the whole result, over the place of the line
 * it answers (`rollSource`, see `ChatTab.findRollSource`), in its balloon, as long as that line would
 * come up itself; an answer kept secret or said to some of the room does not. `read` reads the words
 * as whoever sees the balloon does. `followsWords` is whether the room has balloons take the shape of
 * their words, which a result, said by nobody, never does.
 */
export function stagedLineOf(
  line: ChatMessage,
  rollSource: ChatMessage | null,
  read: ReadsLine,
  followsWords = true
): StagedLine | null {
  if (line.isDicebot) {
    if (line.isSecret || line.isDirect || line.isPseudoDeleted || line.isOutOfStory) return null;
    if (!rollSource || !spokenInPlace(rollSource)) return null;
    const text = rollAnswerTextOf(read(`${line.text ?? ''}`));
    return text.length > 0 ? { ...lookOf(rollSource, read, false), text, stamp: null } : null;
  }
  if (!spokenInPlace(line)) return null;
  const stamp = line.sentStamp;
  const text = speechTextOf(stamp ? read(line.saidWithStamp) : bodyOf(line, read));
  return stamp || text.length > 0 ? { ...lookOf(line, read, followsWords), text, stamp } : null;
}

function bodyOf(line: ChatMessage, read: ReadsLine): string {
  return vnBodyOf(line.vnEmote, read(`${line.text ?? ''}`));
}

/**
 * Where a line's speaker stands, who it is, the shape, motion and colour of its balloon, and the speaker's
 * motion and mark.
 */
function lookOf(line: ChatMessage, read: ReadsLine, followsWords: boolean): Omit<StagedLine, 'text' | 'stamp'> {
  const emote = vnEmoteOf(line.vnEmote, read(`${line.text ?? ''}`));
  return {
    pos: placeOf(line) ?? 0,
    name: `${line.name ?? ''}`,
    shape: balloonShapeFor(emote.shape, bodyOf(line, read), followsWords),
    animation: emote.bubbleAnimation,
    portraitEmote: emote.portraitEmote,
    emotionMark: emote.emotionMark,
    messBubbleLight: `${line.messBubbleLight ?? ''}`,
    messBubbleDark: `${line.messBubbleDark ?? ''}`,
  };
}
