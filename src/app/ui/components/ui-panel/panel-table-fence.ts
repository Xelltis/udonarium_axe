import { DOCUMENT } from '@angular/common';
import { inject, signal } from '@angular/core';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import {
  dockedFence,
  fenceBelowToolbars,
  fenceShift,
  sizeWithinRoom,
  type ViewSize,
} from '@axe/ui/components/ui-panel/panel-geometry';
import { TableToolSpread } from '@axe/ui/table-tool-spread';

/** How far below a toolbar floating over its bar a frame is drawn, in px. */
const TOOLBAR_GAP_PX = 8;

/** What a floating frame is drawn in to the table's part of the screen by. */
export interface PanelTableFenceHost {
  /** Where the frame's corner stands, by its own numbers. */
  corner(): { left: number; top: number };
  /** Stands the frame's corner here, by its own numbers. */
  setCorner(left: number, top: number): void;
  /** How wide and how tall the frame was left, by its own numbers. */
  width(): number;
  height(): number;
  /** How narrow and how short the reader may resize the frame to. */
  minWidth(): number;
  minHeight(): number;
  /** Whether the frame is drawn turned a quarter either way. */
  isSideways(): boolean;
  /** Whether the frame is drawn shrunk to its content, which its own size is not written for. */
  isShrunk(): boolean;
  /** Whether the frame stands where no room is kept for it: docked, filling the screen, or on a narrow one. */
  standsApart(): boolean;
  /** Whether a hand holds the frame, which is drawn where the hand carries it. */
  isHeld(): boolean;
  /** Whether the frame's content names a least size it is kept at. */
  keepsLeastSize(): boolean;
  /** The frame's element. */
  element(): HTMLElement;
}

/**
 * Keeps a floating frame to the table's part of the screen, off the columns and the bands docked at
 * its edges and below the toolbars floating over its bar, and gives it back where it stood once they
 * leave it room. Made where services can be injected, as the frame's component makes its fields.
 */
export class PanelTableFence {
  private readonly dock = inject(PanelDockService);
  private readonly toolSpread = inject(TableToolSpread);
  private readonly document = inject(DOCUMENT);

  /**
   * Where the frame stood before it was drawn in to the table's part of the screen (see
   * `keepToTable`), to go back to once it may; null while it stands where it was put.
   */
  private stoodOffTable: { left: number; top: number } | null = null;
  /** Where the frame was last drawn in to, to tell it from where something has moved it since. */
  private drawnInAt: { left: number; top: number } | null = null;
  /**
   * How much room the table's part of the screen leaves the frame, below any toolbar over its bar, as
   * it was last drawn in to it (see `keepToTable`); null until it first is.
   */
  private readonly tableRoom = signal<ViewSize | null>(null);

  constructor(private readonly host: PanelTableFenceHost) {}

  /**
   * Draws a floating frame in to the table's part of the screen, off the columns and the bands
   * docked at its edges (see `dockedFence`), and down below a toolbar floating over its bar where it
   * is drawn in (see `fenceBelowToolbars`), as it opens, as it is let go of, and as what is docked
   * changes, and draws it back where it stood once they leave it room there, unless something has
   * moved it from where it was drawn in the meantime. A frame wider or taller than the room left it is
   * drawn as wide or as tall as the room, and as large as it was left once the room comes back (see
   * `sizeInRoom`). It is measured as it is laid out, by the numbers written for it where nothing is,
   * and not as it is drawn: one just opened is still flying in, drawn smaller than it will stand. A
   * frame docked, filling the screen or standing in a window of its own is left alone, and so is one
   * a hand holds, which is drawn where the hand carries it until it is let go of.
   */
  keepToTable(): void {
    if (this.host.standsApart() || this.host.isHeld()) return;
    const panel = this.host.element();
    if (panel.ownerDocument !== this.document) return;
    const now = this.host.corner();
    const drawnIn = this.drawnInAt;
    if (!drawnIn || drawnIn.left !== now.left || drawnIn.top !== now.top) this.stoodOffTable = null;
    const from = this.stoodOffTable ?? now;
    const laidOut = () => {
      const laidWidth = panel.offsetWidth || this.host.width();
      const laidHeight = panel.offsetHeight || this.host.height();
      const sideways = this.host.isSideways();
      const width = sideways ? laidHeight : laidWidth;
      const height = sideways ? laidWidth : laidHeight;
      const left = from.left + (laidWidth - width) / 2;
      const top = from.top + (laidHeight - height) / 2;
      return { left, top, right: left + width, bottom: top + height, width, height };
    };
    const before = laidOut();
    const range = this.dock.tableRange();
    const fence = fenceBelowToolbars(
      before,
      dockedFence(range, this.dock.columns()),
      this.toolSpread.toolbars(),
      TOOLBAR_GAP_PX
    );
    this.tableRoom.set({ width: range.width, height: range.bottom - Math.max(range.top, fence.top) });
    const held = this.sizeInRoom();
    if (held && !this.host.isShrunk()) {
      panel.style.width = `${held.width}px`;
      panel.style.height = `${held.height}px`;
    }
    const shift = fenceShift(laidOut(), fence);
    const to = { left: from.left + shift.x, top: from.top + shift.y };
    const drawnBack = shift.x === 0 && shift.y === 0;
    this.stoodOffTable = drawnBack ? null : from;
    this.drawnInAt = drawnBack ? null : to;
    if (to.left === now.left && to.top === now.top) return;
    this.host.setCorner(to.left, to.top);
    panel.style.left = `${to.left}px`;
    panel.style.top = `${to.top}px`;
  }

  /**
   * The size the frame is drawn at while it floats: the size it was left at, held to the room the
   * table's part of the screen leaves it (see `keepToTable`) without its own numbers being touched,
   * so that it stands as large again once the room comes back. Null where the room does not hold
   * it: docked, filling the screen, on a narrow screen, or kept to the least size its content names.
   */
  sizeInRoom(): ViewSize | null {
    const room = this.tableRoom();
    if (!room || this.host.standsApart() || this.host.keepsLeastSize()) return null;
    const least = { width: this.host.minWidth(), height: this.host.minHeight() };
    return sizeWithinRoom(
      { width: this.host.width(), height: this.host.height() },
      least,
      room,
      this.host.isSideways()
    );
  }

  /**
   * How large the frame was left, to come back to: as it is laid out, but by its own numbers on a side
   * the room the table leaves it draws it shorter on (see `sizeInRoom`).
   */
  leftSize(): ViewSize {
    const panel = this.host.element();
    const held = this.sizeInRoom();
    return {
      width: held && held.width < this.host.width() ? this.host.width() : panel.offsetWidth,
      height: held && held.height < this.host.height() ? this.host.height() : panel.offsetHeight,
    };
  }
}
