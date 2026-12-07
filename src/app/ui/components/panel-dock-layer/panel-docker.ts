import { afterNextRender, computed, inject, Injectable, Injector, signal, untracked } from '@angular/core';
import type { PanelBox } from '@axe/application/ui/panel.service';
import { type DockedFrame, PanelDockService } from '@axe/application/ui/panel-dock.service';
import {
  type DockableFrame,
  type DockHost,
  isDockedTool,
  type PanelDockDriver,
} from '@axe/application/ui/panel-dock-driver';
import {
  bandRoomFor,
  DOCK_COLUMN_SIDES,
  DOCK_SIDES,
  dockBandHeightOf,
  type DockBox,
  dockColumnWidthOf,
  type DockLanding,
  dockLandingAt,
  dockLeasts,
  dockMostAt,
  dockOrderFor,
  type DockPlace,
  type DockShares,
  type DockSide,
  dockSideAt,
  type DockSlot,
  dockSlotBox,
  draggedBandHeight,
  draggedColumnWidth,
  draggedUpperShare,
  EVEN_DOCK_SHARES,
  fitDockColumns,
  isDockBand,
  isDockTool,
  type PanelDocking,
  pulledOff,
  pulledOffCorner,
  shareAt,
  withColumnWidth,
  withShare,
} from '@axe/domain/ui/panel-dock';

/** A frame or a tool docked, as its column draws it: where, and what it is there (see `DockSlot`). */
interface Stacked extends DockedFrame {
  readonly slot: DockSlot;
}

/**
 * Docks panels at the edges of the screen and draws them there: the code fetched the first time a
 * panel is carried by its bar or an arrangement docks one (see `PanelDockDriver`).
 *
 * A band at the top or the bottom holds one panel, which a second joins as a tab, and can be folded
 * to its bar, leaving the table the rest. A column holds two panels at the most, one above the
 * other. The upper takes the share of the column kept for its side, which a panel docked beside
 * another makes even and the line between them changes; a panel folded to its bar leaves the rest of
 * the column to the other. Which panels stand in a column and in what order is read from the frames
 * themselves, so one that goes, however it goes, leaves the column to the one beside it.
 *
 * A tool, such as a toolbar or a clock, is docked the same way and counts as a panel does, but is
 * drawn as high as it is laid out: a band of one tool is as high as the tool, a column of tools as
 * wide as the first was, and a panel beside a tool in a column has the rest of it. Nothing joins a
 * tool as a tab, so an edge full with one takes nothing more.
 */
@Injectable({ providedIn: 'root' })
export class PanelDocker implements PanelDockDriver {
  private readonly panelDock = inject(PanelDockService);
  private readonly injector = inject(Injector);
  private readonly shares = signal<DockShares>(EVEN_DOCK_SHARES, {
    equal: (a, b) => a.left === b.left && a.right === b.right,
  });
  /** The docking each frame was last drawn for, which tells a frame that has come off its column by itself. */
  private readonly drawn = new WeakMap<DockHost, PanelDocking>();

  /** The panels docked at each side, from the top of the column down. */
  private readonly stacked = computed(() => {
    const columns: Record<DockSide, Stacked[]> = { left: [], right: [], top: [], bottom: [] };
    for (const held of this.panelDock.dockedFrames()) {
      const slot = isDockedTool(held.frame) ? held.frame.toolHeight() : held.frame.isFolded();
      columns[held.spot.side].push({ ...held, slot });
    }
    for (const side of DOCK_SIDES) columns[side].sort((a, b) => a.spot.order - b.spot.order);
    return columns;
  });

  /**
   * Where a panel let go of here would land beside a column, as the drag reads it (see
   * `dockLandingAt`), or a tool, which never goes into what stands there as a tab: a band for it
   * needs only the room it is laid out in.
   */
  landingAt(x: number, y: number, tool: { readonly height: number } | null = null): DockLanding | null {
    if (!this.panelDock.allowed()) return null;
    const screen = this.panelDock.screen();
    const side = dockSideAt(x, screen.width, y, screen.height);
    if (!side) return null;
    const column = this.stacked()[side];
    const least = tool ? tool.height : undefined;
    if (isDockBand(side) && column.length < 1 && !bandRoomFor(screen.height, this.otherBandHeight(side), least)) {
      return null;
    }
    const upper = column.length > 0 ? (this.boxOf(column[0].frame)?.height ?? 0) : 0;
    const landing = dockLandingAt({ x, y }, screen, column.length, upper);
    if (landing?.join && (tool || isDockTool(column[landing.place]?.slot ?? false))) return null;
    return landing;
  }

  /** The frame standing at a place of a column, from the top; none where none does. */
  frameAt(at: DockPlace): DockableFrame | null {
    return this.stacked()[at.side][at.place]?.frame ?? null;
  }

