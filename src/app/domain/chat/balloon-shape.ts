import { lastSaidOf } from '@axe/domain/chat/speech-bubble';

/**
 * The shape a balloon is drawn in, by how its words are said: plainly; shouted; screamed; blurted out in
 * surprise; asked; trailing off; whispered; thought rather than said; sung; said fondly; groaned; or
 * heard over a device.
 */
export type BalloonShape =
  | 'normal'
  | 'shout'
  | 'scream'
  | 'flash'
  | 'ask'
  | 'falter'
  | 'whisper'
  | 'thought'
  | 'melody'
  | 'love'
  | 'dread'
  | 'device';

/** Every shape of balloon, in the order they are offered to pick from. */
export const BALLOON_SHAPES: readonly BalloonShape[] = [
  'normal',
  'shout',
  'scream',
  'flash',
  'ask',
  'falter',
  'whisper',
  'thought',
  'melody',
  'love',
  'dread',
  'device',
];

/** The run of marks a line ends on, with the long sounds, the stops and the spaces among them. */
const CLOSING_MARKS = /(?:[!！?？⁉‼❗❓♪♫♥♡❤…‥・。．.、，〜～ー\s]|\uFE0F)*$/u;

/** Words left hanging: an ellipsis, however it is typed. */
const HANGING = '…|‥|\\.{3}|・{2}|。{2}';
const HANGS = new RegExp(HANGING, 'u');
const OPENS_HANGING = new RegExp(`^(?:${HANGING})`, 'u');

/** Anything in a line but the marks of words left hanging. */
const WORDS = /[^…‥・.。\s]/u;

/** A voiced mark on a letter that has no voiced form of its own, which is how a groan is written. */
const GROANED = /\u309B|\u3099/u;

const EXCLAIMED: Readonly<Record<string, number>> = { '!': 1, '！': 1, '❗': 1, '⁉': 1, '‼': 2 };
const ASKED = /[?？❓⁉]/u;

/**
 * The shape of balloon a line calls for by the way it is written, told from the last thing it says
 * (see {@link lastSaidOf}): what encloses it whole, then a groan, then the run of marks it ends on, read
 * as one, so `え…？` asks and `やった！♪` sings. One written no such way is said plainly.
 */
export function balloonShapeOf(text: string): BalloonShape {
  const said = lastSaidOf(text).normalize('NFC');
  if (isEnclosed(said, '（(', '）)')) return 'thought';
  if (isEnclosed(said, '『〈', '』〉')) return 'device';
  if (GROANED.test(said)) return 'dread';

  const marks = CLOSING_MARKS.exec(said)?.[0] ?? '';
  if (/[♥♡❤]/u.test(marks)) return 'love';
  if (/[♪♫]/u.test(marks)) return 'melody';
  const exclaimed = [...marks].reduce((sum, mark) => sum + (EXCLAIMED[mark] ?? 0), 0);
  const asks = ASKED.test(marks);
  if (exclaimed > 0 && asks) return 'flash';
  if (exclaimed > 1) return 'scream';
  if (exclaimed > 0) return 'shout';
  if (asks) return 'ask';
  if (HANGS.test(marks)) return OPENS_HANGING.test(said) && WORDS.test(said) ? 'whisper' : 'falter';
  return 'normal';
}

/**
 * The shape a line's balloon is drawn in: the one picked for it by hand, or for one left to its words
 * (`auto`) the shape they call for where the room has balloons follow them, and the plain one otherwise.
 */
export function balloonShapeFor(picked: 'auto' | BalloonShape, text: string, followsWords: boolean): BalloonShape {
  if (picked !== 'auto') return picked;
  return followsWords ? balloonShapeOf(text) : 'normal';
}

/**
 * Whether a line is enclosed whole: it opens with one of the brackets, which is closed by its last letter
 * and no sooner, with something inside. `opening` and `closing` list the brackets, a pair at the same place.
 */
function isEnclosed(said: string, opening: string, closing: string): boolean {
  if (said.length < 3 || !opening.includes(said[0])) return false;
  let depth = 0;
  for (let at = 0; at < said.length; at++) {
    if (opening.includes(said[at])) depth++;
    else if (closing.includes(said[at])) depth--;
    if (depth === 0) return at === said.length - 1 && said.slice(1, -1).trim().length > 0;
  }
  return false;
}
