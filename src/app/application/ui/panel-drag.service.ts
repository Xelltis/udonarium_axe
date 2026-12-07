import { inject, Injectable, signal } from '@angular/core';
import { PanelFrame, type PanelSize } from '@axe/application/ui/panel.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { findDropZone, PanelDropZone } from '@axe/application/ui/panel-drag-helpers';
import type { DockLanding, DockPlace } from '@axe/domain/ui/panel-dock';

/** A frame, as far as a drag is concerned: where it may be dropped on, and what it holds. */
export interface PanelDropFrame extends PanelFrame {
  /** The boxes a drop counts in, or nothing while the frame will take no panel in. */
  measureDropZone: () => PanelDropZone | null;
  /** Whether the panels the frame holds, or any one of them carried out of it, may be docked at a side. */
  mayDock: () => boolean;
}

/** Where a panel carried about would land if let go of now: on another frame, at a place of a column, or nowhere. */
export interface PanelLanding {
  readonly frame: PanelDropFrame | null;
  readonly dock: DockPlace | null;
}

/**
 * Where the panel carried would land at an edge if let go of now, and how large it is carried:
 * docked at a place there, or into the panel docked at that place, as a tab. A column opened for it
 * is as wide as it, and a band at the top or the bottom as high.
 */
export interface PanelDockAim {
  readonly landing: DockLanding;
  readonly size: PanelSize;
  /** Whether what is carried is a tool, docked at its own size and never as a tab. */
  readonly tool?: boolean;
}

/** Something carried that may be docked: a panel, or a tool and how large it is laid out. */
export interface PanelCarried {
  readonly tool: PanelSize | null;
}

/**
 * What is being dragged from one frame to another, and where it would land.
 *
 * The frames offer their boxes while a drag is on rather than being looked for in the page:
 * a panel is dragged under the pointer, so asking the document what lies there answers with
 * the panel in hand. A panel let go of on a frame's bar or row of names joins that frame, before
 * anything else; one let go of near an edge of the screen where it may be docked is docked there,
 * or joins the panel standing there where the column there holds as many as it may.
 *
 * A tool, such as a toolbar or a clock, is carried the same way to be docked (see `beginTool`),
 * though onto no frame and into nothing docked as a tab.
 *
 * The docking code is fetched as a panel that may be docked is taken hold of. Until it is at hand,
 * no panel is docked, and no band says it would be.
 */
@Injectable({ providedIn: 'root' })
export class PanelDragService {
  private readonly dock = inject(PanelDockService);
  private readonly frames = new Map<string, PanelDropFrame>();
  private offered: { frame: PanelDropFrame; zone: PanelDropZone }[] = [];
  private carriedSize: (() => PanelSize) | null = null;
  private carriedTool: (() => PanelSize) | null = null;

  readonly held = signal<PanelDropFrame | null>(null);
  readonly target = signal<PanelDropFrame | null>(null);
  /** Where the panel carried would land beside a column if let go of now; null while it would not. */
  readonly dockAim = signal<PanelDockAim | null>(null);
  /**
   * What is being carried that may be docked, for as long as it is: a panel, or a tool at the size
   * it is laid out at; null while nothing is, or while what is carried may not be docked.
   */
  readonly carrying = signal<PanelCarried | null>(null);

  /** Offers a frame as somewhere to drop on. Returns the way to take the offer back. */
  register(frame: PanelDropFrame): () => void {
    this.frames.set(frame.frameKey, frame);
    return () => {
      this.frames.delete(frame.frameKey);
      this.offered = this.offered.filter((one) => one.frame.frameKey !== frame.frameKey);
      if (this.held()?.frameKey === frame.frameKey) this.held.set(null);
      if (this.target()?.frameKey === frame.frameKey) this.target.set(null);
    };
  }

  /**
   * Only the held frame moves while a drag is on, so the boxes it may land on are measured
   * once here rather than on every stir of the pointer. `size` says how large the panel carried is,
   * as one name carried out of a row is not as large as its frame; the frame's own size otherwise.
   */
  begin(frame: PanelDropFrame, size?: () => PanelSize): void {
    this.held.set(frame);
    this.target.set(null);
    this.dockAim.set(null);
    this.offered = [];
    this.carriedSize = frame.mayDock() ? (size ?? (() => frame.frameSize())) : null;
    this.carrying.set(this.carriedSize ? { tool: null } : null);
    if (this.carriedSize) void this.dock.load();
    for (const other of this.frames.values()) {
      if (other.frameKey === frame.frameKey) continue;
      const zone = other.measureDropZone();
      if (zone) this.offered.push({ frame: other, zone });
    }
  }

  /**
   * Updates where the dragged panel would land for a pointer position: on the frame whose bar or
   * row of names it is over, or else at the edge it is near, as the docking code
   * says (see `PanelDockDriver.landingAt`). A panel that would go into the one docked there goes into
   * it only where that one takes panels in. Right at an edge, beside the frames docked there, it is
   * docked among them rather than taken in by the one whose bar it is over, as the bars of a band at
   * the top run along the edge. Ignored while nothing is being dragged.
   */
  move(x: number, y: number): void {
    if (!this.held()) return;
    const over = findDropZone({ x, y }, this.offered)?.frame ?? null;
    const driver = this.carriedSize ? this.dock.driver() : null;
    const atEdge = driver?.landingAt(x, y) ?? null;
    const amongDocked = atEdge && !atEdge.join && over?.docking()?.spot.side === atEdge.side;
    const found = amongDocked ? null : over;
    const landing = found ? null : atEdge;
    const into = landing?.join ? this.offered.find((one) => one.frame === driver?.frameAt(landing))?.frame : null;
    this.target.set(found ?? into ?? null);
    this.dockAim.set(
      landing && this.carriedSize && (!landing.join || into) ? { landing, size: this.carriedSize() } : null
    );
  }

  /**
   * Starts carrying a tool that may be docked, as large as `size` says. Only one thing is carried at
   * a time, so a panel carried before is let go of first.
   */
  beginTool(size: () => PanelSize): void {
    this.cancel();
    this.carriedTool = size;
    this.carrying.set({ tool: size() });
    void this.dock.load();
  }

  /** Updates where the tool carried would be docked for a pointer position. Ignored while no tool is carried. */
  moveTool(x: number, y: number): void {
    const carried = this.carriedTool;
    if (!carried) return;
    const size = carried();
    const landing = this.dock.driver()?.landingAt(x, y, size) ?? null;
    this.dockAim.set(landing && !landing.join ? { landing, size, tool: true } : null);
  }

  /** Says where the tool carried would be docked, if anywhere, and forgets it. */
  endTool(): DockPlace | null {
    const aim = this.carriedTool ? this.dockAim()?.landing : null;
    this.cancel();
    return aim && !aim.join ? aim : null;
  }

  /** Says where the drag landed, and forgets it. */
  end(): PanelLanding {
    const aim = this.dockAim()?.landing;
    const landing = { frame: this.target(), dock: aim && !aim.join ? aim : null };
    this.cancel();
    return landing;
  }

  /** Abandons the drag without dropping the panel anywhere. */
  cancel(): void {
    this.held.set(null);
    this.target.set(null);
    this.dockAim.set(null);
    this.offered = [];
    this.carriedSize = null;
    this.carriedTool = null;
    this.carrying.set(null);
  }
}
