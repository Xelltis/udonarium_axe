import { DOCUMENT } from '@angular/common';
import { computed, DestroyRef, effect, inject, Injectable, signal } from '@angular/core';
import { DockingChoiceService } from '@axe/application/ui/docking-choice.service';
import { OverlayModeService } from '@axe/application/ui/overlay-mode.service';
import {
  type DockableFrame,
  isDockedTool,
  isDockTool,
  PANEL_DOCK_DRIVER_LOADER,
  type PanelDockDriver,
} from '@axe/application/ui/panel-dock-driver';
import { ViewportService } from '@axe/application/ui/viewport.service';
import {
  columnWidthAt,
  DOCK_SIDES,
  DOCK_TOOL_COLUMN_MOST_PX,
  DOCK_TOOL_ROW_LEAST_PX,
  type DockBandRows,
  type DockBandSide,
  type DockColumns,
  dockLeasts,
  type DockSide,
  type DockSpot,
  fitDockColumns,
  type FoldedBands,
  hasDockColumns,
  isDockBand,
  NO_DOCK_COLUMNS,
  NO_STOWED_SIDES,
  sameDockColumns,
  type StowedSides,
  tableInsetsOf,
  type TableRange,
  tableRangeOf,
  tableStripHeightOf,
  withColumnWidth,
} from '@axe/domain/ui/panel-dock';

/** The style property the width of the left column is written to on the page's root, for styles to read. */
export const TABLE_LEFT_PROPERTY = '--axe-table-left';

/** The same for the right column. */
export const TABLE_RIGHT_PROPERTY = '--axe-table-right';

/** The style property the height of the band docked at the top is written to. */
export const TABLE_TOP_PROPERTY = '--axe-table-top';

/** The same for the band docked at the bottom. */
export const TABLE_BOTTOM_PROPERTY = '--axe-table-bottom';

/** A frame docked, and where. */
export interface DockedFrame {
  readonly frame: DockableFrame;
  readonly spot: DockSpot;
}

/**
 * The columns of panels docked at the left and the right of the screen, the bands docked at the top
 * and the bottom, and the part of the screen they leave the table: the one place that says where the
 * table is drawn on the page.
 *
 * Which panels are docked, and where, is the frames' own to say: each frame that stands is offered
 * here, and a column stands at a side for as long as a frame says it is docked there, so a frame
 * that goes, however it goes, takes its column with it. How wide each column is drawn is kept here,
 * by the side: made as wide as the panel docked there first, and changed by dragging its edge.
 *
 * What is drawn over the table, or kept to it, reads its range here rather than from the window,
 * from script through `tableRange` and from styles through the four properties written on the
 * page's root. With nothing docked the range is the whole window, and nothing is written.
 *
 * Docking panels and drawing them in their columns is the work of code fetched the first time it is
 * wanted (see `load`), so a screen with nothing docked never waits for it.
 *
 * Panels are docked only on a screen wide enough for it, and never on the screen laid over a
 * stream. Panels docked while they may not be keep their place, and their columns are drawn again
 * once they may.
 */
@Injectable({ providedIn: 'root' })
export class PanelDockService {
  private readonly document = inject(DOCUMENT);
  private readonly viewport = inject(ViewportService);
  private readonly overlayMode = inject(OverlayModeService);
  private readonly choice = inject(DockingChoiceService);
  private readonly loader = inject(PANEL_DOCK_DRIVER_LOADER);
  private readonly frames = signal<readonly DockableFrame[]>([]);
  private readonly widths = signal<DockColumns>(NO_DOCK_COLUMNS, { equal: sameDockColumns });
  /**
   * How wide each column of tools alone has been drawn by dragging its edge; 0 where its edge has not
   * been dragged since a tool opened it (see `asked`). A band of tools alone has no edge to drag.
   */
  private readonly toolEdges = signal<DockColumns>(NO_DOCK_COLUMNS, { equal: sameDockColumns });
  private readonly size = signal(this.windowSize(), {
    equal: (a, b) => a.width === b.width && a.height === b.height,
  });
  private readonly fetched = signal<PanelDockDriver | null>(null);
  private readonly stowing = signal<StowedSides>(NO_STOWED_SIDES);
  /** How high the strip under the table is asked to be; 0 for none (see `setStrip`). */
  private readonly strip = signal(0);
  private fetching: Promise<PanelDockDriver | null> | null = null;

  /** The size of the window, followed as it is resized. */
  readonly screen = this.size.asReadonly();

  /** The docking code, once it has been fetched (see `load`); null until then. */
  readonly driver = this.fetched.asReadonly();

