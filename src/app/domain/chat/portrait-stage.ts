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
