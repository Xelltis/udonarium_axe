import { TestBed } from '@angular/core/testing';
import { GameObjectInventoryService } from '@axe/application/inventory/game-object-inventory.service';
import { DisclosureService } from '@axe/application/permission/disclosure.service';
import { ContextMenuType } from '@axe/application/ui/context-menu.service';
import { ObjectNode } from '@axe/core/sync/object-node';
import { GameCharacter } from '@axe/domain/character/game-character';
import {
  DataElement,
  DataElementAttribute,
  DataElementFieldType,
  DataElementRole,
} from '@axe/domain/data/data-element';
import { saveElementTemplate } from '@axe/domain/data/data-element-templates';
import { encodeRangeShapeField } from '@axe/domain/data/range-shape-field';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import {
  buildCharacterFaceMenu,
  buildGameCharacterContextMenu,
  buildGameCharacterContextMenuModel,
  buildUnviewableCharacterContextMenu,
  buildUnviewableCharacterContextMenuModel,
  collectRegisteredEffects,
  collectRegisteredRangeShapes,
  type ModelMotionEntry,
} from '@axe/features/character/game-character/game-character-context-menu';
import { createSyncTranslate } from '@axe/testing/transloco-testing';

const t = createSyncTranslate('ja');

interface MutableChar {
  altitude: number;
  isAltitudeIndicate: boolean;
  isDropShadow: boolean;
  hideInventory: boolean;
  noTurn: boolean;
  nonTalkFlag: boolean;
  hideName: boolean;
  hideBuff: boolean;
  isNpc: boolean;
  isLock: boolean;
  targeted: boolean;
  isUntargetable: boolean;
  setLocation: ReturnType<typeof vi.fn>;
  clone: ReturnType<typeof vi.fn>;
}

function makeService(): GameObjectInventoryService {
  return { notifyInventoryUpdate: vi.fn() } as unknown as GameObjectInventoryService;
}

function makeChar(overrides: Partial<MutableChar> = {}): MutableChar {
  return {
    altitude: 0,
    isAltitudeIndicate: false,
    isDropShadow: false,
    hideInventory: false,
    noTurn: false,
    nonTalkFlag: false,
    hideName: false,
    hideBuff: false,
    isNpc: false,
    isLock: false,
    targeted: false,
    isUntargetable: false,
    setLocation: vi.fn(),
    clone: vi.fn(() => ({ location: { x: 0, y: 0 }, update: vi.fn() })),
    ...overrides,
  };
}

const names = (a: { name: string }[]) => a.map((x) => x.name);
/** The entries of one of the menu's named groups. */
const groupOf = (menu: { name: string; subActions?: { name: string }[] }[], name: string) =>
  menu.find((m) => m.name === name)!.subActions! as ReturnType<typeof buildGameCharacterContextMenu>;
const callbacks = () => ({
  disclosure: TestBed.inject(DisclosureService),
  onShowDetail: vi.fn(),
  onShowMemo: vi.fn(),
  onShowChatPalette: vi.fn(),
  onShowRemoteController: vi.fn(),
  onShowBuffEdit: vi.fn(),
  onShowLightSettings: vi.fn(),
});

