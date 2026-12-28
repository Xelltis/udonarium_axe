import { afterNextRender, computed, effect, inject, Injectable, Injector, signal, untracked } from '@angular/core';
import type { PanelBox } from '@axe/application/ui/panel.service';
import { type DockedFrame, PanelDockService } from '@axe/application/ui/panel-dock.service';
import {
  type DockableFrame,
  type DockHost,
  type DockTool,
  isDockedTool,
  type PanelDockDriver,
} from '@axe/application/ui/panel-dock-driver';
import {
  alongEdge,
  bandRoomFor,
  DOCK_BAND_LEAST_PX,
  DOCK_COLUMN_SIDES,
  DOCK_SIDES,
  dockBandHeightOf,
  type DockBandRows,
  type DockBandSide,
  type DockBox,
  type DockBriefRoom,
  type DockColumns,
  dockColumnWidthOf,
  dockCutAt,
  dockEdgeBox,
  dockFits,
  type DockLanding,
  dockLandingAt,
  dockLeasts,
  dockMarkAt,
  dockMarkBox,
  dockOrderAt,
  type DockPlace,
  dockScrolledBoxes,
  dockScrollMost,
  type DockShares,
  dockSharesOf,
  type DockSide,
  dockSideAt,
  type DockSlot,
  dockSlotBoxes,
  dockSlotsFolded,
  dockSplitLines,
  dockToolLane,
  dockToolsToFold,
  dockToolsToUnfold,
  draggedBandHeight,
  draggedColumnWidth,
  draggedShares,
  EVEN_DOCK_SHARES,
  fitDockColumns,
  isDockBand,
  isDockTool,
  type PanelDocking,
  pulledOff,
  pulledOffCorner,
  sharesAt,
  spreadDockTools,
  withColumnWidth,
  withShares,
} from '@axe/domain/ui/panel-dock';

/** A frame or a tool docked, as its column draws it: where, and what it is there (see `DockSlot`). */
interface Stacked extends DockedFrame {
  readonly slot: DockSlot;
}

/**
 * A line between two unfolded panels next to one another at an edge, as it is drawn to be taken
 * hold of: across a column, or down a band, after which place, and where on the page.
 */
