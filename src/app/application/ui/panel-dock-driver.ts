import { type ElementRef, InjectionToken, type Signal, type WritableSignal } from '@angular/core';
import type { PanelBox } from '@axe/application/ui/panel.service';
import type { DockLanding, DockPlace, DockSide, PanelDocking } from '@axe/domain/ui/panel-dock';

/** A frame panels stand in, as the columns read it: where it is docked, if anywhere, and whether it is folded to its bar. */
export interface DockableFrame {
  /** Where the frame is docked and the box it stood at before, read as a signal; null while it floats. */
  docking(): PanelDocking | null;
  /** Whether the frame is folded to its bar, read as a signal. */
  isFolded(): boolean;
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
  /** Whether the screen is one where every panel fills it. */
  readonly isCompact: Signal<boolean>;
  /** The quarter-turn the frame keeps, clockwise in degrees: drawn upright while docked, and turned so once it floats. */
  readonly rotationDegrees: Signal<number>;
  /** Where the frame's corner stands, as last written. */
  readonly left: number;
  readonly top: number;
  draggablePanel(): ElementRef<HTMLElement>;
  /** The shelf the frame was opened on, where it was opened on one of its own; 0 otherwise. */
  layer(): number;
  /** Whether the panels the frame holds may be docked just now. */
  mayDock(): boolean;
  /** Folds the frame to its bar, or unfolds it, where it may be. */
  toggleMinimize(): void;
  /** Writes a box straight onto the frame. */
  applyPanelBox(panel: HTMLElement, left: number, top: number, width: number, height: number): void;
  /** Stands the frame floating at a box, as a frame come off its column does. */
  floatAt(box: PanelBox): void;
  /** Brings the frame in front of the other panels. */
  raise(): void;
  /** Has the drag under way carry the frame on from where it stands now. */
  regrab(left: number, top: number): void;
}

/**
 * The code that docks panels at the sides of the screen and draws them there, fetched the first time
 * a panel is carried by its bar or an arrangement docks one, so a screen with nothing docked never
 * waits for it. A frame is docked only by it, so a frame docked has it at hand.
 */
export interface PanelDockDriver {
  /**
   * Where a panel let go of with the pointer here would land beside a column, on a screen panels may
   * be docked on; none away from an edge. Read as a signal, it is followed as panels come and go.
   */
  landingAt(x: number, y: number): DockLanding | null;
  /** The frame standing at a place of a column, which a panel landing there as a tab goes into; none where none does. */
  frameAt(at: DockPlace): DockableFrame | null;
  /**
   * Docks a frame at a place of a column, or under the panel docked at a side where only the side is
   * given, behind every panel that floats: unfolded, or folded to its bar where `folded` asks and the
   * panel beside it is not (see `mayFold`). `before` is the box it floats at once it comes away
   * again. A column is opened as wide as that box where none stands, and one a second panel is
   * docked in is shared evenly. Answers whether it docked: not where the frame may not be docked just
   * now, nor in a column that holds as many panels as it may.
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
   * enough: it comes away at the size it had before it was docked, under the pointer. Short of that
   * it is drawn back where it is docked.
   */
  pullOff(host: DockHost, grip: { x: number; y: number }, at: { x: number; y: number }): void;
  /** Whether a docked frame may be folded to its bar: where it shares its column with a panel that is not folded. */
  mayFold(host: DockHost): boolean;
  /** How far down its column a docked frame stands, counted from the top; 0 for one not docked. */
  placeOf(frame: DockableFrame): number;
  /** The share of the column at a side the upper of two panels is given. */
  upperShareAt(side: DockSide): number;
  /** Has the column at a side drawn this wide, and two panels in it share it so. */
  setColumn(side: DockSide, width: number, upperShare: number): void;
}

/** Fetches the docking code. The app hands it in; until then, and in a test that hands in none, nothing is docked. */
export const PANEL_DOCK_DRIVER_LOADER = new InjectionToken<(() => Promise<PanelDockDriver>) | null>(
  'PANEL_DOCK_DRIVER_LOADER',
  { providedIn: 'root', factory: () => null }
);
