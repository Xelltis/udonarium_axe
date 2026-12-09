import { NgClass, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { LanguageService } from '@axe/application/i18n/language.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { isDockedTool } from '@axe/application/ui/panel-dock-driver';
import { type PanelCarried, PanelDragService } from '@axe/application/ui/panel-drag.service';
import { capturePointer, releasePointer } from '@axe/core/input/pointer-capture';
import { joinList } from '@axe/core/util/join-list';
import {
  DOCK_ISLAND_GAP_PX,
  DOCK_MARK_DELAY_MS,
  DOCK_SIDES,
  type DockBox,
  dockEdgeBox,
  dockMarkBox,
  type DockSide,
  isDockBand,
} from '@axe/domain/ui/panel-dock';
import { PanelDocker } from '@axe/ui/components/panel-dock-layer/panel-docker';
import { DOCK_SIDE_LABEL } from '@axe/ui/dock-context-menu';
import { Z_DOCK_BAND, Z_DOCK_EDGE, Z_DOCK_ISLAND, Z_DOCK_LABEL } from '@axe/ui/z-layers';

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
  /** How wide the column is, or how high the band, in px: what dragging the edge changes. */
  readonly thick: number;
  /** How far in from its edge of the screen the edge stands, in px: in the gap between its island and the table. */
  readonly inset: number;
  /** Whether the edge is that of a band at the top or the bottom, running across rather than down. */
  readonly across: boolean;
  /** Where the edge starts along its island and how long it runs: across for a band, down for a column. */
  readonly from: number;
  readonly length: number;
}

/** A column or a band put away, as the strip at its edge that brings it out again is drawn. */
interface DockStrip {
  readonly side: DockSide;
  readonly box: DockBox;
  /** Whether the strip runs across the screen, as a band's does, rather than down it. */
  readonly across: boolean;
  /** The names of the panels docked there, from the top of the column or the left of the band. */
  readonly names: readonly string[];
  /** The mark of the arrow pointing the way it comes out. */
  readonly icon: string;
  readonly label: string;
}

/** The arrow on the button that puts away the column or the band at each edge, pointing at the edge. */
const STOW_ICON: Readonly<Record<DockSide, string>> = {
  left: 'chevron_left',
  right: 'chevron_right',
  top: 'expand_less',
  bottom: 'expand_more',
};

/** The arrow on the strip of each edge, pointing the way the column or the band comes out. */
const UNSTOW_ICON: Readonly<Record<DockSide, string>> = {
  left: 'chevron_right',
  right: 'chevron_left',
  top: 'expand_more',
  bottom: 'expand_less',
};

/** How the strip at each edge lays out the names it holds: down a column, across a band. */
const STRIP_CLASS: Readonly<Record<DockSide, string>> = {
  left: 'flex-col py-2',
  right: 'flex-col py-2',
  top: 'flex-row px-2',
  bottom: 'flex-row px-2',
};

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

/** Where the line and the grip of a separator lie, as classes put on each. */
interface GripPlace {
  readonly line: string;
  readonly grip: string;
}

/** Where the line and the grip lie on a line between two panels, running down or across, and on each edge's strip. */
const GRIP_PLACES: Readonly<Record<'down' | 'across' | DockSide, GripPlace>> = {
  down: { line: 'inset-y-0 left-1/2 w-px -translate-x-1/2', grip: 'top-1/2 left-1/2 -translate-1/2' },
  across: { line: 'inset-x-0 top-1/2 h-px -translate-y-1/2', grip: 'top-1/2 left-1/2 -translate-1/2' },
  left: { line: 'inset-y-0 left-0 w-px -translate-x-1/2', grip: 'top-1/2 left-0 -translate-1/2' },
  right: { line: 'inset-y-0 right-0 w-px translate-x-1/2', grip: 'top-1/2 right-0 translate-x-1/2 -translate-y-1/2' },
  top: { line: 'inset-x-0 top-0 h-px -translate-y-1/2', grip: 'top-0 left-1/2 -translate-1/2' },
  bottom: {
    line: 'inset-x-0 bottom-0 h-px translate-y-1/2',
    grip: 'bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2',
  },
};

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
  /** How far from the edge itself the pointer took an edge up, which it is drawn on from. */
  readonly off: { readonly x: number; readonly y: number };
};