export interface DockSplit {
  readonly side: DockSide;
  readonly after: number;
  /** Whether the line runs down a band, between two panels side by side, rather than across a column. */
  readonly down: boolean;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/**
 * How far an edge is scrolled along now, and how far it may be: as far as what is docked there runs
 * on past the end of its island (see `dockScrollMost`), 0 where it all fits.
 */
export interface DockScroll {
  readonly by: number;
  readonly most: number;
}

/** No edge scrolled. */
const NOT_SCROLLED: Readonly<Record<DockSide, number>> = Object.freeze({ left: 0, right: 0, top: 0, bottom: 0 });

/** As far past a frame as anything it shows beside itself may reach: the whole window, whichever way it is longer. */
const PAST_FRAME = '100vmax';

/**
 * The outline a frame docked at a side is cut to, where it lies partly or wholly off its island (see
 * `dockCutOf`): its own box only as far along the edge as the island runs, and all that lies past its
 * side facing the table, where what it opens and names beside itself stands (a small menu, the name of
 * a button), at any height along the edge. Cut to its own box, those would be cut off with it.
 */
export function dockCutPath(side: DockSide, cut: { readonly before: number; readonly after: number }): string {
  const outward = side === 'left' || side === 'top';
  const edge = outward ? '0' : '100%';
  const facing = outward ? '100%' : '0';
  const beyond = outward ? `calc(100% + ${PAST_FRAME})` : `-${PAST_FRAME}`;
  const start = `${cut.before}px`;
  const end = `calc(100% - ${cut.after}px)`;
  const ahead = `-${PAST_FRAME}`;
  const behind = `calc(100% + ${PAST_FRAME})`;
  const corners: readonly (readonly [along: string, across: string])[] = [
    [start, edge],
    [start, facing],
    [ahead, facing],
    [ahead, beyond],
    [behind, beyond],
    [behind, facing],
    [end, facing],
    [end, edge],
  ];
  const band = isDockBand(side);
  return `polygon(${corners.map(([along, across]) => (band ? `${along} ${across}` : `${across} ${along}`)).join(', ')})`;
}

/**
 * Cuts the element of a frame docked to the island of its edge, where it is scrolled partly or wholly
 * off it (see `dockCutPath`): what lies off the island is neither seen nor pressed. Nothing is cut from
 * one that lies on it.
 */
function cutToIsland(element: HTMLElement, side: DockSide, cut: { before: number; after: number } | null): void {
  if (!cut || (cut.before <= 0 && cut.after <= 0)) {
    element.style.removeProperty('clip-path');
    return;
  }
  element.style.setProperty('clip-path', dockCutPath(side, cut));
}

/** What a frame docked at a side takes there: a tool its length along the edge, a panel whether it is folded. */
function slotOf(frame: DockedFrame['frame'], side: DockSide): DockSlot {
  if (!isDockedTool(frame)) return frame.isFolded();
  return isDockBand(side) ? frame.toolWidth() : frame.toolHeight();
}

/**
 * The attribute a frame standing in a column or a band put away is marked with, which the page's
 * styles hide it by, out of sight and out of reach, while it keeps its box, what is typed into it and
 * how far it is scrolled.
 */
export const STOWED_ATTRIBUTE = 'data-dock-stowed';

/** Marks a frame's element as put away, or as not, and has a frame put away let go of the focus it held. */
function stowAway(element: HTMLElement, stowed: boolean): void {
  if (element.hasAttribute(STOWED_ATTRIBUTE) === stowed) return;
  element.toggleAttribute(STOWED_ATTRIBUTE, stowed);
  const focused = element.ownerDocument.activeElement as Partial<HTMLElement> | null;
  if (stowed && focused && element.contains(focused as Node)) focused.blur?.();
}

/** Whether a frame docked is a tool the docking code may fold away for room (see `DockTool.foldForRoom`). */
function foldsForRoom(frame: DockedFrame['frame']): frame is DockTool {
  return isDockedTool(frame) && typeof (frame as Partial<DockTool>).foldForRoom === 'function';
}

/**
 * Whether a frame docked is laid out as it is drawn where it stands (see `DockTool.isLaidOutAsDrawn`):
 * a tool once it is measured so, and a frame of panels, which fills its place, always.
 */
function laidOutAsDrawn(frame: DockedFrame['frame']): boolean {
  if (!isDockedTool(frame)) return true;
  const tool = frame as Partial<DockTool>;
  return typeof tool.isLaidOutAsDrawn !== 'function' || tool.isLaidOutAsDrawn();
}

/** Whether a frame docked is one the docking code may fold and unfold, as every frame it docks is. */
function isHost(frame: DockedFrame['frame']): frame is DockHost {
  return typeof (frame as Partial<DockHost>).toggleMinimize === 'function';
}

/**
 * Docks panels at the edges of the screen and draws them there: the code fetched the first time a
 * panel is carried by its bar or an arrangement docks one (see `PanelDockDriver`).
 *
 * An edge holds as many panels as it has room for, and every tool docked there: a column one under
 * another, and a band at the top or the bottom side by side; where the tools leave no room, the edge
 * runs on past the end of its island and is scrolled along (see `scrolls`). A tool, such as a
 * toolbar or a clock, takes as much of the edge as it is laid out at, a panel folded to its bar takes
 * its bar, and the unfolded panels share the rest by the shares kept for the edge (see `DockShares`),
 * which a panel docked there makes even and the line between two of them changes. One more lands at the place along the edge nearest
 * the pointer, and a panel goes into the panel under the pointer as a tab where the edge has no room
 * for it (see `dockLandingAt`). Which panels stand at an edge and in what order is read from the
 * frames themselves, so one that goes, however it goes, leaves the edge to the rest.
 *
 * A panel is folded to its head as a tool is, and takes its head along the edge. A band whose panels
 * are all folded is as high as a head needs, or as its highest tool, and leaves the table the rest. A
 * column of panels alone keeps an unfolded panel for as long as it holds one: a panel there is folded
 * only beside another that is not, and the first is unfolded again once none is. Beside a tool every
 * panel in a column may be folded, as the tool keeps the column, and the rest of it stands empty.
 *
 * The tools at an edge give their room to the panels there: a panel is let in where it fits once the
 * tools that may be folded away are, and the tools are then folded for it from the last back, as far as
 * it needs, and unfolded again once a panel leaves; so too as the edge grows shorter or longer, as the
 * screen or the columns beside a band change (see `makeRoom`).
 */
@Injectable({ providedIn: 'root' })
export class PanelDocker implements PanelDockDriver {
  private readonly panelDock = inject(PanelDockService);
  private readonly injector = inject(Injector);
  private readonly shares = signal<DockShares>(EVEN_DOCK_SHARES, {
    equal: (a, b) => DOCK_SIDES.every((side) => a[side] === b[side]),
  });
  /** The panels docked at each side as last seen, each with whether it stood unfolded there (see `makeRoom`). */
  private seenPanels: ReadonlyMap<DockableFrame, { readonly side: DockSide; readonly open: boolean }> = new Map();
  /** How long each edge was as last seen (see `makeRoom`); none before the edges are first seen. */
  private seenLengths: Readonly<Record<DockSide, number>> | null = null;
  /**
   * The edges whose tools are yet to be folded or unfolded for room, as `makeRoom` found them, till
   * every tool there is laid out as it is drawn.
   */
  private readonly owedRoom = new Map<DockSide, 'fold' | 'unfold' | 'brief'>();
  /** Where each tool that says what it shows on its head stood as the edges were last gone over. */
  private seenBrief: ReadonlyMap<DockableFrame, DockSide> = new Map();
  /** The docking each frame was last drawn for, which tells a frame that has come off its column by itself. */
  private readonly drawn = new WeakMap<DockHost, PanelDocking>();
  /** How far each edge is asked to be scrolled along; drawn no further than it may be (see `scrolls`). */
  private readonly scrolled = signal<Readonly<Record<DockSide, number>>>(NOT_SCROLLED);

