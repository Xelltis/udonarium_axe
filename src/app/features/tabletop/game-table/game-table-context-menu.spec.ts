import { ContextMenuAction, ContextMenuSeparator } from '@axe/application/ui/context-menu.service';
import {
  buildGameTableContextMenu,
  GameTableMenuState,
} from '@axe/features/tabletop/game-table/game-table-context-menu';

const t = (key: string) => key;

function state(more: Partial<GameTableMenuState> = {}): GameTableMenuState {
  return {
    create: [[{ name: 'make A', action: () => {} }], [{ name: 'make B', action: () => {} }]],
    party: [],
    arrange: [],
    canEditSwitches: false,
    concealed: [],
    pressedGround: [],
    mobile: false,
    mode2d: false,
    isometric: false,
    viewLocked: false,
    canSnapToRealSize: false,
    ...more,
  };
}

function hands() {
  return {
    openCharacterGenerator: vi.fn<() => void>(),
    openTableSetting: vi.fn<() => void>(),
    openSwitchFlags: vi.fn<() => void>(),
    turnQuarter: vi.fn<(way: 1 | -1) => void>(),
    setViewLocked: vi.fn<(locked: boolean) => void>(),
    snapToRealSize: vi.fn<() => void>(),
  };
}

const names = (actions: readonly ContextMenuAction[]) =>
  actions.map((action) => (action === ContextMenuSeparator ? '---' : action.name));

const named = (actions: readonly ContextMenuAction[], name: string) => actions.find((action) => action.name === name)!;