/**
 * What docking panels at the edges of the screen draws besides the panels: the band showing where a
 * panel carried by its bar would land if let go of, for as long as it would, the edge of each column
 * and band drawn, which is dragged to make it wider or narrower, or higher or lower, and the table
 * the smaller or larger for it, and the line between the two panels of a column shared by two, which is dragged to give
 * the one more of the column and the other less. Beside each edge stands the button that puts the column or the band
 * away, and at the edge of each put away the strip naming its panels, which brings it out again.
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
  private readonly language = inject(LanguageService);

  constructor() {
    effect((onCleanup) => {
      const carried = this.drag.carrying();
      if (!carried) return;
      const timer = setTimeout(() => this.heldLong.set(carried), DOCK_MARK_DELAY_MS);
      onCleanup(() => clearTimeout(timer));
    });
  }

  protected readonly bandLayer = Z_DOCK_BAND;
  protected readonly islandLayer = Z_DOCK_ISLAND;
  protected readonly labelLayer = Z_DOCK_LABEL;
  protected readonly edgeLayer = Z_DOCK_EDGE;
  /**
   * How thick an edge or a line between two panels is to take hold of, in px: a line between two
   * panels half over either, and an edge wholly over the table, so that the scrollbar at the side of
   * a docked panel stays its own.
   */
  protected readonly grabWidth = 8;
  /**
   * Where the line and the grip of a separator lie in what is taken hold of: at the middle of a line
   * between two panels, running `down` or across, and at the side `at` of an edge's strip that meets
   * its column or band, the grip half over the column or band.
   */
  protected gripPlaceOf(down: boolean, at: DockSide | undefined): GripPlace {
    return GRIP_PLACES[at ?? (down ? 'down' : 'across')];
  }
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

  /** What is carried that has been held long enough for the marks to be drawn (`DOCK_MARK_DELAY_MS`). */
  private readonly heldLong = signal<PanelCarried | null>(null);

  /**
   * The marks at the edges what is carried may be docked at, drawn once it has been held for
   * `DOCK_MARK_DELAY_MS`, so that the edges are seen before the pointer reaches one and a click that
   * takes it up for a moment draws none (see `PanelDocker.markedSides`). Letting go over a mark docks
   * it there from the moment it is taken up, as letting go at the edge itself does. The one at the
   * edge it would land at is marked as aimed at.
   */
  protected readonly marks = computed<readonly DockMark[]>(() => {
    const carried = this.drag.carrying();
    if (!carried || this.heldLong() !== carried) return [];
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
   * they keep the size they are laid out at, nor one put away, which its strip stands for.
   */
  protected readonly edges = computed<readonly DockEdge[]>(() => {
    const columns = this.dock.columns();
    const folded = this.dock.foldedBands();
    const screen = this.dock.screen();
    return DOCK_SIDES.flatMap((side): DockEdge[] => {
      const thick = columns[side];
      if (!(thick > 0) || !this.dock.holdsPanel(side) || this.dock.isStowed(side)) return [];
      const island = dockEdgeBox(side, columns, screen);
      const inset = thick + DOCK_ISLAND_GAP_PX;
      if (!isDockBand(side)) return [{ side, thick, inset, across: false, from: island.top, length: island.height }];
      return folded[side] ? [] : [{ side, thick, inset, across: true, from: island.left, length: island.width }];
    });
  });

  /**
   * The islands the columns and the bands drawn open stand on, each the whole of its edge (see
   * `dockEdgeBox`): one card for all that is docked there, its panels and tools drawn on it without
   * cards of their own. A column or a band put away has its strip instead.
   */
  protected readonly islands = computed<readonly { readonly side: DockSide; readonly box: DockBox }[]>(() => {
    const columns = this.dock.columns();
    const screen = this.dock.screen();
    return DOCK_SIDES.flatMap((side) =>
      columns[side] > 0 && !this.dock.isStowed(side) ? [{ side, box: dockEdgeBox(side, columns, screen) }] : []
    );
  });

  /**
   * The lines between each two unfolded panels next to one another at an edge (see `PanelDocker.splits`),
   * each with how far along its island it stands: the room the panels before it take, as it is read out.
   */
  protected readonly splits = computed(() => {
    const columns = this.dock.columns();
    const screen = this.dock.screen();
    return this.docker.splits().map((split) => {
      const island = dockEdgeBox(split.side, columns, screen);
      return { ...split, along: split.down ? split.left - island.left : split.top - island.top };
    });
  });

  /**
   * The strips the columns and the bands put away are drawn as, each naming the panels docked there
   * and bringing them out again as it is pressed.
   */
  protected readonly strips = computed<readonly DockStrip[]>(() => {
    const columns = this.dock.columns();
    const screen = this.dock.screen();
    const docked = this.dock.dockedFrames();
    return this.dock.stowed().map((side): DockStrip => {
      const names = docked
        .filter((held) => held.spot.side === side && !isDockedTool(held.frame))
        .sort((a, b) => a.spot.order - b.spot.order)
        .flatMap((held) => held.frame.panelNames?.() ?? [])
        .filter((name) => name.length > 0);
      const label = this.t('ui.panel.dockUnstow', { names: joinList(names, this.language.currentLang()) });
      const box = dockEdgeBox(side, columns, screen);
      return { side, box, across: isDockBand(side), names, icon: UNSTOW_ICON[side], label };
    });
  });

  protected readonly stripClass = STRIP_CLASS;

  /** The arrow on the button that puts away the column or the band at an edge. */
  protected stowIcon(side: DockSide): string {
    return STOW_ICON[side];
  }

  /** What the button that puts away the column or the band at an edge is called. */
  protected get stowLabel(): string {
    return this.t('ui.panel.dockStow');
  }

  protected onStow(side: DockSide): void {
    this.dock.stow(side);
  }

  protected onUnstow(side: DockSide): void {
    this.dock.unstow(side);
  }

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
    const off = kind === 'edge' ? this.offEdge(side, event.clientX, event.clientY) : { x: 0, y: 0 };
    this.held = { kind, side, after, pointerId: event.pointerId, off };
    capturePointer(event.currentTarget, event.pointerId);
  }

  protected onDrag(event: PointerEvent): void {
    const held = this.held;
    if (!held || held.pointerId !== event.pointerId) return;
    if (held.kind === 'edge') {
      this.docker.dragEdgeTo(held.side, event.clientX - held.off.x, event.clientY - held.off.y);
    } else this.docker.dragSplitTo(held.side, held.after, event.clientX, event.clientY);
  }

  /**
   * How far from the edge at a side the pointer is, across it, as an edge is taken hold of by a strip
   * lying over the table beside it: the column or band is drawn on from where it stood, without
   * jumping to the pointer. The edge is that of its island, the gap round it in from its column.
   */
  private offEdge(side: DockSide, x: number, y: number): { x: number; y: number } {
    const inset = this.dock.columns()[side] + DOCK_ISLAND_GAP_PX;
    const screen = this.dock.screen();
    switch (side) {
      case 'left':
        return { x: x - inset, y: 0 };
      case 'right':
        return { x: x - (screen.width - inset), y: 0 };
      case 'top':
        return { x: 0, y: y - inset };
      case 'bottom':
        return { x: 0, y: y - (screen.height - inset) };
    }
  }

  protected onLetGo(event: PointerEvent): void {
    if (!this.held || this.held.pointerId !== event.pointerId) return;
    this.held = null;
    releasePointer(event.currentTarget, event.pointerId);
  }
}