  /** How long each edge is (see `lengthAt`), read as a signal. */
  private readonly lengths = computed<Readonly<Record<DockSide, number>>>(
    () => ({
      left: this.lengthAt('left'),
      right: this.lengthAt('right'),
      top: this.lengthAt('top'),
      bottom: this.lengthAt('bottom'),
    }),
    { equal: (a, b) => DOCK_SIDES.every((side) => a[side] === b[side]) }
  );

  /** The panels and tools docked at each side, from the top of a column or the left of a band. */
  private readonly stacked = computed(() => {
    const columns: Record<DockSide, Stacked[]> = { left: [], right: [], top: [], bottom: [] };
    for (const held of this.panelDock.dockedFrames()) {
      const { side } = held.spot;
      columns[side].push({ ...held, slot: slotOf(held.frame, side) });
    }
    for (const side of DOCK_SIDES) columns[side].sort((a, b) => a.spot.order - b.spot.order);
    return columns;
  });

  /** Whether everything docked at each side is laid out as it is drawn there (see `laidOutAsDrawn`). */
  private readonly laidOutSides = computed(
    () => {
      const stacked = this.stacked();
      const sides = {} as Record<DockSide, boolean>;
      for (const side of DOCK_SIDES) sides[side] = stacked[side].every((held) => laidOutAsDrawn(held.frame));
      return sides;
    },
    { equal: (a, b) => DOCK_SIDES.every((side) => a[side] === b[side]) }
  );

  /**
   * The boxes what is docked at each side is laid out in along its edge, in the order it stands there,
   * before the edge is scrolled: past the end of its island where it runs on (see `dockSlotLengths`).
   * Where the column or the band is put away, the boxes it stands in out of sight, as it would be drawn open.
   */
  private readonly laidOut = computed(() => {
    const screen = this.panelDock.screen();
    const shares = this.shares();
    const rows = this.panelDock.bandRows();
    const at = (side: DockSide) =>
      dockSlotBoxes(
        side,
        this.spreadAt(side),
        this.columnsAt(side),
        screen,
        sharesAt(shares, side),
        isDockBand(side) ? rows[side] : 0
      );
    return { left: at('left'), right: at('right'), top: at('top'), bottom: at('bottom') };
  });

  /**
   * How far each edge is scrolled along now, and how far it may be (see `DockScroll`): as far as it
   * is asked to be, no further than what is docked there runs on past the end of its island. Read as
   * a signal.
   */
  readonly scrolls = computed<Readonly<Record<DockSide, DockScroll>>>(
    () => {
      const laidOut = this.laidOut();
      const asked = this.scrolled();
      const screen = this.panelDock.screen();
      const at = (side: DockSide): DockScroll => {
        const island = dockEdgeBox(side, this.columnsAt(side), screen);
        const most = dockScrollMost(side, laidOut[side], island, this.slotsAt(side));
        return { by: Math.min(Math.max(0, asked[side]), most), most };
      };
      return { left: at('left'), right: at('right'), top: at('top'), bottom: at('bottom') };
    },
    {
      equal: (a, b) => DOCK_SIDES.every((side) => a[side].by === b[side].by && a[side].most === b[side].most),
    }
  );

  /** The boxes what is docked at each side is drawn in now: as it is laid out, scrolled along its edge as far as the edge is. */
  private readonly boxes = computed(() => {
    const laidOut = this.laidOut();
    const scrolls = this.scrolls();
    const at = (side: DockSide) => dockScrolledBoxes(side, laidOut[side], scrolls[side].by, this.slotsAt(side));
    return { left: at('left'), right: at('right'), top: at('top'), bottom: at('bottom') };
  });

  constructor() {
    effect(() => {
      for (const side of DOCK_COLUMN_SIDES) {
        const column = this.stacked()[side];
        const panels = column.filter((held) => !isDockedTool(held.frame));
        const first = panels[0]?.frame;
        if (column.length > panels.length || panels.some((held) => held.slot === false)) continue;
        if (!first || !isHost(first)) continue;
        untracked(() => first.toggleMinimize());
      }
    });
    effect(() => {
      const stacked = this.stacked();
      const lengths = this.lengths();
      const laidOut = this.laidOutSides();
      untracked(() => this.makeRoom(stacked, lengths, laidOut));
    });
  }

