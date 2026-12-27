import { type ElementRef, InjectionToken, type Signal, type WritableSignal } from '@angular/core';
import type { PanelBox, PanelSize } from '@axe/application/ui/panel.service';
import type { DockLanding, DockPlace, DockSide, PanelDocking } from '@axe/domain/ui/panel-dock';

/**
 * A frame panels stand in, or a tool such as a toolbar or a clock, as the columns read it: where it
 * is docked, if anywhere, whether it is folded to its bar, and for a tool how high it is laid out.
 */
export interface DockableFrame {
  /** Where the frame is docked and the box it stood at before, read as a signal; null while it floats. */
  docking(): PanelDocking | null;
  /** Whether the frame is folded to its bar, read as a signal. */
  isFolded(): boolean;
  /**
   * The names of the panels the frame holds, in the order of their tabs, as a column or a band put
   * away lists them, read as a signal. A tool has none.
   */
  panelNames?(): readonly string[];
  /**
   * How much of a column a frame of panels wants for what it shows, in px, read as a signal: the tools
   * there that say what they show on their heads are folded for it (see `DockTool.saysInBrief`). None
   * for a frame that is content with what every tool gives way to it for.
   */
  roomWanted?(): number;
  /**
   * How high a tool is laid out, in px, read as a signal: across its column or band while it is
   * docked, which it is drawn as high as. A frame of panels has none, and fills its place instead.
   */
  toolHeight?(): number;
  /**
   * How wide a tool is laid out of itself, in px, read as a signal: a column of tools alone is as
   * wide as the widest of them. A tool made as wide as its band, or as a column it shares with a
   * panel, answers that width.
   */
  toolWidth?(): number;
}

/** Whether what is docked is a tool, drawn as high as it is laid out, rather than a frame of panels. */
export function isDockedTool(
  frame: DockableFrame
): frame is DockableFrame & { toolHeight(): number; toolWidth(): number } {
  return typeof frame.toolHeight === 'function' && typeof frame.toolWidth === 'function';
}

/**
 * A frame as the docking code works it: what it is let read of the frame and do to it to stand it in
 * a column, draw it there as the columns change, and take it off again.
 */
export interface DockHost extends DockableFrame {
  /** Where the frame is docked, which the docking code alone sets. */
  readonly docking: WritableSignal<PanelDocking | null>;
  /** Whether the frame fills the screen, which it comes out of to its place in its column. */
  readonly isFullScreen: Signal<boolean>;
  /** Whether the frame is folded to its bar. */
  readonly isMinimized: Signal<boolean>;
  /** The quarter-turn the frame keeps, clockwise in degrees: drawn upright while docked, and turned so once it floats. */
  readonly rotationDegrees: Signal<number>;
  /** Where the frame's corner stands, as last written. */
  readonly left: number;
  readonly top: number;
  draggablePanel(): ElementRef<HTMLElement>;
  /** Whether the panels the frame holds may be docked just now. */
  mayDock(): boolean;
  /** Folds the frame to its bar, or unfolds it, where it may be. */
  toggleMinimize(): void;
  /** Writes a box straight onto the frame. */
  applyPanelBox(panel: HTMLElement, left: number, top: number, width: number, height: number): void;
  /** Stands the frame floating at a box, as a frame come off its column does. */
  floatAt(box: PanelBox): void;
  /** Where the frame stands and how large it is at rest; its corner as it is drawn, for one that floats. */
  restingBox(): PanelBox;
  /** How large the frame is laid out as it is drawn now, before it is turned; nothing for a page not laid out. */
  drawnSize(): PanelSize;
  /**
   * Stands the frame where its state puts it among the panels: on the layer of docked panels while it
   * is docked, and in front of the panels that float once it comes off.
   */
  restack(): void;
  /** Stands the frame's corner here and has the drag under way, if any, carry it on from there. */
  regrab(left: number, top: number): void;
}

/**
 * A tool docked as a frame is, known by a name an arrangement of the windows keeps it under (see
 * `PanelDockService.tools`).
 */
export interface DockTool extends DockHost {
  toolName(): string;
  /**
   * What the tool is called where it is shown by name, as the strip of a column or a band put away
   * lists what is docked there; empty for a tool with no name to show.
   */
  toolTitle(): string;
  toolHeight(): number;
  toolWidth(): number;
  /**
   * How wide the tool is drawn at the most in a band with width to spare, as one whose content is read
   * better so; null for one drawn as wide as it is of itself. Read as a signal.
   */
  spreadsTo?(): number | null;
  /**
   * Whether the tool's height and width read (see `toolHeight`) are those it is laid out at as it is
   * drawn now: docked where it is, as wide as it is made there, and folded or not as it is. Not so
   * between its being drawn anew and its being measured so. Read as a signal.
   */
  isLaidOutAsDrawn(): boolean;
  /**
   * Whether the tool is folded away to the head it is drawn with where it is docked as a hand folded
   * it, which is remembered, read as a signal: never one that floats, one drawn with no head, nor one
   * folded for room (see `foldForRoom`).
   */
  isHeadFolded(): boolean;
  /**
   * Folds the docked tool away to its head, or unfolds it, as a hand does: one folded for room is
   * folded so no longer. One that floats, or is drawn with no head, stays as it is, but for a tool
   * with a fold of its own (see `DockToolFold`) folded for room, which this unfolds.
   */
  foldToHead(folded: boolean): void;
  /**
   * Whether the docking code may fold the docked tool away to make room for a panel at its edge (see
   * `foldForRoom`): one drawn with a head, or with a fold of its own as a toolbar is, that is not
   * folded now. Read as a signal.
   */
  mayFoldForRoom(): boolean;
  /**
   * Folds the docked tool away to make room for a panel at its edge, as no hand did: it is not
   * remembered folded, and is unfolded again once the room is free, unless a hand has folded or
   * unfolded it since. One that may not be (see `mayFoldForRoom`) stays as it is.
   */
  foldForRoom(): void;
  /** Whether the tool stands folded away for room (see `foldForRoom`), and not by a hand; read as a signal. */
  isFoldedForRoom(): boolean;
  /**
   * Whether the tool, folded away to its head in a column, still says there what it shows, as a clock says
   * the time: it is folded sooner than one whose head only names it. Read as a signal.
   */
  saysInBrief(): boolean;
  /** How far along its edge the tool was laid out before it was last folded away for room. */
  lengthBeforeRoom(): number;
}

