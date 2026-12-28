/** A line that was sent, and whether it was one of a palette's (see `ChatOutgoing.ofPalette`). */
export interface SentLine {
  readonly text: string;
  readonly ofPalette: boolean;
}

/** Nothing written yet, which stands between the newest line and the oldest. */
const BLANK_DRAFT: SentLine = { text: '', ofPalette: false };

export class ChatInputHistory {
  private readonly lines: SentLine[] = [];
  private cursor = -1;
  static readonly MAX = 1000;

  /**
   * Records a line that was sent, dropping the oldest past the limit, and returns browsing to the
   * fresh draft.
   */
  push(text: string, ofPalette = false): void {
    if (this.lines.length >= ChatInputHistory.MAX) this.lines.shift();
    this.lines.push({ text, ofPalette });
    this.cursor = -1;
  }

  /**
   * Steps through the sent lines and returns the one landed on.
   *
   * The lines and the blank draft make a ring. A negative direction goes to older lines, starting
   * from the newest, and from the oldest back to the blank draft; a positive one goes to newer lines,
   * from the blank draft to the oldest and past the newest back to the blank draft. The blank draft
   * comes back empty.
   */
  navigate(direction: number): SentLine {
    if (direction < 0 && this.cursor < 0) {
      this.cursor = this.lines.length - 1;
    } else if (direction > 0 && this.cursor >= this.lines.length - 1) {
      this.cursor = -1;
    } else {
      this.cursor += direction;
    }
    return this.cursor < 0 ? BLANK_DRAFT : this.lines[this.cursor];
  }
}