  /**
   * Folds and unfolds the tools at the edges for room as the panels there come and go. Where a panel
   * comes to stand unfolded at an edge, docked there or unfolded there, the tools there are folded
   * away from the last back as far as the unfolded panels need (see `dockToolsToFold`). Where one
   * leaves an edge, closed, taken off or docked at another, and none comes, the tools folded there for
   * room are unfolded again from the first on as far as the panels left keep their least (see
   * `dockToolsToUnfold`). So too where an edge grows shorter, which may leave the panels there less
   * than their least, or longer, which may leave room for a tool folded for them. What a hand folds or
   * unfolds is left as it is till a panel comes or goes, or the edge changes its length. A tool that says
   * what it shows on its head (`saysInBrief`) gives up little by being folded, and is folded as well as it
   * is docked itself where a panel stands that wants the room. The tools at
   * an edge are folded or unfolded so only once every tool there is laid out as it is drawn (`laidOut`):
   * one docked or folded just now is not yet as high as it stands there, and is measured first. Where
   * an edge is found to need room and then to free it, or the other way, before that, the last stands.
   */
  private makeRoom(
    stacked: Readonly<Record<DockSide, readonly Stacked[]>>,
    lengths: Readonly<Record<DockSide, number>>,
    laidOut: Readonly<Record<DockSide, boolean>>
  ): void {
    const seen = new Map<DockableFrame, { readonly side: DockSide; readonly open: boolean }>();
    const brief = new Map<DockableFrame, DockSide>();
    const needing = new Set<DockSide>();
    const freed = new Set<DockSide>();
    for (const side of DOCK_SIDES) {
      for (const held of stacked[side]) {
        if (isDockedTool(held.frame)) {
          if (foldsForRoom(held.frame) && held.frame.saysInBrief()) brief.set(held.frame, side);
          continue;
        }
        const open = held.slot === false;
        const was = this.seenPanels.get(held.frame);
        seen.set(held.frame, { side, open });
        if (open && (was?.side !== side || !was.open)) needing.add(side);
      }
    }
    for (const [frame, was] of this.seenPanels) {
      if (seen.get(frame)?.side !== was.side) freed.add(was.side);
    }
    for (const side of DOCK_SIDES) {
      const was = this.seenLengths?.[side] ?? lengths[side];
      if (lengths[side] < was) needing.add(side);
      if (lengths[side] > was) freed.add(side);
    }
    for (const [frame, side] of brief) if (this.seenBrief.get(frame) !== side) this.owedRoom.set(side, 'brief');
    this.seenBrief = brief;
    this.seenPanels = seen;
    this.seenLengths = lengths;
    for (const side of freed) if (!needing.has(side)) this.owedRoom.set(side, 'unfold');
    for (const side of needing) this.owedRoom.set(side, 'fold');
    for (const [side, owed] of this.owedRoom) {
      if (!laidOut[side]) continue;
      this.owedRoom.delete(side);
      if (owed === 'unfold') this.unfoldToolsAt(side);
      else this.foldToolsAt(side, owed === 'brief');
    }
  }

  /**
   * Folds away for room the tools at the edge at a side that the unfolded panels there need the room of
   * (see `dockToolsToFold`), or those alone of them that say what they show on their heads.
   */
  private foldToolsAt(side: DockSide, briefAlone: boolean): void {
    const column = this.stacked()[side];
    const slots = column.map((held) => held.slot);
    const room = this.briefRoomAt(side);
    const foldable = this.foldableAt(side).map((may, place) => may && (!briefAlone || room.brief[place]));
    for (const place of dockToolsToFold(side, slots, foldable, this.lengthAt(side), room)) {
      const { frame } = column[place];
      if (foldsForRoom(frame)) frame.foldForRoom();
    }
  }

  /** Unfolds the tools folded for room at the edge at a side, as far as the panels there keep their least (see `dockToolsToUnfold`). */
  private unfoldToolsAt(side: DockSide): void {
    const column = this.stacked()[side];
    const slots = column.map((held) => held.slot);
    const unfolded = column.map(({ frame }) =>
      foldsForRoom(frame) && frame.isFoldedForRoom() ? frame.lengthBeforeRoom() : null
    );
    for (const place of dockToolsToUnfold(side, slots, unfolded, this.lengthAt(side), this.briefRoomAt(side))) {
      const { frame } = column[place];
      if (foldsForRoom(frame)) frame.foldToHead(false);
    }
  }

  /** What the unfolded panels at a side want of the tools there that say what they show on their heads (see `DockBriefRoom`). */
  private briefRoomAt(side: DockSide): DockBriefRoom {
    const column = this.stacked()[side];
    return {
      wanted: column.reduce((sum, { frame, slot }) => sum + (slot === false ? (frame.roomWanted?.() ?? 0) : 0), 0),
      brief: column.map(({ frame }) => foldsForRoom(frame) && frame.saysInBrief()),
    };
  }

  /** Whether each thing docked at a side, by its place, is a tool that may be folded away for room now. */
  private foldableAt(side: DockSide): boolean[] {
    return this.stacked()[side].map(({ frame }) => foldsForRoom(frame) && frame.mayFoldForRoom());
  }

