import { TestBed } from '@angular/core/testing';
import { EffectFieldService } from '@axe/application/effect/effect-field.service';
import { GameObjectInventoryService } from '@axe/application/inventory/game-object-inventory.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ConcealmentService } from '@axe/application/tabletop/concealment.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { ObjectFactory } from '@axe/core/sync/object-factory';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Card } from '@axe/domain/card/card';
import { CardStack } from '@axe/domain/card/card-stack';
import { GameCharacter } from '@axe/domain/character/game-character';
import { EffectField } from '@axe/domain/effect/effect-field';
import { Room } from '@axe/domain/peer/room';
import { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import { CONCEALED_LOCATION } from '@axe/domain/tabletop/board-switch/concealed-place';
import { BoardStash, stashOf } from '@axe/domain/tabletop/board-switch/concealment';
import {
  defaultSwitchDefinition,
  newSwitchAction,
  SwitchShowHide,
  SwitchTargetRef,
} from '@axe/domain/tabletop/board-switch/switch-definition';
import { SwitchBranch } from '@axe/domain/tabletop/board-switch/switch-nested-action';
import { FloorPicture, MAX_FLOOR_PICTURES } from '@axe/domain/tabletop/floor-picture';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { GameTableMask } from '@axe/domain/tabletop/game-table-mask';
import { LightSource } from '@axe/domain/tabletop/light-source';
import { RangeArea } from '@axe/domain/tabletop/range';
import { TableAmbience } from '@axe/domain/tabletop/table-ambience';
import { lightSourcesOn } from '@axe/domain/tabletop/table-lights';
import { TableRuler } from '@axe/domain/tabletop/table-ruler';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ConcealmentService', () => {
  let concealment: ConcealmentService;
  let table: GameTable;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    table = new GameTable();
    table.width = 10;
    table.height = 10;
    table.gridSize = 50;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    concealment = TestBed.inject(ConcealmentService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  function wallOnTable(): Terrain {
    const wall = Terrain.create('隠し扉', 1, 1, 2, '', '');
    wall.location = { name: 'table', x: 100, y: 150 } as never;
    table.appendChild(wall);
    return wall;
  }

  function goblinOnTable(): GameCharacter {
    const goblin = GameCharacter.create('ゴブリン', 1, '');
    goblin.location = { name: 'table', x: 200, y: 250 } as never;
    return goblin;
  }

  /** A thing hung under the table being looked at, standing on it. */
  function hungOnTable<T extends LightSource | WhiteBoard | TableAmbience>(thing: T): T {
    thing.location = { name: 'table', x: 100, y: 150 } as never;
    table.appendChild(thing);
    return thing;
  }

  /** A thing standing on the table where it stands. */
  function standingOnTable<T extends Card | RangeArea | TableRuler | EffectField>(thing: T): T {
    thing.location = { name: 'table', x: 300, y: 350 } as never;
    return thing;
  }

  function effectField(): EffectField {
    const field = new EffectField();
    field.initialize();
    return field;
  }

  it('puts a light, a white board and an ambience into their table’s stash, and back under the table', () => {
    const light = hungOnTable(LightSource.create('松明'));
    const board = hungOnTable(WhiteBoard.create('地図', 4, 3, 1));
    const ambience = hungOnTable(TableAmbience.create('霧', 'fog', 4, 4));

    for (const thing of [light, board, ambience]) expect(concealment.conceal(thing), thing.name).toBe(true);

    expect([table.lightSources, table.whiteBoards, table.ambiences]).toEqual([[], [], []]);
    expect(stashOf(table)?.children).toEqual([light, board, ambience]);
    expect(concealment.concealed()).toEqual(expect.arrayContaining([light, board, ambience]));

    for (const thing of [light, board, ambience]) expect(concealment.reveal(thing), thing.name).toBe(true);
    expect([table.lightSources, table.whiteBoards, table.ambiences]).toEqual([[light], [board], [ambience]]);
  });

  it('puts a loose card, a range, a ruler and an effect left standing out of sight where they stand, and back', () => {
    const things = [
      standingOnTable(Card.create('切り札', 'front.png', 'back.png')),
      standingOnTable(RangeArea.create('炎の範囲', 3, 3, 1)),
      standingOnTable(TableRuler.create('物差し', { from: { x: 0, y: 0, z: 0 }, to: { x: 50, y: 0, z: 0 } })),
      standingOnTable(effectField()),
    ];
    expect(concealment.concealable()).toEqual(expect.arrayContaining(things));

    for (const thing of things) expect(concealment.conceal(thing), thing.aliasName).toBe(true);

    expect(things.map((thing) => thing.location.name)).toEqual(Array(4).fill(CONCEALED_LOCATION));
    expect(concealment.concealed()).toEqual(expect.arrayContaining(things));
    for (const thing of things) expect(concealment.reveal(thing), thing.aliasName).toBe(true);
    expect(things.map((thing) => [thing.location.name, thing.location.x])).toEqual(Array(4).fill(['table', 300]));
  });

  it('leaves a card in a deck alone, as it does not lie on the table', () => {
    const deck = CardStack.create('山札');
    deck.location = { name: 'table', x: 300, y: 350 } as never;
    const card = standingOnTable(Card.create('切り札', 'front.png', 'back.png'));
    deck.putOnTop(card);

    expect(concealment.canConceal(card)).toBe(false);
    expect(concealment.conceal(card)).toBe(false);
    expect(concealment.concealable()).not.toContain(card);
    expect(card.location.name).not.toBe(CONCEALED_LOCATION);
  });

  it('no longer lights a light or shows an effect left standing put out of sight', () => {
    const light = hungOnTable(LightSource.create('松明'));
    const field = standingOnTable(effectField());
    const fields = TestBed.inject(EffectFieldService);
    expect([lightSourcesOn(table), fields.isShown(field)]).toEqual([[light], true]);

    concealment.conceal(light);
    concealment.conceal(field);

    expect([lightSourcesOn(table), lightSourcesOn(null), fields.isShown(field)]).toEqual([[], [], false]);
  });

  describe('as a white board is put out of sight', () => {
    let board: WhiteBoard;
    let piece: GameCharacter;

    beforeEach(() => {
      board = hungOnTable(WhiteBoard.create('地図', 4, 3, 1));
      piece = GameCharacter.create('斥候', 1, '');
      piece.location = { name: 'table', x: 10, y: 20, surface: board.identifier } as never;
    });

    it('puts what stands on it back on the table where it appeared to be first', () => {
      expect(concealment.conceal(board)).toBe(true);

      expect([piece.location.surface, piece.location.x, piece.location.y]).toEqual([undefined, 110, 170]);
    });

    it('stays on the table where something on it is not this seat’s to take off', () => {
      const permission = TestBed.inject(RolePermissionService);
      vi.spyOn(permission, 'canHandle').mockImplementation((object) => object !== piece);
      onTestFinished(() => {
        vi.restoreAllMocks();
      });

      expect(concealment.canConceal(board)).toBe(false);
      expect(concealment.conceal(board)).toBe(false);
      expect(table.whiteBoards).toEqual([board]);
      expect(piece.location.surface).toBe(board.identifier);
    });
  });

  it('puts a block into its table’s stash, gone from the table, and back where it stood', () => {
    const wall = wallOnTable();

    expect(concealment.conceal(wall)).toBe(true);
    expect(table.terrains).not.toContain(wall);
    expect(wall.parent).toBeInstanceOf(BoardStash);
    expect(stashOf(table)?.children).toContain(wall);
    expect(concealment.concealed()).toContain(wall);

    expect(concealment.reveal(wall)).toBe(true);
    expect(table.terrains).toContain(wall);
    expect(wall.location.x).toBe(100);
    expect(concealment.concealed()).not.toContain(wall);
  });

  it('lists a block, a cover and a picture laid on the floor in that order, and puts each into the stash and back', () => {
    const picture = FloorPicture.create('地図', 'map', 4, 3);
    table.appendChild(picture);
    const mask = GameTableMask.create('覆い', 2, 2, 100);
    table.appendChild(mask);
    const wall = wallOnTable();

    expect(concealment.concealable()).toEqual([wall, mask, picture]);
    for (const hanging of [wall, mask, picture]) {
      expect(concealment.conceal(hanging)).toBe(true);
      expect(hanging.parent).toBeInstanceOf(BoardStash);
      expect(table.children).not.toContain(hanging);
      expect(concealment.concealed()).toContain(hanging);
    }
    expect(table.floorPictures).toEqual([]);

    expect(concealment.reveal(picture)).toBe(true);
    expect(table.floorPictures).toEqual([picture]);
  });

  it('brings a picture laid on the floor back only onto a table that lays fewer than it may, telling a person why', () => {
    const snackbar = TestBed.inject(SnackbarService);
    const kept = FloorPicture.create('伏せた地図', 'map', 4, 3);
    table.appendChild(kept);
    concealment.conceal(kept);
    while (table.floorPictures.length < MAX_FLOOR_PICTURES) table.appendChild(FloorPicture.create('敷物', 'rug', 1, 1));
    const wall = wallOnTable();
    concealment.conceal(wall);

    expect([concealment.hasRoomToReveal(kept), concealment.hasRoomToReveal(wall)]).toEqual([false, true]);
    expect(concealment.reveal(kept)).toBe(false);
    expect(snackbar.current()).toBeNull();
    expect(concealment.revealByHand(kept)).toBe(false);
    expect(snackbar.current()?.message).toContain(String(MAX_FLOOR_PICTURES));
    expect(kept.parent).toBeInstanceOf(BoardStash);
    expect(table.floorPictures).toHaveLength(MAX_FLOOR_PICTURES);
    expect(concealment.revealByHand(wall)).toBe(true);

    table.floorPictures[0].destroy();
    expect(concealment.hasRoomToReveal(kept)).toBe(true);
    expect(concealment.reveal(kept)).toBe(true);
    expect(table.floorPictures).toContain(kept);
  });

  describe('setting out copies of what is out of sight', () => {
    /** A switch hung under a thing. */
    function switchUnder(thing: Card | Terrain): BoardSwitch {
      const one = new BoardSwitch();
      one.initialize();
      one.write(defaultSwitchDefinition());
      thing.appendChild(one);
      return one;
    }

    /**
     * Has a thing copied as writing it out and reading it back copies it, the switches under it and
     * all, since a saved thing cannot be read back in this test runner.
     */
    function copiedAsSaved<T extends Card | Terrain>(thing: T, make: () => T): void {
      vi.spyOn(thing as TabletopObject, 'clone').mockImplementation(() => {
        const copy = make();
        copy.location = { ...thing.location };
        for (const child of thing.children) if (child instanceof BoardSwitch) switchUnder(copy);
        return copy;
      });
    }

    it('lays a copy of a loose card where it lay, on top, carrying none of its switches, the card staying hidden', () => {
      const card = standingOnTable(Card.create('宝の地図', 'front', 'back'));
      switchUnder(card);
      concealment.conceal(card);
      copiedAsSaved(card, () => Card.create('宝の地図', 'front', 'back'));
      const lying = standingOnTable(Card.create('落ち葉', 'front', 'back'));
      lying.zindex = 3;

      const copy = concealment.copyOut(card);

      expect(copy).toBeInstanceOf(Card);
      expect(copy).not.toBe(card);
      expect(copy!.location).toMatchObject({ name: 'table', x: 300, y: 350 });
      expect(copy!.children.some((child) => child instanceof BoardSwitch)).toBe(false);
      expect((copy as Card).zindex).toBeGreaterThan(lying.zindex);
      expect(card.location.name).toBe(CONCEALED_LOCATION);
      expect(concealment.concealed()).toEqual([card]);
    });

    it('hangs a copy of a block under the table it was put away from, where it stood, the block staying away', () => {
      const wall = wallOnTable();
      switchUnder(wall);
      concealment.conceal(wall);
      copiedAsSaved(wall, () => Terrain.create('隠し扉', 1, 1, 2, '', ''));

      const copy = concealment.copyOut(wall);

      expect(copy).toBeInstanceOf(Terrain);
      expect(copy!.parent).toBe(table);
      expect(copy!.location).toMatchObject({ x: 100, y: 150 });
      expect(copy!.children.some((child) => child instanceof BoardSwitch)).toBe(false);
      expect(table.terrains).toEqual([copy]);
      expect(wall.parent).toBeInstanceOf(BoardStash);
    });

    it('sets out nothing of what is not out of sight, nor of a picture laid on the floor where there is no room for it', () => {
      const snackbar = TestBed.inject(SnackbarService);
      const kept = FloorPicture.create('伏せた地図', 'map', 4, 3);
      table.appendChild(kept);
      concealment.conceal(kept);
      while (table.floorPictures.length < MAX_FLOOR_PICTURES)
        table.appendChild(FloorPicture.create('敷物', 'rug', 1, 1));

      expect(concealment.copyOut(wallOnTable())).toBeNull();
      expect(concealment.copyOut(kept)).toBeNull();
      expect(snackbar.current()?.message).toContain(String(MAX_FLOOR_PICTURES));
      expect(table.floorPictures).toHaveLength(MAX_FLOOR_PICTURES);
    });
  });

  it('moves a piece to the concealed place where it stands, and back onto the table', () => {
    const goblin = goblinOnTable();

    concealment.conceal(goblin);
    expect(goblin.location.name).toBe(CONCEALED_LOCATION);
    expect(goblin.isVisibleOnTable).toBe(false);
    expect(concealment.concealable()).not.toContain(goblin);

    concealment.reveal(goblin);
    expect(goblin.location).toMatchObject({ name: 'table', x: 200, y: 250 });
    expect(concealment.concealable()).toContain(goblin);
  });

  it('lists what can be put out of sight on the table being looked at', () => {
    const wall = wallOnTable();
    const goblin = goblinOnTable();
    const carried = GameCharacter.create('荷物', 1, '');
    carried.location = { name: 'graveyard', x: 0, y: 0 } as never;

    expect(concealment.concealable()).toEqual(expect.arrayContaining([wall, goblin]));
    expect(concealment.concealable()).not.toContain(carried);
  });

  it('keeps a concealed piece out of the room’s shared things', async () => {
    const goblin = goblinOnTable();
    const inventory = TestBed.inject(GameObjectInventoryService);

    concealment.conceal(goblin);
    await Promise.resolve();
    inventory.commonInventory.refreshObjects();

    expect(inventory.commonInventory.tabletopObjects).not.toContain(goblin);
  });

  it('is read back from a saved table as the stash it was, with whatever it holds', () => {
    const stash = ObjectFactory.instance.create('board-stash');

    expect(stash).toBeInstanceOf(BoardStash);
    stash?.destroy();
  });

  it('finds what a switch names by where it was chosen, else by its name', () => {
    const wall = wallOnTable();

    expect(concealment.find({ identifier: wall.identifier, name: '' }, [wall])).toBe(wall);
    expect(concealment.find({ identifier: 'from-another-room', name: '隠し扉' }, [wall])).toBe(wall);
    expect(concealment.find({ identifier: '', name: '' }, [wall])).toBeNull();
  });

  describe('pointing the switches read in from a file at what they name', () => {
    /** A switch hung under a block on a table, showing or hiding each thing named, in order. */
    function switchOn(host: Terrain, ...named: [SwitchShowHide['kind'], SwitchTargetRef][]): BoardSwitch {
      const one = new BoardSwitch();
      one.initialize();
      host.appendChild(one);
      const actions = named.map(([kind, target]) => ({ ...newSwitchAction(kind), target }));
      one.write({ ...defaultSwitchDefinition(), actions });
      return one;
    }

    const targetsOf = (one: BoardSwitch) =>
      one.def.actions.map((action) => ('target' in action ? action.target.identifier : ''));

    it('points them at what they name by the identifiers it came in under, where a whole room was read', () => {
      const lever = wallOnTable();
      const door = wallOnTable();
      door.name = '扉';
      const ambush = goblinOnTable();
      concealment.conceal(ambush);
      const one = switchOn(
        lever,
        ['reveal', { identifier: 'saved-goblin', name: 'ゴブリン' }],
        ['conceal', { identifier: 'saved-door', name: '扉' }]
      );

      concealment.relinkSwitchesOf(new Room());

      expect(targetsOf(one)).toEqual([ambush.identifier, door.identifier]);
    });

    it('finds what one brings back where it stands yet, and what one puts away where it is away already', () => {
      const lever = wallOnTable();
      const door = wallOnTable();
      door.name = '扉';
      const ambush = goblinOnTable();
      concealment.conceal(ambush);
      const one = switchOn(
        lever,
        ['reveal', { identifier: 'saved-door', name: '扉' }],
        ['conceal', { identifier: 'saved-goblin', name: 'ゴブリン' }]
      );

      concealment.relinkSwitchesOf(new Room());

      expect(targetsOf(one)).toEqual([door.identifier, ambush.identifier]);
    });

    it('leaves named as it was what is not found, or found under a name two things go by', () => {
      const lever = wallOnTable();
      concealment.conceal(goblinOnTable());
      concealment.conceal(goblinOnTable());
      const one = switchOn(
        lever,
        ['reveal', { identifier: 'saved-goblin', name: 'ゴブリン' }],
        ['reveal', { identifier: 'saved-orc', name: 'オーク' }]
      );

      concealment.relinkSwitchesOf(new Room());

      expect(targetsOf(one)).toEqual(['saved-goblin', 'saved-orc']);
    });

    it('points those held inside other actions, and those done when it is switched off, as well', () => {
      const lever = wallOnTable();
      const ambush = goblinOnTable();
      concealment.conceal(ambush);
      const saved = { identifier: 'saved-goblin', name: 'ゴブリン' };
      const one = new BoardSwitch();
      one.initialize();
      lever.appendChild(one);
      one.write({
        ...defaultSwitchDefinition(),
        flow: 'toggle',
        actions: [
          {
            ...(newSwitchAction('branch') as SwitchBranch),
            then: [{ ...newSwitchAction('reveal'), target: saved }],
          },
        ],
        offActions: [{ ...newSwitchAction('reveal'), target: saved }],
      });

      concealment.relinkSwitchesOf(new Room());

      const read = one.def;
      expect(((read.actions[0] as SwitchBranch).then[0] as SwitchShowHide).target.identifier).toBe(ambush.identifier);
      expect((read.offActions[0] as SwitchShowHide).target.identifier).toBe(ambush.identifier);
    });

    it('touches only the switches under what was read, where less than a room was', () => {
      const ambush = goblinOnTable();
      concealment.conceal(ambush);
      const read = wallOnTable();
      const readSwitch = switchOn(read, ['reveal', { identifier: 'saved-goblin', name: 'ゴブリン' }]);
      const other = switchOn(wallOnTable(), ['reveal', { identifier: 'saved-goblin', name: 'ゴブリン' }]);

      concealment.relinkSwitchesOf(read);

      expect([targetsOf(readSwitch), targetsOf(other)]).toEqual([[ambush.identifier], ['saved-goblin']]);
    });
  });
});
