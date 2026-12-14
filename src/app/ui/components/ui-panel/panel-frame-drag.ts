import { inject } from '@angular/core';
import { PanelBox, PanelRotationDegrees, PanelService } from '@axe/application/ui/panel.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { type DockHost } from '@axe/application/ui/panel-dock-driver';
import { PanelDragService, PanelDropFrame } from '@axe/application/ui/panel-drag.service';
import { pointerOf, tearOffBox } from '@axe/application/ui/panel-drag-helpers';
import { ScreenPlacesService } from '@axe/application/ui/screen-places.service';
import { isDomNode, viewSizeOf } from '@axe/core/util/dom-node';
import { samePanelPlace } from '@axe/domain/ui/panel-places';
import { PanelTab, PanelTabHandle } from '@axe/ui/components/ui-panel/panel-tabs-holder';

/** What a frame is carried by, and what its names are carried out of it by. */
export interface PanelFrameDragHost {
  /** The frame carried, as the drag and the docking code know it. */
  readonly frame: DockHost & PanelDropFrame;
  /** The frame's title bar, which a drag that may land the frame somewhere starts on. */
  titleBar(): HTMLElement;
  /** Whether the frame may land somewhere it is carried: off a narrow screen, in front a panel that may share a frame. */
  mayLand(): boolean;
  /** The box the frame floats at, docked or not. */
  floatingBox(): PanelBox;
  /** The quarter-turn the frame keeps, which a panel carried out of it is turned to as well. */
  rotation(): PanelRotationDegrees;
  /** Stands the frame's corner here, by its own numbers. */
  setCorner(left: number, top: number): void;
  /** Draws the frame in to the table's part of the screen. */
  keepToTable(): void;
  /** The name at a place in the row, or nothing past its end. */
  tabAt(index: number): PanelTab | undefined;
  /** Hands a panel out of the frame without taking it down. */
  releaseTab(panel: PanelService): PanelTabHandle | null;
  /** The frame's own panel, which opens a frame of its own for a panel carried out of it. */
  panel(): PanelService;
}

/**
 * Carries a frame by its bar, or a panel out of it by its name: to another frame, docked at a side,
 * or left floating where it is let go of. Made where services can be injected, as the frame's
 * component makes its fields.
 */
export class PanelFrameDrag {
  private readonly panelDrag = inject(PanelDragService);
  private readonly dock = inject(PanelDockService);
  private readonly places = inject(ScreenPlacesService);

  /** Where the bar was taken hold of for the drag under way, for a frame docked as it began; null otherwise. */
  private grip: { x: number; y: number } | null = null;

  /** The box the frame floated at as the drag under way began, which it comes back to once docked by it. */
  private dragFrom: PanelBox | null = null;

  /** The box the frame stood at as it was taken hold of, anywhere on it, to tell a move from a press. */
  private grabbedAt: PanelBox | null = null;

  constructor(private readonly host: PanelFrameDragHost) {}

  /** Whether a hand holds the frame, which is drawn where the hand carries it until it is let go of. */
  get isHeld(): boolean {
    return this.grabbedAt !== null;
  }

  /**
   * A panel is folded into another, or docked at a side, by its bar; taking hold of its middle only
   * moves it. A docked frame is taken hold of by its bar alone, and stays where it is docked until
   * its bar is drawn far enough to pull it off.
   */
  start(event: MouseEvent | TouchEvent): void {
    const frame = this.host.frame;
    this.grabbedAt = frame.docking() ? null : frame.restingBox();
    const from = event.target;
    if (!isDomNode(from) || !this.host.titleBar().contains(from)) return;
    if (!this.host.mayLand()) return;
    const docking = frame.docking();
    this.grip = docking ? pointerOf(event) : null;
    this.dragFrom = docking?.before ?? frame.restingBox();
    this.panelDrag.begin(frame, () => this.host.floatingBox(), pointerOf(event) ?? undefined);
  }

  /**
   * Carries the frame on: a docked one is pulled off its column once its bar is drawn far enough from
   * where it was taken hold of (see `PanelDockDriver.pullOff`), and drawn back where it is docked
   * short of that; one that floats is told where it would land.
   */
  move(event: MouseEvent | TouchEvent): void {
    const at = pointerOf(event);
    if (!at) return;
    const frame = this.host.frame;
    if (frame.docking()) this.dock.driver()?.pullOff(frame, this.grip ?? at, at);
    if (!frame.docking()) this.panelDrag.move(at.x, at.y);
  }