  /** The frames docked, each with where it is docked, in the order the frames were offered. */
  readonly dockedFrames = computed<readonly DockedFrame[]>(() =>
    this.frames().flatMap((frame) => {
      const spot = frame.docking()?.spot;
      return spot ? [{ frame, spot }] : [];
    })
  );

  /**
   * How high the row of tools of each band is drawn beside its unfolded panels (see `DockBandRows`): as
   * the highest tool standing there, and no lower than a panel folded to its head there needs (see
   * `DOCK_TOOL_ROW_LEAST_PX`); 0 for a band with no unfolded panel, or with nothing beside them.
   */
  readonly bandRows = computed<DockBandRows>(
    () => {
      const open = (side: DockBandSide) =>
        this.dockedFrames().some((one) => one.spot.side === side && !isDockedTool(one.frame) && !one.frame.isFolded());
      return {
        top: open('top') ? this.toolRowAt('top') : 0,
        bottom: open('bottom') ? this.toolRowAt('bottom') : 0,
      };
    },
    { equal: (a, b) => a.top === b.top && a.bottom === b.bottom }
  );

  /**
   * How high the row of tools of a band is drawn once an unfolded panel stands there (see `bandRows`):
   * as the highest tool there, no lower than a panel folded to its head there needs, or than one more
   * folded so (`addingCard`); 0 where nothing would stand beside the unfolded panels. Read as a signal.
   */
  toolRowAt(side: DockBandSide, addingCard = false): number {
    const held = this.dockedFrames().filter((one) => one.spot.side === side);
    const tools = held.flatMap((one) => (isDockedTool(one.frame) ? [one.frame.toolHeight()] : []));
    const folded = addingCard || held.some((one) => !isDockedTool(one.frame) && one.frame.isFolded());
    const cards = folded ? DOCK_TOOL_ROW_LEAST_PX : 0;
    return tools.length > 0 || cards > 0 ? Math.round(Math.max(cards, ...tools)) : 0;
  }

  /**
   * How wide the columns are asked to be: as kept for each side a panel is docked at, and none
   * elsewhere, before they are fitted to the screen, a band holding panels with its row of tools
   * besides (see `bandRows`). Where only tools stand, a column is as wide as the widest of them is
   * laid out, up to `DOCK_TOOL_COLUMN_MOST_PX`, until its edge is dragged, and then as wide as it was dragged to; a band is as high as
   * the highest of them always, each standing at the height it is laid out at, so that it has no edge
   * to drag (see `resizable`).
   */
  readonly asked = computed<DockColumns>(
    () => {
      const docked = this.dockedFrames();
      const rows = this.bandRows();
      const at = (side: DockSide) => {
        const held = docked.filter((one) => one.spot.side === side);
        if (held.length < 1) return 0;
        if (held.some((one) => !isDockedTool(one.frame))) {
          return columnWidthAt(this.widths(), side) + (isDockBand(side) ? rows[side] : 0);
        }
        const across = (one: DockedFrame) => {
          if (!isDockedTool(one.frame)) return 0;
          return isDockBand(side) ? one.frame.toolHeight() : one.frame.toolWidth();
        };
        const own = Math.round(Math.max(...held.map(across)));
        if (isDockBand(side)) return own;
        return this.toolEdges()[side] || Math.min(own, DOCK_TOOL_COLUMN_MOST_PX);
      };
      return { left: at('left'), right: at('right'), top: at('top'), bottom: at('bottom') };
    },
    { equal: sameDockColumns }
  );

  /**
   * How wide each column and how high each band is drawn at the least: as a column or a band of
   * panels is at an edge where a panel stands, and as asked where only tools stand (see `dockLeasts`).
   */
  readonly leasts = computed<DockColumns>(
    () => dockLeasts(this.asked(), (side) => this.holdsPanel(side), this.bandRows()),
    { equal: sameDockColumns }
  );

  /**
   * How high each band at the top and the bottom is drawn folded: where it holds panels and every one
   * of them is folded to its head, as its row of tools, as high as a head standing there needs (see
   * `DOCK_TOOL_ROW_LEAST_PX`) or as the highest tool beside them; 0 where any is open, or none stands.
   */
  readonly foldedBands = computed<FoldedBands>(
    () => {
      const docked = this.dockedFrames();
      const folded = (side: DockSide) => {
        const held = docked.filter((one) => one.spot.side === side);
        const panels = held.filter((one) => !isDockedTool(one.frame));
        if (panels.length < 1 || panels.some((one) => !one.frame.isFolded())) return 0;
        const tools = held.flatMap((one) => (isDockedTool(one.frame) ? [one.frame.toolHeight()] : []));
        return Math.round(Math.max(DOCK_TOOL_ROW_LEAST_PX, ...tools));
      };
      return { top: folded('top'), bottom: folded('bottom') };
    },
    { equal: (a, b) => a.top === b.top && a.bottom === b.bottom }
  );