describe('the table’s right-click menu', () => {
  it('offers making things there, in the two halves it is handed, and the table’s settings, set apart', () => {
    const menu = buildGameTableContextMenu(state(), hands(), t);

    expect(names(menu.actions)).toEqual(['make A', '---', 'make B', '---', 'feature.tabletop.tableSetting.title']);
  });

  it('opens what each entry is for', () => {
    const doing = hands();
    const menu = buildGameTableContextMenu(state(), doing, t);

    named(menu.actions, 'feature.tabletop.tableSetting.title').action!();

    expect(doing.openTableSetting).toHaveBeenCalledOnce();
  });

  it('offers making a piece with options on a phone', () => {
    const doing = hands();
    const menu = buildGameTableContextMenu(state({ mobile: true }), doing, t);

    named(menu.actions, 'feature.tabletop.contextMenu.createWithOptions').action!();

    expect(doing.openCharacterGenerator).toHaveBeenCalledOnce();
  });

  it('puts in the party, what is out of sight and the pressed ground only where there are any', () => {
    const menu = buildGameTableContextMenu(
      state({
        party: [{ name: 'gather', action: () => {} }],
        canEditSwitches: true,
        concealed: [{ label: 'chest', reveal: () => {} }],
        pressedGround: [{ label: 'plate', reset: () => {} }],
      }),
      hands(),
      t
    );

    expect(names(menu.actions).slice(4)).toEqual([
      'gather',
      '---',
      'feature.boardSwitch.menu.concealed',
      '---',
      'feature.boardSwitch.menu.reset',
      '---',
      'feature.boardSwitch.menu.flags',
      '---',
      'feature.tabletop.tableSetting.title',
    ]);
    expect(menu.rotatingGroups.map((group) => group.icon)).toEqual([
      'add_circle',
      'add_box',
      'group',
      'visibility',
      'restart_alt',
      'flag',
      'tune',
    ]);
  });

  it("offers the room's flags to the master alone, and opens their list", () => {
    const doing = hands();
    const master = buildGameTableContextMenu(state({ canEditSwitches: true }), doing, t);
    const player = buildGameTableContextMenu(state({ canEditSwitches: false }), hands(), t);

    named(master.actions, 'feature.boardSwitch.menu.flags').action!();

    expect(doing.openSwitchFlags).toHaveBeenCalledOnce();
    expect(names(player.actions)).not.toContain('feature.boardSwitch.menu.flags');
    expect(player.rotatingGroups.map((group) => group.icon)).not.toContain('flag');
  });

  it('offers lining pieces up as one entry beside the party, and the same entry in a group of its own on the rotating menu', () => {
    const lineUp = { name: 'line up', action: () => {} };
    const menu = buildGameTableContextMenu(
      state({ party: [{ name: 'gather', action: () => {} }], arrange: [lineUp] }),
      hands(),
      t
    );

    expect(names(menu.actions).slice(4, 7)).toEqual(['gather', 'feature.tabletop.arrange.title', '---']);
    const entry = named(menu.actions, 'feature.tabletop.arrange.title');
    expect(entry.subActions).toEqual([lineUp]);
    expect(menu.rotatingGroups.map((group) => group.icon)).toEqual([
      'add_circle',
      'add_box',
      'group',
      'grid_view',
      'tune',
    ]);
    expect(menu.rotatingGroups.find((group) => group.icon === 'grid_view')?.actions).toEqual([entry]);
  });

  it('offers lining pieces up where there is no party to gather, and nothing of it where it has no entries', () => {
    const lining = buildGameTableContextMenu(state({ arrange: [{ name: 'line up', action: () => {} }] }), hands(), t);
    expect(names(lining.actions).slice(4, 6)).toEqual(['feature.tabletop.arrange.title', '---']);
    expect(lining.rotatingGroups.map((group) => group.icon)).toEqual(['add_circle', 'add_box', 'grid_view', 'tune']);

    const none = buildGameTableContextMenu(state(), hands(), t);
    expect(names(none.actions)).not.toContain('feature.tabletop.arrange.title');
    expect(none.rotatingGroups.map((group) => group.icon)).not.toContain('grid_view');
  });

  it('leaves out what is out of sight for a reader who may not bring it back', () => {
    const menu = buildGameTableContextMenu(state({ concealed: [{ label: 'chest', reveal: () => {} }] }), hands(), t);

    expect(names(menu.actions)).not.toContain('feature.boardSwitch.menu.concealed');
  });

  it('holds the view still in 2D alone, and offers real size only where it would do something', () => {
    const doing = hands();
    expect(names(buildGameTableContextMenu(state(), doing, t).actions)).not.toContain(
      'feature.tabletop.contextMenu.viewLockOff'
    );

    const flat = buildGameTableContextMenu(state({ mode2d: true }), doing, t);
    expect(names(flat.actions).slice(-2)).toEqual([
      'feature.tabletop.tableSetting.title',
      'feature.tabletop.contextMenu.viewLockOff',
    ]);
    named(flat.actions, 'feature.tabletop.contextMenu.viewLockOff').action!();
    expect(doing.setViewLocked).toHaveBeenCalledWith(true);

    const measured = buildGameTableContextMenu(state({ mode2d: true, canSnapToRealSize: true }), doing, t);
    named(measured.actions, 'feature.tabletop.contextMenu.snapToRealSize').action!();
    expect(doing.snapToRealSize).toHaveBeenCalledOnce();
  });

  it('turns an isometric view a side at a time, either way, and offers it in no other view', () => {
    const doing = hands();
    const menu = buildGameTableContextMenu(state({ isometric: true }), doing, t);

    named(menu.actions, 'feature.tabletop.contextMenu.turnViewClockwise').action!();
    named(menu.actions, 'feature.tabletop.contextMenu.turnViewCounterclockwise').action!();

    expect(doing.turnQuarter.mock.calls).toEqual([[1], [-1]]);
    expect(names(buildGameTableContextMenu(state({ mode2d: true }), hands(), t).actions)).not.toContain(
      'feature.tabletop.contextMenu.turnViewClockwise'
    );
  });

  it('shows the rotating menu the same entries as the plain one, in groups', () => {
    for (const seen of [{ mode2d: true }, { isometric: true }]) {
      const menu = buildGameTableContextMenu(state(seen), hands(), t);

      const grouped = menu.rotatingGroups.flatMap((group) => group.actions);

      expect(names(grouped)).toEqual(names(menu.actions).filter((name) => name !== '---'));
    }
  });

  it('puts the locked pictures laid on the floor at the point first, where there are any, in both menus', () => {
    const locked = { name: 'feature.tabletop.contextMenu.aliasFloorPicture: map', action: undefined, subActions: [] };

    const menu = buildGameTableContextMenu(state({ lockedFloorPictures: [locked] }), hands(), t);

    expect(names(menu.actions).slice(0, 3)).toEqual([locked.name, '---', 'make A']);
    expect(menu.rotatingGroups[0]).toMatchObject({ icon: 'wallpaper', actions: [locked] });
    expect(names(buildGameTableContextMenu(state({ lockedFloorPictures: [] }), hands(), t).actions)[0]).toBe('make A');
  });
});