  /** Forgets a drag of this frame that was given up, which lands the panel nowhere. */
  cancel(): void {
    if (this.panelDrag.held()?.frameKey === this.host.frame.frameKey) this.panelDrag.cancel();
    this.endDrag();
  }

  /**
   * Lands the frame where it was let go of: in the frame whose bar it was dropped on, or the panel
   * docked where it was let go of near an edge, or docked at the place of the column it was let go
   * of beside. A frame still docked stays where it is docked. One left floating takes the corner the
   * drag wrote onto it as its own and is drawn in to the table from there (see `keepToTable`), and
   * one left somewhere new has where it stands remembered for its panels (see
   * `ScreenPlacesService.noteSettled`).
   */
  end(): void {
    const frame = this.host.frame;
    const landing = this.panelDrag.end();
    const from = this.dragFrom;
    const grabbed = this.grabbedAt;
    this.endDrag();
    if (frame.docking()) return;
    if (landing.frame && landing.frame !== frame) {
      for (const handoff of frame.handOverAll()) landing.frame.takeIn(handoff);
      frame.dismissFrame();
      return;
    }
    if (landing.dock) {
      frame.dockAt(landing.dock, from ?? undefined);
      return;
    }
    const dropped = frame.restingBox();
    this.host.setCorner(dropped.left, dropped.top);
    this.host.keepToTable();
    if (grabbed && !samePanelPlace(grabbed, frame.restingBox())) this.places.noteSettled(frame);
  }

  /** Forgets where the drag under way began, and draws a frame still docked back where it is docked. */
  private endDrag(): void {
    this.grip = null;
    this.dragFrom = null;
    this.grabbedAt = null;
    const frame = this.host.frame;
    if (frame.docking()) this.dock.driver()?.draw(frame);
  }

  /**
   * A name taken hold of: from here it may land on another frame, docked at a side, or on nothing at
   * all, carried at the size it stands at once out of the row. The name of a panel in a window of its
   * own is only moved along the row (see `tabTakenOut`), so nothing there is offered to land on.
   */
  tabGrabbed(index: number): void {
    if (this.host.tabAt(index)?.panel.windowed()) return;
    this.panelDrag.begin(this.host.frame, () => this.host.tabAt(index)?.box ?? this.host.floatingBox());
  }

  /** Carries a name taken hold of on, telling where it would land. */
  tabDragged(at: { x: number; y: number }): void {
    this.panelDrag.move(at.x, at.y);
  }

  /** Whatever became of the name, the drag is over: nothing should go on wearing the ring. */
  tabReleased(): void {
    this.panelDrag.cancel();
  }

  /**
   * A panel pulled out of the row: into whatever frame it was dropped on, or into one of its own,
   * docked at the place of the column it was let go of beside.
   *
   * It stands at the size it had when it was folded in rather than at the size of the group,
   * or a panel pulled out of a large frame would come away enormous. Its frame is turned as the one
   * it was pulled out of keeps, as a panel always stands turned as its frame is, and holds its bar
   * under the pointer where the turn carries it; docked, it is drawn upright and keeps the turn.
   *
   * A panel in a window of its own stays in the frame it stands in there: that frame is its place in
   * the window, and the frames and sides it could land on are the table's, in another window. It goes
   * back to the table when the window is shut.
   */
  tabTakenOut(taken: { index: number; x: number; y: number }): void {
    const frame = this.host.frame;
    const landing = this.panelDrag.end();
    const tab = this.host.tabAt(taken.index);
    if (!tab || tab.panel.windowed()) return;
    const handle = this.host.releaseTab(tab.panel);
    if (!handle) return;

    if (landing.frame && landing.frame !== frame) {
      landing.frame.takeIn(handle);
    } else {
      const box = handle.box ?? frame.frameSize();
      const rotationDegrees = this.host.rotation();
      const screen = viewSizeOf(frame.draggablePanel().nativeElement);
      const at = tearOffBox(taken, box, screen, rotationDegrees);
      const own = { left: at.left, top: at.top, width: box.width, height: box.height };
      const opened = this.host.panel().openFrame({ ...own, rotationDegrees });
      opened.takeIn(handle);
      if (landing.dock) opened.dockAt(landing.dock, own);
    }
    if (frame.panelCount() === 0) frame.dismissFrame();
  }
}
