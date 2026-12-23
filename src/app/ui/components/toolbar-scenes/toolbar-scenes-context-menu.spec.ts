import { ContextMenuSeparator } from '@axe/application/ui/context-menu.service';
import {
  buildToolbarScenesContextMenu,
  ToolbarScenesMenuCallbacks,
  ToolbarScenesMenuState,
} from '@axe/ui/components/toolbar-scenes/toolbar-scenes-context-menu';

describe('buildToolbarScenesContextMenu', () => {
  const t = (key: string) => key;

  function callbacks(): ToolbarScenesMenuCallbacks {
    return { setTabs: vi.fn(), setFollows: vi.fn(), setNames: vi.fn(), arrange: vi.fn() };
  }

  function menu(state: ToolbarScenesMenuState, calls = callbacks()) {
    return buildToolbarScenesContextMenu(state, calls, t);
  }

  it('ticks what holds, and offers the arrangement of the lineup below a rule', () => {
    const entries = menu({ tabs: true, follows: true, names: false });

    expect(entries.map((entry) => entry.name)).toEqual([
      '☑ app.fab.sceneTabs',
      '☑ app.fab.sceneFollows',
      '☐ app.fab.sceneNames',
      ContextMenuSeparator.name,
      'app.fab.sceneArrange',
    ]);
    expect(entries[3]).toBe(ContextMenuSeparator);
    expect(entries[1].enabled).toBe(true);
  });

  it('turns each setting the other way, and asks for the arrangement', () => {
    const calls = callbacks();
    const entries = menu({ tabs: true, follows: false, names: true }, calls);

    entries[0].action!();
    entries[1].action!();
    entries[2].action!();
    entries[4].action!();

    expect(calls.setTabs).toHaveBeenCalledWith(false);
    expect(calls.setFollows).toHaveBeenCalledWith(true);
    expect(calls.setNames).toHaveBeenCalledWith(false);
    expect(calls.arrange).toHaveBeenCalledTimes(1);
  });

  it('shows the turn to the fight and does not let it be pressed while the tabs are put away', () => {
    const calls = callbacks();
    const entries = menu({ tabs: false, follows: true, names: false }, calls);

    expect(entries[0].name).toBe('☐ app.fab.sceneTabs');
    expect(entries[1].enabled).toBe(false);
    entries[0].action!();
    expect(calls.setTabs).toHaveBeenCalledWith(true);
  });
});