describe('buildGameCharacterContextMenu()', () => {
  beforeEach(() => {
    PeerCursor.myCursor = null!;
  });

  it('offers to work a move out where the piece has ground to walk', () => {
    const onPlanMove = vi.fn();
    const menu = buildGameCharacterContextMenu(
      makeChar() as unknown as GameCharacter,
      50,
      makeService(),
      { ...callbacks(), onPlanMove },
      t
    );

    const planning = menu.find((action) => action.name === '移動');
    expect(planning).toBeDefined();
    planning!.action!();
    expect(onPlanMove).toHaveBeenCalled();
  });

  describe('the first-person view', () => {
    type Entry = { name?: unknown; action?: () => void; subActions?: readonly unknown[] };
    function entriesIn(actions: readonly unknown[]): Entry[] {
      return actions.flatMap((entry) => [entry as Entry, ...entriesIn((entry as Entry).subActions ?? [])]);
    }
    function namesIn(actions: readonly unknown[]): unknown[] {
      return entriesIn(actions).map((entry) => entry.name);
    }
    function menuWith(extra: object): readonly unknown[] {
      return buildGameCharacterContextMenu(
        makeChar() as unknown as GameCharacter,
        50,
        makeService(),
        { ...callbacks(), ...extra },
        t
      );
    }

    it('is offered only where the piece can be looked out of, and opens it', () => {
      const onViewFirstPerson = vi.fn();

      expect(namesIn(menuWith({}))).not.toContain('このコマの視点で見る');
      entriesIn(menuWith({ onViewFirstPerson })).find((entry) => entry.name === 'このコマの視点で見る')!.action!();

      expect(onViewFirstPerson).toHaveBeenCalled();
    });

    it('lets the game master put everyone in it, and let them go again, only where they are handed in', () => {
      const names = namesIn(menuWith({ onShareFirstPerson: vi.fn(), onStopSharingFirstPerson: vi.fn() }));

      expect(names).toContain('全員をこのコマの視点にする');
      expect(names).toContain('全員の共有視点を解除する');
      expect(namesIn(menuWith({}))).not.toContain('全員をこのコマの視点にする');
      expect(namesIn(menuWith({}))).not.toContain('全員の共有視点を解除する');
    });
  });

  describe('calling every view to the piece', () => {
    const GATHER = '全員の画面をこのコマへ移す';
    type Entry = { name?: unknown; action?: () => void; subActions?: readonly Entry[] };

    function seatAs(role: PeerRole): void {
      PeerCursor.myCursor = {
        role,
        isGameMaster: role === PeerRole.GameMaster,
        userId: `${role}-1`,
        name: role,
      } as unknown as PeerCursor;
    }
    function menuFor(place: string, onGatherViews = vi.fn()): ReturnType<typeof buildGameCharacterContextMenuModel> {
      const char = { ...makeChar(), location: { name: place } };
      return buildGameCharacterContextMenuModel(
        char as unknown as GameCharacter,
        50,
        makeService(),
        { ...callbacks(), onGatherViews },
        t
      );
    }
    const gatherIn = (entries: readonly Entry[]) => entries.find((entry) => entry.name === GATHER);

    it('is offered to the game master among how the piece is seen, and calls the views there', () => {
      seatAs(PeerRole.GameMaster);
      const onGatherViews = vi.fn();
      const menu = menuFor('table', onGatherViews);

      gatherIn(groupOf(menu.actions, '視界と視点'))!.action!();

      expect(onGatherViews).toHaveBeenCalledOnce();
      expect(gatherIn(menu.radialGroups.find((group) => group.name === '表示')!.actions)).toBeDefined();
    });

    it('is offered to neither a player nor a watcher', () => {
      for (const role of [PeerRole.Player, PeerRole.Guest]) {
        seatAs(role);
        expect(gatherIn(groupOf(menuFor('table').actions, '視界と視点')), role).toBeUndefined();
      }
    });

    it('is not offered for a piece off the table, as one in an inventory', () => {
      seatAs(PeerRole.GameMaster);

      for (const place of ['common', 'graveyard', 'someone-peer']) {
        expect(gatherIn(groupOf(menuFor(place).actions, '視界と視点')), place).toBeUndefined();
      }
    });
  });

  describe('the battle stage', () => {
    type Entry = { name?: unknown; action?: () => void; subActions?: readonly unknown[] };
    function battleEntries(char: MutableChar, extra: object): Entry[] {
      const menu = buildGameCharacterContextMenu(
        char as unknown as GameCharacter,
        50,
        makeService(),
        { ...callbacks(), ...extra },
        t
      );
      const buff = groupOf(menu, 'バフ・演出') as unknown as Entry[];
      return (buff.find((entry) => entry.name === '戦闘カットイン')?.subActions ?? []) as Entry[];
    }

    it('plays the stage with the piece striking and opens the panel on it', () => {
      const onPlayBattle = vi.fn();
      const onShowBattle = vi.fn();
      const entries = battleEntries(makeChar(), { onPlayBattle, onShowBattle });

      entries.find((entry) => entry.name === 'このコマで攻撃')!.action!();
      entries.find((entry) => entry.name === '攻撃演出を選ぶ…')!.action!();

      expect(onPlayBattle).toHaveBeenCalled();
      expect(onShowBattle).toHaveBeenCalled();
    });

    it('lets only the master put the piece on a side, marking the side it stands on as it is told', () => {
      const onSetBattleSide = vi.fn();
      const asMaster = battleEntries(makeChar(), { onShowBattle: vi.fn(), onSetBattleSide, battleSide: 'right' });

      expect(asMaster.map((entry) => entry.name)).toEqual([
        '攻撃演出を選ぶ…',
        '左の組に入れる',
        '✔ 右の組に入れる',
        '組に入れない',
      ]);
      asMaster.find((entry) => entry.name === '組に入れない')!.action!();
      expect(onSetBattleSide).toHaveBeenCalledWith(null);

      const asPlayer = battleEntries(makeChar(), { onShowBattle: vi.fn() });
      expect(asPlayer.map((entry) => entry.name)).toEqual(['攻撃演出を選ぶ…']);
    });

    it('is left out where nothing about the stage is handed in', () => {
      expect(battleEntries(makeChar(), {})).toEqual([]);
    });
  });

  describe('the motions of the piece’s model', () => {
    function motionEntries(extra: object) {
      const menu = buildGameCharacterContextMenu(
        makeChar() as unknown as GameCharacter,
        50,
        makeService(),
        { ...callbacks(), ...extra },
        t
      );
      const group = groupOf(menu, 'バフ・演出') as unknown as {
        name: string;
        subActions?: { name: string; action?: () => void }[];
      }[];
      return group.find((entry) => entry.name === 'モデルの動き')?.subActions ?? null;
    }

    it('are offered by the names handed in, each asked for by its own word', () => {
      const onPlayModelMotion = vi.fn();
      const entries = motionEntries({
        modelMotions: () => [
          { word: 'attack', label: '攻撃', named: false },
          { word: 'Wave', label: 'Wave', named: true },
        ],
        onPlayModelMotion,
      })!;

      expect(entries.map((entry) => entry.name)).toEqual(['攻撃', 'Wave']);
      entries[1].action!();
      expect(onPlayModelMotion).toHaveBeenCalledWith({ word: 'Wave', label: 'Wave', named: true });
    });

    it('take in the model’s own motions read after the menu came up, once they are opened', () => {
      const known: ModelMotionEntry[] = [{ word: 'attack', label: '攻撃', named: false }];
      const menu = buildGameCharacterContextMenu(
        makeChar() as unknown as GameCharacter,
        50,
        makeService(),
        { ...callbacks(), modelMotions: () => known, onPlayModelMotion: vi.fn() },
        t
      );
      known.push({ word: 'Wave', label: 'Wave', named: true });

      const group = groupOf(menu, 'バフ・演出') as unknown as { name: string; subActions?: { name: string }[] }[];
      const opened = group.find((entry) => entry.name === 'モデルの動き')!.subActions!;
      expect(opened.map((entry) => entry.name)).toEqual(['攻撃', 'Wave']);
    });

    it('are left out for a piece with none to offer, as one drawn as no model', () => {
      expect(motionEntries({ modelMotions: () => [], onPlayModelMotion: vi.fn() })).toBeNull();
      expect(motionEntries({})).toBeNull();
    });
  });

  it('puts working a move out above everything else the piece is asked', () => {
    const menu = buildGameCharacterContextMenu(
      makeChar() as unknown as GameCharacter,
      50,
      makeService(),
      { ...callbacks(), onPlanMove: vi.fn() },
      t
    );

    const named = menu.filter((action) => action.name).map((action) => action.name);

    expect(named[0]).toBe('移動');
    expect(named.indexOf('移動')).toBeLessThan(named.indexOf('詳細を表示'));
  });

  it('offers nothing of the sort to a piece with no reach', () => {
    const menu = buildGameCharacterContextMenu(
      makeChar() as unknown as GameCharacter,
      50,
      makeService(),
      callbacks(),
      t
    );

    expect(menu.map((action) => action.name)).not.toContain('移動');
  });

  describe('aiming without a keyboard', () => {
    it('offers to aim at the piece, ticked by whether it already is', () => {
      const onToggleTarget = vi.fn();
      const aimed = buildGameCharacterContextMenu(
        makeChar({ targeted: true }) as unknown as GameCharacter,
        50,
        makeService(),
        { ...callbacks(), onToggleTarget },
        t
      );
      expect(names(aimed)).toContain('✔ ターゲット');

      const plain = buildGameCharacterContextMenu(
        makeChar() as unknown as GameCharacter,
        50,
        makeService(),
        { ...callbacks(), onToggleTarget },
        t
      );
      expect(names(plain)).toContain('ターゲット');
      plain.find((action) => action.name === 'ターゲット')!.action!();
      expect(onToggleTarget).toHaveBeenCalled();
    });

    it('lists aiming at a piece kept from every aim as a row that cannot be pressed, telling why', () => {
      const onToggleTarget = vi.fn();
      const menu = buildGameCharacterContextMenu(
        makeChar({ isUntargetable: true }) as unknown as GameCharacter,
        50,
        makeService(),
        { ...callbacks(), onToggleTarget },
        t
      );

      const row = menu.find((action) => action.name.startsWith('ターゲット'))!;
      expect(row).toEqual({ name: 'ターゲット（ターゲットに取られない設定）', enabled: false });
    });

    it('offers to stop aiming at everything only while something is aimed at', () => {
      const onClearTargets = vi.fn();
      const withAim = buildGameCharacterContextMenu(
        makeChar() as unknown as GameCharacter,
        50,
        makeService(),
        { ...callbacks(), onClearTargets },
        t
      );
      expect(names(withAim)).toContain('ターゲットを全部外す');

      const without = buildGameCharacterContextMenu(
        makeChar() as unknown as GameCharacter,
        50,
        makeService(),
        callbacks(),
        t
      );
      expect(names(without)).not.toContain('ターゲットを全部外す');
    });
  });

  it('leads with the sheet, which opens the group at the top', () => {
    const char = makeChar();
    const menu = buildGameCharacterContextMenu(char as unknown as GameCharacter, 50, makeService(), callbacks(), t);
    expect(menu[0].name).toBe('詳細を表示');
  });

  it('groups the existing actions for the radial menu without dropping surface actions', () => {
    const surfaceAction = { name: 'Move to reverse side', action: vi.fn() };
    const overlapAction = { name: 'Overlapping piece', action: vi.fn() };
    const model = buildGameCharacterContextMenuModel(
      makeChar() as unknown as GameCharacter,
      50,
      makeService(),
      callbacks(),
      t,
      [overlapAction],
      'icon',
      [surfaceAction]
    );

    expect(model.radialGroups.map((group) => group.name)).toEqual([
      '基本情報',
      'チャット',
      'バフ・演出',
      '表示',
      '交戦エリア',
      '移動',
      '公開・所有',
      'コマ操作',
    ]);
    expect(model.radialGroups.find((group) => group.name === '移動')!.actions).toContain(surfaceAction);
    expect(model.radialGroups.find((group) => group.name === 'コマ操作')!.actions).toContain(overlapAction);
    expect(model.actions).toContain(surfaceAction);
  });

  it('sets what fights and mounts bring among the rest by what it goes with', () => {
    const off = { name: '馬 から降りる', action: vi.fn() };
    const zone = { name: '交戦エリア', action: undefined, subActions: [] };
    const state = { name: '駒の状態', action: undefined, subActions: [] };
    const mount = { name: '乗り物', action: undefined, subActions: [] };
    const manage = { name: '交戦エリアの管理', action: undefined, subActions: [] };
    const surface = { name: 'Move to reverse side', action: vi.fn() };
    const model = buildGameCharacterContextMenuModel(
      makeChar() as unknown as GameCharacter,
      50,
      makeService(),
      { ...callbacks(), onPlanMove: vi.fn() },
      t,
      [],
      'icon',
      [surface],
      { onAndOff: [off], fight: [zone], handling: [state, mount], manage: [manage] }
    );
    const sections: string[][] = [[]];
    for (const entry of model.actions) {
      if (entry.type === ContextMenuType.SEPARATOR) sections.push([]);
      else sections[sections.length - 1].push(entry.name);
    }

    expect(sections).toEqual([
      ['移動', '移動の仕方', '馬 から降りる'],
      ['詳細を表示', 'メモ', 'チャットパレットを表示', 'リモコンを表示', 'バフ・演出', '視界と視点', '交戦エリア'],
      ['表示と扱い', '駒の状態', '乗り物'],
      ['しまう'],
      ['固定する', 'コピーを作る'],
      ['Move to reverse side', '交戦エリアの管理'],
    ]);
    const radial = (name: string) => model.radialGroups.find((group) => group.name === name)!.actions;
    expect(radial('移動')).toContain(off);
    expect(radial('交戦エリア')).toEqual([zone, manage]);
    expect(radial('表示')).toEqual(expect.arrayContaining([state, mount]));
  });

  it('keeps what is opened most a click away, and gathers the rest in named groups', () => {
    const menu = buildGameCharacterContextMenu(
      makeChar() as unknown as GameCharacter,
      50,
      makeService(),
      callbacks(),
      t
    );

    expect(names(menu.filter((m) => m.type !== ContextMenuType.SEPARATOR))).toEqual([
      '詳細を表示',
      'メモ',
      'チャットパレットを表示',
      'リモコンを表示',
      'バフ・演出',
      '視界と視点',
      '表示と扱い',
      'しまう',
      '固定する',
      'コピーを作る',
    ]);
    expect(names(groupOf(menu, '視界と視点'))).toEqual(['視界・光源設定…', '視界範囲を表示']);
  });

  it('offers measuring from the piece among how it sees, where the seat has a ruler', () => {
    const measure = vi.fn();
    const menu = buildGameCharacterContextMenu(
      makeChar() as unknown as GameCharacter,
      50,
      makeService(),
      { ...callbacks(), onMeasureFrom: measure },
      t
    );
    const entry = groupOf(menu, '視界と視点').find((action) => action.name === 'ここから測る');

    expect(entry).toBeDefined();
    entry!.action!();
    expect(measure).toHaveBeenCalled();
  });

  describe('resetting the piece (acceptance 21)', () => {
    const RESETS = ['バフをすべて外す', 'バフだけ外す', 'デバフだけ外す', '値を既定値に戻す', 'すべてリセット'];
    const build = (extra: object) =>
      buildGameCharacterContextMenuModel(
        makeChar() as unknown as GameCharacter,
        50,
        makeService(),
        { ...callbacks(), ...extra },
        t
      );

    it('gathers the five resets with the buffs, after what was there, each running its choice', () => {
      const onResetPiece = vi.fn();
      const menu = build({ onResetPiece, resetOffers: ['allBuffs', 'buffs', 'debuffs', 'values', 'everything'] });
      const group = groupOf(menu.actions, 'バフ・演出');

      expect(names(group)).toEqual(['バフ編集', ...RESETS]);
      group.find((entry) => entry.name === 'デバフだけ外す')!.action!();
      expect(onResetPiece).toHaveBeenCalledExactlyOnceWith('debuffs');
      expect(names(menu.actions.filter((entry) => entry.type !== ContextMenuType.SEPARATOR))).not.toContain(
        'バフをすべて外す'
      );
    });

    it('leaves out a reset that would do nothing, and all of them for a piece with nothing to reset', () => {
      const some = build({ onResetPiece: vi.fn(), resetOffers: ['values', 'everything'] });
      const none = build({ onResetPiece: vi.fn(), resetOffers: [] });

      expect(names(groupOf(some.actions, 'バフ・演出'))).toEqual(['バフ編集', '値を既定値に戻す', 'すべてリセット']);
      expect(names(groupOf(none.actions, 'バフ・演出'))).toEqual(['バフ編集']);
    });

    it('offers none to a seat that only watches, which is handed no way to reset', () => {
      const menu = build({ resetOffers: ['allBuffs', 'values', 'everything'] });

      expect(names(groupOf(menu.actions, 'バフ・演出'))).toEqual(['バフ編集']);
    });

    it('offers the same in the turning menu, among the buffs and effects', () => {
      const menu = build({ onResetPiece: vi.fn(), resetOffers: ['allBuffs', 'everything'] });
      const radial = menu.radialGroups.find((group) => group.name === 'バフ・演出')!;

      expect(names(radial.actions)).toEqual(['バフ編集', 'バフをすべて外す', 'すべてリセット']);
    });
  });

  describe('the effects on the piece’s picture', () => {
    const build = (extra: object) =>
      buildGameCharacterContextMenuModel(
        { ...makeChar(), pictureEffects: '' } as unknown as GameCharacter,
        50,
        makeService(),
        { ...callbacks(), onSelectBuffView: vi.fn(), ...extra },
        t
      );
    const changer = (mayChange: boolean) => ({ mayChange: () => mayChange, applyPreset: vi.fn(), clear: vi.fn() });

    it('are offered with the buffs, after how they are shown, in the list and in the turning menu', () => {
      const menu = build({ pictureEffects: changer(true) });

      expect(names(groupOf(menu.actions, 'バフ・演出'))).toEqual(['バフ編集', 'バフの表示', '画像効果']);
      expect(names(menu.radialGroups.find((group) => group.name === 'バフ・演出')!.actions)).toEqual([
        'バフ編集',
        'バフの表示',
        '画像効果',
      ]);
    });

    it('are left out where no way to change them is handed in, or the piece may not be changed', () => {
      expect(names(groupOf(build({}).actions, 'バフ・演出'))).toEqual(['バフ編集', 'バフの表示']);
      expect(names(groupOf(build({ pictureEffects: changer(false) }).actions, 'バフ・演出'))).toEqual([
        'バフ編集',
        'バフの表示',
      ]);
    });
  });

  it('offers a group of who may see it and who owns it only to somebody who may change them', () => {
    const plain = buildGameCharacterContextMenu(
      makeChar() as unknown as GameCharacter,
      50,
      makeService(),
      callbacks(),
      t
    );
    expect(names(plain)).not.toContain('公開とオーナー');

    PeerCursor.myCursor = { isGameMaster: true, userId: 'gm-1', name: 'GM' } as unknown as PeerCursor;
    const master = buildGameCharacterContextMenu(
      makeChar() as unknown as GameCharacter,
      50,
      makeService(),
      callbacks(),
      t
    );
    expect(names(master)).toContain('公開とオーナー');
    expect(groupOf(master, '公開とオーナー')[0].type).not.toBe(ContextMenuType.SEPARATOR);
  });

  it('puts the altitude submenu into the display and handling group', () => {
    const char = makeChar();
    const menu = buildGameCharacterContextMenu(char as unknown as GameCharacter, 50, makeService(), callbacks(), t);
    const altitude = groupOf(menu, '表示と扱い').find((m) => m.name === '高度設定');
    expect(altitude).toBeDefined();
    expect(altitude!.subActions?.length).toBe(3);
  });

  it('switches every resource slider of the piece at once from the display and handling group', () => {
    const onSetResourceSliders = vi.fn();
    const menu = buildGameCharacterContextMenu(
      makeChar() as unknown as GameCharacter,
      50,
      makeService(),
      { ...callbacks(), onSetResourceSliders },
      t
    );
    const sliders = groupOf(menu, '表示と扱い').find((m) => m.name === 'リソースのスライダー')!;
    expect(names(sliders.subActions!)).toEqual(['すべて出す', 'すべて隠す']);

    sliders.subActions![0].action!();
    sliders.subActions![1].action!();

    expect(onSetResourceSliders.mock.calls).toEqual([[true], [false]]);
  });

  it('offers no slider switch where it is left out', () => {
    const menu = buildGameCharacterContextMenu(
      makeChar() as unknown as GameCharacter,
      50,
      makeService(),
      callbacks(),
      t
    );

    expect(names(groupOf(menu, '表示と扱い'))).not.toContain('リソースのスライダー');
  });

  it('opens the sheet, the memo, the palette, the remote and the buffs', () => {
    const cb = callbacks();
    const menu = buildGameCharacterContextMenu(makeChar() as unknown as GameCharacter, 50, makeService(), cb, t);
    menu.find((m) => m.name === '詳細を表示')!.action!();
    menu.find((m) => m.name === 'メモ')!.action!();
    menu.find((m) => m.name === 'チャットパレットを表示')!.action!();
    menu.find((m) => m.name === 'リモコンを表示')!.action!();
    groupOf(menu, 'バフ・演出').find((m) => m.name === 'バフ編集')!.action!();
    expect(cb.onShowDetail).toHaveBeenCalled();
    expect(cb.onShowMemo).toHaveBeenCalled();
    expect(cb.onShowChatPalette).toHaveBeenCalled();
    expect(cb.onShowRemoteController).toHaveBeenCalled();
    expect(cb.onShowBuffEdit).toHaveBeenCalled();
  });

  it('ticks the item by whether it is hidden from the list', () => {
    const visibleMenu = buildGameCharacterContextMenu(
      makeChar({ hideInventory: false }) as unknown as GameCharacter,
      50,
      makeService(),
      callbacks(),
      t
    );
    expect(names(groupOf(visibleMenu, '表示と扱い'))).toContain('☐ インベントリ非表示');

    const hiddenMenu = buildGameCharacterContextMenu(
      makeChar({ hideInventory: true }) as unknown as GameCharacter,
      50,
      makeService(),
      callbacks(),
      t
    );
    expect(names(groupOf(hiddenMenu, '表示と扱い'))).toContain('☑ インベントリ非表示');
  });

  it('ticks the item by whether it takes a turn', () => {
    const acting = buildGameCharacterContextMenu(
      makeChar({ noTurn: false }) as unknown as GameCharacter,
      50,
      makeService(),
      callbacks(),
      t
    );
    expect(names(groupOf(acting, '表示と扱い'))).toContain('☐ 手番をもたない');

    const watching = buildGameCharacterContextMenu(
      makeChar({ noTurn: true }) as unknown as GameCharacter,
      50,
      makeService(),
      callbacks(),
      t
    );
    expect(names(groupOf(watching, '表示と扱い'))).toContain('☑ 手番をもたない');
  });

  it('ticks keeping the piece from every aim, and turns it over through the menu’s caller', () => {
    const onSetUntargetable = vi.fn();
    const taking = buildGameCharacterContextMenu(
      makeChar() as unknown as GameCharacter,
      50,
      makeService(),
      { ...callbacks(), onSetUntargetable },
      t
    );
    const off = groupOf(taking, '表示と扱い').find((m) => m.name === '☐ ターゲットに取られない')!;
    off.action!();

    const kept = buildGameCharacterContextMenu(
      makeChar({ isUntargetable: true }) as unknown as GameCharacter,
      50,
      makeService(),
      { ...callbacks(), onSetUntargetable },
      t
    );
    groupOf(kept, '表示と扱い').find((m) => m.name === '☑ ターゲットに取られない')!.action!();

    expect(onSetUntargetable.mock.calls).toEqual([[true], [false]]);
    const without = buildGameCharacterContextMenu(
      makeChar() as unknown as GameCharacter,
      50,
      makeService(),
      callbacks(),
      t
    );
    expect(names(groupOf(without, '表示と扱い'))).not.toContain('☐ ターゲットに取られない');
  });

  it('ticks the item by whether it may speak', () => {
    const talking = buildGameCharacterContextMenu(
      makeChar({ nonTalkFlag: false }) as unknown as GameCharacter,
      50,
      makeService(),
      callbacks(),
      t
    );
    expect(names(groupOf(talking, '表示と扱い'))).toContain('☐ 発言しない');

    const silent = buildGameCharacterContextMenu(
      makeChar({ nonTalkFlag: true }) as unknown as GameCharacter,
      50,
      makeService(),
      callbacks(),
      t
    );
    expect(names(groupOf(silent, '表示と扱い'))).toContain('☑ 発言しない');
  });

  it('ticks hiding the name and the buffs in the display submenu', () => {
    const master = { ...callbacks(), onSetNameHidden: vi.fn() };
    const def = buildGameCharacterContextMenu(makeChar() as unknown as GameCharacter, 50, makeService(), master, t);
    expect(names(groupOf(def, '表示と扱い')).slice(0, 2)).toEqual(['☐ 名前を隠す', '☐ バフを隠す']);

    const hidden = buildGameCharacterContextMenu(
      makeChar({ hideName: true, hideBuff: true }) as unknown as GameCharacter,
      50,
      makeService(),
      master,
      t
    );
    expect(names(groupOf(hidden, '表示と扱い')).slice(0, 2)).toEqual(['☑ 名前を隠す', '☑ バフを隠す']);
  });

  it('offers the game master alone a toggle for whether it is a non-player character', () => {
    const nonGmMenu = buildGameCharacterContextMenu(
      makeChar() as unknown as GameCharacter,
      50,
      makeService(),
      callbacks(),
      t
    );
    expect(names(groupOf(nonGmMenu, '表示と扱い'))).not.toContain('☐ NPC にする');

    PeerCursor.myCursor = { isGameMaster: true, userId: 'gm-1', name: 'GM' } as unknown as PeerCursor;
    const char = makeChar();
    const menu = buildGameCharacterContextMenu(char as unknown as GameCharacter, 50, makeService(), callbacks(), t);
    const display = groupOf(menu, '表示と扱い');
    expect(names(display)).toContain('☐ NPC にする');
    display.find((s) => s.name === '☐ NPC にする')!.action!();
    expect(char.isNpc).toBe(true);
  });

  describe('a hand of cards for the piece', () => {
    const handEntries = (char: MutableChar & { holdsHand?: boolean }, extra: object) =>
      names(
        groupOf(
          buildGameCharacterContextMenu(
            char as unknown as GameCharacter,
            50,
            makeService(),
            { ...callbacks(), ...extra },
            t
          ),
          '表示と扱い'
        )
      ).filter((name) => name.includes('手札'));

    it('is offered only to a seat that may have the piece hold one', () => {
      expect(handEntries(makeChar(), {})).toEqual([]);
      expect(handEntries(makeChar(), { onSetHandHeld: vi.fn() })).toEqual(['手札を持たせる']);
    });

    it('has the piece hold one, and let go of it only while it is empty', () => {
      const onSetHandHeld = vi.fn();
      const holding = { ...makeChar(), holdsHand: true };
      const group = (handHasCards: boolean) =>
        groupOf(
          buildGameCharacterContextMenu(
            holding as unknown as GameCharacter,
            50,
            makeService(),
            { ...callbacks(), onSetHandHeld, handHasCards },
            t
          ),
          '表示と扱い'
        );

      const empty = group(false).find((entry) => entry.name === '手札を外す')!;
      expect(empty.enabled).not.toBe(false);
      empty.action!();
      expect(onSetHandHeld).toHaveBeenCalledWith(false);

      const held = group(true).find((entry) => entry.name.startsWith('手札を外す'))!;
      expect([held.name, held.enabled]).toEqual(['手札を外す（手札が空のときだけ）', false]);

      const bare = groupOf(
        buildGameCharacterContextMenu(
          makeChar() as unknown as GameCharacter,
          50,
          makeService(),
          { ...callbacks(), onSetHandHeld },
          t
        ),
        '表示と扱い'
      );
      bare.find((entry) => entry.name === '手札を持たせる')!.action!();
      expect(onSetHandHeld).toHaveBeenLastCalledWith(true);
    });
  });

  it('hides and shows the name and the buffs', () => {
    const char = makeChar();
    const onSetNameHidden = vi.fn();
    const menu = buildGameCharacterContextMenu(
      char as unknown as GameCharacter,
      50,
      makeService(),
      { ...callbacks(), onSetNameHidden },
      t
    );
    const display = groupOf(menu, '表示と扱い');
    display.find((s) => s.name === '☐ 名前を隠す')!.action!();
    display.find((s) => s.name === '☐ バフを隠す')!.action!();
    expect(onSetNameHidden).toHaveBeenCalledWith(true);
    expect(char.hideBuff).toBe(true);
  });

  it('offers hiding the name only where it may be hidden, so a player cannot show a name the master hid', () => {
    const menu = buildGameCharacterContextMenu(
      makeChar({ hideName: true }) as unknown as GameCharacter,
      50,
      makeService(),
      callbacks(),
      t
    );

    const display = groupOf(menu, '表示と扱い');
    expect(names(display)).not.toContain('☑ 名前を隠す');
    const told = display.find((entry) => entry.name === '☑ 名前を隠す（GMのみ）');
    expect(told?.enabled).toBe(false);
    expect(names(display)).toContain('☐ バフを隠す');
  });

  it('always offers the shared table, your own hands and the graveyard, and moves it to each', () => {
    const char = makeChar();
    const menu = buildGameCharacterContextMenu(char as unknown as GameCharacter, 50, makeService(), callbacks(), t);
    groupOf(menu, 'しまう').find((m) => m.name === '共有イベントリに移動')!.action!();
    expect(char.setLocation).toHaveBeenLastCalledWith('common');
    groupOf(menu, 'しまう').find((m) => m.name === '墓場に移動')!.action!();
    expect(char.setLocation).toHaveBeenLastCalledWith('graveyard');
  });

  it('offers to unlock what is locked and to lock what is not', () => {
    const locked = buildGameCharacterContextMenu(
      makeChar({ isLock: true }) as unknown as GameCharacter,
      50,
      makeService(),
      callbacks(),
      t
    );
    expect(names(locked)).toContain('固定解除');

    const unlocked = buildGameCharacterContextMenu(
      makeChar({ isLock: false }) as unknown as GameCharacter,
      50,
      makeService(),
      callbacks(),
      t
    );
    expect(names(unlocked)).toContain('固定する');
  });

  it('draws exactly three separators without a move or anything overlapping', () => {
    const menu = buildGameCharacterContextMenu(
      makeChar() as unknown as GameCharacter,
      50,
      makeService(),
      callbacks(),
      t
    );
    expect(menu.filter((m) => m.type === ContextMenuType.SEPARATOR)).toHaveLength(3);
  });
});

