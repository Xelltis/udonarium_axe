import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { BoardSwitchService } from '@axe/application/tabletop/board-switch.service';
import { ContextMenuAction } from '@axe/application/ui/context-menu.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import { CONCEALED_LOCATION } from '@axe/domain/tabletop/board-switch/concealed-place';
import { BoardStash } from '@axe/domain/tabletop/board-switch/concealment';
import { defaultSwitchDefinition } from '@axe/domain/tabletop/board-switch/switch-definition';
import { newSwitchWord } from '@axe/domain/tabletop/board-switch/switch-heard';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { LightSource } from '@axe/domain/tabletop/light-source';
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
      providers: [
        ...TEST_PROVIDERS,
        {
          provide: TRANSLATE_FN,
          useValue: (key: string, params?: Record<string, unknown>) =>
            params ? `${key} ${JSON.stringify(params)}` : key,
        },
      ],
    });
    TestBed.overrideProvider(BoardSwitchService, {
      useValue: { canEdit: master, reset: vi.fn(), remove: vi.fn(), labelOf: (held: BoardSwitch) => held.def.label },
    });
    TestBed.overrideProvider(BoardSwitchPanelService, {
      useValue: { open, openSwitch: vi.fn(), tryOut: vi.fn(async () => 'pressed') },
    });
    TestBed.overrideProvider(SwitchPressService, {
      useValue: { press, refusalWords: (refusal: string) => `feature.boardSwitch.refused.${refusal}` },
    });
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

    const entries = menus.entriesFor(door, { isDoor: true });

    expect(entries.map((entry) => entry.name)).toEqual(['feature.boardSwitch.menu.conceal']);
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

  it('offers nobody a press of a switch that only listens, and the master what is theirs', () => {
    const piece = GameCharacter.create('村人', 1, '');
    const target = hang(piece, '耳');
    target.write({ ...target.def, when: ['heard'], heard: { ...target.def.heard, words: [newSwitchWord('鍵')] } });

    expect(menus.entriesFor(piece).map((entry) => entry.name)).toContain('feature.boardSwitch.menu.edit');
    expect(named(menus.entriesFor(piece), 'feature.boardSwitch.menu.press')).toBeUndefined();
    master.set(false);
    expect(menus.entriesFor(piece)).toEqual([]);
  });

  it('says why a press from the menu was turned away', async () => {
    const piece = GameCharacter.create('村人', 1, '');
    hang(piece, '話しかける');
    press.mockResolvedValue('spent');
    master.set(false);

    named(menus.entriesFor(piece), 'feature.boardSwitch.menu.press')?.action?.();
    await vi.waitFor(() => expect(showAtPointer).toHaveBeenCalledWith('feature.boardSwitch.refused.spent'));
  });

  it('offers the master a switch on the face of a block the menu was opened on, and on the whole block', () => {
    const wall = Terrain.create('壁', 1, 1, 2, '', '');

    const entries = menus.entriesFor(wall, { face: 'n' });
    named(entries, 'feature.boardSwitch.menu.editFace {"face":"feature.boardSwitch.face.n"}')?.action?.();
    named(entries, 'feature.boardSwitch.menu.editWhole')?.action?.();

    expect(open.mock.calls).toEqual([[wall, 'n'], [wall]]);
  });

  it('offers no new switch on a face that has one, and names each switch on a face with its face', () => {
    const wall = Terrain.create('壁', 1, 1, 2, '', '');
    const north = hang(wall, '北の仕掛け');
    north.face = 'n';
    master.set(false);

    const press = named(menus.entriesFor(wall, { face: 'n' }), 'feature.boardSwitch.menu.press')!;
    master.set(true);
    const offered = menus.entriesFor(wall, { face: 'n' }).map((entry) => entry.name);

    expect(press.action).toBeDefined();
    expect(offered).not.toContain('feature.boardSwitch.menu.editFace {"face":"feature.boardSwitch.face.n"}');
    expect(offered).toContain('feature.boardSwitch.onFace {"label":"北の仕掛け","face":"feature.boardSwitch.face.n"}');
  });

  it('offers only the whole block where the menu was opened on no face of it, as in the flat view', () => {
    const wall = Terrain.create('壁', 1, 1, 2, '', '');

    const offered = menus.entriesFor(wall, { face: '' }).map((entry) => entry.name);

    expect(offered).toContain('feature.boardSwitch.menu.editWhole');
    expect(offered.filter((name) => name.startsWith('feature.boardSwitch.menu.editFace'))).toEqual([]);
  });

  it('offers the master putting a piece or a light out of sight, after its switches, which puts it away', () => {
    const piece = GameCharacter.create('村人', 1, '');
    piece.location = { name: 'table', x: 0, y: 0 } as never;
    hang(piece, '話しかける');
    const table = new GameTable();
    table.initialize();
    const light = LightSource.create('松明');
    light.location = { name: 'table', x: 0, y: 0 } as never;
    table.appendChild(light);

    const pieceEntries = menus.entriesFor(piece);
    const lightEntries = menus.entriesFor(light);
    pieceEntries.at(-1)?.action?.();
    named(lightEntries, 'feature.boardSwitch.menu.conceal')?.action?.();

    expect(pieceEntries.at(-1)?.name).toBe('feature.boardSwitch.menu.conceal');
    expect(piece.location.name).toBe(CONCEALED_LOCATION);
    expect(light.parent).toBeInstanceOf(BoardStash);
  });

  it('offers a player no putting out of sight, nor the master something out of sight already', () => {
    const piece = GameCharacter.create('村人', 1, '');
    piece.location = { name: 'table', x: 0, y: 0 } as never;
    master.set(false);
    expect(named(menus.entriesFor(piece), 'feature.boardSwitch.menu.conceal')).toBeUndefined();

    master.set(true);
    piece.location = { name: CONCEALED_LOCATION, x: 0, y: 0 } as never;
    expect(named(menus.entriesFor(piece), 'feature.boardSwitch.menu.conceal')).toBeUndefined();
  });

  it('offers nothing under what may carry no switch', () => {
    const table = new GameTable();
    table.initialize();

    expect(menus.entriesFor(table)).toEqual([]);
  });
});
