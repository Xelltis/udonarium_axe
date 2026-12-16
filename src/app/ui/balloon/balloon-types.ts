import type { VnBalloonReach } from '@axe/domain/visual-novel/vn-balloon-reach';

/** A line or a filled figure a balloon is drawn with, its points in px from the middle of the balloon's box. */
export interface BalloonStroke {
  readonly d: string;
  readonly fill: string;
  /** The colour of its line, or none for a figure with no line round it. */
  readonly stroke: string;
  readonly width: number;
  /** The dashes of its line, as SVG writes them; empty for an unbroken one. */
  readonly dash: string;
}

/** A balloon as drawn round its box. */
export interface BalloonOutline {
  /** What it is drawn with, the first behind the rest. */
  readonly strokes: readonly BalloonStroke[];
  readonly reach: VnBalloonReach;
}

/** The box the words of a balloon stand in, the air round them and all, and the size of a letter of them, in px. */
export interface BalloonBox {
  readonly width: number;
  readonly height: number;
  readonly letter: number;
  /** How far off the middle of the box the tail grows out, in px to the right; under the middle where left out. */
  readonly tailAt?: number;
}
