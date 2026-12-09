import { DOCUMENT, NgClass, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, signal } from '@angular/core';
import { LanguageService } from '@axe/application/i18n/language.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { type DockableFrame, type DockHost, isDockTool } from '@axe/application/ui/panel-dock-driver';
import { type PanelCarried, PanelDragService } from '@axe/application/ui/panel-drag.service';
import { capturePointer, releasePointer } from '@axe/core/input/pointer-capture';
import { isDomNode, isElementNode } from '@axe/core/util/dom-node';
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
import { type DockScroll, PanelDocker } from '@axe/ui/components/panel-dock-layer/panel-docker';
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

/**
 * The edge of a column or a band, beside the table, as it is drawn: with the button that puts it away,
 * and to be taken hold of where dragging it resizes it.
 */
interface DockEdge {
  readonly side: DockSide;
  /** How wide the column is, or how high the band, in px: what dragging the edge changes. */
  readonly thick: number;
  /** Whether the edge may be dragged to resize the column or the band (see `PanelDockService.resizable`). */
  readonly resizes: boolean;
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

/**
 * The bar showing how far an edge whose docked panels and tools run on past its island is scrolled
 * along: its track along the side of the island nearest the edge of the screen, and its thumb, as
 * long as the share of the edge the island shows, as far along as the edge is scrolled.
 */
interface DockScrollBar {
  readonly side: DockSide;
  readonly across: boolean;
  readonly track: DockBox;
  /** How far along the track the thumb starts, and how long it is. */
  readonly from: number;
  readonly length: number;
  /** How far the edge scrolls for each pixel the thumb is drawn along the track. */
  readonly rate: number;
}

/** The island an edge is drawn as, and where the line between the two rows of a band runs across it (see `islands`). */
interface DockIsland {
  readonly side: DockSide;
  readonly box: DockBox;
  /** How far down from the island's top the line between a band's row of tools and its panels runs; none where it is one row. */
  readonly rowLine: number | null;
}

/** How far from the corners of its island a scroll bar's track keeps, clear of their rounding. */
const SCROLL_TRACK_INSET_PX = 14;

/** How thick a scroll bar's track is to take hold of, its thumb drawn thinner along its middle. */
const SCROLL_TRACK_THICK_PX = 10;

/** How far a scroll bar's track stands in from the side of its island. */
const SCROLL_TRACK_OFF_PX = 2;

/** The shortest a scroll bar's thumb is drawn, however little of its edge the island shows. */
const SCROLL_THUMB_LEAST_PX = 28;

/** How far a line of a wheel's turn, as some mice count it, scrolls an edge. */
const WHEEL_LINE_PX = 16;

/** Whether an element scrolls its own content in a direction, and has room to scroll this way yet. */
function scrollsItself(element: Element, across: boolean, toward: number): boolean {
  const style = getComputedStyle(element);
  const overflow = across ? style.overflowX : style.overflowY;
  if (overflow !== 'auto' && overflow !== 'scroll') return false;
  const at = across ? element.scrollLeft : element.scrollTop;
  const most = across ? element.scrollWidth - element.clientWidth : element.scrollHeight - element.clientHeight;
  return toward < 0 ? at > 0 : at < most - 0.5;
}

/** Whether a frame docked is one drawn in an element of its own, as every frame the docking code docks is. */
function isHostFrame(frame: DockableFrame): frame is DockableFrame & DockHost {
  return typeof (frame as Partial<DockHost>).draggablePanel === 'function';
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
  readonly kind: 'edge' | 'split' | 'scroll';
  readonly side: DockSide;
  readonly after: number;
  readonly pointerId: number;
  /** How far from the edge itself the pointer took an edge up, which it is drawn on from. */
  readonly off: { readonly x: number; readonly y: number };
  /** Where a scroll bar's thumb was taken hold of, along its track, and how far its edge was scrolled then. */
  readonly scroll?: { readonly at: number; readonly by: number; readonly rate: number };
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
  protected readonly docker = inject(PanelDocker);
  private readonly drag = inject(PanelDragService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly language = inject(LanguageService);

  private readonly document = inject(DOCUMENT);

  constructor() {
    effect((onCleanup) => {
      const carried = this.drag.carrying();
      if (!carried) return;
      const timer = setTimeout(() => this.heldLong.set(carried), DOCK_MARK_DELAY_MS);
      onCleanup(() => clearTimeout(timer));
    });
    const wheeled = (event: WheelEvent) => this.onWheel(event);
    const focused = (event: FocusEvent) => this.onFocusIn(event);
    this.document.addEventListener('wheel', wheeled, { capture: true, passive: false });
    this.document.addEventListener('focusin', focused);
    inject(DestroyRef).onDestroy(() => {
      this.document.removeEventListener('wheel', wheeled, { capture: true });
      this.document.removeEventListener('focusin', focused);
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
   * The edges of the columns and the bands drawn, each where it meets the table, where panels stand
   * and where only tools do, each put away by its button, and dragged to resize it where that resizes
   * it: not a band of tools alone, as high as its highest tool. A band folded to its bar has none, as
   * it is as high as its bar, and neither has one put away, which its strip stands for.
   */
  protected readonly edges = computed<readonly DockEdge[]>(() => {
    const columns = this.dock.columns();
    const folded = this.dock.foldedBands();
    const screen = this.dock.screen();
    return DOCK_SIDES.flatMap((side): DockEdge[] => {
      const thick = columns[side];
      if (!(thick > 0) || !this.dock.holdsAny(side) || this.dock.isStowed(side)) return [];
      const island = dockEdgeBox(side, columns, screen);
      const edge = { side, thick, resizes: this.dock.resizable(side), inset: thick + DOCK_ISLAND_GAP_PX };
      if (!isDockBand(side)) return [{ ...edge, across: false, from: island.top, length: island.height }];
      return folded[side] ? [] : [{ ...edge, across: true, from: island.left, length: island.width }];
    });
  });

  /**
   * The islands the columns and the bands drawn open stand on, each the whole of its edge (see
   * `dockEdgeBox`): one card for all that is docked there, its panels and tools drawn on it without
   * cards of their own. A band drawn in two rows (see `DockBandRows`) has a faint line ruling its row
   * of tools off from its panels, `rowLine` down from the island's top. A column or a band put away
   * has its strip instead.
   */
  protected readonly islands = computed<readonly DockIsland[]>(() => {
    const columns = this.dock.columns();
    const screen = this.dock.screen();
    const rows = this.dock.bandRows();
    return DOCK_SIDES.flatMap((side): DockIsland[] => {
      if (!(columns[side] > 0) || this.dock.isStowed(side)) return [];
      const box = dockEdgeBox(side, columns, screen);
      const row = isDockBand(side) ? rows[side] : 0;
      const rowLine = row > 0 ? (side === 'top' ? row : box.height - row) : null;
      return [{ side, box, rowLine }];
    });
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
   * The strips the columns and the bands put away are drawn as, each naming the panels and the tools
   * docked there, in the order they stand, and bringing them out again as it is pressed.
   */
  protected readonly strips = computed<readonly DockStrip[]>(() => {
    const columns = this.dock.columns();
    const screen = this.dock.screen();
    const docked = this.dock.dockedFrames();
    return this.dock.stowed().map((side): DockStrip => {
      const names = docked
        .filter((held) => held.spot.side === side)
        .sort((a, b) => a.spot.order - b.spot.order)
        .flatMap((held) => (isDockTool(held.frame) ? [held.frame.toolTitle()] : (held.frame.panelNames?.() ?? [])))
        .filter((name) => name.length > 0);
      const label = this.t('ui.panel.dockUnstow', { names: joinList(names, this.language.currentLang()) });
      const box = dockEdgeBox(side, columns, screen);
      return { side, box, across: isDockBand(side), names, icon: UNSTOW_ICON[side], label };
    });
  });

  protected readonly stripClass = STRIP_CLASS;

  /**
   * The scroll bars of the edges whose docked panels and tools run on past their islands (see
   * `PanelDocker.scrolls`), each along the side of the part of its island they are scrolled on nearest
   * the edge of the screen (see `PanelDocker.lanes`): none at an edge whose island shows all it holds,
   * nor at one put away.
   */
  protected readonly scrollBars = computed<readonly DockScrollBar[]>(() => {
    const scrolls = this.docker.scrolls();
    const lanes = this.docker.lanes();
    return this.islands().flatMap(({ side }) => {
      const scroll = scrolls[side];
      return scroll.most > 0 ? [this.scrollBarOf(side, lanes[side], scroll)] : [];
    });
  });

  private scrollBarOf(side: DockSide, island: DockBox, scroll: DockScroll): DockScrollBar {
    const across = isDockBand(side);
    const shown = across ? island.width : island.height;
    const long = Math.max(0, shown - 2 * SCROLL_TRACK_INSET_PX);
    const off = SCROLL_TRACK_OFF_PX;
    const thick = SCROLL_TRACK_THICK_PX;
    const track: DockBox = across
      ? {
          left: island.left + SCROLL_TRACK_INSET_PX,
          top: side === 'top' ? island.top + off : island.top + island.height - off - thick,
          width: long,
          height: thick,
        }
      : {
          left: side === 'left' ? island.left + off : island.left + island.width - off - thick,
          top: island.top + SCROLL_TRACK_INSET_PX,
          width: thick,
          height: long,
        };
    const length = Math.min(long, Math.max(SCROLL_THUMB_LEAST_PX, (long * shown) / (shown + scroll.most)));
    const room = long - length;
    return {
      side,
      across,
      track,
      from: room > 0 ? (room * scroll.by) / scroll.most : 0,
      length,
      rate: room > 0 ? scroll.most / room : 0,
    };
  }

  /** What the scroll bar of an edge is called, for whoever cannot see it. */
  protected get scrollLabel(): string {
    return this.t('ui.panel.dockScroll');
  }

  /**
   * Scrolls the edge whose island the wheel is turned over, where what is docked there runs on past
   * it: down a column, and across a band for a wheel turned either way, over its row of tools (see
   * `PanelDocker.lanes`), the panels beside them never being scrolled. The wheel is the edge's over
   * what is docked there and over the island's bare ground, and not over a panel or a tool floating
   * in front of it. What scrolls itself under the pointer, as a list in a panel, is scrolled first,
   * until it can go no further that way. The page scrolls nothing else for it, nor does the table.
   */
  private onWheel(event: WheelEvent): void {
    const scrolls = this.docker.scrolls();
    const lanes = this.docker.lanes();
    const over = this.islands().find(({ side }) => {
      const box = lanes[side];
      const inside =
        event.clientX >= box.left &&
        event.clientX < box.left + box.width &&
        event.clientY >= box.top &&
        event.clientY < box.top + box.height;
      return inside && scrolls[side].most > 0;
    });
    const target = isElementNode(event.target) ? event.target : null;
    if (!over || !target || !this.isOfEdge(target, over.side)) return;
    const across = isDockBand(over.side);
    const unit =
      event.deltaMode === 1
        ? WHEEL_LINE_PX
        : event.deltaMode === 2
          ? across
            ? lanes[over.side].width
            : lanes[over.side].height
          : 1;
    const turned = across && Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    const by = turned * unit;
    if (by === 0) return;
    for (let at: Element | null = target; at && at !== this.document.body; at = at.parentElement) {
      if (scrollsItself(at, across, by)) return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.docker.scrollEdgeBy(over.side, by);
  }

  /**
   * Whether an element under the pointer is the edge's at a side: in what is docked there, or the
   * table or the page's ground the island stands over, rather than in front of it.
   */
  private isOfEdge(element: Element, side: DockSide): boolean {
    const docked = this.dock
      .dockedFrames()
      .some(
        ({ frame, spot }) =>
          spot.side === side && isHostFrame(frame) && frame.draggablePanel().nativeElement.contains(element)
      );
    return (
      docked ||
      element === this.document.body ||
      element === this.document.documentElement ||
      !!element.closest('game-table')
    );
  }

  /** Brings a docked panel or tool that something in it has taken the focus in onto its island, scrolled out of it (see `PanelDocker.reveal`). */
  private onFocusIn(event: FocusEvent): void {
    const target = event.target;
    if (!isDomNode(target)) return;
    const held = this.dock
      .dockedFrames()
      .find(({ frame }) => isHostFrame(frame) && frame.draggablePanel().nativeElement.contains(target));
    if (held) this.docker.reveal(held.frame);
  }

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

  /** Takes hold of the thumb of an edge's scroll bar, which scrolls the edge as it is drawn along its track. */
  protected onGrabScroll(event: PointerEvent, bar: DockScrollBar): void {
    if (event.button !== 0) return;
    event.preventDefault();
    const at = bar.across ? event.clientX : event.clientY;
    const scroll = { at, by: this.docker.scrolls()[bar.side].by, rate: bar.rate };
    this.held = { kind: 'scroll', side: bar.side, after: 0, pointerId: event.pointerId, off: { x: 0, y: 0 }, scroll };
    capturePointer(event.currentTarget, event.pointerId);
  }

  protected onDrag(event: PointerEvent): void {
    const held = this.held;
    if (!held || held.pointerId !== event.pointerId) return;
    if (held.kind === 'scroll' && held.scroll) {
      const at = isDockBand(held.side) ? event.clientX : event.clientY;
      this.docker.scrollEdgeTo(held.side, held.scroll.by + (at - held.scroll.at) * held.scroll.rate);
    } else if (held.kind === 'edge') {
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
