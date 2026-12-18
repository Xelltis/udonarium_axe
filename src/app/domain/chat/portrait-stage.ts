import type { TableRange } from '@axe/domain/ui/panel-dock';
import type { ScreenBox } from '@axe/domain/ui/screen-box';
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
 * Where the stage stands across its room, the table's part of the screen: in from each side by a share
 * of the room's width, and by no less than {@link STAGE_MARGIN_LEAST_PX}, so the portraits at either end
 * stand in from the docks and the edges of the screen. A room too narrow for that keeps its whole width.
 */
export function stageSpanOf(room: StageSpan): StageSpan {
  const width = room.right - room.left;
  const margin = Math.max(STAGE_MARGIN_LEAST_PX, Math.round(width * STAGE_MARGIN_SHARE));
  if (width <= margin * 2) return { left: room.left, right: room.right };
  return { left: room.left + margin, right: room.right - margin };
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

/** What a balloon on the stage is measured by, each in px on the screen. */
export interface StageBalloonMeasure {
  /** The stage's box, the band the portraits stand in at its foot. */
  readonly stage: ScreenBox;
  /** The table's part of the screen (see `PanelDockService.tableRange`). */
  readonly range: TableRange;
  /** The top of the speaker's picture, its head. */
  readonly head: number;
  /** How far the balloon's shape reaches out of its box. */
  readonly reach: VnBalloonReach;
  /** How far the balloon keeps in from the edges of the table's part of the screen. */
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
 * The room a balloon over a speaker on the stage keeps to: the table's part of the screen a gap in from
 * its edges, over whatever else stands there, and across no further than the stage.
 */
export function stageBalloonRoom(measure: StageBalloonMeasure): StageBalloonRoom {
  const { stage, range, reach, gap } = measure;
  const top = stage.bottom - (range.top + gap);
  const bottom = Math.max(0, stage.bottom - (range.bottom - gap));
  const foot = Math.max(stageBalloonFootPx(stage.bottom - measure.head, top, reach), bottom + reach.below);
  const width = stage.right - stage.left;
  const fromLeft = (x: number) => Math.min(width, Math.max(0, x - stage.left));
  return { left: fromLeft(range.left + gap), right: fromLeft(range.right - gap), bottom, top, foot };
}
