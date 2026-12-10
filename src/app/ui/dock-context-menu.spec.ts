import type { DockSide } from '@axe/domain/ui/panel-dock';
import { buildDockContextMenu, type DockMenuTarget } from '@axe/ui/dock-context-menu';

const t = (key: string) => key;

function target(dockedAt: DockSide | null, sides: readonly DockSide[], more: Partial<DockMenuTarget> = {}) {
  const done: string[] = [];
  const held: DockMenuTarget = {
    dockedAt,
    sides,
    dockAt: (side) => done.push(`dock:${side}`),
    undock: () => done.push('undock'),
    ...more,
  };
  return { held, done };
}

describe('buildDockContextMenu', () => {
  it('offers each edge a floating panel may be docked at, in the order given, and docks it at the one chosen', () => {
    const { held, done } = target(null, ['left', 'top', 'bottom']);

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
    expect(buildDockContextMenu(target(null, []).held, t)).toEqual([]);
  });

  it('offers only the way off its edge for one docked that may not be moved or hidden, whatever edges are free', () => {
    const { held, done } = target('left', ['left', 'right']);

    const entries = buildDockContextMenu(held, t);
    expect(entries.map((entry) => entry.name)).toEqual(['ui.panel.undock']);

    entries[0].action?.();
    expect(done).toEqual(['undock']);
  });

  it('offers one docked that may be moved each other edge it may go to, the way off, and the way to hide it where it may be', () => {
    const done: string[] = [];
    const { held } = target('right', ['left', 'right', 'bottom'], {
      moveTo: (side) => done.push(`move:${side}`),
      hide: () => done.push('hide'),
    });

    const entries = buildDockContextMenu(held, t);
    expect(entries.map((entry) => entry.name)).toEqual([
      'ui.panel.dockLeft',
      'ui.panel.dockBottom',
      'ui.panel.undock',
      'ui.panel.hideTool',
    ]);

    entries[1].action?.();
    entries[3].action?.();
    expect(done).toEqual(['move:bottom', 'hide']);
  });

  it('offers what one docked offers of its own first, ruled off from its docking', () => {
    const done: string[] = [];
    const { held } = target('right', ['left', 'right'], {
      moveTo: (side) => done.push(`move:${side}`),
      own: [{ name: 'window', action: () => done.push('window') }],
    });

    const entries = buildDockContextMenu(held, t);
    expect(entries.map((entry) => entry.name)).toEqual(['window', '', 'ui.panel.dockLeft', 'ui.panel.undock']);

    entries[0].action?.();
    expect(done).toEqual(['window']);
  });

  it('offers nothing of its own while it floats', () => {
    const { held } = target(null, ['left'], { own: [{ name: 'window', action: () => undefined }] });

    expect(buildDockContextMenu(held, t).map((entry) => entry.name)).toEqual(['ui.panel.dockLeft']);
  });
});
