import {
  BoardSwitchMenuState,
  buildBoardSwitchMenu,
  buildPressedGroundMenu,
  SwitchMenuEntry,
} from '@axe/features/tabletop/board-switch/board-switch-context-menu';
import { createSyncTranslate } from '@axe/testing/transloco-testing';

const t = createSyncTranslate('ja');

describe('buildBoardSwitchMenu', () => {
  function entry(label: string, held: Partial<SwitchMenuEntry> = {}): SwitchMenuEntry {
    return {
      label,
      pressable: true,
      pressed: false,
      press: vi.fn(),
      edit: vi.fn(),
      tryOut: vi.fn(),
      reset: vi.fn(),
      remove: vi.fn(),
      ...held,
    };
  }

  function names(state: Partial<BoardSwitchMenuState>): unknown[] {
    return buildBoardSwitchMenu({ canEdit: true, switches: [], places: [], ...state }, t).map((made) =>
      made.subActions ? { [made.name]: made.subActions.map((sub) => sub.name) } : made.name
    );
  }

  const place = { label: 'スイッチを設定…', add: vi.fn() };

  it('offers a player only to press the switch a thing has, and nothing where it has none', () => {
    expect(names({ canEdit: false, places: [place] })).toEqual([]);
    expect(names({ canEdit: false, switches: [entry('lever')], places: [place] })).toEqual(['スイッチを押す']);
  });

  it('offers a player the switches of a thing by name where it has several, and none put away for good', () => {
    const switches = [entry('north'), entry('gone', { pressable: false }), entry('top')];

    expect(names({ canEdit: false, switches })).toEqual([{ スイッチを押す: ['north', 'top'] }]);
    expect(names({ canEdit: false, switches: [entry('gone', { pressable: false })] })).toEqual([]);
  });

  it('offers the master to make a switch where the thing has none', () => {
    expect(names({ places: [place] })).toEqual(['スイッチを設定…']);
    expect(names({})).toEqual([]);
  });

  it('offers the master to press, write, try and take off the one switch a thing has, laid out flat', () => {
    expect(names({ switches: [entry('lever')] })).toEqual([
      'スイッチを押す',
      'スイッチを設定…',
      'スイッチを試しに押す',
      'スイッチを外す',
    ]);
  });

  it('offers to clear the record of presses once the switch has been pressed', () => {
    expect(names({ switches: [entry('lever', { pressed: true })] })).toEqual([
      'スイッチを押す',
      'スイッチを設定…',
      'スイッチを試しに押す',
      '押された記録を消す',
      'スイッチを外す',
    ]);
  });

  it('gathers the master entries under each switch name where there are several, or somewhere to make another', () => {
    const face = { label: 'この面にスイッチを設定…', add: vi.fn() };

    expect(names({ switches: [entry('whole'), entry('north', { pressed: true })] })).toEqual([
      { スイッチを押す: ['whole', 'north'] },
      { whole: ['スイッチを設定…', 'スイッチを試しに押す', 'スイッチを外す'] },
      { north: ['スイッチを設定…', 'スイッチを試しに押す', '押された記録を消す', 'スイッチを外す'] },
    ]);
    expect(names({ switches: [entry('whole')], places: [face] })).toEqual([
      'スイッチを押す',
      'この面にスイッチを設定…',
      { whole: ['スイッチを設定…', 'スイッチを試しに押す', 'スイッチを外す'] },
    ]);
  });

  it('does what each entry says', () => {
    const held = entry('lever', { pressed: true });
    const [press, edit, tryOut, reset, remove] = buildBoardSwitchMenu(
      { canEdit: true, switches: [held], places: [] },
      t
    );

    for (const made of [press, edit, tryOut, reset, remove]) made.action?.();

    for (const done of [held.press, held.edit, held.tryOut, held.reset, held.remove]) {
      expect(done).toHaveBeenCalledTimes(1);
    }
  });
});

describe('buildPressedGroundMenu', () => {
  it('lists pressed ground for the master to set again, and nothing for anybody else', () => {
    const reset = vi.fn();
    const pressed = [{ label: 'レバー（片付けた塗り）', reset }];

    expect(buildPressedGroundMenu(false, pressed, t)).toEqual([]);
    expect(buildPressedGroundMenu(true, [], t)).toEqual([]);

    const [menu] = buildPressedGroundMenu(true, pressed, t);
    expect(menu.name).toBe('押された記録を消す');
    expect(menu.subActions?.map((entry) => entry.name)).toEqual(['レバー（片付けた塗り）']);
    menu.subActions?.[0].action?.();
    expect(reset).toHaveBeenCalled();
  });
});