  /**
   * The box a panel carried at this size would be drawn in, landing as told: what docking it there
   * would leave it, the columns and the bands fitted to the screen afresh, or the panel it would go
   * into as a tab. A tool carried is drawn at its own size. Read as a signal, it is followed as the
   * columns and the screen change.
   */
  previewAt(
    landing: DockLanding,
    size: { readonly width: number; readonly height: number },
    tool = false
  ): DockBox | null {
    if (!this.panelDock.allowed()) return null;
    const column = this.stacked()[landing.side];
    if (landing.join) {
      const into = column[landing.place]?.frame;
      return into ? this.boxOf(into) : null;
    }
    if (column.length >= dockMostAt(landing.side)) return null;
    const screen = this.panelDock.screen();
    const slots: DockSlot[] = column.map((held) => held.slot);
    slots.splice(Math.min(landing.place, slots.length), 0, tool ? size.height : false);
    const columns =
      column.length > 0 && (tool || this.panelDock.holdsPanel(landing.side))
        ? this.panelDock.columns()
        : this.columnsOpenedFor(landing.side, this.openedAt(landing.side, size, tool), !tool);
    return dockSlotBox({ side: landing.side, place: Math.min(landing.place, column.length) }, slots, columns, screen);
  }

  /** How wide a column, or how high a band, is opened for what is carried at this size: a panel within its bounds, a tool at its own. */
  private openedAt(side: DockSide, size: { readonly width: number; readonly height: number }, tool: boolean): number {
    const screen = this.panelDock.screen();
    if (tool) return Math.round(isDockBand(side) ? size.height : size.width);
    return isDockBand(side)
      ? dockBandHeightOf(size.height, screen.height)
      : dockColumnWidthOf(size.width, screen.width);
  }

  /** The columns and the bands fitted to the screen afresh, with the one at a side opened this much for a panel or a tool. */
  private columnsOpenedFor(side: DockSide, opened: number, panel: boolean) {
    const screen = this.panelDock.screen();
    const asked = withColumnWidth(this.panelDock.asked(), side, opened);
    const holdsPanel = (at: DockSide) => this.panelDock.holdsPanel(at) || (at === side && panel);
    return fitDockColumns(
      asked,
      screen.width,
      screen.height,
      this.panelDock.foldedBands(),
      dockLeasts(asked, holdsPanel)
    );
  }

  /**
   * The box a frame docked is drawn in now; none for a frame that floats, or while its column is not
   * drawn. Read as a signal, it is followed as the columns, the screen and the panel beside it change.
   */
  boxOf(frame: DockableFrame): DockBox | null {
    const spot = frame.docking()?.spot;
    if (!spot) return null;
    const column = this.stacked()[spot.side];
    const place = Math.max(
      0,
      column.findIndex((held) => held.frame === frame)
    );
    return dockSlotBox(
      { side: spot.side, place },
      column.map((held) => held.slot),
      this.panelDock.columns(),
      this.panelDock.screen(),
      shareAt(this.shares(), spot.side)
    );
  }

  /**
   * The line between the two panels of the column at each side that holds two neither of which is
   * folded, as far down the screen as it is drawn; none where a tool stands, as high as it is. Read
   * as a signal.
   */
  readonly splits = computed(() =>
    DOCK_COLUMN_SIDES.flatMap((side) => {
      const column = this.stacked()[side];
      if (column.length < 2 || column.some((held) => held.slot !== false)) return [];
      const upper = this.boxOf(column[0].frame);
      return upper ? [{ side, at: upper.height, left: upper.left, width: upper.width }] : [];
    })
  );

  /**
   * Has the column at a side as wide as its edge beside the table, dragged to this point, makes it
   * (see `draggedColumnWidth`), or the band at the top or the bottom as high (see `draggedBandHeight`):
   * the table is left the rest.
   */
  dragEdgeTo(side: DockSide, x: number, y: number): void {
    const columns = this.panelDock.columns();
    const screen = this.panelDock.screen();
    if (isDockBand(side)) {
      this.panelDock.setColumnWidth(side, draggedBandHeight(side, y, screen.height, this.otherBandHeight(side)));
      return;
    }
    const other = side === 'left' ? columns.right : columns.left;
    this.panelDock.setColumnWidth(side, draggedColumnWidth(side, x, screen.width, other));
  }

  /** Shares the column at a side between its two panels as the line between them, dragged this far down, does. */
  dragSplitTo(side: DockSide, y: number): void {
    this.shares.update((shares) => withShare(shares, side, draggedUpperShare(y, this.panelDock.screen().height)));
  }

  /**
   * Docks a frame at a place of a column, or under what is docked at a side, as `PanelDockDriver.dock`
   * tells: a column it opens is as wide as the frame floated, and one it is the second panel of is
   * shared evenly. A tool opens its column as wide as it floated and its band as high, nothing less;
   * a panel docked beside tools alone has the column made as wide as a panel's.
   */
  dock(host: DockHost, at: DockSide | DockPlace, before: PanelBox, folded = false): boolean {
    if (!host.mayDock()) return false;
    const side = typeof at === 'string' ? at : at.side;
    const column = this.stacked()[side].filter((held) => held.frame !== host);
    const order = dockOrderFor(
      typeof at === 'string' ? column.length : at.place,
      column.map((held) => held.spot.order),
      dockMostAt(side)
    );
    if (order === null) return false;
    const tool = isDockedTool(host);
    if (column.length < 1 || (!tool && !this.panelDock.holdsPanel(side))) {
      this.panelDock.setColumnWidth(side, this.openedAt(side, before, tool));
    }
    if (column.length > 0) this.shares.update((shares) => withShare(shares, side, 0.5));
    if (host.isMinimized()) host.toggleMinimize();
    host.docking.set({ spot: { side, order }, before });
    host.restack();
    this.draw(host);
    if (folded && this.mayFold(host)) host.toggleMinimize();
    return true;
  }