  /**
   * What stands at the edge at a side as a panel let in there is laid out beside: each tool that may be
   * folded away for room as long as its head, as it is once the panel is docked (see `dockSlotsFolded`).
   */
  private roomySlotsAt(side: DockSide): DockSlot[] {
    return dockSlotsFolded(side, this.slotsAt(side), this.foldableAt(side));
  }

  /**
   * Where a panel let go of here would land at an edge, as the drag reads it (see `dockLandingAt`),
   * or a tool, given at the size it is laid out at, which never goes into what stands there as a
   * tab: a band opened for it needs only the room it is laid out in.
   */
  landingAt(
    x: number,
    y: number,
    tool: { readonly width: number; readonly height: number } | null = null
  ): DockLanding | null {
    if (!this.panelDock.allowed()) return null;
    const screen = this.panelDock.screen();
    const side = dockSideAt(x, screen.width, y, screen.height) ?? dockMarkAt(x, y, this.markedSides(tool), screen);
    return side ? this.landingOn(side, x, y, tool) : null;
  }

  markedSides(tool: { readonly width: number; readonly height: number } | null = null): readonly DockSide[] {
    if (!this.panelDock.allowed()) return [];
    const screen = this.panelDock.screen();
    return DOCK_SIDES.filter((side) => {
      const mark = dockMarkBox(side, screen);
      const landing = this.landingOn(side, mark.left + mark.width / 2, mark.top + mark.height / 2, tool);
      return landing !== null && !landing.join;
    });
  }

  /** Where what is carried, a panel or a tool given at its size, would land at an edge with the pointer here (see `landingAt`). */
  private landingOn(
    side: DockSide,
    x: number,
    y: number,
    tool: { readonly width: number; readonly height: number } | null
  ): DockLanding | null {
    const slots = tool ? this.slotsAt(side) : this.roomySlotsAt(side);
    if (isDockBand(side) && !this.bandHasRoomFor(side, slots, tool)) return null;
    const adding = tool ? this.toolSlot(side, tool) : false;
    return dockLandingAt(side, alongEdge(side, { x, y }), slots, this.boxes()[side], this.lengthAt(side), adding);
  }

  /**
   * Whether a band may be opened, or raised, for what is carried, beside the band at the other edge
   * (see `bandRoomFor`): an empty one as high as the tool or a panel's least, and one holding no
   * unfolded panel as high as a panel's least with its row of tools beside it. A band holding an
   * unfolded panel already takes what is carried as it stands.
   */
  private bandHasRoomFor(
    side: DockBandSide,
    slots: readonly DockSlot[],
    tool: { readonly width: number; readonly height: number } | null
  ): boolean {
    const height = this.panelDock.screen().height;
    const other = this.otherBandHeight(side);
    if (slots.length < 1) return bandRoomFor(height, other, tool ? tool.height : undefined);
    if (tool || slots.some((slot) => slot === false)) return true;
    return bandRoomFor(height, other, DOCK_BAND_LEAST_PX + this.panelDock.toolRowAt(side));
  }

  /** The frame standing at a place along an edge, from the top of a column or the left of a band; none where none does. */
  frameAt(at: DockPlace): DockableFrame | null {
    return this.stacked()[at.side][at.place]?.frame ?? null;
  }

  /**
   * The box a panel carried at this size would be drawn in, landing as told: what docking it there
   * would leave it, the unfolded panels there shared evenly and the columns and the bands fitted to
   * the screen afresh, or the panel it would go into as a tab. A tool carried is drawn at its own
   * size. None where the edge has no room for it. Read as a signal, it is followed as the columns
   * and the screen change.
   */
  previewAt(
    landing: DockLanding,
    size: { readonly width: number; readonly height: number },
    tool = false
  ): DockBox | null {
    if (!this.panelDock.allowed()) return null;
    const { side } = landing;
    const column = this.stacked()[side];
    if (landing.join) {
      const into = column[landing.place]?.frame;
      return into ? this.boxOf(into) : null;
    }
    const slots = tool ? this.slotsAt(side) : this.roomySlotsAt(side);
    const adding = tool ? this.toolSlot(side, size) : false;
    if (!dockFits(side, slots, this.lengthAt(side), adding)) return null;
    const place = Math.min(landing.place, slots.length);
    slots.splice(place, 0, adding);
    const { columns, toolRow } = this.laidOutWith(side, size, tool);
    return dockSlotBoxes(side, slots, columns, this.panelDock.screen(), [], toolRow)[place] ?? null;
  }

