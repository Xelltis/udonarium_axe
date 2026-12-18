/** A box on the screen, in px from its top left corner. */
export interface ScreenBox {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** Where a box stands across the screen, in px from its left. */
export type ScreenSpan = Pick<ScreenBox, 'left' | 'right'>;
