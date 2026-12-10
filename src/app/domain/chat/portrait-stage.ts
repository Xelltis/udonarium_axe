import type { TableRange } from '@axe/domain/ui/panel-dock';
import { roomClearOf, type ScreenBox } from '@axe/domain/ui/screen-box';
import type { VnBalloonReach } from '@axe/domain/visual-novel/vn-balloon-reach';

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

/** The least height a balloon's box keeps, as `.vn-balloon-box` keeps it (4.5rem). */
const BALLOON_BOX_LEAST_PX = 72;

/**
 * How high the foot of a balloon's box stands over the stage's foot, in px, for a speaker whose head
 * stands `headPx` over it under a room whose top stands `roomTopPx` over it: on the head, as high
 * above it as the shape reaches below the box, and lowered over the portrait where that would leave
 * the box too little room under the room's top. Never under the stage's foot.
 */
export function stageBalloonFootPx(headPx: number, roomTopPx: number, reach: VnBalloonReach): number {
  const onHead = headPx + reach.below;
  const highest = roomTopPx - reach.above - BALLOON_BOX_LEAST_PX;
  return Math.max(reach.below, Math.min(onHead, highest));
}

/**
 * Where across the screen a balloon `width` wide stands over a speaker whose middle is at `centre`:
 * centred over it, and slid along to stay on the stage, as `.vn-balloon` slides it. What stands at the
 * edges of the screen over or under that span is what the balloon keeps clear of.
 */
export function stageBalloonSpan(centre: number, width: number, stage: StageSpan): StageSpan {
  const left = Math.min(Math.max(centre - width / 2, stage.left), stage.right - width);
  return { left, right: left + width };
}

/** What a balloon on the stage is measured by, each in px on the screen. */
export interface StageBalloonMeasure {
  /** The stage's box, the band the portraits stand in at its foot. */
  readonly stage: ScreenBox;
  /** The table's part of the screen (see `PanelDockService.tableRange`). */
  readonly range: TableRange;
  /** What stands at the edges of the screen (see `screenEdgeBoxes`). */
  readonly boxes: readonly ScreenBox[];
  /** The middle of the speaker's picture across the screen. */
  readonly centre: number;
  /** The top of the speaker's picture, its head. */
  readonly head: number;
  /** The balloon's width, what its shape reaches to the sides and all, and its height. */
  readonly width: number;
  readonly height: number;
  /** How far the balloon's shape reaches out of its box. */
  readonly reach: VnBalloonReach;
  /** How far the balloon keeps in from what stands at the edges, and from the edges themselves. */
  readonly gap: number;
}

/** The room a balloon on the stage keeps to, as `.vn-balloon` reads it, in px from the stage's foot and left. */
export interface StageBalloonRoom {
  /** Its left and right edges, from the stage's left. */
  readonly left: number;
  readonly right: number;
  /** Its foot and top, up from the stage's foot. */
  readonly bottom: number;
  readonly top: number;
  /** Where the foot of the balloon's box stands, up from the stage's foot (see `stageBalloonFootPx`). */
  readonly foot: number;
}

/**
 * The room a balloon over a speaker on the stage keeps to: up and down, the table's part of the screen
 * less what stands at its edges over or under the balloon, as the hotbar may at the foot and the bars
 * at the top; across, the stage less what stands at the edges beside the balloon where it stands, as
 * the menu's column may over the portraits' heads. A box standing over or under the balloon but not
 * beside it, or beside it but not over or under it, takes nothing that way.
 */
export function stageBalloonRoom(measure: StageBalloonMeasure): StageBalloonRoom {
  const { stage, range, boxes, reach, gap } = measure;
  const span = stageBalloonSpan(measure.centre, measure.width, stage);
  const upright = roomClearOf(
    range,
    boxes.filter((box) => box.right > span.left && box.left < span.right),
    gap
  );
  const top = stage.bottom - upright.top;
  const bottom = Math.max(0, stage.bottom - upright.bottom);
  const foot = Math.max(stageBalloonFootPx(stage.bottom - measure.head, top, reach), bottom + reach.below);
  const zoneTop = stage.bottom - foot - measure.height - reach.above;
  const zoneBottom = stage.bottom - foot + reach.below;
  const across = roomClearOf(
    range,
    boxes.filter((box) => box.bottom > zoneTop && box.top < zoneBottom),
    gap
  );
  const width = stage.right - stage.left;
  const fromLeft = (x: number) => Math.min(width, Math.max(0, x - stage.left));
  return { left: fromLeft(across.left), right: fromLeft(across.right), bottom, top, foot };
}
