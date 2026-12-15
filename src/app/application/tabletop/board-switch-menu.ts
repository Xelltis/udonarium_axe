import { InjectionToken } from '@angular/core';
import { ContextMenuAction } from '@axe/application/ui/context-menu.service';
import { ObjectNode } from '@axe/core/sync/object-node';

/** Something on the table a switch can hang under, with the name it speaks under. */
export interface SwitchHostNode extends ObjectNode {
  readonly name: string;
}

export interface BoardSwitchMenuOptions {
  /** Whether the thing opens and shuts when clicked, which is offered no new switch on the whole of it. */
  isDoor?: boolean;
}

/** What gives the menu of anything on the table its entries for the switches on it. */
export interface BoardSwitchMenu {
  /** The entries for the switches on something, or none where it may carry none. */
  entriesFor(host: SwitchHostNode, options?: BoardSwitchMenuOptions): ContextMenuAction[];
}

/**
 * The entries the menus of things on the table offer for their switches: pressing them for anybody,
 * and writing, trying, setting again and taking them off for the master.
 *
 * Handed in from the composition root, since the features whose menus carry them, pieces and cards
 * among them, may not import the feature that presses and writes switches. Left unprovided, as in a
 * test of one menu alone, a menu offers none.
 */
export const BOARD_SWITCH_MENU = new InjectionToken<BoardSwitchMenu>('BOARD_SWITCH_MENU', {
  providedIn: 'root',
  factory: () => ({ entriesFor: () => [] }),
});
