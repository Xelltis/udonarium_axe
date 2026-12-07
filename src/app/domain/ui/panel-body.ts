/** How wide the body of a panel is at most to be laid out narrow, in px, as a column docked at a side is. */
export const PANEL_NARROW_BELOW_PX = 360;

/** How high the body of a panel is at most to be laid out low, in px, as a band docked at the top or the foot is. */
export const PANEL_LOW_BELOW_PX = 200;

/**
 * How the body of a panel is laid out for the room it has: narrow where it is less wide than
 * `PANEL_NARROW_BELOW_PX`, low where it is less high than `PANEL_LOW_BELOW_PX`, both, or neither. A
 * body as high as what it holds is never low, for it has whatever height it asks for. A body not
 * laid out yet, of no size, is neither.
 */
export interface PanelBodyFit {
  readonly narrow: boolean;
  readonly low: boolean;
}

/** How a body of a size is laid out (see `PanelBodyFit`). */
export function panelBodyFit(
  size: { readonly width: number; readonly height: number },
  asHighAsHeld: boolean
): PanelBodyFit {
  const laidOut = size.width > 0 && size.height > 0;
  return {
    narrow: laidOut && size.width < PANEL_NARROW_BELOW_PX,
    low: laidOut && !asHighAsHeld && size.height < PANEL_LOW_BELOW_PX,
  };
}
