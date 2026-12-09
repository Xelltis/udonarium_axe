/** How wide the body of a panel is at most to be laid out narrow, in px, as a column docked at a side is. */
export const PANEL_NARROW_BELOW_PX = 360;

/** How high the body of a panel is at most to be laid out low, in px, as a band docked at the top or the foot is. */
export const PANEL_LOW_BELOW_PX = 200;

/**
 * How the body of a panel is laid out for the room it has: narrow where it is less wide than
 * `PANEL_NARROW_BELOW_PX`, low where it is less high than `PANEL_LOW_BELOW_PX`, both, or neither. A
 * body as high as what it holds is never low, for it has whatever height it asks for. A body not
 * laid out yet, of no size, is neither. So is the body of a panel that fills the screen, as every
 * panel does on a small screen: nothing stands beside it, and it is laid out as that screen lays
 * things out, a phone's however narrow the phone.
 */
export interface PanelBodyFit {
  readonly narrow: boolean;
  readonly low: boolean;
}

/**
 * How a body of a size is laid out (see `PanelBodyFit`). The body of a panel docked in a band at the
 * top or the bottom (`inBand`) is laid out low however high the band is drawn: the band is wide and
 * low of its own, and what the panel holds is laid side by side along it.
 */
export function panelBodyFit(
  size: { readonly width: number; readonly height: number },
  asHighAsHeld: boolean,
  fillsScreen = false,
  inBand = false
): PanelBodyFit {
  const laidOut = !fillsScreen && size.width > 0 && size.height > 0;
  return {
    narrow: laidOut && size.width < PANEL_NARROW_BELOW_PX,
    low: laidOut && !asHighAsHeld && (inBand || size.height < PANEL_LOW_BELOW_PX),
  };
}
