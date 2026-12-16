import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TabletopActionService } from '@axe/application/tabletop/tabletop-action.service';
import { ContextMenuAction } from '@axe/application/ui/context-menu.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { LOAD_FAILURE_NOTICE } from '@axe/application/ui/overlay-components';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import type { IPeerContext } from '@axe/core/network/peer-context';
import { setPeerContextProvider } from '@axe/core/network/peer-context-source';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { Party } from '@axe/domain/party/party';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { CONCEALED_LOCATION } from '@axe/domain/tabletop/board-switch/concealed-place';
import { FloorPicture, MAX_FLOOR_PICTURES } from '@axe/domain/tabletop/floor-picture';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { RangeArea } from '@axe/domain/tabletop/range';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import {
  CreateObjectMenuService,
  DECK_BUILDER_DIALOG_LOADER,
  DICE_CREATE_DIALOG_LOADER,
} from '@axe/features/tabletop/create-menu/create-object-menu.service';
import { FloorPicturePickerService } from '@axe/features/tabletop/floor-picture/floor-picture-picker.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

/** An entry of a menu by its name, at its top or one group down. */
function entryIn(menu: readonly ContextMenuAction[], name: string): ContextMenuAction | undefined {
  return menu.flatMap((entry) => [entry, ...(entry.subActions ?? [])]).find((entry) => entry.name === name);
}