describe('what a piece can fire from its sheet', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({});
  });

  function field(name: string, type: string, currentValue: string): DataElement {
    return DataElement.create(name, '', {
      [DataElementAttribute.ROLE]: DataElementRole.FIELD,
      [DataElementAttribute.FIELD_TYPE]: type,
      currentValue,
    });
  }

  function buildPiece(): { piece: GameCharacter; part: DataElement } {
    const owner = new ObjectNode();
    owner.initialize();
    const root = DataElement.create('character', '');
    const detail = DataElement.create('detail', '');
    const part = DataElement.create('火球', '', { [DataElementAttribute.ROLE]: DataElementRole.GROUP });
    part.appendChild(field('効果', DataElementFieldType.EFFECT, '炎上'));
    part.appendChild(
      field(
        '範囲',
        DataElementFieldType.RANGE_SHAPE,
        encodeRangeShapeField({
          name: '爆風',
          cellPattern: '1',
          gridType: 'square',
          gridColor: '#FFFF00',
          rangeColor: '#000000',
          isRotatable: false,
        })
      )
    );
    owner.appendChild(root);
    root.appendChild(detail);
    detail.appendChild(part);
    return { piece: owner as unknown as GameCharacter, part };
  }

  it('offers the effects and the ranges written on the sheet', () => {
    const { piece } = buildPiece();

    expect(collectRegisteredEffects(piece)).toEqual(['炎上']);
    expect(collectRegisteredRangeShapes(piece).map((shape) => shape.label)).toEqual(['爆風']);
  });

  it('does not offer a range twice for a template kept of its part', () => {
    const { piece, part } = buildPiece();

    saveElementTemplate(piece, part);

    expect(collectRegisteredRangeShapes(piece).map((shape) => shape.label)).toEqual(['爆風']);
  });

  it('offers nothing from a template once its part has gone from the sheet', () => {
    const { piece, part } = buildPiece();

    saveElementTemplate(piece, part);
    part.destroy();

    expect(collectRegisteredEffects(piece)).toEqual([]);
    expect(collectRegisteredRangeShapes(piece)).toEqual([]);
  });
});

