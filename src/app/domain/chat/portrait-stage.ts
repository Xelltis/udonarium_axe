import type { TableRange } from '@axe/domain/ui/panel-dock';
import type { ScreenBox } from '@axe/domain/ui/screen-box';

/** What the reader has set of how a chat's portraits are shown, which the portraits of a docked chat follow. */
export interface PortraitStageSettings {
  /** Shown in the window, where a floating chat stands them in a band over its writing. */
  readonly inWindow: boolean;
  /** Kept standing out of the window, where a floating chat stands them over its head. */
  readonly keepOutOfWindow: boolean;
}

/**
 * Whether the portraits of a chat docked at an edge of the screen are shown at the foot of the table,
 * where they stand in place of the window: always where the reader shows them in the window or keeps
 * those out of it standing, as a floating chat shows them, and otherwise while the pointer is over the
 * chat, as a floating chat shows those over its head.
 */
export function showsStagedPortraits(settings: PortraitStageSettings, hovered: boolean): boolean {
  return settings.inWindow || settings.keepOutOfWindow || hovered;
}

/**
 * How tall the portraits stand at the foot of the table: as tall as the reader set them, and no
 * taller than the table's part of the screen, so a portrait never stands out of it at the top.
 */
export function stagedPortraitHeight(setPx: number, tableHeightPx: number): number {
  return Math.max(0, Math.min(setPx, tableHeightPx));
}

/** How far in the stage stands from each side of its room, as a share of the room's width. */
const STAGE_MARGIN_SHARE = 0.04;

/** The least the stage stands in from each side of its room, in px. */
const STAGE_MARGIN_LEAST_PX = 24;

/** Where the stage stands across the screen, in px from its left. */
export interface StageSpan {
  readonly left: number;
  readonly right: number;
}

/**
 * Where the stage stands across its room, the table's part of the screen clear of what stands at its
 * edges (see `roomClearOf`): in from each side by a share of the room's width, and by no less than
 * {@link STAGE_MARGIN_LEAST_PX}, so the portraits at either end stand clear of the menu, the docks and
 * the edges of the screen. A room too narrow for that keeps its whole width.
 */
export function stageSpanOf(room: StageSpan): StageSpan {
  const width = room.right - room.left;
  const margin = Math.max(STAGE_MARGIN_LEAST_PX, Math.round(width * STAGE_MARGIN_SHARE));
  if (width <= margin * 2) return { left: room.left, right: room.right };
  return { left: room.left + margin, right: room.right - margin };
}

/**
 * What stands at the edges of the screen beside the portraits: the boxes reaching into the band
 * `standingPx` tall at the foot of the table's part of the screen, where the portraits stand. Only
 * those hide a portrait, so the stage keeps clear of only those, and stands under a menu that ends
 * over the portraits' heads. With no height known, every box.
 */
export function boxesBesideStage(boxes: readonly ScreenBox[], range: TableRange, standingPx: number): ScreenBox[] {
  if (standingPx <= 0) return [...boxes];
  const top = range.bottom - standingPx;
  return boxes.filter((box) => box.bottom > top && box.top < range.bottom);
}