describe('CreateObjectMenuService', () => {
  let menu: CreateObjectMenuService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    menu = TestBed.inject(CreateObjectMenuService);
  });

  it('lists the create menu flat, in the order the table has always offered it', () => {
    const listed = menu.menuAt({ x: 0, y: 0, z: 0 });

    expect(listed.map((entry) => entry.name)).toEqual([
      'キャラクターを作成',
      'マップマスクを作成',
      '敷き絵を作成',
      '地形を作成',
      '共有メモを作成',
      'ブランクカードを作成',
      'トランプの山札を作成',
      'ダイスを作成',
      'コインを作成',
      '射程範囲を作成',
      '立体射程を作成',
      '光源を作成',
      'ホワイトボードを作成',
      'キャラクター置き場を作成',
      '環境エフェクトを置く',
    ]);
  });

  it('sets out a bench beside the table in view and picks it out', async () => {
    const table = new GameTable();
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    const selection = TestBed.inject(SelectionSignalService);
    const picked = vi.spyOn(selection, 'selectObject');
    try {
      entryIn(menu.menuAt({ x: 0, y: 0, z: 0 }), '控え')!.action!();

      await vi.waitFor(() => expect(table.whiteBoards).toHaveLength(1));
      expect(table.whiteBoards[0].place).toBe('bench');
      expect(picked).toHaveBeenCalledWith(table.whiteBoards[0].identifier, 'white-board');
    } finally {
      table.destroy();
    }
  });

  it('offers a blank card among the cards', () => {
    const action = entryIn(menu.menuAt({ x: 0, y: 0, z: 0 }), 'ブランクカードを作成');

    expect(action).toBeDefined();
    expect(action?.action).toBeInstanceOf(Function);
  });

  describe('the range create menu', () => {
    it('offers every shape a range is made in, by name', () => {
      const listed = entryIn(menu.menuAt({ x: 0, y: 0, z: 0 }), '射程範囲を作成');

      expect(listed?.subActions?.map((entry) => entry.name)).toEqual([
        '直線',
        'コーン',
        '三角形',
        '四角形・ダイヤ',
        '五角形',
        '六角形',
        '円形',
        '任意マス',
      ]);
    });

    it('makes the square as a diamond or square to the grid, from under the square', () => {
      const listed = entryIn(menu.menuAt({ x: 0, y: 0, z: 0 }), '射程範囲を作成');
      const square = listed?.subActions?.find((entry) => entry.name === '四角形・ダイヤ');

      expect(square?.action).toBeUndefined();
      expect(square?.subActions?.map((entry) => entry.name)).toEqual(['ダイヤとして出力', '四角形として出力']);

      const before = new Set(ObjectStore.instance.getObjects(RangeArea));
      square!.subActions![0].action!();
      const made = ObjectStore.instance.getObjects(RangeArea).filter((range) => !before.has(range));
      try {
        expect(made.map((range) => range.type)).toEqual(['RHOMBUS']);
      } finally {
        for (const range of made) range.destroy();
      }
    });
  });

  describe('making several dice at once', () => {
    function menuWith(loader: () => Promise<Type<unknown>>, notice: () => void = () => {}): CreateObjectMenuService {
      TestBed.overrideProvider(DICE_CREATE_DIALOG_LOADER, { useValue: loader });
      TestBed.overrideProvider(LOAD_FAILURE_NOTICE, { useValue: notice });
      return TestBed.inject(CreateObjectMenuService);
    }

    const manyEntry = (made: CreateObjectMenuService) =>
      entryIn(made.menuAt({ x: 0, y: 0, z: 0 }), 'ダイスを作成')?.subActions?.find(
        (entry) => entry.name === '個数を指定して作成…'
      );

    beforeEach(() => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    });

    it('fetches the dialogue when asked for, and asks with it', async () => {
      class Dialog {}
      const made = menuWith(() => Promise.resolve(Dialog));
      const open = vi.spyOn(TestBed.inject(ModalService), 'open').mockResolvedValue(null);

      manyEntry(made)!.action!();

      await vi.waitFor(() => expect(open).toHaveBeenCalledWith(Dialog, expect.anything(), undefined, undefined));
    });

    it('says the page wants reloading when the dialogue cannot be fetched, and asks nothing', async () => {
      const told = vi.fn();
      const made = menuWith(() => Promise.reject(new Error('chunk gone')), told);
      const open = vi.spyOn(TestBed.inject(ModalService), 'open');

      manyEntry(made)!.action!();

      await vi.waitFor(() => expect(told).toHaveBeenCalledOnce());
      expect(open).not.toHaveBeenCalled();
    });
  });

  describe('everything the table can have made on it', () => {
    it('is what the table’s own menu lists, with a deck from the pictures under a tag last', () => {
      const names = menu.entries().map((entry) => entry.name);
      const tableMenu = menu
        .tableMenuGroupsAt({ x: 0, y: 0, z: 0 })
        .flat()
        .map((entry) => entry.name);

      expect(names).toEqual(tableMenu);
      expect(names.at(-1)).toBe('画像タグから山札を作成');
      expect(names.slice(0, -1)).toEqual(menu.menuAt({ x: 0, y: 0, z: 0 }).map((entry) => entry.name));
    });

    it('asks which pictures to make a deck of, and makes it at the point once it is told', async () => {
      class Dialog {}
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          ...TEST_PROVIDERS,
          { provide: DECK_BUILDER_DIALOG_LOADER, useValue: () => Promise.resolve(Dialog) },
        ],
      });
      const made = TestBed.inject(CreateObjectMenuService);
      const open = vi
        .spyOn(TestBed.inject(ModalService), 'open')
        .mockResolvedValue({ tag: 'monsters', useImageName: true });
      const createDeck = vi.spyOn(TestBed.inject(TabletopActionService), 'createDeckFromTag').mockReturnValue(null!);
      const at = { x: 30, y: 40, z: 0 };

      made.entries().find((entry) => entry.id === 'deck')!.make!(at);

      await vi.waitFor(() => expect(createDeck).toHaveBeenCalledWith(at, 'monsters', true));
      expect(open).toHaveBeenCalledWith(Dialog, undefined, undefined, undefined);
    });

    it('makes no deck where the asking is dropped', async () => {
      class Dialog {}
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          ...TEST_PROVIDERS,
          { provide: DECK_BUILDER_DIALOG_LOADER, useValue: () => Promise.resolve(Dialog) },
        ],
      });
      const made = TestBed.inject(CreateObjectMenuService);
      const open = vi.spyOn(TestBed.inject(ModalService), 'open').mockResolvedValue(null);
      const createDeck = vi.spyOn(TestBed.inject(TabletopActionService), 'createDeckFromTag');

      made.entries().find((entry) => entry.id === 'deck')!.make!({ x: 0, y: 0, z: 0 });

      await vi.waitFor(() => expect(open).toHaveBeenCalled());
      expect(createDeck).not.toHaveBeenCalled();
    });
  });

  describe('laying a picture on the floor', () => {
    const wasMe = PeerCursor.myCursor;
    const source = { identifier: 'map', name: '地図', size: { width: 400, height: 200 } };
    let table: GameTable;
    let answer: (picked: typeof source | null) => void;
    let pick: ReturnType<typeof vi.fn>;

    function seatAs(role: PeerRole): void {
      PeerCursor.myCursor = { userId: 'me', role, isGameMaster: role === PeerRole.GameMaster } as PeerCursor;
    }

    beforeEach(() => {
      pick = vi.fn(() => new Promise((resolve) => (answer = resolve)));
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [...TEST_PROVIDERS, { provide: FloorPicturePickerService, useValue: { pick } }],
      });
      menu = TestBed.inject(CreateObjectMenuService);
      vi.spyOn(SoundEffect, 'play').mockImplementation(() => undefined);
      table = new GameTable();
      table.gridSize = 50;
      table.initialize();
      TableSelecter.instance.viewTableIdentifier = table.identifier;
      seatAs(PeerRole.Player);
    });

    afterEach(() => {
      PeerCursor.myCursor = wasMe;
      table.destroy();
      vi.restoreAllMocks();
    });

    const layAt = (at: { x: number; y: number; z: number }) =>
      menu.entries().find((entry) => entry.id === 'floorPicture')!.make!(at);

    it('asks which picture, and lays it with its middle at the point once it is told, with a sound', async () => {
      layAt({ x: 300, y: 200, z: 0 });
      answer(source);

      await vi.waitFor(() => expect(table.floorPictures).toHaveLength(1));
      const [laid] = table.floorPictures;
      expect([laid.name, laid.width, laid.height, laid.location.x, laid.location.y]).toEqual(['地図', 4, 2, 200, 150]);
      expect(SoundEffect.play).toHaveBeenCalledWith(PresetSound.cardPut);
    });

    it('lays nothing where the asking is dropped, or where the table in view or the seat changes meanwhile', async () => {
      layAt({ x: 300, y: 200, z: 0 });
      answer(null);
      await Promise.resolve();

      layAt({ x: 300, y: 200, z: 0 });
      const other = new GameTable();
      other.initialize();
      TableSelecter.instance.viewTableIdentifier = other.identifier;
      answer(source);
      await vi.waitFor(() => expect(pick).toHaveBeenCalledTimes(2));

      TableSelecter.instance.viewTableIdentifier = table.identifier;
      layAt({ x: 300, y: 200, z: 0 });
      seatAs(PeerRole.Guest);
      answer(source);
      await new Promise((resolve) => setTimeout(resolve));

      expect([table.floorPictures.length, other.floorPictures.length]).toEqual([0, 0]);
      other.destroy();
    });

    it('asks nothing of a guest, nor on a table that holds as many as it may, which it says', () => {
      seatAs(PeerRole.Guest);
      expect(menu.entries().some((entry) => entry.id === 'floorPicture')).toBe(false);

      seatAs(PeerRole.Player);
      while (table.floorPictures.length < MAX_FLOOR_PICTURES) table.appendChild(FloorPicture.create('', 'rug', 1, 1));
      layAt({ x: 0, y: 0, z: 0 });

      expect(pick).not.toHaveBeenCalled();
      expect(TestBed.inject(SnackbarService).current()).not.toBeNull();
    });

    it('says so where the table has come to hold as many as it may while it asked', async () => {
      layAt({ x: 0, y: 0, z: 0 });
      while (table.floorPictures.length < MAX_FLOOR_PICTURES) table.appendChild(FloorPicture.create('', 'rug', 1, 1));
      answer(source);

      await vi.waitFor(() => expect(TestBed.inject(SnackbarService).current()).not.toBeNull());
      expect(table.floorPictures).toHaveLength(MAX_FLOOR_PICTURES);
    });

    it('tells this seat, once it is laid, how many in the room run a version that knows nothing of it', async () => {
      setPeerContextProvider({
        peerContext: { userId: 'me' } as IPeerContext,
        peerContexts: [],
        peerIds: ['older-peer'],
        peerId: 'my-peer',
      });
      const older = new PeerCursor('create-menu-spec-older');
      older.initialize();
      older.peerId = 'older-peer';

      layAt({ x: 300, y: 200, z: 0 });
      answer(source);

      await vi.waitFor(() => expect(table.floorPictures).toHaveLength(1));
      expect(TestBed.inject(SnackbarService).current()?.message).toContain('1');
      older.destroy();
    });
  });

  describe('the gather-a-party menu', () => {
    const position = { x: 225, y: 225, z: 0 };
    let table: GameTable;
    const made: (Party | GameCharacter)[] = [];
    const wasMe = PeerCursor.myCursor;

    beforeEach(() => {
      table = new GameTable();
      table.width = 10;
      table.height = 10;
      table.gridSize = 50;
      table.initialize();
      TableSelecter.instance.viewTableIdentifier = table.identifier;
      PeerCursor.myCursor = { userId: 'gm', role: PeerRole.GameMaster, isGameMaster: true } as PeerCursor;
    });

    afterEach(() => {
      PeerCursor.myCursor = wasMe;
      for (const object of made.splice(0)) object.destroy();
      table.destroy();
    });

    const makeParty = (name: string): Party => {
      const party = new Party();
      party.name = name;
      party.initialize();
      made.push(party);
      return party;
    };

    const makeMember = (party: Party | null, name: string, onTable = true): GameCharacter => {
      const character = GameCharacter.create(name, 1, '');
      character.partyIdentifier = party?.identifier ?? '';
      character.setLocation(onTable ? 'table' : 'graveyard');
      character.location.x = 0;
      character.location.y = 0;
      made.push(character);
      return character;
    };

    const entries = () => menu.gatherPartyMenuAt(position)[0]?.subActions ?? [];

    it('offers nothing to anybody but the master', () => {
      makeMember(makeParty('パーティA'), '花子');
      PeerCursor.myCursor = { userId: 'pl', role: PeerRole.Player, isGameMaster: false } as PeerCursor;

      expect(menu.gatherPartyMenuAt(position)).toEqual([]);
    });

    it('offers nothing in a room that keeps no parties', () => {
      expect(menu.gatherPartyMenuAt(position)).toEqual([]);
    });

    it('names every party the room keeps', () => {
      makeMember(makeParty('パーティA'), '花子');
      makeMember(makeParty('パーティB'), '太郎');

      expect(entries().map((entry) => entry.name)).toEqual(['パーティA', 'パーティB']);
    });

    it('offers a party nobody belongs to without letting it be picked', () => {
      makeParty('空のパーティ');

      expect(entries()[0].enabled).toBe(false);
      expect(entries()[0].action).toBeUndefined();
    });

    it('offers a party with members put away as two entries, counted', () => {
      // Read before it is picked rather than asked about afterwards: one entry moves what is
      // already on the table, the other brings the rest in as well.
      const party = makeParty('パーティB');
      makeMember(party, '花子');
      makeMember(party, '太郎');
      makeMember(party, '次郎', false);

      expect(entries().map((entry) => entry.name)).toEqual(['パーティB（卓上の2体）', 'パーティB（卓外の1体も出す）']);
    });

    it('counts no member the master has put out of sight among those it offers to bring in', () => {
      const party = makeParty('パーティB');
      makeMember(party, '花子');
      makeMember(party, '伏兵').setLocation(CONCEALED_LOCATION);

      expect(entries().map((entry) => entry.name)).toEqual(['パーティB']);
    });

    it('offers only the one entry once every member is on the table', () => {
      const party = makeParty('パーティA');
      makeMember(party, '花子');
      makeMember(party, '太郎');

      expect(entries().map((entry) => entry.name)).toEqual(['パーティA']);
    });
  });
});