  /**
   * The columns and the bands as they would be drawn with what is carried at this size docked at a
   * side, and how high the row of tools of a band there would be (see `DockBandRows`). A band that
   * would hold an unfolded panel is raised by its row of tools, as high as its highest tool, the one
   * carried among them; one whose panels are all folded, or that holds tools alone, is drawn as it is
   * drawn now, or opened for what is carried.
   */
  private laidOutWith(
    side: DockSide,
    size: { readonly width: number; readonly height: number },
    tool: boolean
  ): { readonly columns: DockColumns; readonly toolRow: number } {
    const holds = this.stacked()[side].length > 0;
    if (isDockBand(side) && (!tool || this.holdsOpenPanel(side))) {
      const rows = this.panelDock.bandRows();
      const toolRow = Math.max(this.panelDock.toolRowAt(side), tool ? Math.round(size.height) : 0);
      const panels = this.panelDock.holdsPanel(side)
        ? this.panelDock.panelThicknessAt(side)
        : this.openedAt(side, size, false);
      const opened = { ...rows, [side]: toolRow };
      return { columns: this.columnsOpenedFor(side, panels + toolRow, true, opened), toolRow };
    }
    const columns =
      holds && (tool || this.panelDock.holdsPanel(side))
        ? this.columnsAt(side)
        : this.columnsOpenedFor(side, this.openedAt(side, size, tool), !tool);
    return { columns, toolRow: 0 };
  }

  /** Whether an unfolded panel stands at a side now. */
  private holdsOpenPanel(side: DockSide): boolean {
    return this.slotsAt(side).some((slot) => slot === false);
  }

  /** How wide a column, or how high a band, is opened for what is carried at this size: a panel within its bounds, a tool at its own. */
  private openedAt(side: DockSide, size: { readonly width: number; readonly height: number }, tool: boolean): number {
    const screen = this.panelDock.screen();
    if (tool) return Math.round(isDockBand(side) ? size.height : size.width);
    return isDockBand(side)
      ? dockBandHeightOf(size.height, screen.height)
      : dockColumnWidthOf(size.width, screen.width);
  }

  /**
   * The columns and the bands fitted to the screen afresh, with the one at a side opened this much for
   * a panel or a tool, the bands' rows of tools as given (see `DockBandRows`).
   */
  private columnsOpenedFor(
    side: DockSide,
    opened: number,
    panel: boolean,
    rows: DockBandRows = this.panelDock.bandRows()
  ): DockColumns {
    const screen = this.panelDock.screen();
    const asked = withColumnWidth(this.panelDock.asked(), side, opened);
    const holdsPanel = (at: DockSide) => this.panelDock.holdsPanel(at) || (at === side && panel);
    const folded =
      isDockBand(side) && panel ? { ...this.panelDock.foldedBands(), [side]: 0 } : this.panelDock.foldedBands();
    return fitDockColumns(asked, screen.width, screen.height, folded, dockLeasts(asked, holdsPanel, rows));
  }

  /** What stands at each place along the edge at a side, from the top of a column or the left of a band. */
  private slotsAt(side: DockSide): DockSlot[] {
    return this.stacked()[side].map((held) => held.slot);
  }

  /** The same as it is drawn, the tools that spread given what a band has to spare (see `spreadDockTools`). */
  private spreadAt(side: DockSide): DockSlot[] {
    const mosts = this.stacked()[side].map(({ frame }) => (frame as Partial<DockTool>).spreadsTo?.() ?? null);
    return spreadDockTools(side, this.slotsAt(side), mosts, this.lengthAt(side));
  }

  /** How far along the edge at a side a tool laid out at this size takes: its height down a column, its width across a band. */
  private toolSlot(side: DockSide, size: { readonly width: number; readonly height: number }): number {
    return Math.round(isDockBand(side) ? size.width : size.height);
  }

  /** How long the edge at a side is: how high its island is for a column, and how wide for a band (see `dockEdgeBox`). */
  private lengthAt(side: DockSide): number {
    const edge = dockEdgeBox(side, this.columnsAt(side), this.panelDock.screen());
    return isDockBand(side) ? edge.width : edge.height;
  }

  /**
   * The columns and the bands as what is docked at a side is laid out among them: as they are drawn,
   * or, where it is put away, as they would be with none put away, so that a column or a band brought
   * out again stands where it stood.
   */
  private columnsAt(side: DockSide) {
    return this.panelDock.isStowed(side) ? this.panelDock.openColumns() : this.panelDock.columns();
  }

  /**
   * The box a frame docked is drawn in now; none for a frame that floats, or while its edge is not
   * drawn. Read as a signal, it is followed as the columns, the screen and what stands beside it change.
   */
  boxOf(frame: DockableFrame): DockBox | null {
    const side = frame.docking()?.spot.side;
    if (!side) return null;
    const place = Math.max(
      0,
      this.stacked()[side].findIndex((held) => held.frame === frame)
    );
    return this.boxes()[side][place] ?? null;
  }