  /** Takes a docked frame off its column to float at a box, in front of the other panels. */
  undock(host: DockHost, box: PanelBox): void {
    host.docking.set(null);
    this.float(host, box);
  }

  /**
   * Follows where a frame is docked, from an effect of the frame's: it reads what the frame's box in
   * its column is made of, and then draws it there, or stands it floating where it came off by itself.
   */
  follow(host: DockHost): void {
    const docking = host.docking();
    if (docking) {
      this.boxOf(host);
      host.isFullScreen();
    }
    untracked(() => {
      if (docking) this.draw(host);
      else {
        const left = this.drawn.get(host);
        if (left) this.float(host, left.before);
      }
    });
  }

  /** Draws a docked frame where its column has it, unless it fills the screen, and notes what it was drawn for. */
  draw(host: DockHost): void {
    const docking = host.docking();
    if (!docking) return;
    this.drawn.set(host, docking);
    const box = this.boxOf(host);
    if (!box || host.isFullScreen()) return;
    host.applyPanelBox(host.draggablePanel().nativeElement, box.left, box.top, box.width, box.height);
  }

  /**
   * Pulls a docked frame off its column once its bar is drawn far enough from where it was taken hold
   * of, at the size it floated at and under the pointer, turned again as it was turned before, the
   * drag carrying it on; short of that, it is drawn back where it is docked.
   *
   * The point of its bar it was taken hold of by is put under the pointer as the frame floats at the
   * size it had, and again once it is drawn: shrunk to its content or folded to its bar, it is laid
   * out at another size than that, which only drawing it tells (see `pulledOffCorner`). It is moved
   * by as much as the two differ, so it is carried on from where the pointer has taken it meanwhile.
   */
  pullOff(host: DockHost, grip: { x: number; y: number }, at: { x: number; y: number }): void {
    const docking = host.docking();
    const docked = docking ? this.boxOf(host) : null;
    if (!docking || !docked || host.isFullScreen() || !pulledOff(grip, at)) {
      this.draw(host);
      return;
    }
    const { before } = docking;
    const degrees = host.rotationDegrees();
    const column: DockBox = docked;
    const corner = pulledOffCorner(grip, at, column, before, degrees);
    this.undock(host, { ...corner, width: before.width, height: before.height });
    host.regrab(host.left, host.top);
    afterNextRender(
      {
        earlyRead: () => (host.docking() ? null : host.drawnSize()),
        write: (drawn) => {
          if (!drawn || !(drawn.width > 0) || !(drawn.height > 0)) return;
          const kept = pulledOffCorner(grip, at, column, drawn, degrees);
          const shift = { x: kept.left - corner.left, y: kept.top - corner.top };
          if (shift.x === 0 && shift.y === 0) return;
          const now = host.restingBox();
          host.regrab(now.left + shift.x, now.top + shift.y);
        },
      },
      { injector: this.injector }
    );
  }

  /**
   * Whether a docked frame may be folded: alone in its band at the top or the bottom, which gives the
   * table the rest, or beside another panel in its column that is not folded, which then takes the
   * rest of it. Beside a tool, which is as high as it is laid out, it stays open.
   */
  mayFold(host: DockHost): boolean {
    const side = host.docking()?.spot.side;
    if (!side) return false;
    if (isDockBand(side)) return true;
    const others = this.stacked()[side].filter((held) => held.frame !== host);
    return others.length > 0 && others.every((held) => held.slot === false);
  }

  /** How far down its column a docked frame stands, from the top; 0 for one that floats. */
  placeOf(frame: DockableFrame): number {
    const side = frame.docking()?.spot.side;
    return side
      ? Math.max(
          0,
          this.stacked()[side].findIndex((held) => held.frame === frame)
        )
      : 0;
  }

  /** The share of the column at a side the upper of two panels is given. */
  upperShareAt(side: DockSide): number {
    return shareAt(this.shares(), side);
  }

  /** Has the column at a side drawn this wide, and shared so between two panels in it. */
  setColumn(side: DockSide, width: number, upperShare: number): void {
    this.panelDock.setColumnWidth(side, width);
    this.shares.update((shares) => withShare(shares, side, upperShare));
  }

  /** How high the band at the other edge from this one is drawn now; 0 for none. */
  private otherBandHeight(side: DockSide): number {
    const columns = this.panelDock.columns();
    return side === 'top' ? columns.bottom : columns.top;
  }

  /** Stands a frame come off its column at a box, in front of the other panels. */
  private float(host: DockHost, box: PanelBox): void {
    this.drawn.delete(host);
    host.restack();
    host.floatAt(box);
  }
}
