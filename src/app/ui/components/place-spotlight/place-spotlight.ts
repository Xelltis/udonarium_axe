/** A box on the screen, in px from its top left corner. */
export interface ScreenBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** Which way the words that go with the light are written from what is lit. */
export type SpotlightSide = 'beside' | 'below';

/** How far the ring stands off what it is drawn round. */
export const SPOTLIGHT_RING_GAP_PX = 4;

/** How far the words stand off the ring. */
const WORDS_GAP_PX = 10;

/** How near the edge of the screen the words may come. */
const SCREEN_MARGIN_PX = 8;

/**
 * Where the words that go with the light are written, by their top left corner.
 *
 * Beside what is lit they go to its right, and to its left where the right has no room; below it
 * they go under its middle, and over it where there is no room under. Either way they are kept on
 * the screen.
 */
export function spotlightWordsPlace(
  lit: ScreenBox,
  words: { readonly width: number; readonly height: number },
  side: SpotlightSide,
  screen: { readonly width: number; readonly height: number }
): { left: number; top: number } {
  const reach = SPOTLIGHT_RING_GAP_PX + WORDS_GAP_PX;
  const keepAcross = (left: number) =>
    Math.max(SCREEN_MARGIN_PX, Math.min(left, screen.width - words.width - SCREEN_MARGIN_PX));
  const keepDown = (top: number) =>
    Math.max(SCREEN_MARGIN_PX, Math.min(top, screen.height - words.height - SCREEN_MARGIN_PX));

  if (side === 'beside') {
    const right = lit.left + lit.width + reach;
    const fitsRight = right + words.width + SCREEN_MARGIN_PX <= screen.width;
    const left = fitsRight ? right : lit.left - reach - words.width;
    return { left: keepAcross(left), top: keepDown(lit.top + (lit.height - words.height) / 2) };
  }
  const under = lit.top + lit.height + reach;
  const fitsUnder = under + words.height + SCREEN_MARGIN_PX <= screen.height;
  const top = fitsUnder ? under : lit.top - reach - words.height;
  return { left: keepAcross(lit.left + (lit.width - words.width) / 2), top: keepDown(top) };
}

/** Whether two boxes are the same to the px, so that a light that has not moved is not drawn again. */
export function sameBox(one: ScreenBox | null, other: ScreenBox | null): boolean {
  if (one === null || other === null) return one === other;
  return one.left === other.left && one.top === other.top && one.width === other.width && one.height === other.height;
}