  /**
   * The lines between each two unfolded panels next to one another at an edge, across a column and
   * down a band; none beside a tool or a folded panel, which keep their size, none scrolled off the
   * island, and none at an edge put away. Read as a signal.
   */
  readonly splits = computed<readonly DockSplit[]>(() =>
    DOCK_SIDES.flatMap((side) => {
      if (this.panelDock.isStowed(side)) return [];
      const boxes = this.boxes()[side];
      const down = isDockBand(side);
      const island = dockEdgeBox(side, this.columnsAt(side), this.panelDock.screen());
      const [from, to] = down ? [island.left, island.left + island.width] : [island.top, island.top + island.height];
      const onIsland = dockSplitLines(side, this.slotsAt(side), boxes).filter(({ at }) => at > from && at < to);
      return onIsland.map(({ after, at }): DockSplit => {
        const box = boxes[after];
        return down
          ? { side, after, down, left: at, top: box.top, width: 0, height: box.height }
          : { side, after, down, left: box.left, top: at, width: box.width, height: 0 };
      });
    })
  );

  /**
   * Has the column at a side as wide as its edge beside the table, dragged to this point, makes it
   * (see `draggedColumnWidth`), or the band at the top or the bottom as high (see `draggedBandHeight`):
   * the table is left the rest. A column of tools alone keeps its width apart from one of panels (see
   * `PanelDockService.setToolEdge`); a band of tools alone has no edge to drag.
   */
  dragEdgeTo(side: DockSide, x: number, y: number): void {
    const columns = this.panelDock.columns();
    const screen = this.panelDock.screen();
    const other = side === 'left' ? columns.right : columns.left;
    const width = isDockBand(side)
      ? draggedBandHeight(side, y, screen.height, this.otherBandHeight(side))
      : draggedColumnWidth(side, x, screen.width, other);
    if (!this.panelDock.holdsPanel(side)) {
      this.panelDock.setToolEdge(side, width);
      return;
    }
    const row = isDockBand(side) ? this.panelDock.bandRows()[side] : 0;
    this.panelDock.setColumnWidth(side, row > 0 ? Math.max(DOCK_BAND_LEAST_PX, width - row) : width);
  }

  /**
   * Scrolls the edge at a side along by this much, down a column or to the right across a band, as
   * far as what is docked there runs on past the end of its island (see `scrolls`), and no further.
   */
  scrollEdgeBy(side: DockSide, by: number): void {
    this.scrollEdgeTo(side, this.scrolls()[side].by + by);
  }

  /** Scrolls the edge at a side along to this far from its start, kept within how far it may be. */
  scrollEdgeTo(side: DockSide, by: number): void {
    const most = this.scrolls()[side].most;
    const kept = Math.round(Math.min(Math.max(0, by), most));
    this.scrolled.update((scrolled) => (scrolled[side] === kept ? scrolled : { ...scrolled, [side]: kept }));
  }

  /**
   * Scrolls the edge a frame is docked at as little as brings the whole of it onto the island, or as
   * much of it as the island holds, from its start; nothing for a frame that floats or is in sight.
   */
  reveal(frame: DockableFrame): void {
    const side = frame.docking()?.spot.side;
    if (!side) return;
    const place = this.stacked()[side].findIndex((held) => held.frame === frame);
    const boxes = this.boxes()[side];
    const box = boxes[place];
    if (!box) return;
    const lane = this.lanes()[side];
    const cut = dockCutAt(side, this.slotsAt(side), boxes, place, this.islandAt(side));
    if (cut.before > 0) {
      this.scrollEdgeBy(side, -cut.before);
      return;
    }
    const inFrom = isDockBand(side) ? box.left - lane.left : box.top - lane.top;
    if (cut.after > 0) this.scrollEdgeBy(side, Math.min(cut.after, inFrom));
  }

  /**
   * The part of the island of each edge what is scrolled along it is drawn on (see `dockToolLane`):
   * the whole island of a column, and the row of tools of a band short of its cards. Read as a signal.
   */
  readonly lanes = computed<Readonly<Record<DockSide, DockBox>>>(() => {
    const boxes = this.boxes();
    const at = (side: DockSide) => dockToolLane(side, this.slotsAt(side), boxes[side], this.islandAt(side));
    return { left: at('left'), right: at('right'), top: at('top'), bottom: at('bottom') };
  });

  /**
   * Shares out the two unfolded panels beside the line after a place at an edge as the line, dragged
   * to this point, does (see `draggedShares`).
   */
  dragSplitTo(side: DockSide, after: number, x: number, y: number): void {
    const shares = draggedShares(side, this.slotsAt(side), this.boxes()[side], after, alongEdge(side, { x, y }));
    this.shares.update((kept) => withShares(kept, side, shares));
  }

