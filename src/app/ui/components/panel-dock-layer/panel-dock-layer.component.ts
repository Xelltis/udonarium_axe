import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { PanelDragService } from '@axe/application/ui/panel-drag.service';
import { capturePointer, releasePointer } from '@axe/core/input/pointer-capture';
import { DOCK_SIDES, type DockBox, type DockSide } from '@axe/domain/ui/panel-dock';
import { PanelDocker } from '@axe/ui/components/panel-dock-layer/panel-docker';
import { Z_DOCK_BAND, Z_DOCK_EDGE } from '@axe/ui/z-layers';

/** Where a panel carried about would land beside a column, as the band showing it is drawn. */
interface DockBand {
  readonly box: DockBox;
  readonly label: string;
}

/** The edge of a column, beside the table, as it is drawn to be taken hold of. */
interface DockEdge {
  readonly side: DockSide;
  /** How far in from its side of the screen the edge stands, in px. */
  readonly inset: number;
}

/** What is taken hold of to change a column: its edge, across, or the line between its two panels, down. */
type Held = { readonly kind: 'edge' | 'split'; readonly side: DockSide; readonly pointerId: number };

/**
 * What docking panels at the sides of the screen draws besides the panels: the band showing where a
 * panel carried by its bar would land if let go of, for as long as it would, the edge of each column
 * drawn, which is dragged to make the column wider or narrower and the table the narrower or wider
 * for it, and the line between the two panels of a column shared by two, which is dragged to give
 * the one more of the column and the other less.
 *
 * It decides nothing: where a panel would land is the drag's to say, and where the columns stand
 * the docking code's. Its code is fetched the first time a panel is carried or docked.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'panel-dock-layer',
  templateUrl: './panel-dock-layer.component.html',
  host: { class: 'contents' },
})
export class PanelDockLayerComponent {
  private readonly dock = inject(PanelDockService);
  private readonly docker = inject(PanelDocker);
  private readonly drag = inject(PanelDragService);
  private readonly t = inject(TRANSLATE_FN);

  protected readonly bandLayer = Z_DOCK_BAND;
  protected readonly edgeLayer = Z_DOCK_EDGE;
  /** How thick an edge or a line between two panels is to take hold of, half over either side of it, in px. */
  protected readonly grabWidth = 8;

  /** The band showing where the panel carried would land if let go of now; null while it would not. */
  protected readonly band = computed<DockBand | null>(() => {
    const aim = this.drag.dockAim();
    const box = aim ? this.docker.previewAt(aim.landing, aim.width) : null;
    if (!aim || !box) return null;
    const key = aim.landing.join
      ? 'ui.panel.dockJoin'
      : aim.landing.side === 'left'
        ? 'ui.panel.dockLeft'
        : 'ui.panel.dockRight';
    return { box, label: this.t(key) };
  });

  /** The edges of the columns drawn, each where its column meets the table. */
  protected readonly edges = computed<readonly DockEdge[]>(() => {
    const columns = this.dock.columns();
    return DOCK_SIDES.map((side) => ({ side, inset: side === 'left' ? columns.left : columns.right })).filter(
      (edge) => edge.inset > 0
    );
  });

  /** The lines between the two panels of each column shared by two, neither of them folded. */
  protected readonly splits = this.docker.splits;

  /** What the edges are called, for whoever cannot see them. */
  protected get edgeLabel(): string {
    return this.t('ui.panel.dockColumnWidth');
  }

  /** What the lines between two panels are called. */
  protected get splitLabel(): string {
    return this.t('ui.panel.dockColumnSplit');
  }

  private held: Held | null = null;

  protected onGrab(event: PointerEvent, kind: Held['kind'], side: DockSide): void {
    if (event.button !== 0) return;
    event.preventDefault();
    this.held = { kind, side, pointerId: event.pointerId };
    capturePointer(event.currentTarget, event.pointerId);
  }

  protected onDrag(event: PointerEvent): void {
    const held = this.held;
    if (!held || held.pointerId !== event.pointerId) return;
    if (held.kind === 'edge') this.docker.dragEdgeTo(held.side, event.clientX);
    else this.docker.dragSplitTo(held.side, event.clientY);
  }

  protected onLetGo(event: PointerEvent): void {
    if (!this.held || this.held.pointerId !== event.pointerId) return;
    this.held = null;
    releasePointer(event.currentTarget, event.pointerId);
  }
}
