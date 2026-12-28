import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { EffectLibraryService } from '@axe/application/effect/effect-library.service';
import { EffectTargetingService } from '@axe/application/effect/effect-targeting.service';
import { encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { DisclosureService } from '@axe/application/permission/disclosure.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ModelActsService } from '@axe/application/tabletop/model-acts.service';
import { ModelNamesService } from '@axe/application/tabletop/model-names.service';
import { PIECE_QUICK_ACTIONS } from '@axe/application/tabletop/piece-quick-actions.service';
import { PieceTargetService } from '@axe/application/tabletop/piece-target.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { ContextMenuAction, ContextMenuService } from '@axe/application/ui/context-menu.service';
import { PieceContextMenuService } from '@axe/application/ui/piece-context-menu.service';
import { resetCarriedOut$, type ResetCarriedOutEvent } from '@axe/core/event/domain-events';
import { ModelStorage } from '@axe/core/storage/model-storage';
import { GameCharacter } from '@axe/domain/character/game-character';
import { saidNameOf } from '@axe/domain/character/hidden-name';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { DataElement } from '@axe/domain/data/data-element';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { TabletopDisplaySettings } from '@axe/domain/tabletop/tabletop-display';
import { GameCharacterMenuService } from '@axe/features/character/game-character/game-character-menu.service';
import {
  GameCharacterMenuHost,
  GameCharacterMenuOpenerService,
} from '@axe/features/character/game-character/game-character-menu-opener.service';
import type { PieceResetChoice } from '@axe/features/character/game-character/piece-reset-context-menu';
import { PictureEffectPanelOpenerService } from '@axe/features/character/picture-effect-panel/picture-effect-panel-opener.service';
import { ChatPaletteShowService } from '@axe/features/panels/chat-palette-show.service';
import { ObjectPanelService } from '@axe/features/panels/object-panel.service';
import { castPlaceRoom } from '@axe/testing/cast-place-room';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import type { MockInstance } from 'vitest';

describe('GameCharacterMenuService', () => {
  let service: GameCharacterMenuService;
  let menus: ContextMenuService;
  let character: GameCharacter;
  let open: MockInstance<ContextMenuService['open']>;
  let openRadial: MockInstance<ContextMenuService['openRadial']>;
  const at = { x: 300, y: 200, z: 0 };

  function host(drawn = true): GameCharacterMenuHost {
    const bounds = drawn ? new DOMRect(100, 50, 40, 20) : undefined;
    return {
      buffViewMode: () => 'icon',
      setBuffViewMode: vi.fn(),
      bounds: () => bounds,
      clearanceRadius: () => 33,
    } as GameCharacterMenuHost;
  }

  /** Has the table seen flat or not, with the menu style given. */
  function seeTable(flat: boolean, style: TabletopDisplaySettings['tabletopMenuStyle']): void {
    const tabletop = TestBed.inject(TabletopService);
    const display = { ...tabletop.display(), tabletopMenuStyle: style };
    Object.defineProperty(tabletop, 'mode2d', { value: signal(flat), configurable: true });
    Object.defineProperty(tabletop, 'display', { value: signal(display), configurable: true });
  }

  const named = (actions: readonly ContextMenuAction[]) => actions.map((action) => action.name);

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    service = TestBed.inject(GameCharacterMenuService);
    menus = TestBed.inject(ContextMenuService);
    open = vi.spyOn(menus, 'open').mockImplementation(() => undefined);
    openRadial = vi.spyOn(menus, 'openRadial').mockImplementation(() => undefined);
    character = GameCharacter.create('勇者', 1, '');
  });

  afterEach(() => {
    character.destroy();
    vi.restoreAllMocks();
  });

  it('opens the whole menu under the name of the piece, as a list where the table is not flat', () => {
    seeTable(false, 'radial');

    service.open(character, host(), at);

    expect(openRadial).not.toHaveBeenCalled();
    expect(open).toHaveBeenCalledTimes(1);
    const [position, actions, title] = open.mock.calls[0];
    expect(position).toBe(at);
    expect(title).toBe('勇者');
    expect(actions.length).toBeGreaterThan(5);
  });

  it('keeps the piece from every aim from its display and handling group, taking off the aim on it', () => {
    seeTable(false, 'standard');
    character.targeted = true;
    service.open(character, host(), at);
    const handling = open.mock.calls[0][1].find((action) => action.name === '表示と扱い')!;

    handling.subActions!.find((action) => action.name === '☐ ターゲットに取られない')!.action!();

    expect([character.isUntargetable, character.targeted]).toEqual([true, false]);
  });

  it('offers a piece its way into the scene or back to a bench, on a table with a place for characters alone', () => {
    const ways = ['登場する', '控えに戻る'];
    const offered = (piece: GameCharacter) => {
      open.mockClear();
      service.open(piece, host(), at);
      return named(open.mock.calls[0][1]).filter((name) => ways.includes(name));
    };
    seeTable(false, 'standard');
    const room = castPlaceRoom();
    const playing = room.piece('playing', 4, 4);

    expect(offered(playing)).toEqual([]);

    const bench = room.place('bench', 0, 21, 6);
    expect(offered(playing)).toEqual(['控えに戻る']);
    expect(offered(room.piece('waiting', 0, 21, 1, bench))).toEqual(['登場する']);
    room.leave();
  });

  describe('what a piece’s detail may offer of its menu', () => {
    let opener: GameCharacterMenuOpenerService;

    beforeEach(async () => {
      opener = TestBed.inject(GameCharacterMenuOpenerService);
      await opener.load();
    });

    afterEach(() => {
      PeerCursor.myCursor = null!;
    });

    it('is the first things the menu lists, and the menu itself once the piece is drawn for it to open round', () => {
      expect(opener.offered(character)).toEqual(['detail', 'palette', 'remote', 'buff', 'target']);

      const takeBack = opener.attach(character.identifier, host());
      expect(opener.offered(character)).toEqual(PIECE_QUICK_ACTIONS);

      takeBack();
      expect(opener.offered(character)).not.toContain('menu');
    });

    it('is nothing for a guest, for whom the menu does not open', () => {
      PeerCursor.myCursor = { role: PeerRole.Guest, identifier: 'guest' } as PeerCursor;

      expect(opener.offered(character)).toEqual([]);
      opener.run(character, 'target', at);
      expect(character.targeted).toBe(false);
    });

    it('is only the aiming for a piece the reader may not view', () => {
      vi.spyOn(TestBed.inject(DisclosureService), 'canView').mockReturnValue(false);
      opener.attach(character.identifier, host());

      expect(opener.offered(character)).toEqual(['target']);
    });

    it('opens the panels the entries of the menu open, and aims as the entry does', () => {
      const panels = TestBed.inject(ObjectPanelService);
      const sheet = vi.spyOn(panels, 'openSheet').mockImplementation(() => undefined as never);
      const palette = vi.spyOn(TestBed.inject(ChatPaletteShowService), 'show').mockImplementation(() => undefined);
      const remote = vi.spyOn(panels, 'openRemoteController').mockImplementation(() => undefined as never);

      opener.run(character, 'detail', at);
      opener.run(character, 'palette', at);
      opener.run(character, 'remote', at);
      opener.run(character, 'target', at);

      expect(sheet).toHaveBeenCalledWith(character, expect.any(String), expect.anything());
      expect(palette).toHaveBeenCalledWith(character);
      expect(remote).toHaveBeenCalledWith(character);
      expect(character.targeted).toBe(true);
      TestBed.inject(PieceTargetService).clear();
    });

    it('opens the menu itself where it was asked for, round what draws the piece', () => {
      seeTable(false, 'standard');
      opener.attach(character.identifier, host());

      opener.run(character, 'menu', at);

      expect(open).toHaveBeenCalledTimes(1);
      expect(open.mock.calls[0][0]).toBe(at);
    });

    it('opens no menu for a piece nothing draws', () => {
      opener.run(character, 'menu', at);

      expect(open).not.toHaveBeenCalled();
    });
  });

  it('casts an effect chosen from the menu from the piece, through the choosing of targets', () => {
    const preset = { identifier: 'preset', name: '爆炎' };
    vi.spyOn(TestBed.inject(EffectLibraryService), 'findByName').mockReturnValue(preset as never);
    const castFrom = vi.spyOn(TestBed.inject(EffectTargetingService), 'castFrom').mockReturnValue('held');

    (service as unknown as { invokeEffect(char: GameCharacter, name: string): void }).invokeEffect(character, '爆炎');

    expect(castFrom).toHaveBeenCalledWith(preset, character);
  });

  describe('the motions of the piece’s model', () => {
    /** The entries under the model's motions in the menu opened for the piece, or null where there are none. */
    function offered(): ContextMenuAction[] | null {
      seeTable(false, 'radial');
      service.open(character, host(), at);
      const actions = open.mock.calls.at(-1)![1];
      const group = actions.flatMap((action) => action.subActions ?? []);
      return group.find((action) => action.name === 'モデルの動き')?.subActions ?? null;
    }

    function holdModel(motions: string[]): void {
      character.modelIdentifier = 'knight';
      vi.spyOn(TestBed.inject(ModelStorage), 'get').mockReturnValue({ isReady: true } as never);
      vi.spyOn(TestBed.inject(ModelNamesService), 'namesOf').mockReturnValue({
        motions,
        shapes: [],
        materials: [],
        vrm: false,
      });
    }

    it('offers a blow, a spell and a blow taken, and then the model’s own motions, each played for the whole room', () => {
      holdModel(['Wave', 'Attack']);
      const played = vi.spyOn(TestBed.inject(ModelActsService), 'playForAll').mockImplementation(() => undefined);

      const entries = offered()!;
      expect(named(entries)).toEqual(['攻撃', '魔法・射撃', '被弾', 'Wave', 'Attack']);
      entries[0].action!();
      entries[3].action!();
      entries[4].action!();

      expect(played.mock.calls).toEqual([
        [character.identifier, 'attack', { named: false }],
        [character.identifier, 'Wave', { named: true }],
        [character.identifier, 'Attack', { named: true }],
      ]);
    });

    it('offers none for a piece drawn as no model, for a model not held here, nor to a guest', () => {
      expect(offered()).toBeNull();

      character.modelIdentifier = 'knight';
      expect(offered()).toBeNull();

      holdModel(['Wave']);
      const mayEdit = vi.spyOn(TestBed.inject(RolePermissionService), 'canEditTabletop').mockReturnValue(false);
      expect(offered()).toBeNull();
      mayEdit.mockReturnValue(true);
      expect(offered()).not.toBeNull();
    });
  });

  it('opens a list on a flat table too, where the standard menu is chosen', () => {
    seeTable(true, 'standard');

    service.open(character, host(), at);

    expect(open).toHaveBeenCalledTimes(1);
    expect(openRadial).not.toHaveBeenCalled();
  });

  it('opens a radial menu round the piece on a flat table, clear of what is drawn round it', () => {
    seeTable(true, 'radial');

    service.open(character, host(), at);

    expect(open).not.toHaveBeenCalled();
    const args = openRadial.mock.calls[0];
    expect(args[0]).toEqual({ x: 120, y: 60 });
    expect(args[3]).toBe('勇者');
    expect(args[4]).toBe(true);
    expect(args[7]).toBe(33);
    expect(args[8]).toBe(20);
    expect(args).toHaveLength(9);
  });

  it('opens the radial menu at the pointer for a piece that is not drawn, with no clearance', () => {
    seeTable(true, 'radial');

    service.open(character, host(false), at);

    const args = openRadial.mock.calls[0];
    expect(args[0]).toEqual({ x: 300, y: 200 });
    expect(args[7]).toBe(0);
    expect(args[8]).toBe(0);
  });

  it('opens the menus of a piece the reader may not handle, and of one they may not view, in the radial style chosen too', () => {
    seeTable(true, 'radial');
    service.open(character, host(), at);
    const whole = named(openRadial.mock.calls[0][1]);
    openRadial.mockClear();
    const handles = vi.spyOn(TestBed.inject(RolePermissionService), 'canHandle').mockReturnValue(false);

    service.open(character, host(), at, { x: 500, y: 400 }, { x: 120, y: 60 });
    const readOnly = openRadial.mock.calls[0];
    expect(open).not.toHaveBeenCalled();
    expect([readOnly[0], readOnly[3], readOnly[9]]).toEqual([{ x: 500, y: 400 }, '勇者', { x: 120, y: 60 }]);
    const readOnlyNames = named(readOnly[1]).filter((name) => name !== '');
    expect(readOnlyNames.length).toBeLessThan(whole.length);
    expect(readOnly[2].flatMap((group) => named(group.actions))).toEqual(expect.arrayContaining(readOnlyNames));

    openRadial.mockClear();
    handles.mockRestore();
    vi.spyOn(TestBed.inject(DisclosureService), 'canView').mockReturnValue(false);
    service.open(character, host(), at);
    const unviewable = openRadial.mock.calls[0];
    expect(open).not.toHaveBeenCalled();
    expect(unviewable[2].flatMap((group) => named(group.actions))).toEqual(named(unviewable[1]));
  });

  it('opens the radial menu where a right-drag let go, with its line drawn from where the drag began', () => {
    seeTable(true, 'radial');

    service.open(character, host(), at, { x: 500, y: 400 }, { x: 120, y: 60 });

    const args = openRadial.mock.calls[0];
    expect(args[0]).toEqual({ x: 500, y: 400 });
    expect(args[9]).toEqual({ x: 120, y: 60 });
  });

  describe('resetting the piece from its menu (acceptance 21)', () => {
    const originalCursor = PeerCursor.myCursor;
    let hit: DataElement;
    let tab: ChatTab;
    let systemTabIndex: number;
    let told: ResetCarriedOutEvent[];
    let stop: () => void;

    function beSeat(role: PeerRole): void {
      PeerCursor.myCursor = { role, userId: 'me', identifier: 'seat' } as PeerCursor;
    }

    /** The names of the entries gathered with the buffs in the piece's menu as it opens now. */
    function buffGroup(): string[] {
      open.mockClear();
      seeTable(false, 'standard');
      service.open(character, host(), at);
      const group = open.mock.calls[0][1].find((action) => action.name === 'バフ・演出');
      return named(group?.subActions ?? []);
    }

    const RESETS = ['バフをすべて外す', 'バフだけ外す', 'デバフだけ外す', '値を既定値に戻す', 'すべてリセット'];
    const resetsIn = (group: string[]) => group.filter((name) => RESETS.includes(name));
    const buffsOf = () => character.buffs.list().map((data) => data.name);

    beforeEach(() => {
      beSeat(PeerRole.Player);
      character.addExtendData();
      hit = DataElement.create('命中', 9, { fieldType: 'number', 'cs-default': '3' });
      character.detailDataElement!.children[0].appendChild(hit);
      character.buffs.addRound('盾', '防御+1', 3);
      character.buffs.addRound('呪い', '命中-1', 3, { kind: 'debuff' });
      systemTabIndex = ChatTabList.instance.systemMessageTabIndex;
      tab = ChatTabList.instance.addChatTab('リセットの確認');
      ChatTabList.instance.systemMessageTabIndex = ChatTabList.instance.chatTabs.indexOf(tab);
      told = [];
      stop = resetCarriedOut$.subscribe((event) => told.push(event));
    });

    afterEach(() => {
      stop();
      PeerCursor.myCursor = originalCursor;
      ChatTabList.instance.systemMessageTabIndex = systemTabIndex;
      tab.destroy();
    });

    it('offers a player and the game master the five resets, with the buffs', () => {
      expect(resetsIn(buffGroup())).toEqual(RESETS);
      beSeat(PeerRole.GameMaster);
      expect(resetsIn(buffGroup())).toEqual(RESETS);
    });

    it('offers only the resets that would do something to the piece or its parts', () => {
      character.buffs.delete('呪い');
      expect(resetsIn(buffGroup())).toEqual(['バフをすべて外す', 'バフだけ外す', '値を既定値に戻す', 'すべてリセット']);

      character.buffs.delete('盾');
      hit.value = 3;
      expect(resetsIn(buffGroup())).toEqual([]);

      const part = GameCharacter.create('勇者の盾', 1, '');
      part.addExtendData();
      part.ridingOn = character.identifier;
      part.rideSeat = 'part';
      part.buffs.addRound('硬化', '', 3);
      try {
        expect(resetsIn(buffGroup())).toEqual(['バフをすべて外す', 'バフだけ外す', 'すべてリセット']);
      } finally {
        part.destroy();
      }
    });

    it('offers a seat that only watches none of them', () => {
      beSeat(PeerRole.Guest);

      expect(resetsIn(buffGroup())).toEqual([]);
    });

    it('offers the effects on the piece’s picture with the buffs to a player and the game master, and not to a guest', () => {
      expect(buffGroup()).toContain('画像効果');
      beSeat(PeerRole.GameMaster);
      expect(buffGroup()).toContain('画像効果');
      beSeat(PeerRole.Guest);
      expect(buffGroup()).not.toContain('画像効果');
    });

    it('opens the panel the effects on the piece’s picture are chosen in one by one, beside the states', () => {
      const panel = vi.spyOn(TestBed.inject(PictureEffectPanelOpenerService), 'open').mockImplementation(() => {});
      buffGroup();
      const group = open.mock.calls[0][1].find((action) => action.name === 'バフ・演出');
      const effects = group?.subActions?.find((action) => action.name === '画像効果');

      effects?.subActions?.find((action) => action.name === '詳しく選ぶ…')?.action?.();

      expect(panel).toHaveBeenCalledWith(character);
    });

    it('asks first, saying what it reaches, and does nothing where the reader thinks better of it', async () => {
      const ask = vi.spyOn(TestBed.inject(ConfirmService), 'ask').mockResolvedValue(false);

      await service.resetPiece(character, 'everything');

      expect(ask).toHaveBeenCalledExactlyOnceWith({
        message: TestBed.inject(TRANSLATE_FN)('feature.character.contextMenu.resetConfirm_everything', {
          name: '勇者',
          buffs: 2,
          items: 1,
        }),
        about: character,
      });
      expect([hit.value, buffsOf()]).toEqual([9, ['盾', '呪い']]);
      expect(tab.chatMessages).toHaveLength(0);
    });

    it('resets the piece once confirmed, reports it with counts alone, and keeps the way back under that line', async () => {
      vi.spyOn(TestBed.inject(ConfirmService), 'ask').mockResolvedValue(true);

      await service.resetPiece(character, 'everything');

      expect([hit.value, buffsOf()]).toEqual([3, []]);
      const line = tab.chatMessages.at(-1)!;
      expect(line.text).toBe(
        encodeI18nMessage('feature.character.contextMenu.resetDone_everything', { name: '勇者', buffs: 2, items: 1 })
      );
      expect(told.map((event) => event.messageIdentifier)).toEqual([line.identifier]);
    });

    it.each<[PieceResetChoice, string[], number]>([
      ['allBuffs', [], 9],
      ['buffs', ['呪い'], 9],
      ['debuffs', ['盾'], 9],
      ['values', ['盾', '呪い'], 3],
    ])('does what %s says and no more', async (choice, left, value) => {
      vi.spyOn(TestBed.inject(ConfirmService), 'ask').mockResolvedValue(true);

      await service.resetPiece(character, choice);

      expect([buffsOf(), hit.value]).toEqual([left, value]);
    });

    it('names a piece whose name is hidden as everyone is told it, in the line all can read', async () => {
      vi.spyOn(TestBed.inject(ConfirmService), 'ask').mockResolvedValue(true);
      character.hideName = true;

      await service.resetPiece(character, 'allBuffs');

      expect(tab.chatMessages.at(-1)!.text).toBe(
        encodeI18nMessage('feature.character.contextMenu.resetDone_allBuffs', {
          name: saidNameOf(character),
          buffs: 2,
          items: 0,
        })
      );
      expect(saidNameOf(character)).not.toBe('勇者');
    });

    it('resets nothing for a seat that only watches, and asks nothing', async () => {
      const ask = vi.spyOn(TestBed.inject(ConfirmService), 'ask').mockResolvedValue(true);
      beSeat(PeerRole.Guest);

      await service.resetPiece(character, 'everything');

      expect(ask).not.toHaveBeenCalled();
      expect([hit.value, buffsOf()]).toEqual([9, ['盾', '呪い']]);
    });

    it('asks nothing where the reset would by now do nothing', async () => {
      const ask = vi.spyOn(TestBed.inject(ConfirmService), 'ask').mockResolvedValue(true);
      character.buffs.delete('呪い');

      await service.resetPiece(character, 'debuffs');

      expect(ask).not.toHaveBeenCalled();
      expect(tab.chatMessages).toHaveLength(0);
    });
  });

  it('opens only what aims at a piece the reader may not view', () => {
    seeTable(false, 'standard');
    service.open(character, host(), at);
    const whole = named(open.mock.calls[0][1]);
    open.mockClear();
    vi.spyOn(TestBed.inject(DisclosureService), 'canView').mockReturnValue(false);

    service.open(character, host(), at);

    const aimed = named(open.mock.calls[0][1]);
    expect(aimed.length).toBeGreaterThan(0);
    expect(aimed.length).toBeLessThan(whole.length);
    expect(aimed.every((name) => whole.includes(name))).toBe(true);
  });

  it('names the menu by what the reader may be told of the piece', () => {
    seeTable(false, 'standard');
    vi.spyOn(TestBed.inject(PieceNameService), 'shown').mockReturnValue('？？？');

    service.open(character, host(), at);

    expect(open.mock.calls[0][2]).toBe('？？？');
  });

  it('leaves the menu to the selection where several pieces are picked', () => {
    const forSelection = vi.spyOn(TestBed.inject(PieceContextMenuService), 'openForSelection').mockReturnValue(true);

    service.open(character, host(), at);

    expect(forSelection).toHaveBeenCalledWith(character, expect.any(Number), at);
    expect(open).not.toHaveBeenCalled();
    expect(openRadial).not.toHaveBeenCalled();
  });

  describe('what the piece’s face off the table offers of its menu', () => {
    const word = (key: string) => TestBed.inject(TRANSLATE_FN)(`feature.character.contextMenu.${key}`);
    const face = () => service.faceEntriesFor(character);
    /** An entry of the menu a right-click on the piece opens, found in the groups too. */
    function onTable(name: string): ContextMenuAction | undefined {
      seeTable(false, 'standard');
      open.mockClear();
      service.open(character, host(), at);
      const find = (actions: readonly ContextMenuAction[]): ContextMenuAction | undefined =>
        actions.find((action) => action.name === name) ??
        actions.flatMap((action) => action.subActions ?? []).find((action) => action.name === name);
      return find(open.mock.calls[0][1]);
    }

    it('is aiming, its buffs, the battle stage and its state, then its sheet, chat palette and remote controller', () => {
      expect(named(face())).toEqual([
        word('target'),
        word('editBuff'),
        word('battle'),
        'コマの状態',
        '',
        word('showDetail'),
        word('showChatPalette'),
        word('showRemoteController'),
      ]);
    });

    it('offers each as the menu on the table does', () => {
      const permission = TestBed.inject(RolePermissionService);
      vi.spyOn(permission, 'isGameMaster').mockReturnValue(true);
      vi.spyOn(permission, 'canEditTabletop').mockReturnValue(true);
      expect(named(face().find((entry) => entry.name === word('battle'))!.subActions!)).toHaveLength(5);
      for (const entry of face().filter((one) => one.name)) {
        expect(named(entry.subActions ?? [])).toEqual(named(onTable(entry.name)!.subActions ?? []));
      }
    });

    it('does what each says, aiming at the piece and opening its sheet', () => {
      const openSheet = vi.spyOn(TestBed.inject(ObjectPanelService), 'openSheet').mockImplementation(() => undefined);
      const press = (name: string) => face().find((entry) => entry.name === name)!.action!();

      press(word('target'));
      press(word('showDetail'));

      expect(character.targeted).toBe(true);
      expect(openSheet).toHaveBeenCalledTimes(1);
      expect(openSheet.mock.calls[0][0]).toBe(character);
    });

    it('offers aiming and the sheet of a piece the reader may not handle, and aiming alone at one they may not view', () => {
      vi.spyOn(TestBed.inject(RolePermissionService), 'canHandle').mockReturnValue(false);
      expect(named(face())).toEqual([word('target'), '', word('showDetail')]);

      vi.spyOn(TestBed.inject(DisclosureService), 'canView').mockReturnValue(false);
      expect(named(face())).toEqual([word('target')]);
    });

    it('is handed over through the menu’s opener, the piece drawn on the table or not', async () => {
      const opener = TestBed.inject(GameCharacterMenuOpenerService);
      const take = vi.fn();
      opener.withFaceEntries(character, take);
      await opener.load();

      expect(take).toHaveBeenCalledTimes(1);
      expect(named(take.mock.calls[0][0])).toEqual(named(face()));
    });
  });

  it('opens the sheet of the piece from its menu', () => {
    seeTable(false, 'standard');
    const openSheet = vi.spyOn(TestBed.inject(ObjectPanelService), 'openSheet').mockImplementation(() => undefined);
    const showDetail = TestBed.inject(TRANSLATE_FN)('feature.character.contextMenu.showDetail');

    service.open(character, host(), at);
    open.mock.calls[0][1].find((action) => action.name === showDetail)?.action?.();

    expect(openSheet).toHaveBeenCalledWith(character, expect.stringContaining('勇者'), { width: 800, height: 600 });
  });
});
