import { NgClass, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { PanelDragService } from '@axe/application/ui/panel-drag.service';
import { capturePointer, releasePointer } from '@axe/core/input/pointer-capture';
import { DOCK_SIDES, type DockBox, dockMarkBox, type DockSide, isDockBand } from '@axe/domain/ui/panel-dock';
import { PanelDocker } from '@axe/ui/components/panel-dock-layer/panel-docker';
import { DOCK_SIDE_LABEL } from '@axe/ui/dock-context-menu';
import { Z_DOCK_BAND, Z_DOCK_EDGE, Z_DOCK_LABEL } from '@axe/ui/z-layers';

/**
 * Where a panel carried about would land beside a column, as the band showing it is drawn, with the
 * edge of the screen it stands at.
 */
interface DockBand {
  readonly box: DockBox;
  readonly side: DockSide;
  readonly label: string;
}

/** The edge of a column or a band, beside the table, as it is drawn to be taken hold of. */
interface DockEdge {
  readonly side: DockSide;
  /** How far in from its edge of the screen the edge stands, in px. */
  readonly inset: number;
  /** Whether the edge is that of a band at the top or the bottom, running across rather than down. */
  readonly across: boolean;
  /** Where a band's edge starts across the screen and how long it runs, between the columns; 0 for a column's. */
  readonly left: number;
  readonly width: number;
}

/** The mark at an edge something carried may be docked at, as it is drawn. */
interface DockMark {
  readonly side: DockSide;
  readonly box: DockBox;
  /** The mark of the arrow pointing at the edge. */
  readonly icon: string;
  readonly label: string;
  /** Whether what is carried would land at this edge if let go of now. */
  readonly aimed: boolean;
}

/** The arrow of the mark at each edge, pointing at it. */
const MARK_ICON: Readonly<Record<DockSide, string>> = {
  left: 'arrow_back',
  right: 'arrow_forward',
  top: 'arrow_upward',
  bottom: 'arrow_downward',
};

/**
 * What is taken hold of to change an edge: the edge itself, beside the table, or the line after a
 * place between two panels next to one another there.
 */
type Held = {
  readonly kind: 'edge' | 'split';
  readonly side: DockSide;
  readonly after: number;
  readonly pointerId: number;
};

/**
 * What docking panels at the edges of the screen draws besides the panels: the band showing where a
 * panel carried by its bar would land if let go of, for as long as it would, the edge of each column
 * and band drawn, which is dragged to make it wider or narrower, or higher or lower, and the table
 * the smaller or larger for it, and the line between the two panels of a column shared by two, which is dragged to give
 * the one more of the column and the other less.
 *
 * It decides nothing: where a panel would land is the drag's to say, and where the columns stand
 * the docking code's. Its code is fetched the first time a panel is carried or docked.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'panel-dock-layer',
  templateUrl: './panel-dock-layer.component.html',
  imports: [NgClass, NgTemplateOutlet],
  host: { class: 'contents' },
})
export class PanelDockLayerComponent {
  private readonly dock = inject(PanelDockService);
  private readonly docker = inject(PanelDocker);
  private readonly drag = inject(PanelDragService);
  private readonly t = inject(TRANSLATE_FN);

  protected readonly bandLayer = Z_DOCK_BAND;
  protected readonly labelLayer = Z_DOCK_LABEL;
  protected readonly edgeLayer = Z_DOCK_EDGE;
  /** How thick an edge or a line between two panels is to take hold of, half over either side of it, in px. */
  protected readonly grabWidth = 8;
  /** The short strokes of the grip drawn at the middle of every edge and every line between two frames. */
  protected readonly gripStrokes = [0, 1, 2];

  /** The band showing where the panel carried would land if let go of now; null while it would not. */
  protected readonly band = computed<DockBand | null>(() => {
    const aim = this.drag.dockAim();
    const box = aim ? this.docker.previewAt(aim.landing, aim.size, aim.tool) : null;
    if (!aim || !box) return null;
    const { side, join } = aim.landing;
    return { box, side, label: this.t(join ? 'ui.panel.dockJoin' : DOCK_SIDE_LABEL[side]) };
  });

  /**
   * The marks at the edges what is carried may be docked at, shown from the moment it is taken hold
   * of so that the edges are seen before the pointer reaches one (see `PanelDocker.markedSides`). The
   * one at the edge it would land at is marked as aimed at.
   */
  protected readonly marks = computed<readonly DockMark[]>(() => {
    const carried = this.drag.carrying();
    if (!carried) return [];
    const screen = this.dock.screen();
    const aimed = this.drag.dockAim()?.landing.side ?? null;
    return this.docker.markedSides(carried.tool).map((side) => ({
      side,
      box: dockMarkBox(side, screen),
      icon: MARK_ICON[side],
      label: this.t(DOCK_SIDE_LABEL[side]),
      aimed: side === aimed,
    }));
  });

  /**
   * The edges of the columns and the bands drawn, each where it meets the table. A band folded to its
   * bar has none, as it is as high as its bar, and neither has an edge where only tools stand, as
   * they keep the size they are laid out at.
   */
  protected readonly edges = computed<readonly DockEdge[]>(() => {
    const columns = this.dock.columns();
    const folded = this.dock.foldedBands();
    const across = Math.max(0, this.dock.screen().width - columns.left - columns.right);
    return DOCK_SIDES.flatMap((side): DockEdge[] => {
      const inset = columns[side];
      if (!(inset > 0) || !this.dock.holdsPanel(side)) return [];
      if (!isDockBand(side)) return [{ side, inset, across: false, left: 0, width: 0 }];
      return folded[side] ? [] : [{ side, inset, across: true, left: columns.left, width: across }];
    });
  });

  /** The lines between each two unfolded panels next to one another at an edge (see `PanelDocker.splits`). */
  protected readonly splits = this.docker.splits;

  /** What the edges of the columns are called, for whoever cannot see them. */
  protected get edgeLabel(): string {
    return this.t('ui.panel.dockColumnWidth');
  }

  /** What the edges of the bands at the top and the bottom are called. */
  protected get bandEdgeLabel(): string {
    return this.t('ui.panel.dockBandHeight');
  }

  /** What the lines between two panels one under the other in a column are called. */
  protected get splitLabel(): string {
    return this.t('ui.panel.dockColumnSplit');
  }

  /** What the lines between two panels side by side in a band are called. */
  protected get bandSplitLabel(): string {
    return this.t('ui.panel.dockBandSplit');
  }

  private held: Held | null = null;

  protected onGrab(event: PointerEvent, kind: Held['kind'], side: DockSide, after = 0): void {
    if (event.button !== 0) return;
    event.preventDefault();
    this.held = { kind, side, after, pointerId: event.pointerId };
    capturePointer(event.currentTarget, event.pointerId);
  }

  protected onDrag(event: PointerEvent): void {
    const held = this.held;
    if (!held || held.pointerId !== event.pointerId) return;
    if (held.kind === 'edge') this.docker.dragEdgeTo(held.side, event.clientX, event.clientY);
    else this.docker.dragSplitTo(held.side, held.after, event.clientX, event.clientY);
  }

  protected onLetGo(event: PointerEvent): void {
    if (!this.held || this.held.pointerId !== event.pointerId) return;
    this.held = null;
    releasePointer(event.currentTarget, event.pointerId);
  }
}