  /**
   * Whether the screen leaves room over the table for panels and tools to stand clear of one another:
   * not a narrow screen, where the panels fill it, nor the screen laid over a stream. It is the
   * screen's own, whether or not this browser docks.
   */
  readonly roomy = computed(() => !this.viewport.isCompact() && !this.overlayMode.active());

  /**
   * Whether panels and tools may be docked on this screen: not where this browser turned docking off
   * (see `DockingChoiceService`), nor where the screen has no room for it (see `roomy`).
   */
  readonly allowed = computed(() => this.choice.chosen() && this.roomy());

  /**
   * The edges whose column or band is put away, drawn as a strip naming its panels and tools (see
   * `DOCK_STOWED_PX`): of those put away, each a panel or a tool is docked at, in the order the sides go. None
   * while no column is drawn, as on a narrow screen, where every panel is drawn as panels are there,
   * and those put away are put away again once columns are drawn again.
   */
  readonly stowed = computed<StowedSides>(
    () => (this.allowed() ? DOCK_SIDES.filter((side) => this.stowing().includes(side) && this.holdsAny(side)) : []),
    { equal: (a, b) => a.length === b.length && a.every((side, index) => side === b[index]) }
  );

  /**
   * How much of the screen the panels docked at each edge take now, fitted to the screen: how wide
   * the columns and how high the bands, a column or a band put away as its strip. None where
   * docking is not allowed.
   */
  readonly columns = computed(() => this.columnsOn(this.size()), { equal: sameDockColumns });

  /**
   * The same with none put away: where the panels of a column or a band put away stand, out of sight,
   * so that they are not laid out again until it is brought out.
   */
  readonly openColumns = computed(() => this.columnsOn(this.size(), NO_STOWED_SIDES), { equal: sameDockColumns });

  /** Whether any column is drawn now. */
  readonly docked = computed(() => hasDockColumns(this.columns()));

  constructor() {
    const destroyRef = inject(DestroyRef);
    const view = this.document.defaultView;
    if (view) {
      const resized = () => this.size.set(this.windowSize());
      view.addEventListener('resize', resized);
      destroyRef.onDestroy(() => view.removeEventListener('resize', resized));
    }
    this.writeColumns();
    effect(() => this.writeColumns());
    destroyRef.onDestroy(() => this.writeColumns(NO_DOCK_COLUMNS));
  }

  /** Offers a frame, whose columns are drawn while it says it is docked. Answers the way to take the offer back. */
  register(frame: DockableFrame): () => void {
    this.frames.update((frames) => [...frames, frame]);
    return () => this.frames.update((frames) => frames.filter((offered) => offered !== frame));
  }

  /** The tools offered to be docked, known by their names, read as a signal. */
  readonly tools = computed(() => this.frames().filter(isDockTool));

  /** Whether a frame of panels, rather than only tools, is docked at an edge. Read as a signal. */
  holdsPanel(side: DockSide): boolean {
    return this.dockedFrames().some((held) => held.spot.side === side && !isDockedTool(held.frame));
  }

  /** Whether anything, a frame of panels or a tool, is docked at an edge. Read as a signal. */
  holdsAny(side: DockSide): boolean {
    return this.dockedFrames().some((held) => held.spot.side === side);
  }

  /**
   * Whether the column or the band at a side has an edge to be dragged to resize it: one where a frame
   * of panels is docked, and a column where only tools are, which they are drawn as wide as. A band of
   * tools alone is as high as its highest tool (see `asked`), so it has none. Read as a signal.
   */
  resizable(side: DockSide): boolean {
    return this.holdsPanel(side) || (!isDockBand(side) && this.holdsAny(side));
  }

  /** Whether the column or the band at a side is put away (see `stowed`). Read as a signal. */
  isStowed(side: DockSide): boolean {
    return this.stowed().includes(side);
  }

  /**
   * Puts the column or the band at a side away, to a strip at its edge naming its panels and tools,
   * and gives the table the rest; what is docked there stands as it stood, out of sight. Nothing is
   * put away where nothing is docked.
   */
  stow(side: DockSide): void {
    if (!this.holdsAny(side) || this.stowing().includes(side)) return;
    this.stowing.update((sides) => [...sides, side]);
  }

  /** Brings the column or the band at a side out again, where it was put away. */
  unstow(side: DockSide): void {
    if (this.stowing().includes(side)) this.stowing.update((sides) => sides.filter((one) => one !== side));
  }

