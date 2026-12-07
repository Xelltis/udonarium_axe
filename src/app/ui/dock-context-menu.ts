import type { TranslateFn } from '@axe/application/i18n/translate.token';
import type { ContextMenuAction } from '@axe/application/ui/context-menu.service';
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
  /** Whether it is docked now. */
  readonly docked: boolean;
  /** The edges it may be docked at now, as the marks shown while it is carried name them. */
  readonly sides: readonly DockSide[];
  dockAt(side: DockSide): void;
  undock(): void;
}

/**
 * What a menu offers of the docking of a panel or a tool: the way off its edge while it is docked,
 * and one entry for each edge it may be docked at while it floats, in the order the edges are marked
 * in. An edge it may not go to is left out, and nothing is offered where it may go to none.
 */
export function buildDockContextMenu(target: DockMenuTarget, t: TranslateFn): ContextMenuAction[] {
  if (target.docked) return [{ name: t('ui.panel.undock'), action: () => target.undock() }];
  return target.sides.map((side) => ({ name: t(DOCK_SIDE_LABEL[side]), action: () => target.dockAt(side) }));
}
