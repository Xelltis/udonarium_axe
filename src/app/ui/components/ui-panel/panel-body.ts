import { inject, type Signal, signal } from '@angular/core';
import type { PanelBodyFit } from '@axe/domain/ui/panel-body';

/**
 * The body of the panel a part is drawn in, for a part that must lay itself out for the room the
 * body has in its code rather than its classes: one that hands it on as an input to a part of its
 * own, say. A class reads the same through the `narrow:` and `low:` variants.
 *
 * `PanelTabSlotComponent` is it for whatever it holds.
 */
export abstract class PanelBody {
  /** How the body is laid out for the room it has (see `panelBodyFit`). */
  abstract readonly fit: Signal<PanelBodyFit>;
}

const UNFITTED = signal<PanelBodyFit>({ narrow: false, low: false }).asReadonly();

/**
 * How the body of the panel the caller is drawn in is laid out, read in an injection context.
 * Outside a panel the body is neither narrow nor low.
 */
export function injectPanelBodyFit(): Signal<PanelBodyFit> {
  return inject(PanelBody, { optional: true })?.fit ?? UNFITTED;
}