  /**
   * Docks a frame at a place along an edge, before what stands there, or after all that is docked
   * at a side where only the side is given, where the edge has room for it, as `PanelDockDriver.dock`
   * tells, a panel once the tools there that may be are folded away for it (see `makeRoom`): a
   * column it opens is as wide as the frame floated, and the unfolded panels at the edge
   * are shared evenly again. A tool opens its column as wide as it floated and its band as high,
   * nothing less; a panel docked beside tools alone has the column made as wide as a panel's. A
   * column or a band put away is brought out again, so that what is docked there is seen.
   */
  dock(host: DockHost, at: DockSide | DockPlace, before: PanelBox, folded = false): boolean {
    if (!host.mayDock()) return false;
    const side = typeof at === 'string' ? at : at.side;
    const column = this.stacked()[side].filter((held) => held.frame !== host);
    const tool = isDockedTool(host);
    const slots = column.map((held) => held.slot);
    const foldable = column.map(({ frame }) => !tool && foldsForRoom(frame) && frame.mayFoldForRoom());
    if (
      slots.length > 0 &&
      !dockFits(side, dockSlotsFolded(side, slots, foldable), this.lengthAt(side), tool ? slotOf(host, side) : false)
    ) {
      return false;
    }
    const place = typeof at === 'string' ? column.length : at.place;
    const order = dockOrderAt(
      place,
      column.map((held) => held.spot.order)
    );
    if (column.length < 1 || (!tool && !this.panelDock.holdsPanel(side))) {
      this.panelDock.setColumnWidth(side, this.openedAt(side, before, tool));
    }
    if (column.length < 1) this.panelDock.setToolEdge(side, 0);
    this.shares.update((shares) => withShares(shares, side, []));
    this.panelDock.unstow(side);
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
      this.panelDock.isStowed(docking.spot.side);
    }
    untracked(() => {
      if (docking) this.draw(host);
      else {
        const left = this.drawn.get(host);
        if (left) this.float(host, left.before);
      }
    });
  }

  /**
   * Draws a docked frame where its column has it, unless it fills the screen, and notes what it was
   * drawn for, cut to the island of its edge where the edge is scrolled (see `scrolls`). A frame in a
   * column or a band put away stands there out of sight, as `STOWED_ATTRIBUTE` hides it, keeping what
   * it holds as it was, and lets go of the focus it held.
   */
  draw(host: DockHost): void {
    const docking = host.docking();
    if (!docking) return;
    this.drawn.set(host, docking);
    const element = host.draggablePanel().nativeElement;
    const full = host.isFullScreen();
    const { side } = docking.spot;
    stowAway(element, this.panelDock.isStowed(side) && !full);
    const box = this.boxOf(host);
    const cut =
      box && !full
        ? dockCutAt(side, this.slotsAt(side), this.boxes()[side], this.placeOf(host), this.islandAt(side))
        : null;
    cutToIsland(element, side, cut);
    if (!box || full) return;
    host.applyPanelBox(element, box.left, box.top, box.width, box.height);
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
   * Whether a docked frame may be folded: in a band at the top or the bottom, where the band is
   * drawn as high as its heads once every panel in it is folded, beside a tool in its column, which
   * keeps the column, or beside another panel there that is not folded, which then takes the rest of
   * it. Alone in its column, it stays open.
   */
  mayFold(host: DockHost): boolean {
    const side = host.docking()?.spot.side;
    if (!side) return false;
    if (isDockBand(side)) return true;
    return this.stacked()[side].some((held) => held.frame !== host && (isDockTool(held.slot) || held.slot === false));
  }

  /** How far along its edge a docked frame stands, from the top of a column or the left of a band; 0 for one that floats. */
  placeOf(frame: DockableFrame): number {
    const side = frame.docking()?.spot.side;
    return side
      ? Math.max(
          0,
          this.stacked()[side].findIndex((held) => held.frame === frame)
        )
      : 0;
  }

  /** How the unfolded panels at the edge at a side share it now, one share for each, from the first. */
  sharesAt(side: DockSide): readonly number[] {
    const open = this.slotsAt(side).filter((slot) => slot === false).length;
    return dockSharesOf(sharesAt(this.shares(), side), open);
  }

  /** Has the column at a side drawn this wide, and the unfolded panels at it share it so. */
  setColumn(side: DockSide, width: number, shares: readonly number[]): void {
    this.panelDock.setColumnWidth(side, width);
    this.shares.update((kept) => withShares(kept, side, shares));
  }

  /** How high the band at the other edge from this one is drawn now; 0 for none. */
  private otherBandHeight(side: DockSide): number {
    const columns = this.panelDock.columns();
    return side === 'top' ? columns.bottom : columns.top;
  }

  /** The island the edge at a side is drawn as, open, as what is docked there is laid out along it. */
  private islandAt(side: DockSide): DockBox {
    return dockEdgeBox(side, this.columnsAt(side), this.panelDock.screen());
  }

  /** Stands a frame come off its column at a box, in front of the other panels. */
  private float(host: DockHost, box: PanelBox): void {
    this.drawn.delete(host);
    stowAway(host.draggablePanel().nativeElement, false);
    cutToIsland(host.draggablePanel().nativeElement, 'left', null);
    host.restack();
    host.floatAt(box);
  }
}
