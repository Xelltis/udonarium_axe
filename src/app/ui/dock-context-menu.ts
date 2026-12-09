import type { TranslateFn } from '@axe/application/i18n/translate.token';
import { type ContextMenuAction, ContextMenuSeparator } from '@axe/application/ui/context-menu.service';
import type { DockSide } from '@axe/domain/ui/panel-dock';

/** What docking at an edge is called, by the edge: on the band showing where a panel would land, and on a menu. */
export const DOCK_SIDE_LABEL: Readonly<Record<DockSide, string>> = {
  left: 'ui.panel.dockLeft',
  right: 'ui.panel.dockRight',
  top: 'ui.panel.dockTop',
  bottom: 'ui.panel.dockBottom',
};

/** A panel or a tool, as a menu offering its docking reads it. */
export interface DockMenuTarget {
  /** The edge it is docked at now; null while it floats. */
  readonly dockedAt: DockSide | null;
  /** The edges it may be docked at now, as the marks shown while it is carried name them. */
  readonly sides: readonly DockSide[];
  dockAt(side: DockSide): void;
  undock(): void;
  /** Moves it, docked, to another edge without taking it off, where it may be. */
  moveTo?(side: DockSide): void;
  /** Hides it, as the menu of the widgets does, where it may be. */
  hide?(): void;
  /**
   * What it offers of its own while it is docked, before its docking: what a docked panel's head
   * does not draw of its bar's buttons, as taking it out to a window of its own or filling the screen.
   */
  readonly own?: readonly ContextMenuAction[];
}

/**
 * What a menu offers of the docking of a panel or a tool: while it floats, one entry for each edge it
 * may be docked at, in the order the edges are marked in; while it is docked, what it offers of its
 * own, ruled off from the rest, then one for each other edge it may be moved to where it may be
 * moved, the way off its edge, and the way to hide it where it may be hidden. An edge it may not go
 * to is left out, and nothing is offered of the edges where it may go to none.
 */
export function buildDockContextMenu(target: DockMenuTarget, t: TranslateFn): ContextMenuAction[] {
  const { dockedAt, moveTo, hide } = target;
  if (dockedAt === null) {
    return target.sides.map((side) => ({ name: t(DOCK_SIDE_LABEL[side]), action: () => target.dockAt(side) }));
  }
  const moves = moveTo
    ? target.sides
        .filter((side) => side !== dockedAt)
        .map((side) => ({ name: t(DOCK_SIDE_LABEL[side]), action: () => moveTo(side) }))
    : [];
  const own = target.own ?? [];
  return [
    ...own,
    ...(own.length > 0 ? [ContextMenuSeparator] : []),
    ...moves,
    { name: t('ui.panel.undock'), action: () => target.undock() },
    ...(hide ? [{ name: t('ui.panel.hideTool'), action: () => hide() }] : []),
  ];
}