describe('the menu of a piece the reader may not view', () => {
  it('offers only to aim at it, and to let go of every aim while there is one', () => {
    const char = { targeted: false } as GameCharacter;
    const toggle = vi.fn();
    const clear = vi.fn();

    const aiming = buildUnviewableCharacterContextMenu(char, { onToggleTarget: toggle, onClearTargets: clear }, t);
    expect(aiming.map((entry) => entry.name)).toEqual([
      t('feature.character.contextMenu.target'),
      t('feature.character.contextMenu.clearTargets'),
    ]);
    (aiming[0] as { action: () => void }).action();
    (aiming[1] as { action: () => void }).action();
    expect(toggle).toHaveBeenCalledTimes(1);
    expect(clear).toHaveBeenCalledTimes(1);

    char.targeted = true;
    const aimed = buildUnviewableCharacterContextMenu(char, { onToggleTarget: toggle }, t);
    expect(aimed.map((entry) => entry.name)).toEqual(['✔ ' + t('feature.character.contextMenu.target')]);
  });

  it('lists aiming at one kept from every aim as a row that cannot be pressed, telling why', () => {
    const char = { targeted: false, isUntargetable: true } as GameCharacter;

    const aiming = buildUnviewableCharacterContextMenu(char, { onToggleTarget: vi.fn() }, t);

    expect(aiming).toEqual([
      {
        name: t('feature.character.contextMenu.target') + t('feature.character.contextMenu.targetRefused'),
        enabled: false,
      },
    ]);
  });

  it('offers the entries for its switches after aiming, which anybody may press', () => {
    const char = { targeted: false } as GameCharacter;
    const press = { name: 'スイッチを押す', action: vi.fn() };

    const model = buildUnviewableCharacterContextMenuModel(char, { onToggleTarget: vi.fn() }, t, [press]);

    expect(model.actions.at(-1)).toBe(press);
    expect(model.actions.at(-2)!.type).toBe(ContextMenuType.SEPARATOR);
    expect(model.radialGroups.flatMap((group) => group.actions)).toContain(press);
  });
});

