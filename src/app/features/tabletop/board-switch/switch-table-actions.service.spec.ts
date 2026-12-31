import { TestBed } from '@angular/core/testing';
import { CardHandsService } from '@axe/application/card/card-hands.service';
import { CharacterMacroService, MacroSendOptions } from '@axe/application/chat/character-macro.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { ConcealmentService } from '@axe/application/tabletop/concealment.service';
import { TriggerFireService } from '@axe/application/tabletop/trigger-fire.service';
import { Network } from '@axe/core/network/network';
import type { EventContext } from '@axe/core/network/network-messaging';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Card } from '@axe/domain/card/card';
import { CardStack } from '@axe/domain/card/card-stack';
import { characterHolderOf, handHolderOf } from '@axe/domain/card/hand-location';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import type {
  SwitchArea,
  SwitchDeal,
  SwitchFocus,
  SwitchHandout,
  SwitchMove,
} from '@axe/domain/tabletop/board-switch/switch-effect-action';
import { cellCenterOf, CellGrid, cellGridOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GameTable, GridType } from '@axe/domain/tabletop/game-table';
import { GameTableMask } from '@axe/domain/tabletop/game-table-mask';
import { TableRuler } from '@axe/domain/tabletop/table-ruler';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { TextNote } from '@axe/domain/tabletop/text-note';
import { SwitchHandoutPage, SwitchHandoutService } from '@axe/features/tabletop/board-switch/switch-handout.service';
import {
  SwitchTableActionsService,
  SwitchTablePress,
} from '@axe/features/tabletop/board-switch/switch-table-actions.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { layUpperFloor } from '@axe/testing/upper-storey';

const GRID = 50;

