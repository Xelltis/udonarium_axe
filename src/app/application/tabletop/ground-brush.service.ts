import { Injectable, signal } from '@angular/core';
import type { GroundBrushKind } from '@axe/domain/tabletop/ground/ground-brush';
import type { GroundPaintLayer } from '@axe/domain/tabletop/ground/ground-chunk-data';

/** How a stroke of the brush is laid: what it does, how wide, how hard, and what it paints or levels to. */
export interface GroundBrushSettings {
  readonly kind: GroundBrushKind;
  /** How far the brush reaches from its middle, in cells. */
  readonly radius: number;
  /** How hard each dab presses: up to a cell for raising and lowering, a share for the rest. */
  readonly strength: number;
  readonly layer: GroundPaintLayer;
}

/**
 * The brush the master raises, lowers, smooths, flattens and paints the ground of the table in view
 * with: whether it is taken up and how it is set. What a stroke of it lays is `GroundStrokeService`'s.
 */
@Injectable({ providedIn: 'root' })
export class GroundBrushService {
  /** Whether presses on the table lay the brush rather than doing what they otherwise do. */
  readonly active = signal(false);
  readonly settings = signal<GroundBrushSettings>({ kind: 'raise', radius: 2, strength: 0.25, layer: 'grass' });
}
