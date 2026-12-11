import { TranslateFn } from '@axe/application/i18n/translate.token';
import { ContextMenuAction } from '@axe/application/ui/context-menu.service';

/** The least pieces chosen for lining them up from a cell to be offered. */
export const ARRANGE_SELECTED_MIN = 2;

/** What the table's menu has to offer for lining pieces up, as the table and the reader stand. */
export interface ArrangePiecesMenuState {
  /** Whether this seat may move pieces at all, as every seat but a guest may. */
  readonly canArrange: boolean;
  /** How many of the chosen pieces this seat may line up. */
  readonly selected: number;
  /** Whether this seat may line up every piece on the table, as only the master may. */
  readonly canArrangeAll: boolean;
  /** How many pieces shifting apart would move: none where none overlap. */
  readonly overlapping: number;
}

/** What the entries do once chosen. */
export interface ArrangePiecesMenuHands {
  arrangeSelected(): void;
  arrangeAll(): void;
  shiftApart(): void;
}

/**
 * The entries for lining pieces up a cell apart from the cell pressed: the pieces chosen, two or
 * more; every piece on the table by its group, for the master; and pieces standing on one another
 * shifted apart, where there are any. A guest is offered none, and nothing is offered where none
 * would do anything.
 */
export function buildArrangePiecesMenu(
  state: ArrangePiecesMenuState,
  hands: ArrangePiecesMenuHands,
  t: TranslateFn
): ContextMenuAction[] {
  if (!state.canArrange) return [];
  const entries: ContextMenuAction[] = [];
  if (state.selected >= ARRANGE_SELECTED_MIN) {
    entries.push({
      name: t('feature.tabletop.arrange.selected', { count: state.selected }),
      action: () => hands.arrangeSelected(),
    });
  }
  if (state.canArrangeAll) {
    entries.push({ name: t('feature.tabletop.arrange.all'), action: () => hands.arrangeAll() });
  }
  if (state.overlapping > 0) {
    entries.push({ name: t('feature.tabletop.arrange.shift'), action: () => hands.shiftApart() });
  }
  return entries;
}
