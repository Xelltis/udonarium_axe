/** How one panel opened by its name stands, as far as pressing its button reads it. */
export interface PanelCopyStand {
  /** Whether it stands in a window of its own rather than on the table. */
  readonly away: boolean;
  /** Whether its tab is the one its frame shows. */
  readonly frontTab: boolean;
  /** Whether its frame is folded to its bar. */
  readonly folded: boolean;
  /** Whether its frame is docked at a side of the screen. */
  readonly docked: boolean;
  /** Whether the column or the band it is docked in is put away. */
  readonly stowed: boolean;
  /** Where its frame stands among the floating panels, the higher the nearer the front. */
  readonly order: number;
}

/**
 * What pressing the button of a panel opened by its name does, for the copies of it standing: opens
 * one, brings one forward, closes one, or brings the window of its own one stands in forward.
 */
export type PanelPress =
  | { readonly kind: 'open' }
  | { readonly kind: 'forward'; readonly copy: number }
  | { readonly kind: 'close'; readonly copy: number }
  | { readonly kind: 'focusAway'; readonly copy: number };

/**
 * What pressing the button of a panel opened by its name does (`copies` being how each copy of it
 * stands, `frontOrder` where the floating panel in front of all the others stands).
 *
 * With none standing, it opens one. With one in sight in front of the others, it closes that one:
 * shown in its frame, unfolded, and floating in front of every other floating panel, or docked in a
 * column or a band that is out. Otherwise it brings forward the copy nearest the front, a floating
 * one before a docked one, so that it is seen. A copy in a window of its own is never opened again
 * on the table: where every copy stands away, the window of the first is brought forward.
 */
export function panelPress(copies: readonly PanelCopyStand[], frontOrder: number): PanelPress {
  const onTable = copies.map((stand, copy) => ({ stand, copy })).filter(({ stand }) => !stand.away);
  if (onTable.length === 0) return copies.length > 0 ? { kind: 'focusAway', copy: 0 } : { kind: 'open' };

  const inSight = ({ stand }: { stand: PanelCopyStand }) =>
    stand.frontTab && !stand.folded && (stand.docked ? !stand.stowed : stand.order >= frontOrder);
  const seen = onTable.find((one) => !one.stand.docked && inSight(one)) ?? onTable.find(inSight);
  if (seen) return { kind: 'close', copy: seen.copy };

  const nearest = onTable.reduce((best, one) => (nearness(one.stand) > nearness(best.stand) ? one : best));
  return { kind: 'forward', copy: nearest.copy };
}

/** How near the front a copy stands, any floating one nearer than every docked one. */
function nearness(stand: PanelCopyStand): number {
  return stand.docked ? Number.NEGATIVE_INFINITY : stand.order;
}
