import { Provider } from '@angular/core';
import { BOARD_SWITCH_MENU } from '@axe/application/tabletop/board-switch-menu';
import { BoardSwitchMenuService } from '@axe/features/tabletop/board-switch/board-switch-menu.service';

/**
 * Hands the menus of pieces, cards, dice, coins and the rest the entries for their switches, which
 * the features drawing them may not import from the feature that presses and writes switches.
 */
export const BOARD_SWITCH_MENU_PROVIDER: Provider = { provide: BOARD_SWITCH_MENU, useExisting: BoardSwitchMenuService };
