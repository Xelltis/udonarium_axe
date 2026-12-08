import type { DockSide } from '@axe/domain/ui/panel-dock';
import { buildDockContextMenu, type DockMenuTarget } from '@axe/ui/dock-context-menu';

const t = (key: string) => key;

function target(docked: boolean, sides: readonly DockSide[]) {
  const done: string[] = [];
  const held: DockMenuTarget = {
    docked,
    sides,
    dockAt: (side) => done.push(`dock:${side}`),
    undock: () => done.push('undock'),
  };
  return { held, done };
}

describe('buildDockContextMenu', () => {
  it('offers each edge a floating panel may be docked at, in the order given, and docks it at the one chosen', () => {
    const { held, done } = target(false, ['left', 'top', 'bottom']);

    const entries = buildDockContextMenu(held, t);
    expect(entries.map((entry) => entry.name)).toEqual([
      'ui.panel.dockLeft',
      'ui.panel.dockTop',
      'ui.panel.dockBottom',
    ]);

    entries[1].action?.();
    expect(done).toEqual(['dock:top']);
  });

  it('offers nothing for one that may be docked at no edge', () => {
    expect(buildDockContextMenu(target(false, []).held, t)).toEqual([]);
  });

  it('offers only the way off its edge for one docked, whatever edges are free', () => {
    const { held, done } = target(true, ['left', 'right']);

    const entries = buildDockContextMenu(held, t);
    expect(entries.map((entry) => entry.name)).toEqual(['ui.panel.undock']);

    entries[0].action?.();
    expect(done).toEqual(['undock']);
  });
});
