import { letterGlyphAt } from '@axe/domain/media/cut-in-letter-glyph';
import { type LetterRun, letterScramblingEndsMs } from '@axe/domain/media/cut-in-letter-motion';

/** One decoding layer's letters, and what their glyphs are worked out from. */
export interface ScrambleTarget {
  readonly run: LetterRun;
  /** The seed of the words as they were written, which every screen and the video share. */
  readonly seed: number;
  /** When the layer comes on, in ms into the scene. */
  readonly startMs: number;
  /**
   * The layer's letter elements in reading order, each holding its own letter in its first child,
   * which keeps the letter's width, and the glyph shown over it in its last.
   */
  readonly letters: readonly HTMLElement[];
}

/** Asks for a call on the next frame the page draws, and takes the ask back. */
export interface FrameRequests {
  request(callback: () => void): number;
  cancel(handle: number): void;
}

const PAGE_FRAMES: FrameRequests = {
  request: (callback) => requestAnimationFrame(callback),
  cancel: (handle) => cancelAnimationFrame(handle),
};

/** A layer followed along the moment its own animation stands at. */
interface Followed {
  readonly target: ScrambleTarget;
  /** Where in the scene the layer's animation stands now, in ms; null once it stands nowhere. */
  readonly sceneMs: () => number | null;
  readonly loops: boolean;
  lastMs: number | null;
}

/**
 * Writes the glyphs a decoding layer's letters show over their own letters.
 *
 * A browser animation can move a letter but cannot change the glyph it shows, so this writes the
 * glyphs. Where the layer plays it reads, a frame at a time, the moment the layer's own animation
 * stands at, and keeps no clock of its own: a looping scene, each of several windows and a tab
 * brought back from behind all show the glyphs of that moment. A letter is written only where its
 * glyph has changed, and following stops once no letter can show a scrambled glyph again, unless the
 * scene loops.
 */
export class LetterScrambler {
  private followed: Followed[] = [];
  private frame: number | null = null;

  constructor(private readonly frames: FrameRequests = PAGE_FRAMES) {}

  /** Writes every letter as it shows `sceneMs` into the scene, or as its own letter where that is null. */
  paint(target: ScrambleTarget, sceneMs: number | null): void {
    writeGlyphs(target, sceneMs);
  }

  /**
   * Writes every letter as it shows at the moment `sceneMs` reads, and again on each frame the page
   * draws, until none of them can show a scrambled glyph again; a letter whose moment cannot be read
   * shows its own letter.
   */
  follow(target: ScrambleTarget, sceneMs: () => number | null, loops: boolean): void {
    const followed: Followed = { target, sceneMs, loops, lastMs: null };
    if (!this.paintFollowed(followed)) return;
    this.followed.push(followed);
    this.frame ??= this.frames.request(this.step);
  }

  /** Stops following every layer, leaving its letters as they were last written. */
  stop(): void {
    if (this.frame !== null) this.frames.cancel(this.frame);
    this.frame = null;
    this.followed = [];
  }

  private readonly step = (): void => {
    this.frame = null;
    this.followed = this.followed.filter((followed) => this.paintFollowed(followed));
    if (this.followed.length > 0) this.frame = this.frames.request(this.step);
  };

  /** Writes a followed layer's letters where its moment has moved on; whether to go on following it. */
  private paintFollowed(followed: Followed): boolean {
    const sceneMs = followed.sceneMs();
    if (sceneMs === null) {
      writeGlyphs(followed.target, null);
      return false;
    }
    if (sceneMs !== followed.lastMs) writeGlyphs(followed.target, sceneMs);
    followed.lastMs = sceneMs;
    const { target } = followed;
    return followed.loops || sceneMs - target.startMs < letterScramblingEndsMs(target.run);
  }
}

/**
 * Writes each letter's glyph over it, as it shows `sceneMs` into the scene, or nothing over it where
 * that is null; a letter shown as itself is shown by its own letter, the glyph over it left empty.
 */
function writeGlyphs(target: ScrambleTarget, sceneMs: number | null): void {
  for (const letter of target.letters) {
    const own = letter.firstElementChild as HTMLElement | null;
    const over = letter.lastElementChild as HTMLElement | null;
    if (!own || !over || own === over) continue;
    const text = own.textContent ?? '';
    const glyph =
      sceneMs === null
        ? text
        : letterGlyphAt(target.run, target.seed, Number(letter.dataset['letterRank']), text, sceneMs - target.startMs);
    const shown = glyph === text ? '' : glyph;
    if (over.textContent !== shown) over.textContent = shown;
    const hidden = shown ? '0' : '';
    if (own.style.opacity !== hidden) own.style.opacity = hidden;
  }
}
