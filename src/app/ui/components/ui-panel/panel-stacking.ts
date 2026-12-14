import { computed, untracked } from '@angular/core';
import { DraggableDirective } from '@axe/ui/directives/draggable.directive';
import { Z_DOCKED_PANEL, Z_FILLED_PANEL } from '@axe/ui/z-layers';

/**
 * Where a frame is drawn among what stands over the table: among the panels that float, numbered as
 * they are brought forward; lifted among them over the toolbars, the bands and the menu while it
 * fills the screen, docked or not; or kept out of that numbering on a layer of its own, as one
 * whatever opened it asked for, or the layer of docked panels, at a number there.
 */
export type PanelStand =
  { readonly shelf: 'stacked' | 'filled' } | { readonly shelf: 'kept'; readonly layer: number; readonly at: number };

/** Whether a frame stands the same in both. */
export function samePanelStand(a: PanelStand, b: PanelStand): boolean {
  if (a.shelf !== 'kept' || b.shelf !== 'kept') return a.shelf === b.shelf;
  return a.layer === b.layer && a.at === b.at;
}

/**
 * Where a frame is drawn among the panels: on the layer it was opened on where it asked for one, and
 * never under it filling the screen; lifted over the toolbars while it fills the screen; on the layer
 * of docked panels while it is docked; among the panels that float otherwise. Whether it is docked is
 * asked only where nothing before settles it.
 */
export function panelStandOf(filled: boolean, layer: number, docked: () => boolean): PanelStand {
  if (layer > 0) return { shelf: 'kept', layer, at: filled ? Math.max(layer, Z_FILLED_PANEL) : layer };
  if (filled) return { shelf: 'filled' };
  if (docked()) return { shelf: 'kept', layer: Z_DOCKED_PANEL, at: Z_DOCKED_PANEL };
  return { shelf: 'stacked' };
}

/** What a frame's place among the panels is worked out from. */
export interface PanelStackingHost {
  /** Whether the frame fills the screen, as it does on a narrow one. */
  filled(): boolean;
  /** The layer the frame was opened on, or 0 where it was opened among the panels that float. */
  layer(): number;
  /** Whether the frame is docked at a side. */
  docked(): boolean;
  /** What numbers the frame among the panels. */
  draggable(): DraggableDirective;
}

/**
 * Where a frame stands among the panels, followed as its state changes: the one place that decides
 * it (see {@link PanelStacking.restack}).
 */
export class PanelStacking {
  /** Where the frame was last stood (see `restack`); null before it first was. */
  private stackedOn: PanelStand | null = null;

  constructor(private readonly host: PanelStackingHost) {}

  /** Where the frame is drawn among the panels, as its state puts it (see `restack`). */
  private readonly stand = computed<PanelStand>(
    () => panelStandOf(this.host.filled(), this.host.layer(), () => this.host.docked()),
    { equal: samePanelStand }
  );

  /**
   * Stands the frame on the shelf its state puts it on, where it is not on it already: the one place
   * that decides where the frame stands among the panels, followed as it fills the screen and stops,
   * is docked and comes off, and as the screen narrows and widens. The numbers are written by the
   * frame's `DraggableDirective`, which numbers the panels that float from one.
   *
   * A frame filling the screen, docked or not, is lifted among the panels that float to stand over the
   * toolbars and the menu, and a panel brought forward meanwhile stands in front of it. Once it stops,
   * one that floats goes back to where it stood among them, and one docked to the layer of docked
   * panels, the rest of them numbered from one again in the order they stand. One that comes off its
   * column is brought in front of them. A frame on a layer of its own is kept on it, filling the
   * screen or not, and left out of their numbering: filling the screen, it stands over the toolbars
   * and the menu as well, and never under the layer it was opened on, as over a modal.
   */
  restack(): void {
    const stand = this.stand();
    const from = this.stackedOn;
    if (from && samePanelStand(stand, from)) return;
    this.stackedOn = stand;
    untracked(() => this.standOn(stand, from));
  }

  private standOn(stand: PanelStand, from: PanelStand | null): void {
    const draggable = this.host.draggable();
    if (stand.shelf === 'kept') draggable.keepOn(stand.layer, stand.at);
    else if (stand.shelf === 'filled') draggable.lift(Z_FILLED_PANEL);
    else if (from !== null) draggable.standInStack();
  }
}
