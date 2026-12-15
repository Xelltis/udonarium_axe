import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { BoardSwitchService } from '@axe/application/tabletop/board-switch.service';
import { ContextMenuAction } from '@axe/application/ui/context-menu.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import { defaultSwitchDefinition } from '@axe/domain/tabletop/board-switch/switch-definition';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { BoardSwitchMenuService } from '@axe/features/tabletop/board-switch/board-switch-menu.service';
import { BoardSwitchPanelService } from '@axe/features/tabletop/board-switch/board-switch-panel.service';
import { SwitchNoticeService } from '@axe/features/tabletop/board-switch/switch-notice.service';
import { SwitchPressService } from '@axe/features/tabletop/board-switch/switch-press.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

function hang(host: GameCharacter | Terrain, label: string): BoardSwitch {
  const target = new BoardSwitch();
  target.initialize();
  target.write({ ...defaultSwitchDefinition(), label });
  host.appendChild(target);
  return target;
}

function named(entries: ContextMenuAction[], name: string): ContextMenuAction | undefined {
  return entries.find((entry) => entry.name === name);
}

describe('BoardSwitchMenuService', () => {
  const master = signal(true);
  let open: ReturnType<typeof vi.fn>;
  let press: ReturnType<typeof vi.fn>;
  let showAtPointer: ReturnType<typeof vi.fn>;
  let menus: BoardSwitchMenuService;

  beforeEach(() => {
    master.set(true);
    open = vi.fn();
    press = vi.fn(async () => 'pressed');
    showAtPointer = vi.fn();
    TestBed.configureTestingModule({
      providers: [...TEST_PROVIDERS, { provide: TRANSLATE_FN, useValue: (key: string) => key }],
    });
    TestBed.overrideProvider(BoardSwitchService, {
      useValue: { canEdit: master, reset: vi.fn(), remove: vi.fn() },
    });
    TestBed.overrideProvider(BoardSwitchPanelService, {
      useValue: { open, openSwitch: vi.fn(), tryOut: vi.fn(async () => 'pressed') },
    });
    TestBed.overrideProvider(SwitchPressService, { useValue: { press } });
    TestBed.overrideProvider(SwitchNoticeService, { useValue: { showAtPointer } });
    menus = TestBed.inject(BoardSwitchMenuService);
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    TestBed.resetTestingModule();
  });

  it('offers the master a switch on a piece that has none, opening the editor for that piece', () => {
    const piece = GameCharacter.create('村人', 1, '');

    const entries = menus.entriesFor(piece);
    named(entries, 'feature.boardSwitch.menu.edit')?.action?.();

    expect(open).toHaveBeenCalledWith(piece);
  });

  it('offers no new switch on a door, whose switch is the door itself', () => {
    const door = Terrain.create('扉', 1, 1, 1, '', '');

    expect(menus.entriesFor(door, { isDoor: true })).toEqual([]);
  });

  it('lets a player press the switch on a piece, and nothing more', async () => {
    const piece = GameCharacter.create('村人', 1, '');
    const target = hang(piece, '話しかける');
    master.set(false);

    const entries = menus.entriesFor(piece).filter((entry) => entry.name);
    entries[0].action?.();
    await Promise.resolve();

    expect(entries.map((entry) => entry.name)).toEqual(['feature.boardSwitch.menu.press']);
    expect(press).toHaveBeenCalledWith(target);
    expect(showAtPointer).not.toHaveBeenCalled();
  });

  it('says why a press from the menu was turned away', async () => {
    const piece = GameCharacter.create('村人', 1, '');
    hang(piece, '話しかける');
    press.mockResolvedValue('spent');
    master.set(false);

    named(menus.entriesFor(piece), 'feature.boardSwitch.menu.press')?.action?.();
    await vi.waitFor(() => expect(showAtPointer).toHaveBeenCalledWith('feature.boardSwitch.refused.spent'));
  });

  it('offers nothing under what may carry no switch', () => {
    const table = new GameTable();
    table.initialize();

    expect(menus.entriesFor(table)).toEqual([]);
  });
});
