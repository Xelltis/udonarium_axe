import type { TranslateFn } from '@axe/application/i18n/translate.token';
import { type ContextMenuAction, ContextMenuSeparator } from '@axe/application/ui/context-menu.service';

/** How a toolbar is drawn, as the menu of its tabs shows it. */
export interface ToolbarScenesMenuState {
  /** Whether the toolbar offers its scenes as tabs. */
  readonly tabs: boolean;
  /** Whether it turns to the fight as a turn order begins. */
  readonly follows: boolean;
  /** Whether its buttons write their names beside their marks. */
  readonly names: boolean;
}

/** What the entries of the menu of a toolbar's tabs do. */
export interface ToolbarScenesMenuCallbacks {
  setTabs(tabs: boolean): void;
  setFollows(follows: boolean): void;
  setNames(names: boolean): void;
  /** Opens the arrangement of the lineup the toolbar draws now. */
  arrange(): void;
}

function checked(on: boolean, name: string): string {
  return `${on ? '☑' : '☐'} ${name}`;
}

/**
 * The menu a toolbar's tabs open from their `⋯` and on a right click: how this browser draws the
 * toolbar, each entry ticked while it holds, and the way to the arrangement of the lineup on show.
 * Turning to the fight with the turn order means nothing to a toolbar with its tabs put away, so it
 * is shown and cannot be pressed there.
 */
export function buildToolbarScenesContextMenu(
  state: ToolbarScenesMenuState,
  callbacks: ToolbarScenesMenuCallbacks,
  t: TranslateFn
): ContextMenuAction[] {
  return [
    { name: checked(state.tabs, t('app.fab.sceneTabs')), action: () => callbacks.setTabs(!state.tabs) },
    {
      name: checked(state.follows, t('app.fab.sceneFollows')),
      enabled: state.tabs,
      action: () => callbacks.setFollows(!state.follows),
    },
    { name: checked(state.names, t('app.fab.sceneNames')), action: () => callbacks.setNames(!state.names) },
    ContextMenuSeparator,
    { name: t('app.fab.sceneArrange'), action: () => callbacks.arrange() },
  ];
}