describe('SwitchTableActionsService', () => {
  let actions: SwitchTableActionsService;
  let table: GameTable;
  let grid: CellGrid;
  let said: { by: string; line: string; targets: string[] }[];
  let keptBack: string[];
  const tab = { plCanView: true, plCanSpeak: true } as unknown as ChatTab;

  function pieceAt(name: string, col: number, row: number, npc = false): GameCharacter {
    const piece = GameCharacter.create(name, 1, '');
    piece.location = { name: 'table', x: col * GRID, y: row * GRID } as never;
    piece.isNpc = npc;
    return piece;
  }

  function cellsOf(...at: [number, number][]): Set<number> {
    return new Set(at.map(([col, row]) => cellIndexOf(grid, col, row)));
  }

  function press(change: Partial<SwitchTablePress> = {}): SwitchTablePress {
    return {
      presser: null,
      host: null,
      hostCells: cellsOf([5, 5]),
      hostStorey: 1,
      grid,
      tab,
      gameType: '',
      presserName: '勇者',
      presserUserId: 'me',
      switchName: '落とし穴',
      trail: { chain: ['pit'], presser: '', seat: 'me' },
      ...change,
    };
  }

  function area(change: Partial<SwitchArea> = {}): SwitchArea {
    return {
      kind: 'area',
      centre: 'host',
      radius: 2,
      side: 'all',
      line: ':HP-2d6',
      sharedRoll: false,
      delayMs: 0,
      extra: {},
      ...change,
    };
  }

  function moving(target: { identifier: string; name: string }, change: Partial<SwitchMove> = {}): SwitchMove {
    return {
      kind: 'move',
      target,
      place: 'keep',
      col: 0,
      row: 0,
      dx: 0,
      dy: 0,
      lift: 0,
      turn: 0,
      delayMs: 0,
      extra: {},
      ...change,
    };
  }

  function dealing(deck: CardStack, change: Partial<SwitchDeal> = {}): SwitchDeal {
    return {
      kind: 'deal',
      deck: { identifier: deck.identifier, name: deck.name },
      count: 1,
      to: 'seat',
      delayMs: 0,
      extra: {},
      ...change,
    };
  }

  function deckOf(count: number): CardStack {
    const deck = CardStack.create('宝の山');
    for (let index = 0; index < count; index++) {
      deck.putOnBottom(
        Card.create(`札${index + 1}`, './assets/images/trump/s01.webp', './assets/images/trump/z01.webp')
      );
    }
    return deck;
  }

  function blockAt(col: number, row: number): Terrain {
    const block = Terrain.create('隠し壁', 1, 1, 1, '', '');
    block.location = { name: 'table', x: col * GRID, y: row * GRID } as never;
    table.appendChild(block);
    return block;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    PeerCursor.createMyCursor().role = PeerRole.Player;
    PeerCursor.myCursor.userId = 'me';
    table = new GameTable();
    table.width = 12;
    table.height = 12;
    table.gridSize = GRID;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    grid = cellGridOf(table.width, table.height, table.gridSize, table.gridType);
    actions = TestBed.inject(SwitchTableActionsService);
    said = [];
    keptBack = [];
    vi.spyOn(TestBed.inject(CharacterMacroService), 'sendAsCharacter').mockImplementation(
      async (character: GameCharacter, line: string, options: MacroSendOptions = {}) => {
        said.push({ by: character.name, line, targets: (options.targets ?? []).map((piece) => piece.name) });
        return null;
      }
    );
    vi.spyOn(TestBed.inject(ChatMessageService), 'sendSecretSystemMessageToTab').mockImplementation(
      (_tab: ChatTab, text: string) => {
        keptBack.push(text);
        return null as never;
      }
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    ImageStorage.instance.delete('handout-map');
    PeerCursor.myCursor = null!;
  });

  describe('an area', () => {
    it('is said for by the pieces of the storey it is centred on, and by none over or under them', async () => {
      layUpperFloor(table, { col: 0, row: 0, width: 12, height: 12 });
      pieceAt('一階', 5, 5);
      const presser = pieceAt('二階', 5, 5);
      presser.posZ = 2 * GRID;

      await actions.strike(area(), press());
      await actions.strike(area(), press({ hostStorey: 2 }));
      await actions.strike(area({ centre: 'presser' }), press({ presser }));

      expect(said.map(({ by }) => by)).toEqual(['一階', '二階', '二階']);
    });

    it('has every piece within it say the line as itself, the nearest first, and none beyond it', async () => {
      pieceAt('遠い', 9, 5);
      pieceAt('二歩', 7, 5);
      pieceAt('真上', 5, 5);
      pieceAt('一歩', 5, 6);

      await actions.strike(area(), press());

      expect(said).toEqual([
        { by: '真上', line: ':HP-2d6', targets: [] },
        { by: '一歩', line: ':HP-2d6', targets: [] },
        { by: '二歩', line: ':HP-2d6', targets: [] },
      ]);
    });

    it('leaves out pieces out of sight or in the graveyard', async () => {
      pieceAt('見える', 5, 5);
      pieceAt('伏せた', 5, 5).setLocation('concealed');
      pieceAt('墓場', 5, 5).setLocation('graveyard');

      await actions.strike(area(), press());

      expect(said.map((line) => line.by)).toEqual(['見える']);
    });

    it("measures from the presser's piece where it says so, and from nowhere without one", async () => {
      const hero = pieceAt('勇者', 1, 1);
      pieceAt('隣', 2, 1);
      pieceAt('箱の上', 5, 5);

      await actions.strike(area({ centre: 'presser', radius: 1 }), press());
      expect(said).toEqual([]);

      await actions.strike(area({ centre: 'presser', radius: 1 }), press({ presser: hero }));
      expect(said.map((line) => line.by)).toEqual(['勇者', '隣']);
    });

    it("reaches only the side it names, the presser's own counted from their piece", async () => {
      const hero = pieceAt('勇者', 5, 5);
      pieceAt('戦士', 5, 6);
      pieceAt('ゴブリン', 6, 5, true);

      await actions.strike(area({ side: 'npc' }), press({ presser: hero }));
      expect(said.map((line) => line.by)).toEqual(['ゴブリン']);

      said = [];
      await actions.strike(area({ side: 'allies' }), press({ presser: hero }));
      expect(said.map((line) => line.by)).toEqual(['勇者', '戦士']);

      said = [];
      await actions.strike(area({ side: 'others' }), press({ presser: hero }));
      expect(said.map((line) => line.by)).toEqual(['ゴブリン']);

      said = [];
      await actions.strike(area({ side: 'pc' }), press({ presser: hero }));
      expect(said.map((line) => line.by)).toEqual(['勇者', '戦士']);
    });

    it("has the presser's piece say it once at them all where the dice are rolled once for all", async () => {
      const hero = pieceAt('勇者', 0, 0);
      pieceAt('戦士', 5, 5);
      pieceAt('僧侶', 5, 6);

      await actions.strike(area({ sharedRoll: true }), press({ presser: hero }));

      expect(said).toEqual([{ by: '勇者', line: 't:HP-2d6 t:範囲', targets: ['戦士', '僧侶'] }]);
    });

    it('has each say it as itself where the dice are rolled once for all but nobody presses as a piece', async () => {
      pieceAt('戦士', 5, 5);
      pieceAt('僧侶', 5, 6);

      await actions.strike(area({ sharedRoll: true }), press());

      expect(said.map((line) => `${line.by}:${line.line}`)).toEqual(['戦士::HP-2d6', '僧侶::HP-2d6']);
    });

    it('says nothing for an empty line, with no tab, or on a table with no cells', async () => {
      pieceAt('戦士', 5, 5);

      await actions.strike(area({ line: '  ' }), press());
      await actions.strike(area(), press({ tab: null }));
      await actions.strike(area(), press({ grid: null }));

      expect(said).toEqual([]);
    });
  });

  describe('a move', () => {
    it('shifts a thing so many cells, keeping where it stands on its cell', () => {
      const block = blockAt(3, 4);
      block.location = { name: 'table', x: 3 * GRID + 7, y: 4 * GRID + 3 } as never;

      actions.move(moving(block, { place: 'by', dx: 2, dy: -1 }), press());

      expect(block.location).toEqual({ name: 'table', x: 5 * GRID + 7, y: 3 * GRID + 3 });
    });

    it('sets the cell under the middle of a thing on the cell named', () => {
      const note = TextNote.create('貼り紙', '', 16, 2, 2);
      note.location = { name: 'table', x: 0, y: 0 } as never;

      actions.move(moving(note, { place: 'to', col: 6, row: 7 }), press());

      expect(note.location).toEqual({ name: 'table', x: 5 * GRID, y: 6 * GRID });
    });

    it('shifts a ruler by its ends, an end held to a piece going on measuring from it', () => {
      const ruler = TableRuler.create('物差し', {
        from: { x: 2 * GRID, y: 2 * GRID, z: 0 },
        to: { x: 0, y: 0, z: 0, piece: 'hero' },
      });

      actions.move(moving(ruler, { place: 'by', dx: 2, dy: 1 }), press());

      expect(ruler.rulerLine).toMatchObject({ from: { x: 4 * GRID, y: 3 * GRID }, to: { x: 0, y: 0, piece: 'hero' } });
      expect(ruler.location).toMatchObject({ x: 4 * GRID, y: 3 * GRID });
    });

    it("carries a piece as a carry would, onto the table's cell", () => {
      const goblin = pieceAt('ゴブリン', 1, 1, true);
      const carry = vi.spyOn(TestBed.inject(TriggerFireService), 'carryTo').mockImplementation(() => undefined);

      actions.move(moving(goblin, { place: 'by', dx: 3, dy: 2 }), press());

      expect(carry).toHaveBeenCalledWith(goblin, 4, 3, table);
    });

    it('raises a thing and turns it a quarter on squares, a sixth on hexes', () => {
      const block = blockAt(3, 4);

      actions.move(moving(block, { lift: 2, turn: -1 }), press());
      expect(block.altitude).toBe(2);
      expect(block.rotate).toBe(270);

      table.gridType = GridType.HEX_VERTICAL;
      const hexes = cellGridOf(table.width, table.height, table.gridSize, table.gridType);
      actions.move(moving(block, { lift: -1, turn: 2 }), press({ grid: hexes }));
      expect(block.altitude).toBe(1);
      expect(block.rotate).toBe(30);
    });

    it('raises a thing that cannot be turned without turning it', () => {
      const mask = GameTableMask.create('霧', 2, 2, 100);
      mask.location = { name: 'table', x: 2 * GRID, y: 2 * GRID } as never;
      table.appendChild(mask);

      actions.move(moving(mask, { lift: 1, turn: 1 }), press());

      expect(mask.altitude).toBe(1);
      expect('rotate' in mask).toBe(false);
    });

    it('leaves a thing out of sight, gone, or bound off the board where it is', () => {
      const block = blockAt(3, 4);
      const hidden = blockAt(6, 6);
      hidden.name = '隠し扉';
      TestBed.inject(ConcealmentService).conceal(hidden);
      const before = { ...block.location };

      actions.move(moving(block, { place: 'by', dx: 20 }), press());
      actions.move(moving({ identifier: 'gone', name: '' }, { place: 'by', dx: 1 }), press());
      actions.move(moving(hidden, { place: 'by', dx: 1, lift: 3 }), press());

      expect(block.location).toEqual(before);
      expect(hidden.altitude).toBe(0);
    });
  });

  describe('a deal', () => {
    it("deals from the top of the deck into the presser's seat's hand", () => {
      const deck = deckOf(3);
      const top = deck.topCard;

      actions.deal(dealing(deck, { count: 2 }), press());

      const held = ObjectStore.instance
        .getObjects<Card>(Card)
        .filter((card) => handHolderOf(card.location.name) === 'me');
      expect(held).toHaveLength(2);
      expect(held).toContain(top);
      expect(deck.cards).toHaveLength(1);
      expect(keptBack).toEqual([]);
    });

    it("deals into the presser's piece's hand where the room offers pieces hands", () => {
      vi.spyOn(TestBed.inject(CardHandsService), 'characterHandsOffered').mockReturnValue(true);
      const deck = deckOf(2);
      const hero = pieceAt('勇者', 1, 1);

      actions.deal(dealing(deck, { to: 'piece' }), press({ presser: hero }));

      expect(hero.holdsHand).toBe(true);
      expect(
        ObjectStore.instance
          .getObjects<Card>(Card)
          .filter((card) => handHolderOf(card.location.name) === characterHolderOf(hero.identifier))
      ).toHaveLength(1);
    });

    it("deals into the seat's hand where a piece's is asked for but none presses or the room offers none", () => {
      const deck = deckOf(2);
      const hero = pieceAt('勇者', 1, 1);
      const inMine = () =>
        ObjectStore.instance.getObjects<Card>(Card).filter((card) => handHolderOf(card.location.name) === 'me');

      actions.deal(dealing(deck, { to: 'piece' }), press());
      expect(inMine()).toHaveLength(1);

      vi.spyOn(TestBed.inject(CardHandsService), 'characterHandsOffered').mockReturnValue(false);
      actions.deal(dealing(deck, { to: 'piece' }), press({ presser: hero }));
      expect(inMine()).toHaveLength(2);
      expect(hero.holdsHand).toBe(false);
    });

    it('deals what a short deck has and tells the master by how much it fell short', () => {
      const deck = deckOf(2);

      actions.deal(dealing(deck, { count: 5 }), press());

      expect(deck.cards).toHaveLength(0);
      expect(keptBack).toEqual(['宝の山の札が足りず、5枚のうち2枚だけ配った']);
    });

    it('deals none to a seat that may not hold cards, or from a deck out of sight', () => {
      const deck = deckOf(2);
      PeerCursor.myCursor.role = PeerRole.Guest;
      actions.deal(dealing(deck), press());
      PeerCursor.myCursor.role = PeerRole.Player;
      deck.setLocation('concealed');
      actions.deal(dealing(deck), press());

      expect(deck.cards).toHaveLength(2);
      expect(keptBack).toEqual([]);
    });
  });

  describe('a handout', () => {
    function handout(change: Partial<SwitchHandout> = {}): SwitchHandout {
      return {
        kind: 'handout',
        title: '古い地図',
        image: { identifier: '', name: '' },
        text: '北の塔に宝がある',
        delayMs: 0,
        extra: {},
        ...change,
      };
    }

    it('shows the presser the note, with the picture it names, and tells the master who read it', () => {
      const shown: SwitchHandoutPage[] = [];
      vi.spyOn(TestBed.inject(SwitchHandoutService), 'show').mockImplementation(async (page) => {
        shown.push(page);
      });
      const picture = TestBed.inject(ImageStorage).add('handout-map');
      picture.context.name = '地図';

      actions.showHandout(handout({ image: { identifier: 'elsewhere', name: '地図' } }), press());

      expect(shown).toEqual([{ title: '古い地図', imageIdentifier: picture.identifier, text: '北の塔に宝がある' }]);
      expect(keptBack).toEqual(['勇者が『古い地図』を見た']);
    });

    it('is titled with the switch where it has no title of its own', () => {
      const shown: SwitchHandoutPage[] = [];
      vi.spyOn(TestBed.inject(SwitchHandoutService), 'show').mockImplementation(async (page) => {
        shown.push(page);
      });

      actions.showHandout(handout({ title: ' ' }), press());

      expect(shown.map((page) => page.title)).toEqual(['落とし穴']);
      expect(keptBack).toEqual(['勇者が『落とし穴』を見た']);
    });
  });

  describe('a focus', () => {
    let sent: unknown[];

    beforeEach(() => {
      sent = [];
      vi.spyOn(Network.instance, 'send').mockImplementation((context: unknown) => {
        const { eventName, data } = context as EventContext;
        if (eventName === 'FOCUS_VIEWS') sent.push(data);
      });
    });

    function focusing(change: Partial<SwitchFocus> = {}): SwitchFocus {
      return {
        kind: 'focus',
        on: 'host',
        col: 0,
        row: 0,
        target: { identifier: '', name: '' },
        delayMs: 0,
        extra: {},
        ...change,
      };
    }

    function pointAt(col: number, row: number, on = grid): { table: string; x: number; y: number; z: number } {
      const { x, y } = cellCenterOf(on, cellIndexOf(on, col, row));
      return { table: table.identifier, x, y, z: 0 };
    }

    it("brings every view to the middle of the switch's thing, to a cell, or to a thing named", () => {
      const note = TextNote.create('貼り紙', '', 16, 2, 2);
      note.location = { name: 'table', x: 0, y: 0 } as never;
      blockAt(3, 4);

      actions.focus(focusing(), press({ host: note }));
      actions.focus(focusing({ on: 'cell', col: 7, row: 2 }), press());
      actions.focus(focusing({ on: 'thing', target: { identifier: '', name: '隠し壁' } }), press());

      expect(sent).toEqual([pointAt(1, 1), pointAt(7, 2), pointAt(3, 4)]);
    });

    it('brings every view to the middle of a hex on a hex table', () => {
      table.gridType = GridType.HEX_VERTICAL;
      const hexes = cellGridOf(table.width, table.height, table.gridSize, table.gridType);

      actions.focus(focusing({ on: 'cell', col: 3, row: 2 }), press({ grid: hexes }));

      expect(sent).toEqual([pointAt(3, 2, hexes)]);
      expect(sent).not.toEqual([pointAt(3, 2)]);
    });

    it("brings every view to a piece as a piece: the presser's, the one the switch sits on, or one named", () => {
      const hero = pieceAt('勇者', 2, 2);
      const goblin = pieceAt('ゴブリン', 8, 8, true);

      actions.focus(focusing({ on: 'presser' }), press({ presser: hero }));
      actions.focus(focusing(), press({ host: goblin }));
      actions.focus(focusing({ on: 'thing', target: { identifier: goblin.identifier, name: '' } }), press());

      expect(sent).toEqual([{ piece: hero.identifier }, { piece: goblin.identifier }, { piece: goblin.identifier }]);
    });

    it('brings no view to a thing out of sight or gone, nor off the board, nor without a piece or cells to go to', () => {
      const hidden = blockAt(6, 6);
      TestBed.inject(ConcealmentService).conceal(hidden);

      actions.focus(focusing(), press({ host: hidden }));
      actions.focus(focusing({ on: 'thing', target: { identifier: hidden.identifier, name: '' } }), press());
      actions.focus(focusing({ on: 'thing', target: { identifier: 'gone', name: '' } }), press());
      actions.focus(focusing({ on: 'cell', col: 12, row: 0 }), press());
      actions.focus(focusing({ on: 'presser' }), press());
      actions.focus(focusing(), press());
      actions.focus(focusing({ on: 'cell', col: 1, row: 1 }), press({ grid: null }));

      expect(sent).toEqual([]);
    });
  });
});
