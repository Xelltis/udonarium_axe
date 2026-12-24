import type { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import { isPutOutOfSight } from '@axe/domain/tabletop/board-switch/concealed-place';
import { stashOf } from '@axe/domain/tabletop/board-switch/concealment';
import { WHOLE_SWITCH_FACE } from '@axe/domain/tabletop/board-switch/switch-face';
import { canCarrySwitch, hostStandsOn } from '@axe/domain/tabletop/board-switch/switch-host';
import type { GameTable } from '@axe/domain/tabletop/game-table';
import { TableTrigger } from '@axe/domain/tabletop/table-trigger';

/**
 * Whether a switch is where it can hear what is said while a table is looked at: not put away for good,
 * on the whole of a thing rather than on a face of it, and on that table, whether the thing stands there
 * or the master has put it out of sight from there. A thing that stands on whichever table is looked at,
 * as a piece or a card does, is out of sight on each of them alike.
 */
export function canHearOn(held: BoardSwitch, table: GameTable): boolean {
  const host = held.parent;
  if (!host || held.retired || held.faceName !== WHOLE_SWITCH_FACE) return false;
  if (host instanceof TableTrigger) return host.parent === table && host.pressSwitch === held;
  if (hostStandsOn(host, table)) return true;
  if (!canCarrySwitch(host)) return false;
  return host.parent === null ? isPutOutOfSight(host) : host.parent === stashOf(table);
}
