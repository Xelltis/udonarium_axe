import { debounce } from '@axe/core/util/debounce';

/** How long after a palette line is pressed a second press on it sends it. */
export const PALETTE_SECOND_PRESS_MS = 400;

/** A palette line as it goes into an input: each `\n` written in it made a real line break. */
export function paletteLineText(line: string): string {
  return line.replace(/\\n/g, '\n');
}

/** The input a palette's lines are pressed into. */
export interface PaletteLineTarget {
  /** What the input holds. */
  text(): string;
  /** Puts a line of a piece's palette in the input in place of what it held. */
  put(text: string, owner: string): void;
  /** Sends what the input holds, as its send button does. */
  send(): void;
}

/**
 * Presses a palette's lines into an input: a line pressed is put in, and pressed again within
 * {@link PALETTE_SECOND_PRESS_MS} while the input still holds it, it is sent from there.
 *
 * The palette's own panel and the palette under the chat window's input both press their lines
 * through one of these, so a line goes out from either the same way: as whatever the input it was
 * pressed into sends.
 */
export class PaletteLinePicker {
  private readonly secondPress = debounce(() => {}, PALETTE_SECOND_PRESS_MS);
  /** The piece in whose palette the line pressed last stands. */
  private owner = '';

  constructor(private readonly target: PaletteLineTarget) {}

  /**
   * Puts a line of a piece's palette in the input, or sends it where it is the line pressed just before
   * and still there: the same words in another piece's palette are another line, said by that piece.
   */
  press(line: string, owner: string): void {
    const text = paletteLineText(line);
    if (this.secondPress.pending() && this.owner === owner && this.target.text() === text) {
      this.secondPress.cancel();
      this.target.send();
      return;
    }
    this.owner = owner;
    this.target.put(text, owner);
    this.secondPress();
  }

  /** Forgets a press waiting for its second, as the list it was made in goes. */
  cancel(): void {
    this.secondPress.cancel();
  }
}
