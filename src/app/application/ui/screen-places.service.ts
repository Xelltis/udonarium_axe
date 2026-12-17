import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import type { PanelFrame, PanelService } from '@axe/application/ui/panel.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import {
  type PanelPlace,
  type PanelPlaces,
  readPanelPlaces,
  samePanelPlace,
  withPanelPlace,
  writePanelPlaces,
} from '@axe/domain/ui/panel-places';
import { isStandingRoomPanel } from '@axe/domain/ui/room-panel';
import {
  PLACE_STEP_PX,
  type PlaceCorner,
  type PlaceSize,
  roomiestPlace,
  widestAcross,
} from '@axe/domain/ui/roomiest-place';
import type { ScreenBox } from '@axe/domain/ui/screen-box';
import { panelFrameBoxes, screenEdgeBoxes } from '@axe/infrastructure/ui/screen-boxes';

/** How far a panel opening keeps from the panels and the tools round it, in px. */
export const OPENING_GAP_PX = 8;

/**
 * Where things stand on the screen: where a panel opens, out of the way of what stands on the table
 * already, and where each of the room's panels opened by its name was left, which it opens at again.
 *
 * The places are remembered in this browser, one for each name: where the panel was let go of after
 * the reader moved it, where its size was let go of, and where it stood as it was closed. A panel
 * docked at a side, standing in a window of its own, or drawn filling a phone's screen is not where
 * it stands floating, and leaves its place as it was.
 */
@Injectable({ providedIn: 'root' })
export class ScreenPlacesService {
  private readonly document = inject(DOCUMENT);
  private readonly dock = inject(PanelDockService);
  private readonly viewport = inject(ViewportService);

  private places: PanelPlaces = readPanelPlaces(readLocal(STORAGE_KEYS.panelPlaces));
  /** The panels the reader has moved or resized since they opened. */
  private readonly handled = new WeakSet<PanelService>();

  /**
   * Where a panel of a size opens nearest a corner wished for, in the table's part of the screen:
   * clear of the panels standing there and of the tools over the table, with a gap round them. Where
   * no place is clear, it opens under as little of the tools as may be, as they stand over the panels
   * and would hide what it shows, and of those places over as little of the panels as may be, which it
   * opens in front of (see `roomiestPlace`).
   */
  openingPlace(size: PlaceSize, wish: PlaceCorner): PlaceCorner {
    const range = this.dock.tableRange();
    const taken = { under: panelFrameBoxes(this.document), over: screenEdgeBoxes(this.document, true) };
    return roomiestPlace(size, range, taken, wish, OPENING_GAP_PX);
  }

  /**
   * The left edge something of a size goes by at a height of the screen it is to keep, as near the middle
   * of the table's part of it as may be without covering a panel or a tool over the table; where it cannot
   * be clear of them, where it covers the least.
   */
  clearAcross(size: PlaceSize, top: number): number {
    return this.across(size, top, this.standing());
  }

  /** How wide something so high may be at a height of the screen for `clearAcross` to find it a clear place there. */
  roomAcross(height: number, top: number): number {
    const { left, right } = this.dock.tableRange();
    const room = widestAcross({ left, right, top, bottom: top + height }, this.standing(), OPENING_GAP_PX);
    return room < right - left ? Math.max(0, room - PLACE_STEP_PX) : room;
  }

  /**
   * The same for a tool over the table, which keeps clear of the other tools that stay out and not of the
   * panels, as those come and go over it.
   */
  clearAcrossTools(tool: HTMLElement, top: number): number {
    const size = { width: tool.offsetWidth, height: tool.offsetHeight };
    return this.across(size, top, screenEdgeBoxes(this.document, true, tool));
  }

  /** The panels standing on the screen, and the tools over the table. */
  private standing(): ScreenBox[] {
    return [...panelFrameBoxes(this.document), ...screenEdgeBoxes(this.document)];
  }

  private across(size: PlaceSize, top: number, under: readonly ScreenBox[]): number {
    const { left, right } = this.dock.tableRange();
    const line = { left, right, top, bottom: top + size.height };
    const middle = { left: (left + right - size.width) / 2, top };
    return roomiestPlace(size, line, { under, over: [] }, middle, OPENING_GAP_PX).left;
  }

  /** Where a room's panel opened by its name was left in this browser; null where it never was. */
  recall(name: string): PanelPlace | null {
    return isStandingRoomPanel(name) ? (this.places[name] ?? null) : null;
  }

  /** Remembers where a frame the reader has just moved or resized stands, for each panel it holds opened by its name. */
  noteSettled(frame: PanelFrame): void {
    if (!this.mayRemember(frame)) return;
    const box = frame.restingBox();
    for (const panel of frame.heldPanels()) {
      this.handled.add(panel);
      this.remember(panel.reopenName, box);
    }
  }

  /**
   * Remembers where a panel opened by its name stands as it is closed, unless a place is remembered
   * for it and the reader has neither moved nor resized it since it opened: the place kept stays as
   * it was left then, which the window being smaller than when it was left may have pulled it in from.
   */
  noteClosing(panel: PanelService): void {
    const frame = panel.standingFrame;
    if (!frame || !this.mayRemember(frame)) return;
    if (!this.handled.has(panel) && this.recall(panel.reopenName)) return;
    this.remember(panel.reopenName, frame.restingBox());
  }

  private mayRemember(frame: PanelFrame): boolean {
    return frame.docking() === null && frame.frameDocument() === this.document && !this.viewport.isCompact();
  }

  private remember(name: string, place: PanelPlace): void {
    if (!isStandingRoomPanel(name)) return;
    const kept = this.places[name];
    if (kept && samePanelPlace(kept, place)) return;
    this.places = withPanelPlace(this.places, name, place);
    writeLocal(STORAGE_KEYS.panelPlaces, writePanelPlaces(this.places));
  }
}