/**
 * The fold a tool drawn with no head has of its own, as a toolbar folds down to its title, which the
 * docking code folds the tool away by to make room for a panel (see `DockTool.foldForRoom`).
 */
export interface DockToolFold {
  /** Whether the tool is folded, by a hand or for room; read as a signal. */
  folded(): boolean;
  /** Whether the tool is folded for room alone, and not by a hand; read as a signal. */
  foldedForRoom(): boolean;
  /** Folds the tool away for room, or unfolds it where it is folded for room alone. */
  foldForRoom(folded: boolean): void;
}

/** Whether a frame docked is a tool known by a name, which an arrangement of the windows may dock again. */
export function isDockTool(frame: DockableFrame): frame is DockTool {
  return isDockedTool(frame) && typeof (frame as Partial<DockTool>).toolName === 'function';
}

/**
 * The code that docks panels at the sides of the screen and draws them there, fetched the first time
 * a panel is carried by its bar or an arrangement docks one, so a screen with nothing docked never
 * waits for it. A frame is docked only by it, so a frame docked has it at hand.
 */
export interface PanelDockDriver {
  /**
   * Where a panel let go of with the pointer here would land at an edge, on a screen panels may be
   * docked on: at the place along the edge nearest the pointer, or into the panel under it as a tab
   * where the edge has no room for one more; none away from an edge. Over the mark shown at an edge
   * it may land at (see `markedSides`), it is at that edge. A tool, given with the size it is laid
   * out at, lands at the place nearest the pointer however little room is left, the edge running on
   * to be scrolled along, and never into what stands there as a tab. Read as a signal, it is followed
   * as panels come and go.
   */
  landingAt(
    x: number,
    y: number,
    tool?: { readonly width: number; readonly height: number } | null
  ): DockLanding | null;
  /**
   * The edges a mark is shown at while a panel, or a tool given with its size, is carried: those it
   * would be docked at from the middle of the edge. None where it would only go into what stands
   * there as a tab, as at an edge with no room left, and none on a screen panels may not be docked on.
   */
  markedSides(tool?: { readonly width: number; readonly height: number } | null): readonly DockSide[];
  /** The frame standing at a place along an edge, which a panel landing there as a tab goes into; none where none does. */
  frameAt(at: DockPlace): DockableFrame | null;
  /**
   * Docks a frame at a place along an edge, before what stands there, or after all that is docked at
   * a side where only the side is given, behind every panel that floats: unfolded, or folded to its
   * bar where `folded` asks and it may be (see `mayFold`). `before` is the box it floats at once it
   * comes away again. A column is opened as wide as that box where none stands, and the unfolded
   * panels at the edge are shared evenly again. Answers whether it docked: not where the frame may
   * not be docked just now, nor, for a panel, where the edge has no room left for it beside what
   * stands there (see `dockFits`). A tool is docked however little room is left.
   */
  dock(host: DockHost, at: DockSide | DockPlace, before: PanelBox, folded?: boolean): boolean;
  /** Takes a docked frame off its column to float at a box, in front of the other panels. */
  undock(host: DockHost, box: PanelBox): void;
  /**
   * Follows where a frame is docked, called from an effect of the frame's: draws it where its column
   * has it as the columns, the screen and the panel beside it change, and stands it floating again
   * where it came off its column by itself.
   */
  follow(host: DockHost): void;
  /** Draws a docked frame where its column has it, unless the frame fills the screen. */
  draw(host: DockHost): void;
  /**
   * Pulls a docked frame off its column once its bar, taken hold of at `grip`, has been drawn far
   * enough: it comes away at the size it had before it was docked, with the point of its bar it was
   * taken hold of by under the pointer as it is drawn, shrunk, folded or turned. Short of that it is
   * drawn back where it is docked.
   */
  pullOff(host: DockHost, grip: { x: number; y: number }, at: { x: number; y: number }): void;
  /**
   * Whether a docked frame may be folded to its bar: in a band at the top or the bottom, or in a
   * column beside another panel that is not folded.
   */
  mayFold(host: DockHost): boolean;
  /** How far along its edge a docked frame stands, counted from the top of a column or the left of a band; 0 for one not docked. */
  placeOf(frame: DockableFrame): number;
  /** How the unfolded panels at the edge at a side share it (see `DockShares`). */
  sharesAt(side: DockSide): readonly number[];
  /** Has the column at a side drawn this wide, and the unfolded panels at it share it so. */
  setColumn(side: DockSide, width: number, shares: readonly number[]): void;
}

/** Fetches the docking code. The app hands it in; until then, and in a test that hands in none, nothing is docked. */
export const PANEL_DOCK_DRIVER_LOADER = new InjectionToken<(() => Promise<PanelDockDriver>) | null>(
  'PANEL_DOCK_DRIVER_LOADER',
  { providedIn: 'root', factory: () => null }
);
