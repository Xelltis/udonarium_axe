import type { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { isElementNode } from '@axe/core/util/dom-node';
import { HUD_CONTROLS } from '@axe/ui/tabletop/hud-controls';

/** The layer of the page the table is drawn in. */
export const TABLE_LAYER = '#app-table-layer';
/** How far a press may move and still be one, rather than the table being turned under the hand, in pixels. */
export const SLOP_PX = 8;

/** Whether a press is on the table itself rather than on a control over it. */
export function isOnTable(pick: TablePickService, on: EventTarget | null, clientX: number, clientY: number): boolean {
  if (!isElementNode(on) || !on.closest(TABLE_LAYER) || on.closest(HUD_CONTROLS)) return false;
  return pick.faceAt(clientX, clientY, { stopsAt: () => true }) !== null;
}