  /**
   * How wide the column at a side, or how high the band at the top or the bottom, is kept for the
   * panels docked there, in px: as `setColumnWidth` was last told, without the row of tools a band
   * adds to it (see `asked`), which comes and goes with the tools. What is remembered of a side and
   * brought back is read here, so that bringing it back draws it as high as it was, rather than
   * higher by its row of tools each time.
   */
  panelThicknessAt(side: DockSide): number {
    return columnWidthAt(this.widths(), side);
  }

  /** Has the column at a side drawn this wide, or the band at the top or the bottom this high, fitted to the screen. */
  setColumnWidth(side: DockSide, width: number): void {
    this.widths.update((widths) => withColumnWidth(widths, side, width));
  }

  /**
   * Has the column of tools alone at a side drawn this wide as its edge is dragged (see `asked`); 0
   * draws it as its tools are laid out again. A band of tools alone keeps the height of its tools.
   */
  setToolEdge(side: DockSide, width: number): void {
    this.toolEdges.update((edges) => withColumnWidth(edges, side, width));
  }

  /**
   * Keeps a strip under the table this high for a part of a docked panel to stand in, between the
   * columns, the table drawn over it as far as it keeps its least height; 0 gives it back to the table.
   * How high it is drawn is read off `columns`.
   */
  setStrip(height: number): void {
    this.strip.set(height);
  }

  /**
   * Fetches the docking code where it has not been yet, and answers with it: null where it cannot be
   * had, as where the app hands in no way to fetch it, and a later call tries again.
   */
  load(): Promise<PanelDockDriver | null> {
    const fetched = this.fetched();
    if (fetched) return Promise.resolve(fetched);
    if (!this.loader) return Promise.resolve(null);
    this.fetching ??= this.loader().then(
      (driver) => {
        this.fetched.set(driver);
        return driver;
      },
      () => {
        this.fetching = null;
        return null;
      }
    );
    return this.fetching;
  }

  /**
   * Hands the docking code to `use`: at once where it is at hand, and once it has been fetched
   * otherwise (see `load`), null where it cannot be had. A menu offering the edges a panel or a tool
   * may be docked at opens through it, so that one opened before anything was docked offers them too.
   */
  withDriver(use: (driver: PanelDockDriver | null) => void): void {
    const fetched = this.fetched();
    if (fetched) use(fetched);
    else void this.load().then(use);
  }

  /**
   * The part of the screen the table is drawn in, worked out against the window as it is at this
   * moment, so a caller answering the window being resized never reads it as it was. Called from a
   * reactive context, it is followed again as columns come and go and as the window is resized.
   */
  tableRange(): TableRange {
    this.size();
    const screen = this.windowSize();
    return tableRangeOf(screen, this.columnsOn(screen));
  }

  /**
   * The part of a window that is the table's: the range of `tableRange` in the app's own window,
   * and the whole of a window a panel was taken out into, where nothing is docked.
   */
  tableRangeIn(view: Window): TableRange {
    if (view === this.document.defaultView) return this.tableRange();
    return tableRangeOf({ width: view.innerWidth, height: view.innerHeight }, NO_DOCK_COLUMNS);
  }

  private columnsOn(screen: { width: number; height: number }, stowed = this.stowed()): DockColumns {
    if (!this.allowed()) return NO_DOCK_COLUMNS;
    const columns = fitDockColumns(
      this.asked(),
      screen.width,
      screen.height,
      this.foldedBands(),
      this.leasts(),
      stowed
    );
    const under = hasDockColumns(columns) ? tableStripHeightOf(this.strip(), screen.height, columns) : 0;
    return under > 0 ? { ...columns, under } : columns;
  }

  private windowSize(): { width: number; height: number } {
    const view = this.document.defaultView;
    return { width: view?.innerWidth ?? 0, height: view?.innerHeight ?? 0 };
  }

  /** Writes how far in from each edge of the screen the table starts, its island and the gaps round it (see `tableInsetsOf`). */
  private writeColumns(columns: DockColumns = this.columns()): void {
    const style = this.document.documentElement.style;
    const insets = tableInsetsOf(columns);
    for (const side of DOCK_SIDES) writeWidth(style, PROPERTY_OF[side], insets[side]);
  }
}

/** The style property each edge's column or band is written to. */
const PROPERTY_OF: Readonly<Record<DockSide, string>> = {
  left: TABLE_LEFT_PROPERTY,
  right: TABLE_RIGHT_PROPERTY,
  top: TABLE_TOP_PROPERTY,
  bottom: TABLE_BOTTOM_PROPERTY,
};

function writeWidth(style: CSSStyleDeclaration, property: string, width: number): void {
  if (width > 0) style.setProperty(property, `${width}px`);
  else style.removeProperty(property);
}
