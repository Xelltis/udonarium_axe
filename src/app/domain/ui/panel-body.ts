/** How wide the body of a panel is at most to be laid out narrow, in px, as a column docked at a side is. */
export const PANEL_NARROW_BELOW_PX = 360;

/** How high the body of a panel is at most to be laid out low, in px, as a band docked at the top or the foot is. */
export const PANEL_LOW_BELOW_PX = 200;

/**
 * How wide the body of a panel is at the least to be laid out low, in px: wide enough to stand the
 * column its heads move into beside room for what it shows.
 */
export const PANEL_LOW_WIDE_PX = 600;

/**
 * How the body of a panel is laid out for the room it has: narrow where it is less wide than its
 * wide layout needs (see `panelNarrowBelow`), low where it is less high than `PANEL_LOW_BELOW_PX`
 * and yet as wide as `PANEL_LOW_WIDE_PX`, both, or neither. A body less wide than that is laid out
 * as it stands, narrow or not, and scrolls down, for its heads moved beside what it shows would
 * leave what it shows too little width to be read. A
 * body as high as what it holds is never low, for it has whatever height it asks for. A body not
 * laid out yet, of no size, is neither. So is the body of a panel that fills the screen, as every
 * panel does on a small screen: nothing stands beside it, and it is laid out as that screen lays
 * things out, a phone's however narrow the phone. Only a part that asks for more width than the
 * screen has, as a list with a detail beside it, has such a body laid out narrow.
 */
export interface PanelBodyFit {
  readonly narrow: boolean;
  readonly low: boolean;
}

/**
 * How wide the body of a panel is at most to be laid out narrow, in px: `PANEL_NARROW_BELOW_PX`, or
 * the widest a part it holds asks for, as one that stands two or more parts side by side asks for
 * the width they stand in together. A part asks for no less than its wide layout needs, so that a
 * body too narrow for it is laid out narrow rather than crushing them.
 */
export function panelNarrowBelow(asked: readonly number[]): number {
  return Math.max(PANEL_NARROW_BELOW_PX, ...asked);
}

/**
 * How a body of a size is laid out (see `PanelBodyFit`), narrow below the widths the parts it holds
 * ask for (`narrowAsked`, see `panelNarrowBelow`). The body of a panel docked in a band at the top
 * or the bottom (`inBand`) is laid out low however high the band is drawn, as long as it is as wide
 * as `PANEL_LOW_WIDE_PX`: the band is wide and low of its own, and what the panel holds is laid side
 * by side along it, until panels sharing the band leave each too little width for that.
 */
export function panelBodyFit(
  size: { readonly width: number; readonly height: number },
  asHighAsHeld: boolean,
  fillsScreen = false,
  inBand = false,
  narrowAsked: readonly number[] = []
): PanelBodyFit {
  const laidOut = size.width > 0 && size.height > 0;
  return {
    narrow: laidOut && size.width < (fillsScreen ? Math.max(0, ...narrowAsked) : panelNarrowBelow(narrowAsked)),
    low:
      laidOut &&
      !fillsScreen &&
      !asHighAsHeld &&
      size.width >= PANEL_LOW_WIDE_PX &&
      (inBand || size.height < PANEL_LOW_BELOW_PX),
  };
}