describe('what a piece’s face off the table offers of its menu', () => {
  const word = (key: string) => t(`feature.character.contextMenu.${key}`);
  const char = { targeted: false } as GameCharacter;
  const named = (actions: readonly { name: string }[]) => actions.map((entry) => entry.name);

  it('puts what the piece is in a fight first and what opens it after, each where its callback is given', () => {
    const done: string[] = [];
    const does = (what: string) => () => void done.push(what);
    const state = { name: 'コマの状態', action: does('state') };

    const menu = buildCharacterFaceMenu(
      char,
      {
        onToggleTarget: does('target'),
        onClearTargets: does('clearTargets'),
        onShowBuffEdit: does('buff'),
        onShowBattle: does('battle'),
        onShowDetail: does('detail'),
        onShowChatPalette: does('palette'),
        onShowRemoteController: does('remote'),
      },
      t,
      [state]
    );
    for (const entry of menu) entry.action?.();

    expect(named(menu)).toEqual([
      word('target'),
      word('clearTargets'),
      word('editBuff'),
      word('battle'),
      'コマの状態',
      '',
      word('showDetail'),
      word('showChatPalette'),
      word('showRemoteController'),
    ]);
    expect(menu[5].type).toBe(ContextMenuType.SEPARATOR);
    expect(done).toEqual(['target', 'clearTargets', 'buff', 'state', 'detail', 'palette', 'remote']);
    expect(named(menu[3].subActions ?? [])).toEqual([word('battleEffect')]);
  });

  it('leaves out what its callback is not given for, and the separator with a group left empty', () => {
    expect(named(buildCharacterFaceMenu(char, { onToggleTarget: vi.fn(), onShowDetail: vi.fn() }, t))).toEqual([
      word('target'),
      '',
      word('showDetail'),
    ]);
    expect(named(buildCharacterFaceMenu(char, { onToggleTarget: vi.fn() }, t))).toEqual([word('target')]);
    expect(named(buildCharacterFaceMenu(char, { onShowDetail: vi.fn() }, t))).toEqual([word('showDetail')]);
  });
});
