import { TestBed } from '@angular/core/testing';
import { StatusAilmentService } from '@axe/application/character/status-ailment.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { EffectCastService } from '@axe/application/effect/effect-cast.service';
import { EffectLibraryService } from '@axe/application/effect/effect-library.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN, TranslateFn } from '@axe/application/i18n/translate.token';
import { CutInService } from '@axe/application/media/cut-in.service';
import { TableBgmService } from '@axe/application/media/table-bgm.service';
import { SwitchFlagService } from '@axe/application/tabletop/switch-flag.service';
import { TriggerFireService } from '@axe/application/tabletop/trigger-fire.service';
import { TriggerRollOutcome, TriggerRollService } from '@axe/application/tabletop/trigger-roll.service';
import { pieceStepped$ } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { newStatusAilment } from '@axe/domain/character/status-ailment';
import { DataElement, DataElementType } from '@axe/domain/data/data-element';
import { CutIn } from '@axe/domain/media/cut-in';
import { SoundEffect } from '@axe/domain/media/sound-effect';
import { Config } from '@axe/domain/peer/config';
import { cellGridOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GameTable, GridSnapStyle, GridType } from '@axe/domain/tabletop/game-table';
import { moveGridOf } from '@axe/domain/tabletop/move/move-grid';
import { pieceCornerOn } from '@axe/domain/tabletop/move/piece-on-grid';
import { pieceCellOf } from '@axe/domain/tabletop/move/piece-on-grid';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TableTrigger } from '@axe/domain/tabletop/table-trigger';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { TriggerMoment } from '@axe/domain/tabletop/trigger-event';
import { TurnState } from '@axe/domain/tabletop/turn-state';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { layUpperFloor } from '@axe/testing/upper-storey';
import { vi } from 'vitest';

const GRID = 50;

describe('TriggerFireService', () => {
  let service: TriggerFireService;
  let table: GameTable;

  const grid = () => cellGridOf(table.width, table.height, GRID, GridType.SQUARE);
  const at = (col: number, row: number) => cellIndexOf(grid(), col, row);

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    table = new GameTable();
    table.width = 12;
    table.height = 12;
    table.gridSize = GRID;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    service = TestBed.inject(TriggerFireService);
    await service.fetchSpringAhead();
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  function trapAt(col: number, row: number, overrides: Partial<TableTrigger> = {}): TableTrigger {
    const trigger = new TableTrigger();
    trigger.col = col;
    trigger.row = row;
    trigger.element = 'ライフ';
    trigger.amount = '3';
    Object.assign(trigger, overrides);
    trigger.initialize();
    table.appendChild(trigger);
    return trigger;
  }

  function heroWith(hp: number): GameCharacter {
    const hero = GameCharacter.create('英雄', 1, '');
    const resource = DataElement.create('ライフ', hp, { type: DataElementType.NUMBER_RESOURCE, currentValue: hp });
    hero.detailDataElement!.appendChild(resource);
    return hero;
  }

  function hpOf(piece: GameCharacter): number {
    return Number(DataElement.findElementByReference(piece.rootDataElement!, 'ライフ')!.currentValue);
  }

  it('sets off, for a piece come to rest, only the ground that waits for a walk to end, and tells of it', () => {
    const hero = heroWith(20);
    hero.location = { name: 'table', x: 5 * GRID, y: 5 * GRID };
    trapAt(5, 5, { moment: 'stop', repeat: 'always' });
    trapAt(5, 5, { moment: 'enter', repeat: 'always', amount: '7' });
    const told: { from: number; cell: number; ending: boolean }[] = [];
    const listening = pieceStepped$.subscribe(({ from, cell, ending }) => told.push({ from, cell, ending }));

    service.rested(hero, grid(), at(5, 5));
    listening();

    expect(hpOf(hero)).toBe(17);
    expect(told).toEqual([{ from: at(5, 5), cell: at(5, 5), ending: true }]);
  });

  describe('in a building of more than one storey', () => {
    beforeEach(() => layUpperFloor(table, { col: 0, row: 0, width: 12, height: 12 }));

    function heroOn(posZ: number): GameCharacter {
      const hero = heroWith(20);
      hero.location = { name: 'table', x: 5 * GRID, y: 5 * GRID };
      hero.posZ = posZ;
      return hero;
    }

    it('goes off only under whoever is on the storey it lies on', () => {
      trapAt(5, 5, { moment: 'enter', repeat: 'always', storey: '2' });
      trapAt(5, 5, { moment: 'enter', repeat: 'always', amount: '7' });
      const [below, above] = [heroOn(0), heroOn(2 * GRID)];

      service.stepped(below, grid(), at(5, 5), true);
      service.stepped(above, grid(), at(5, 5), true);

      expect([hpOf(below), hpOf(above)]).toEqual([13, 17]);
    });

    it('sets whoever it carries off down on the storey they were on, not on the floor over their head', () => {
      const [below, above] = [heroOn(0), heroOn(2 * GRID)];

      service.carryTo(below, 8, 8, table);
      service.carryTo(above, 8, 8, table);

      expect([below.location.x, below.posZ]).toEqual([8 * GRID, 0]);
      expect([above.location.x, above.posZ]).toEqual([8 * GRID, 2 * GRID]);
    });

    it('sets them down as high as it was told to, as down a shaft to the ground', () => {
      const above = heroOn(2 * GRID);

      service.carryTo(above, 8, 8, table, 0);

      expect(above.posZ).toBe(0);
    });
  });

  it('carries a creature of many parts off whole, its parts stood on it where it lands', () => {
    const dragon = GameCharacter.create('竜', 3, '');
    dragon.location = { name: 'table', x: 0, y: 0 };
    const head = GameCharacter.create('頭', 1, '');
    head.location = { name: 'table', x: GRID, y: GRID };
    head.ridingOn = dragon.identifier;
    head.rideSeat = 'part';

    service.carryTo(dragon, 6, 6, table);

    expect(dragon.location.x).toBeGreaterThan(GRID);
    expect([head.location.x, head.location.y]).toEqual([dragon.location.x + GRID, dragon.location.y + GRID]);
  });

  it('stands what goes with a piece on it where it is carried to the ground it already stands on', () => {
    const dragon = GameCharacter.create('竜', 3, '');
    dragon.location = { name: 'table', x: 0, y: 0 };
    service.carryTo(dragon, 6, 6, table);
    const head = GameCharacter.create('頭', 1, '');
    head.location = { name: 'table', x: 0, y: 0 };
    head.ridingOn = dragon.identifier;
    head.rideSeat = 'part';

    service.carryTo(dragon, 6, 6, table);

    expect([head.location.x, head.location.y]).toEqual([dragon.location.x + GRID, dragon.location.y + GRID]);
  });

  describe('a piece carried off with what it rides', () => {
    function horseWithRider(): { horse: GameCharacter; rider: GameCharacter } {
      const horse = heroWith(10);
      horse.size = 2;
      horse.mountable = '1';
      horse.location = { name: 'table', x: 0, y: 0 };
      const rider = heroWith(10);
      rider.location = { name: 'table', x: 25, y: 25 };
      rider.ridingOn = horse.identifier;
      return { horse, rider };
    }

    it('carries a rider off on its mount, the mount set down where the rider would be', () => {
      const { horse, rider } = horseWithRider();

      service.carryTo(rider, 6, 6, table);

      expect(horse.location.x).toBeGreaterThan(GRID);
      expect([rider.location.x, rider.location.y]).toEqual([horse.location.x + 25, horse.location.y + 25]);
      expect(rider.ridingOn).toBe(horse.identifier);
    });

    it('carries a part off as its body and the mount the body rides', () => {
      const { horse, rider } = horseWithRider();
      const arm = heroWith(10);
      arm.location = { name: 'table', x: 25, y: 25 };
      arm.ridingOn = rider.identifier;
      arm.rideSeat = 'part';

      service.carryTo(arm, 6, 6, table);

      expect(horse.location.x).toBeGreaterThan(GRID);
      expect([rider.location.x, rider.location.y]).toEqual([horse.location.x + 25, horse.location.y + 25]);
      expect([arm.location.x, arm.location.y]).toEqual([rider.location.x, rider.location.y]);
    });

    it('carries a rider held fast on its mount all the same', () => {
      const { horse, rider } = horseWithRider();
      rider.heldFast = '1';

      service.carryTo(rider, 6, 6, table);

      expect([rider.location.x, rider.location.y]).toEqual([horse.location.x + 25, horse.location.y + 25]);
    });

    it('carries a rider held on to by another alone, as a captive is', () => {
      const { horse, rider } = horseWithRider();
      const ogre = heroWith(10);
      ogre.location = { name: 'table', x: 400, y: 400 };
      rider.grabbedBy = ogre.identifier;

      service.carryTo(rider, 6, 6, table);

      expect([horse.location.x, horse.location.y]).toEqual([0, 0]);
      expect(rider.location.x).toBeGreaterThan(GRID);
    });

    it('springs the ground under a rider and its mount alike before carrying them off once', () => {
      const { horse, rider } = horseWithRider();
      const squares = cellGridOf(table.width, table.height, GRID, GridType.SQUARE);
      for (const piece of [rider, horse]) {
        const cell = pieceCellOf(squares, piece, GRID);
        trapAt(cell % table.width, Math.floor(cell / table.width), {
          moment: 'turnStart',
          warps: true,
          warpCol: 6,
          warpRow: 6,
        });
      }
      trapAt(6, 6, { moment: 'turnStart', warps: true, warpCol: 9, warpRow: 9 });

      service.carryingAfter(() => {
        service.standingOn(rider, 'turnStart');
        service.standingOn(horse, 'turnStart');
      });

      expect([hpOf(rider), hpOf(horse)]).toEqual([7, 7]);
      expect(pieceCellOf(cellGridOf(table.width, table.height, GRID, GridType.SQUARE), horse, GRID)).toBe(at(6, 6));
      expect([rider.location.x, rider.location.y]).toEqual([horse.location.x + 25, horse.location.y + 25]);
    });
  });

  describe('on a table that counts two cells as one square', () => {
    it('springs ground under any cell of a square the piece enters, once', () => {
      table.squareSpan = 2;
      const squares = moveGridOf(table);
      trapAt(3, 1);
      const hero = heroWith(10);

      const firings = service.stepped(hero, squares, cellIndexOf(squares, 1, 0), true);

      expect(firings).toHaveLength(1);
      expect(hpOf(hero)).toBe(7);
    });

    it('lands a piece carried off on the very cell named, on a table keeping pieces to the cells', () => {
      table.squareSpan = 2;
      table.gridSnapStyle = GridSnapStyle.GRID;
      const hero = heroWith(10);
      hero.location = { name: 'table', x: 2 * GRID, y: 3 * GRID };

      service.carryTo(hero, 3, 3, table);

      expect([hero.location.x, hero.location.y]).toEqual([3 * GRID, 3 * GRID]);
    });

    it('lands a piece carried off by ground on the square holding the cell it names', () => {
      table.squareSpan = 2;
      const hero = heroWith(10);

      service.carryTo(hero, 3, 2, table);

      expect([hero.location.x, hero.location.y]).toEqual([2 * GRID + GRID / 2, 2 * GRID + GRID / 2]);
    });
  });

  describe('a piece carried by hand', () => {
    function standAt(piece: GameCharacter, col: number, row: number): void {
      piece.location = { name: 'table', x: col * GRID, y: row * GRID };
    }

    it('springs what it is put down on', () => {
      trapAt(5, 5);
      const hero = heroWith(20);
      standAt(hero, 4, 5);

      service.pickedUp(hero);
      standAt(hero, 5, 5);
      const fired = service.putDown(hero);

      expect(fired.length).toBe(1);
      expect(hpOf(hero)).toBe(17);
    });

    it('springs ground that waits to be stepped on as readily, having no way to offer', () => {
      trapAt(5, 5, { moment: 'enter' });
      const hero = heroWith(20);
      standAt(hero, 4, 5);

      service.pickedUp(hero);
      standAt(hero, 5, 5);
      service.putDown(hero);

      expect(hpOf(hero)).toBe(17);
    });

    it('springs nothing where the piece was put back where it came from', () => {
      trapAt(4, 5);
      const hero = heroWith(20);
      standAt(hero, 4, 5);

      service.pickedUp(hero);
      const fired = service.putDown(hero);

      expect(fired).toEqual([]);
      expect(hpOf(hero)).toBe(20);
    });

    it('springs nothing for a piece nobody picked up', () => {
      trapAt(5, 5);
      const hero = heroWith(20);
      standAt(hero, 5, 5);

      expect(service.putDown(hero)).toEqual([]);
    });

    describe('and the ground it was carried over', () => {
      afterEach(() => {
        Config.instance.handTracesWay = null;
      });

      it('is left alone, a hand having walked no way at all', () => {
        trapAt(5, 5, { moment: 'enter' });
        const hero = heroWith(20);
        standAt(hero, 4, 5);

        service.pickedUp(hero);
        standAt(hero, 6, 5);
        const fired = service.putDown(hero);

        expect(fired).toEqual([]);
        expect(hpOf(hero)).toBe(20);
      });

      it('goes off where the room asks for the way to be worked out', () => {
        Config.instance.handTracesWay = true;
        trapAt(5, 5, { moment: 'enter' });
        const hero = heroWith(20);
        standAt(hero, 4, 5);

        service.pickedUp(hero);
        standAt(hero, 6, 5);
        const fired = service.putDown(hero);

        expect(fired.length).toBe(1);
        expect(hpOf(hero)).toBe(17);
      });

      it('goes round a board that lets nobody through, as the way does', () => {
        Config.instance.handTracesWay = true;
        trapAt(5, 5, { moment: 'enter' });
        const board = Terrain.create('板', 0, 1, 2, '', '');
        board.location = { name: 'table', x: 5 * GRID, y: 5 * GRID };
        board.passage = 'shut';
        table.appendChild(board);
        const hero = heroWith(20);
        standAt(hero, 4, 5);

        service.pickedUp(hero);
        standAt(hero, 6, 5);
        service.putDown(hero);

        expect(hpOf(hero)).toBe(20);
      });

      it('is left alone for a piece with no walk of its own to work out', () => {
        Config.instance.handTracesWay = true;
        trapAt(5, 5, { moment: 'enter' });
        trapAt(6, 5);
        const hero = heroWith(20);
        DataElement.findElementByReference(hero.rootDataElement!, '移動')!.value = '';
        standAt(hero, 4, 5);

        service.pickedUp(hero);
        standAt(hero, 6, 5);
        service.putDown(hero);

        // The ground it was set down on still takes what it takes: only what lies between is
        // left out, there being no way to work out.
        expect(hpOf(hero)).toBe(17);
      });

      it('goes off on a hex table as readily', () => {
        Config.instance.handTracesWay = true;
        const hex = new GameTable();
        hex.width = 12;
        hex.height = 12;
        hex.gridSize = GRID;
        hex.gridType = GridType.HEX_VERTICAL;
        hex.initialize();
        TableSelecter.instance.viewTableIdentifier = hex.identifier;

        const board = cellGridOf(hex.width, hex.height, GRID, GridType.HEX_VERTICAL);
        const between = new TableTrigger();
        between.col = 4;
        between.row = 2;
        between.width = 5;
        between.height = 7;
        between.element = 'ライフ';
        between.amount = '3';
        between.moment = 'enter';
        between.initialize();
        hex.appendChild(between);

        const hero = heroWith(20);
        const standOn = (col: number, row: number) => {
          const corner = pieceCornerOn(board, hero, GRID, cellIndexOf(board, col, row));
          hero.location = { name: 'table', x: corner.x, y: corner.y };
        };
        standOn(3, 5);
        service.pickedUp(hero);
        standOn(9, 5);

        // Whichever cells the way runs through, it crosses the band between the two ends.
        expect(service.putDown(hero).length).toBeGreaterThan(0);
      });
    });
  });

  describe('ground that throws its own dice', () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    /** A roll of a d20 that lands on whatever face is asked for. */
    function lands(face: number): void {
      vi.spyOn(Math, 'random').mockReturnValue((face - 1) / 20 + 0.001);
    }

    it('takes less from whoever makes the roll', () => {
      trapAt(5, 5, { amount: '10', checkRoll: '1d20', checkTarget: '10', passAmount: 'half' });
      const hero = heroWith(20);
      lands(19);

      const fired = service.walked(hero, grid(), [at(4, 5), at(5, 5)]);

      expect(fired[0].made).toBe(true);
      expect(fired[0].rolled).toBe(19);
      expect(hpOf(hero)).toBe(15);
    });

    it('takes the whole of it from whoever misses', () => {
      trapAt(5, 5, { amount: '10', checkRoll: '1d20', checkTarget: '10', passAmount: 'half' });
      const hero = heroWith(20);
      lands(2);

      const fired = service.walked(hero, grid(), [at(4, 5), at(5, 5)]);

      expect(fired[0].made).toBe(false);
      expect(hpOf(hero)).toBe(10);
    });

    it('takes nothing from whoever makes it where nothing was written to take', () => {
      trapAt(5, 5, { amount: '10', checkRoll: '1d20', checkTarget: '10' });
      const hero = heroWith(20);
      lands(19);

      service.walked(hero, grid(), [at(4, 5), at(5, 5)]);

      expect(hpOf(hero)).toBe(20);
    });

    it('throws nothing where it has dice but nothing to clear', () => {
      trapAt(5, 5, { amount: '10', checkRoll: '1d20', passAmount: 'half' });
      const hero = heroWith(20);
      lands(19);

      const fired = service.walked(hero, grid(), [at(4, 5), at(5, 5)]);

      expect(fired[0].rolled).toBeNull();
      expect(hpOf(hero)).toBe(10);
    });

    it('adds the numbers the piece’s sheet holds under the names its formulas write in braces', () => {
      trapAt(5, 5, { amount: '10', checkRoll: '1d20+{敏捷}', checkTarget: '{回避}+2', passAmount: 'half' });
      const hero = heroWith(20);
      hero.detailDataElement!.appendChild(DataElement.create('敏捷', 3, {}));
      hero.detailDataElement!.appendChild(DataElement.create('回避', 8, {}));
      lands(8);

      const fired = service.walked(hero, grid(), [at(4, 5), at(5, 5)]);

      expect(fired[0]).toMatchObject({ formula: '1d20+3', rolled: 11, bar: 10, made: true });
      expect(hpOf(hero)).toBe(15);
    });

    it('takes what a name on the piece’s sheet says', () => {
      trapAt(5, 5, { amount: '{重さ}+1' });
      const hero = heroWith(20);
      hero.detailDataElement!.appendChild(DataElement.create('重さ', 4, {}));

      service.walked(hero, grid(), [at(4, 5), at(5, 5)]);

      expect(hpOf(hero)).toBe(15);
    });

    it('throws nothing for ground that only asks for a roll', () => {
      trapAt(5, 5, { amount: '10', check: '敏捷', checkTarget: '15' });
      const hero = heroWith(20);

      const fired = service.walked(hero, grid(), [at(4, 5), at(5, 5)]);

      expect(fired[0].rolled).toBeNull();
      expect(hpOf(hero)).toBe(10);
    });
  });

  it('takes what the ground takes from the piece that walks onto it', () => {
    trapAt(5, 5);
    const hero = heroWith(20);

    const fired = service.walked(hero, grid(), [at(4, 5), at(5, 5)]);

    expect(fired.length).toBe(1);
    expect(fired[0].taken).toBe(3);
    expect(hpOf(hero)).toBe(17);
  });

  it('says the resource changed, so the gauge, the floating number and its sound all follow', () => {
    trapAt(5, 5);
    const hero = heroWith(20);
    const resource = DataElement.findElementByReference(hero.rootDataElement!, 'ライフ')!;
    const told = vi.spyOn(resource, 'update');

    service.walked(hero, grid(), [at(4, 5), at(5, 5)]);

    // The write itself announces it, which is what the piece watches to draw the change.
    expect(told).toHaveBeenCalled();
  });

  it('plays what the ground was told to play, on whoever set it off', () => {
    const preset = TestBed.inject(EffectLibraryService).create('爆発');
    const cast = vi.spyOn(TestBed.inject(EffectCastService), 'fire').mockReturnValue(null);
    trapAt(5, 5, { effect: '爆発' });
    const hero = heroWith(20);

    service.walked(hero, grid(), [at(4, 5), at(5, 5)]);

    expect(cast).toHaveBeenCalledWith(preset, [hero], null);
  });

  it('plays an effect the master keeps to themselves, since the master is who painted it', () => {
    const preset = TestBed.inject(EffectLibraryService).create('隠し爆発');
    preset.gmOnly = true;
    const cast = vi.spyOn(TestBed.inject(EffectCastService), 'fire').mockReturnValue(null);
    trapAt(5, 5, { effect: '隠し爆発' });

    service.walked(heroWith(20), grid(), [at(4, 5), at(5, 5)]);

    expect(cast).toHaveBeenCalled();
  });

  it('plays nothing where the ground names no effect', () => {
    const cast = vi.spyOn(TestBed.inject(EffectCastService), 'fire').mockReturnValue(null);
    trapAt(5, 5);

    service.walked(heroWith(20), grid(), [at(4, 5), at(5, 5)]);

    expect(cast).not.toHaveBeenCalled();
  });

  it('leaves ground the piece was already standing on alone', () => {
    trapAt(5, 5);
    const hero = heroWith(20);

    expect(service.walked(hero, grid(), [at(5, 5)])).toEqual([]);
    expect(hpOf(hero)).toBe(20);
  });

  it('tells this device of each step of a walk, from the cell before it, once the ground has gone off', () => {
    trapAt(5, 5, { moment: 'enter' });
    const hero = heroWith(20);
    const heard: unknown[] = [];
    const stop = pieceStepped$.subscribe((event) => heard.push({ ...event, hp: hpOf(hero) }));

    service.walked(hero, grid(), [at(4, 5), at(5, 5), at(6, 5)]);
    service.stepped(hero, grid(), at(7, 5), true);
    stop();

    expect(heard).toEqual([
      { piece: hero.identifier, from: at(4, 5), cell: at(5, 5), ending: false, hp: 17 },
      { piece: hero.identifier, from: at(5, 5), cell: at(6, 5), ending: true, hp: 17 },
      { piece: hero.identifier, from: -1, cell: at(7, 5), ending: true, hp: 17 },
    ]);
  });

  it('waits for the walk to end where that is what it waits for', () => {
    trapAt(5, 5);
    const hero = heroWith(20);

    service.walked(hero, grid(), [at(4, 5), at(5, 5), at(6, 5)]);

    expect(hpOf(hero)).toBe(20);
  });

  it('goes off in passing where it was told to', () => {
    trapAt(5, 5, { moment: 'enter' });
    const hero = heroWith(20);

    service.walked(hero, grid(), [at(4, 5), at(5, 5), at(6, 5)]);

    expect(hpOf(hero)).toBe(17);
  });

  it('goes off for every cell of it that is stepped on, so wading it costs the wading', () => {
    trapAt(5, 5, { moment: 'enter', width: 3, height: 3 });
    const hero = heroWith(20);

    const fired = service.walked(hero, grid(), [at(4, 5), at(5, 5), at(6, 5), at(7, 5)]);

    expect(fired.length).toBe(3);
    expect(hpOf(hero)).toBe(11);
  });

  it('goes off once for a walk across it where one go is all it had', () => {
    trapAt(5, 5, { moment: 'enter', width: 3, height: 3, once: true });
    const hero = heroWith(20);

    const fired = service.walked(hero, grid(), [at(4, 5), at(5, 5), at(6, 5), at(7, 5)]);

    expect(fired.length).toBe(1);
    expect(hpOf(hero)).toBe(17);
  });

  it('gives itself away by being seen where that is what going off was to do', () => {
    const trap = trapAt(5, 5, { reveals: true });
    expect(trap.isShown).toBe(false);

    service.walked(heroWith(20), grid(), [at(4, 5), at(5, 5)]);

    expect(trap.isShown).toBe(true);
  });

  it('is found rather than repainted, so what was painted is still what it was', () => {
    const trap = trapAt(5, 5, { reveals: true });

    service.walked(heroWith(20), grid(), [at(4, 5), at(5, 5)]);

    expect(trap.found).toBe(true);
    expect(trap.open).toBe(false);
  });

  it('stays hidden where giving itself away was never asked of it', () => {
    const trap = trapAt(5, 5);

    service.walked(heroWith(20), grid(), [at(4, 5), at(5, 5)]);

    expect(trap.isShown).toBe(false);
  });

  it('holds its peace for a piece it was not pointed at', () => {
    trapAt(5, 5, { targets: 'pc' });
    const monster = heroWith(20);
    monster.isNpc = true;

    expect(service.walked(monster, grid(), [at(4, 5), at(5, 5)])).toEqual([]);
    expect(hpOf(monster)).toBe(20);
  });

  it('is spent once it has gone off, where it only ever had the one go', () => {
    const trap = trapAt(5, 5, { once: true });
    const hero = heroWith(20);

    service.walked(hero, grid(), [at(4, 5), at(5, 5)]);
    service.walked(hero, grid(), [at(4, 5), at(5, 5)]);

    expect(trap.spent).toBe(true);
    expect(hpOf(hero)).toBe(17);
  });

  it('goes off again and again where nothing said otherwise', () => {
    trapAt(5, 5);
    const hero = heroWith(20);

    service.walked(hero, grid(), [at(4, 5), at(5, 5)]);
    service.walked(hero, grid(), [at(4, 5), at(5, 5)]);

    expect(hpOf(hero)).toBe(14);
  });

  it('gives back rather than takes where the amount is written the other way', () => {
    trapAt(5, 5, { amount: '-5' });
    const hero = heroWith(20);
    DataElement.findElementByReference(hero.rootDataElement!, 'ライフ')!.currentValue = 10;

    service.walked(hero, grid(), [at(4, 5), at(5, 5)]);

    expect(hpOf(hero)).toBe(15);
  });

  it('gives nothing back past the full a resource was written with', () => {
    trapAt(5, 5, { amount: '-50' });
    const hero = heroWith(20);
    DataElement.findElementByReference(hero.rootDataElement!, 'ライフ')!.currentValue = 12;

    service.walked(hero, grid(), [at(4, 5), at(5, 5)]);

    expect(hpOf(hero)).toBe(20);
  });

  it('brings nothing down that is already past the full, as a resource set to go over it may be', () => {
    trapAt(5, 5, { amount: '-5' });
    const hero = heroWith(20);
    DataElement.findElementByReference(hero.rootDataElement!, 'ライフ')!.currentValue = 23;

    service.walked(hero, grid(), [at(4, 5), at(5, 5)]);

    expect(hpOf(hero)).toBe(23);
  });

  it('takes nothing from a piece that carries no such thing', () => {
    trapAt(5, 5, { element: 'マナ' });
    const hero = heroWith(20);

    const fired = service.walked(hero, grid(), [at(4, 5), at(5, 5)]);

    expect(fired[0].from).toBe('');
    expect(hpOf(hero)).toBe(20);
  });
});

describe('TriggerFireService and what the room is told', () => {
  let service: TriggerFireService;
  let table: GameTable;
  let chat: ChatMessageService;

  const grid = () => cellGridOf(table.width, table.height, GRID, GridType.SQUARE);
  const at = (col: number, row: number) => cellIndexOf(grid(), col, row);

  /** Says the key and the words put into it, so a line can be read without any translation. */
  const spell: TranslateFn = (key, params) => [key, ...Object.values(params ?? {}).map((held) => `${held}`)].join('|');

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS, { provide: TRANSLATE_FN, useValue: spell }] });
    table = new GameTable();
    table.width = 12;
    table.height = 12;
    table.gridSize = GRID;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    service = TestBed.inject(TriggerFireService);
    await service.fetchSpringAhead();
    chat = TestBed.inject(ChatMessageService);
    vi.spyOn(chat, 'sendSystemNotice').mockReturnValue(null);
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    vi.restoreAllMocks();
  });

  function trapAt(col: number, row: number, overrides: Partial<TableTrigger> = {}): TableTrigger {
    const trigger = new TableTrigger();
    trigger.col = col;
    trigger.row = row;
    trigger.name = '落とし穴';
    Object.assign(trigger, overrides);
    trigger.initialize();
    table.appendChild(trigger);
    return trigger;
  }

  function heroWith(hp: number): GameCharacter {
    const hero = GameCharacter.create('英雄', 1, '');
    const resource = DataElement.create('ライフ', hp, { type: DataElementType.NUMBER_RESOURCE, currentValue: hp });
    hero.detailDataElement!.appendChild(resource);
    return hero;
  }

  const notices = () => vi.mocked(chat.sendSystemNotice).mock.calls;
  const spoken = () =>
    notices().flatMap(([, text, options]) => (options?.secret ? [] : [decodeI18nMessage(text, spell)]));
  const kept = () =>
    notices().flatMap(([, text, options]) => (options?.secret ? [decodeI18nMessage(text, spell)] : []));

  it('says only that the ground was stepped on where it was given no line', () => {
    trapAt(5, 5);

    service.walked(heroWith(20), grid(), [at(4, 5), at(5, 5)]);

    expect(spoken()).toHaveLength(1);
    expect(spoken()[0]).toContain('trigger.sprang');
    expect(notices()[0][0]).toBe('trigger');
  });

  it('writes the line the ground was given in place of saying merely that it went off', () => {
    trapAt(5, 5, { say: '足元の石が沈んだ' });

    service.walked(heroWith(20), grid(), [at(4, 5), at(5, 5)]);

    expect(spoken()).toHaveLength(1);
    expect(spoken()[0]).toContain('足元の石が沈んだ');
    expect(spoken()[0]).not.toContain('trigger.sprang');
  });

  it('writes what it took on a line after the one it was given', () => {
    trapAt(5, 5, { say: '足元の石が沈んだ', element: 'ライフ', amount: '3' });

    service.walked(heroWith(20), grid(), [at(4, 5), at(5, 5)]);

    expect(spoken()).toHaveLength(2);
    expect(spoken()[0]).toContain('足元の石が沈んだ');
    expect(spoken()[1]).toContain('trigger.tookFrom');
  });

  it('ends what it took with what is left of it and its full', () => {
    trapAt(5, 5, { element: 'ライフ', amount: '3' });

    service.walked(heroWith(20), grid(), [at(4, 5), at(5, 5)]);

    expect(spoken()[0]).toContain('trigger.tookFrom');
    expect(spoken()[0]).toContain('trigger.leftOf|ライフ|17|20');
  });

  it('ends what it took with what is left alone where the resource has no full', () => {
    trapAt(5, 5, { element: 'ライフ', amount: '3' });
    const hero = GameCharacter.create('英雄', 1, '');
    hero.detailDataElement!.appendChild(
      DataElement.create('ライフ', '', { type: DataElementType.NUMBER_RESOURCE, currentValue: 10 })
    );

    service.walked(hero, grid(), [at(4, 5), at(5, 5)]);

    expect(spoken()[0]).toContain('trigger.leftOnly|ライフ|7');
  });

  it('says the line it was given for what it took in place of its own, the words in braces filled in', () => {
    trapAt(5, 5, { element: 'ライフ', amount: '3', tookSay: '{コマ}は{リソース}を{量}失った（残り{残り}/{最大}）' });

    service.walked(heroWith(20), grid(), [at(4, 5), at(5, 5)]);

    expect(spoken()).toEqual(['英雄はライフを3失った（残り17/20）']);
  });

  it('says the line of the first of its results that the piece now passes, and of no other', () => {
    trapAt(5, 5, {
      element: 'ライフ',
      amount: '3',
      rules: JSON.stringify({
        results: [
          { subject: 'left', compare: 'le', value: 0, say: '{コマ}は倒れた' },
          { subject: 'left', compare: 'le', value: 10, say: '重傷' },
        ],
      }),
    });

    service.walked(heroWith(2), grid(), [at(4, 5), at(5, 5)]);

    expect(spoken()).toHaveLength(2);
    expect(spoken()[1]).toBe('英雄は倒れた');
  });

  it('says nothing more where none of its results holds', () => {
    trapAt(5, 5, {
      element: 'ライフ',
      amount: '3',
      rules: JSON.stringify({ results: [{ subject: 'left', compare: 'le', value: 0, say: '倒れた' }] }),
    });

    service.walked(heroWith(20), grid(), [at(4, 5), at(5, 5)]);

    expect(spoken()).toHaveLength(1);
  });

  it('does nothing to a piece it does not go off under, and says the line it was given for that', () => {
    const notFlying = JSON.stringify({
      conditions: [{ kind: 'moveMode', mode: 'fly', not: true }],
      unmetSay: '{コマ}は宙を舞って罠を越えた',
    });
    const trap = trapAt(5, 5, { element: 'ライフ', amount: '3', repeat: 'once', rules: notFlying });
    const flier = heroWith(20);
    flier.moveMode = 'fly';

    const firings = service.walked(flier, grid(), [at(4, 5), at(5, 5)]);

    expect(firings).toEqual([]);
    expect(spoken()).toEqual(['英雄は宙を舞って罠を越えた']);
    expect(Number(DataElement.findElementByReference(flier.rootDataElement!, 'ライフ')!.currentValue)).toBe(20);
    expect(trap.hasGoFor(flier.identifier, -1)).toBe(true);
  });

  it('goes off under a piece that meets what it asks', () => {
    const notFlying = JSON.stringify({ conditions: [{ kind: 'moveMode', mode: 'fly', not: true }] });
    trapAt(5, 5, { element: 'ライフ', amount: '3', rules: notFlying });
    const walker = heroWith(20);

    service.walked(walker, grid(), [at(4, 5), at(5, 5)]);

    expect(Number(DataElement.findElementByReference(walker.rootDataElement!, 'ライフ')!.currentValue)).toBe(17);
  });

  it('weighs a flag of the room before it goes off', () => {
    const keyed = JSON.stringify({ conditions: [{ kind: 'flag', name: '警報', compare: 'ge', value: 1 }] });
    trapAt(5, 5, { element: 'ライフ', amount: '3', rules: keyed });
    const walker = heroWith(20);

    service.walked(walker, grid(), [at(4, 5), at(5, 5)]);
    TestBed.inject(SwitchFlagService).change('警報', 'set', 1);
    service.walked(walker, grid(), [at(4, 5), at(5, 5)]);

    expect(Number(DataElement.findElementByReference(walker.rootDataElement!, 'ライフ')!.currentValue)).toBe(17);
  });

  it('says the formula it threw, filled in from the sheet, and what it came to', () => {
    trapAt(5, 5, { checkRoll: '2d6+{敏捷}', checkTarget: '10' });
    const hero = heroWith(20);
    hero.detailDataElement!.appendChild(DataElement.create('敏捷', 3, {}));
    vi.spyOn(Math, 'random').mockReturnValue(0.5);

    service.walked(hero, grid(), [at(4, 5), at(5, 5)]);

    expect(spoken()[0]).toContain('trigger.rolled|落とし穴|英雄|feature.tabletop.trigger.rolledFormula|2d6+3|11|10');
  });

  it('tells the master alone of a name the piece’s sheet holds nothing under, read as nought', () => {
    trapAt(5, 5, { element: 'ライフ', amount: '3+{重さ}' });
    const hero = heroWith(20);

    service.walked(hero, grid(), [at(4, 5), at(5, 5)]);

    expect(kept()).toEqual([expect.stringContaining('trigger.missingValue|落とし穴|英雄|{重さ}')]);
    expect(Number(DataElement.findElementByReference(hero.rootDataElement!, 'ライフ')!.currentValue)).toBe(17);
  });

  it('takes what the piece’s sheet takes off the damage, never below nought, and says so', () => {
    trapAt(5, 5, { element: 'ライフ', amount: '3', rules: JSON.stringify({ reduce: '防護点' }) });
    const hero = heroWith(20);
    hero.detailDataElement!.appendChild(DataElement.create('防護点', 4, {}));

    service.walked(hero, grid(), [at(4, 5), at(5, 5)]);

    expect(Number(DataElement.findElementByReference(hero.rootDataElement!, 'ライフ')!.currentValue)).toBe(20);
    expect(spoken()[0]).toContain('trigger.tookFrom|落とし穴|英雄|0|ライフ');
    expect(spoken()[0]).toContain('trigger.reducedBy|4');
  });

  it('takes a number off the damage, and nothing off what it gives back', () => {
    const hurt = heroWith(20);
    trapAt(5, 5, { element: 'ライフ', amount: '5', rules: JSON.stringify({ reduce: '2' }) });
    service.walked(hurt, grid(), [at(4, 5), at(5, 5)]);
    expect(Number(DataElement.findElementByReference(hurt.rootDataElement!, 'ライフ')!.currentValue)).toBe(17);

    const healed = heroWith(20);
    DataElement.findElementByReference(healed.rootDataElement!, 'ライフ')!.currentValue = 10;
    trapAt(6, 6, { element: 'ライフ', amount: '-5', rules: JSON.stringify({ reduce: '2' }) });
    service.walked(healed, grid(), [at(5, 6), at(6, 6)]);
    expect(Number(DataElement.findElementByReference(healed.rootDataElement!, 'ライフ')!.currentValue)).toBe(15);
  });

  it('does not stop a name in the amount below nought, as it does what is taken off', () => {
    trapAt(5, 5, { element: 'ライフ', amount: '3-{防護点}' });
    const hero = heroWith(20);
    DataElement.findElementByReference(hero.rootDataElement!, 'ライフ')!.currentValue = 10;
    hero.detailDataElement!.appendChild(DataElement.create('防護点', 4, {}));

    service.walked(hero, grid(), [at(4, 5), at(5, 5)]);

    expect(Number(DataElement.findElementByReference(hero.rootDataElement!, 'ライフ')!.currentValue)).toBe(11);
  });

  it('keeps every line of a quiet trap back from the room', () => {
    trapAt(5, 5, { say: '糸が張ってある', silent: true, element: 'ライフ', amount: '3' });

    service.walked(heroWith(20), grid(), [at(4, 5), at(5, 5)]);

    expect(spoken()).toHaveLength(0);
    expect(kept()).toHaveLength(2);
  });

  it('sends a quiet line from nobody, so the seat that sprang it cannot read it either', () => {
    trapAt(5, 5, { silent: true });

    service.walked(heroWith(20), grid(), [at(4, 5), at(5, 5)]);

    expect(notices()[0][2]).toEqual({ secret: true });
  });

  it('takes what it takes whether or not anybody is told', () => {
    vi.mocked(chat.sendSystemNotice).mockImplementation(() => {
      throw new Error('no chat tab yet');
    });
    trapAt(5, 5, { element: 'ライフ', amount: '3' });
    const hero = heroWith(20);

    service.walked(hero, grid(), [at(4, 5), at(5, 5)]);

    expect(Number(DataElement.findElementByReference(hero.rootDataElement!, 'ライフ')!.currentValue)).toBe(17);
  });
});

describe('TriggerFireService and the roll it asks the dice bot for', () => {
  let service: TriggerFireService;
  let table: GameTable;
  let chat: ChatMessageService;
  let roll: ReturnType<typeof vi.fn>;
  let answer: (outcome: TriggerRollOutcome) => void;

  const grid = () => cellGridOf(table.width, table.height, GRID, GridType.SQUARE);
  const at = (col: number, row: number) => cellIndexOf(grid(), col, row);
  const spell: TranslateFn = (key, params) => [key, ...Object.values(params ?? {}).map((held) => `${held}`)].join('|');

  beforeEach(async () => {
    roll = vi.fn(
      () =>
        new Promise<TriggerRollOutcome>((resolve) => {
          answer = resolve;
        })
    );
    TestBed.configureTestingModule({
      providers: [
        ...TEST_PROVIDERS,
        { provide: TRANSLATE_FN, useValue: spell },
        { provide: TriggerRollService, useValue: { roll } },
      ],
    });
    table = new GameTable();
    table.width = 12;
    table.height = 12;
    table.gridSize = GRID;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    service = TestBed.inject(TriggerFireService);
    await service.fetchSpringAhead();
    chat = TestBed.inject(ChatMessageService);
    vi.spyOn(chat, 'sendSystemNotice').mockReturnValue(null);
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    vi.restoreAllMocks();
  });

  function trapAt(overrides: Partial<TableTrigger>): TableTrigger {
    const trigger = new TableTrigger();
    trigger.col = 5;
    trigger.row = 5;
    trigger.name = '毒の針';
    trigger.element = 'ライフ';
    trigger.amount = '10';
    trigger.passAmount = 'half';
    trigger.check = '2d6+{敏捷}>=10';
    Object.assign(trigger, overrides);
    trigger.initialize();
    table.appendChild(trigger);
    return trigger;
  }

  function hero(): GameCharacter {
    const piece = GameCharacter.create('英雄', 1, '');
    piece.detailDataElement!.appendChild(
      DataElement.create('ライフ', 20, { type: DataElementType.NUMBER_RESOURCE, currentValue: 20 })
    );
    return piece;
  }

  const hpOf = (piece: GameCharacter) =>
    Number(DataElement.findElementByReference(piece.rootDataElement!, 'ライフ')!.currentValue);
  const lines = (secret: boolean) =>
    vi
      .mocked(chat.sendSystemNotice)
      .mock.calls.flatMap(([, text, options]) =>
        !!options?.secret === secret ? [decodeI18nMessage(text, spell)] : []
      );
  const walkOn = (piece: GameCharacter) => service.walked(piece, grid(), [at(4, 5), at(5, 5)]);

  it('rolls the line as the piece and leaves the resource alone until the dice are in', () => {
    trapAt({});
    const piece = hero();

    walkOn(piece);

    expect(roll).toHaveBeenCalledWith(piece, '2d6+{敏捷}>=10');
    expect(hpOf(piece)).toBe(20);
  });

  it('asks for nothing and does not say it was walked into while the dice are rolled', () => {
    trapAt({ element: '' });

    walkOn(hero());

    expect(lines(false)).toEqual([]);
  });

  it('takes what is taken where the roll is made, and says so once the dice are in', async () => {
    trapAt({});
    const piece = hero();
    walkOn(piece);

    answer('made');

    await vi.waitFor(() => expect(hpOf(piece)).toBe(15));
    expect(lines(false)).toEqual([expect.stringContaining('trigger.tookFrom|毒の針|英雄|5|ライフ')]);
  });

  it('takes the whole of it where the roll is missed', async () => {
    trapAt({});
    const piece = hero();
    walkOn(piece);

    answer('missed');

    await vi.waitFor(() => expect(hpOf(piece)).toBe(10));
  });

  it('takes the whole of it where nothing answers, telling the master alone', async () => {
    trapAt({});
    const piece = hero();
    walkOn(piece);

    answer('unanswered');

    await vi.waitFor(() => expect(hpOf(piece)).toBe(10));
    expect(lines(true)).toEqual([expect.stringContaining('trigger.unanswered|毒の針|英雄')]);
  });

  it('asks for the roll in words where the dice bot does not roll the line after all', async () => {
    trapAt({ check: 'DEX' });
    const piece = hero();
    walkOn(piece);

    answer('unrolled');

    await vi.waitFor(() => expect(hpOf(piece)).toBe(10));
    expect(lines(false)[0]).toContain('trigger.asks|毒の針|英雄|DEX');
  });

  it('rolls in secret for quiet ground', () => {
    trapAt({ silent: true });

    walkOn(hero());

    expect(roll).toHaveBeenCalledWith(expect.anything(), 'S2d6+{敏捷}>=10');
  });

  it('asks at once, and rolls nothing, for words no dice bot rolls', () => {
    trapAt({ check: '敏捷' });
    const piece = hero();

    walkOn(piece);

    expect(roll).not.toHaveBeenCalled();
    expect(hpOf(piece)).toBe(10);
    expect(lines(false)[0]).toContain('trigger.asks|毒の針|英雄|敏捷');
  });

  it('does nothing, and tells nobody anything, for a piece gone from the room by the time the dice are in', async () => {
    trapAt({});
    const piece = hero();
    walkOn(piece);
    piece.destroy();

    answer('unanswered');
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(lines(true)).toEqual([]);
  });
});

describe('TriggerFireService and the state it leaves a piece in', () => {
  let service: TriggerFireService;
  let ailments: StatusAilmentService;
  let table: GameTable;

  const grid = () => cellGridOf(table.width, table.height, GRID, GridType.SQUARE);
  const at = (col: number, row: number) => cellIndexOf(grid(), col, row);

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    table = new GameTable();
    table.width = 12;
    table.height = 12;
    table.gridSize = GRID;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    service = TestBed.inject(TriggerFireService);
    await service.fetchSpringAhead();
    ailments = TestBed.inject(StatusAilmentService);
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  function trapAt(col: number, row: number, overrides: Partial<TableTrigger> = {}): TableTrigger {
    const trigger = new TableTrigger();
    trigger.col = col;
    trigger.row = row;
    Object.assign(trigger, overrides);
    trigger.initialize();
    table.appendChild(trigger);
    return trigger;
  }

  const walkOnto = (piece: GameCharacter) => service.walked(piece, grid(), [at(4, 5), at(5, 5)]);
  const hero = () => GameCharacter.create('英雄', 1, '');
  const buffOf = (piece: GameCharacter, name: string) => piece.buffs.find(name);

  it('leaves a piece in no state at all where the ground names none', () => {
    trapAt(5, 5);
    const piece = hero();

    walkOnto(piece);

    expect(piece.buffs.find('毒')).toBeFalsy();
  });

  it('leaves a piece in the state the ground names', () => {
    trapAt(5, 5, { ailment: '毒' });
    const piece = hero();

    walkOnto(piece);

    expect(buffOf(piece, '毒')).toBeTruthy();
  });

  it('leaves it as the room keeps it, so one poison is every poison', () => {
    ailments.save([
      { ...newStatusAilment('毒'), color: 'red', icon: '☠', rounds: 4, timing: 'roundEnd', effect: '継続 2' },
    ]);
    trapAt(5, 5, { ailment: '毒' });
    const piece = hero();

    walkOnto(piece);

    expect(Number(buffOf(piece, '毒')!.value)).toBe(4);
  });

  it('holds it as long as the ground says, over what the room keeps', () => {
    ailments.save([{ ...newStatusAilment('毒'), rounds: 4 }]);
    trapAt(5, 5, { ailment: '毒', ailmentRounds: 9 });
    const piece = hero();

    walkOnto(piece);

    expect(Number(buffOf(piece, '毒')!.value)).toBe(9);
  });

  it('leaves a piece in a state the room has never heard of, as a plain mark', () => {
    trapAt(5, 5, { ailment: '呪い' });
    const piece = hero();

    walkOnto(piece);

    expect(buffOf(piece, '呪い')).toBeTruthy();
  });

  it('leaves nothing on a piece the ground has nothing to say to', () => {
    trapAt(5, 5, { ailment: '毒', targets: 'npc' });
    const piece = hero();

    walkOnto(piece);

    expect(piece.buffs.find('毒')).toBeFalsy();
  });
});

describe('TriggerFireService and the roll it asks for', () => {
  let service: TriggerFireService;
  let table: GameTable;
  let chat: ChatMessageService;

  const grid = () => cellGridOf(table.width, table.height, GRID, GridType.SQUARE);
  const at = (col: number, row: number) => cellIndexOf(grid(), col, row);
  const spell: TranslateFn = (key, params) => [key, ...Object.values(params ?? {}).map((held) => `${held}`)].join('|');

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS, { provide: TRANSLATE_FN, useValue: spell }] });
    table = new GameTable();
    table.width = 12;
    table.height = 12;
    table.gridSize = GRID;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    service = TestBed.inject(TriggerFireService);
    await service.fetchSpringAhead();
    chat = TestBed.inject(ChatMessageService);
    vi.spyOn(chat, 'sendSystemNotice').mockReturnValue(null);
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    vi.restoreAllMocks();
  });

  function trapAt(overrides: Partial<TableTrigger>): void {
    const trigger = new TableTrigger();
    trigger.col = 5;
    trigger.row = 5;
    Object.assign(trigger, overrides);
    trigger.initialize();
    table.appendChild(trigger);
  }

  const spoken = () => vi.mocked(chat.sendSystemNotice).mock.calls.map((call) => decodeI18nMessage(call[1], spell));
  const walkOn = () => service.walked(GameCharacter.create('英雄', 1, ''), grid(), [at(4, 5), at(5, 5)]);

  it('asks for nothing where the ground wants no roll', () => {
    trapAt({});

    walkOn();

    expect(spoken().some((line) => line.includes('trigger.asks'))).toBe(false);
  });

  it('asks for the roll the ground wants, with the number it has to reach', () => {
    trapAt({ check: '敏捷', checkTarget: '15' });

    walkOn();

    const asked = spoken().find((line) => line.includes('trigger.asksFor'))!;
    expect(asked).toContain('敏捷');
    expect(asked).toContain('15');
  });

  it('asks for the roll without a number where the ground names none', () => {
    trapAt({ check: '生命抵抗' });

    walkOn();

    expect(spoken().some((line) => line.includes('trigger.asks|'))).toBe(true);
    expect(spoken().some((line) => line.includes('trigger.asksFor'))).toBe(false);
  });

  it('asks before it says what was taken, so the table reads the roll first', () => {
    trapAt({ check: '敏捷', checkTarget: '15', element: 'ライフ', amount: '3' });

    walkOn();

    expect(spoken()[0]).toContain('trigger.asksFor');
  });
});

describe('TriggerFireService and what is heard and seen', () => {
  let service: TriggerFireService;
  let cutIns: CutInService;
  let table: GameTable;

  const grid = () => cellGridOf(table.width, table.height, GRID, GridType.SQUARE);
  const at = (col: number, row: number) => cellIndexOf(grid(), col, row);

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    table = new GameTable();
    table.width = 12;
    table.height = 12;
    table.gridSize = GRID;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    service = TestBed.inject(TriggerFireService);
    await service.fetchSpringAhead();
    cutIns = TestBed.inject(CutInService);
    vi.spyOn(cutIns, 'launch').mockReturnValue(true);
    vi.spyOn(SoundEffect, 'play').mockImplementation(() => undefined);
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    vi.restoreAllMocks();
  });

  function trapAt(overrides: Partial<TableTrigger>): void {
    const trigger = new TableTrigger();
    trigger.col = 5;
    trigger.row = 5;
    Object.assign(trigger, overrides);
    trigger.initialize();
    table.appendChild(trigger);
  }

  function cutInNamed(name: string): CutIn {
    const cutIn = new CutIn();
    cutIn.name = name;
    cutIn.initialize();
    return cutIn;
  }

  const walkOn = () => service.walked(GameCharacter.create('英雄', 1, ''), grid(), [at(4, 5), at(5, 5)]);

  it('makes no sound and shows nothing where the ground names neither', () => {
    trapAt({});

    walkOn();

    expect(SoundEffect.play).not.toHaveBeenCalled();
    expect(cutIns.launch).not.toHaveBeenCalled();
  });

  it('plays the cut-in the ground names', () => {
    const shown = cutInNamed('落とし穴');
    trapAt({ cutIn: '落とし穴' });

    walkOn();

    expect(cutIns.launch).toHaveBeenCalledWith(shown);
  });

  it('plays nothing for a name the room answers to twice, since neither is meant', () => {
    cutInNamed('罠');
    cutInNamed('罠');
    trapAt({ cutIn: '罠' });

    walkOn();

    expect(cutIns.launch).not.toHaveBeenCalled();
  });

  it('plays nothing for a name the room does not answer to at all', () => {
    trapAt({ cutIn: '無い' });

    walkOn();

    expect(cutIns.launch).not.toHaveBeenCalled();
  });

  it('plays the cut-in of a result where the piece is left at nought or below, and not otherwise', () => {
    const fallen = cutInNamed('戦闘不能');
    trapAt({
      element: 'ライフ',
      amount: '3',
      rules: JSON.stringify({ results: [{ subject: 'left', compare: 'le', value: 0, cutIn: '戦闘不能' }] }),
    });
    const piece = (hp: number) => {
      const hero = GameCharacter.create('英雄', 1, '');
      hero.detailDataElement!.appendChild(
        DataElement.create('ライフ', hp, { type: DataElementType.NUMBER_RESOURCE, currentValue: hp })
      );
      return hero;
    };

    service.walked(piece(4), grid(), [at(4, 5), at(5, 5)]);
    expect(cutIns.launch).not.toHaveBeenCalled();

    service.walked(piece(3), grid(), [at(4, 5), at(5, 5)]);
    expect(cutIns.launch).toHaveBeenCalledWith(fallen);
  });

  it('shows the cut-in even where the sound is one the room has not got', () => {
    cutInNamed('落とし穴');
    trapAt({ sound: '無い', cutIn: '落とし穴' });

    walkOn();

    expect(SoundEffect.play).not.toHaveBeenCalled();
    expect(cutIns.launch).toHaveBeenCalled();
  });
});

describe('TriggerFireService and the ground that carries a piece away', () => {
  let service: TriggerFireService;
  let table: GameTable;

  const grid = () => cellGridOf(table.width, table.height, GRID, GridType.SQUARE);
  const at = (col: number, row: number) => cellIndexOf(grid(), col, row);

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    table = new GameTable();
    table.width = 12;
    table.height = 12;
    table.gridSize = GRID;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    service = TestBed.inject(TriggerFireService);
    await service.fetchSpringAhead();
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  function pitAt(col: number, row: number, overrides: Partial<TableTrigger> = {}): TableTrigger {
    const trigger = new TableTrigger();
    trigger.col = col;
    trigger.row = row;
    trigger.warps = true;
    trigger.warpCol = 1;
    trigger.warpRow = 1;
    Object.assign(trigger, overrides);
    trigger.initialize();
    table.appendChild(trigger);
    return trigger;
  }

  function heroAt(col: number, row: number): GameCharacter {
    const piece = GameCharacter.create('英雄', 1, '');
    piece.location = { name: 'table', x: col * GRID, y: row * GRID };
    return piece;
  }

  const cellOf = (piece: GameCharacter) => pieceCellOf(grid(), piece, GRID);

  it('carries a piece whose walk ends on it', () => {
    pitAt(5, 5);
    const piece = heroAt(4, 5);

    service.walked(piece, grid(), [at(4, 5), at(5, 5)]);

    expect(cellOf(piece)).toBe(at(1, 1));
  });

  it('leaves a piece that only passes over it where the walk was going', () => {
    pitAt(5, 5, { moment: 'enter' });
    const piece = heroAt(4, 5);

    service.walked(piece, grid(), [at(4, 5), at(5, 5), at(6, 5)]);

    expect(cellOf(piece)).toBe(at(4, 5));
  });

  it('carries nobody where the ground was not told to', () => {
    pitAt(5, 5, { warps: false });
    const piece = heroAt(4, 5);

    service.walked(piece, grid(), [at(4, 5), at(5, 5)]);

    expect(cellOf(piece)).toBe(at(4, 5));
  });

  it('carries nobody off the edge of the board', () => {
    pitAt(5, 5, { warpCol: 40, warpRow: 40 });
    const piece = heroAt(4, 5);

    service.walked(piece, grid(), [at(4, 5), at(5, 5)]);

    expect(cellOf(piece)).toBe(at(4, 5));
  });

  it('does not set off the ground it lands on during that same walk', () => {
    pitAt(5, 5, { warpCol: 8, warpRow: 8 });
    const second = pitAt(8, 8, { warpCol: 1, warpRow: 1 });
    const piece = heroAt(4, 5);

    service.walked(piece, grid(), [at(4, 5), at(5, 5)]);

    expect(cellOf(piece)).toBe(at(8, 8));
    expect(second.warps).toBe(true);
  });

  describe('and the height it sets the piece down at', () => {
    function blockAt(col: number, row: number, height: number): Terrain {
      const block = Terrain.create('台', 1, 1, height, '', '');
      block.location.x = col * GRID;
      block.location.y = row * GRID;
      table.appendChild(block);
      return block;
    }

    it('sets the piece on top of what stands where it lands', () => {
      blockAt(1, 1, 2);
      pitAt(5, 5);
      const piece = heroAt(4, 5);

      service.walked(piece, grid(), [at(4, 5), at(5, 5)]);

      expect(cellOf(piece)).toBe(at(1, 1));
      expect(piece.posZ).toBe(2 * GRID);
    });

    it('sets the piece down at the height it was told, in cells, whatever stands there', () => {
      blockAt(1, 1, 2);
      pitAt(5, 5, { warpHeight: '0.5' });
      const piece = heroAt(4, 5);

      service.walked(piece, grid(), [at(4, 5), at(5, 5)]);

      expect(piece.posZ).toBe(0.5 * GRID);
    });

    it('brings a piece carried off a height down to the floor where nothing stands', () => {
      pitAt(5, 5);
      const piece = heroAt(4, 5);
      piece.posZ = 3 * GRID;

      service.walked(piece, grid(), [at(4, 5), at(5, 5)]);

      expect(piece.posZ).toBe(0);
    });

    it('sets a piece already on the cell it is carried to on top of what stands there', () => {
      blockAt(6, 6, 1);
      const piece = heroAt(6, 6);

      service.carryTo(piece, 6, 6, table);

      expect(piece.posZ).toBe(GRID);
    });
  });

  it('carries a piece three cells across just as it carries one across the board', () => {
    pitAt(5, 5, { warpCol: 2, warpRow: 9 });
    const piece = heroAt(4, 5);

    service.walked(piece, grid(), [at(4, 5), at(5, 5)]);

    expect(cellOf(piece)).toBe(at(2, 9));
  });

  describe('opening onto another table', () => {
    function floorBelow(gridSize = GRID): GameTable {
      const below = new GameTable();
      below.name = '地下 1 階';
      below.width = 12;
      below.height = 12;
      below.gridSize = gridSize;
      below.initialize();
      return below;
    }

    it('carries the room down with the piece', () => {
      const below = floorBelow();
      pitAt(5, 5, { warpCol: 2, warpRow: 9, warpTable: below.identifier });
      const piece = heroAt(4, 5);

      service.walked(piece, grid(), [at(4, 5), at(5, 5)]);

      expect(TableSelecter.instance.viewTableIdentifier).toBe(below.identifier);
      expect(pieceCellOf(cellGridOf(below.width, below.height, GRID, GridType.SQUARE), piece, GRID)).toBe(
        cellIndexOf(cellGridOf(below.width, below.height, GRID, GridType.SQUARE), 2, 9)
      );
    });

    it('sets the piece down by the cells of the table it lands on, not the one it fell from', () => {
      const below = floorBelow(80);
      pitAt(5, 5, { warpCol: 2, warpRow: 9, warpTable: below.identifier });
      const piece = heroAt(4, 5);

      service.walked(piece, grid(), [at(4, 5), at(5, 5)]);

      const landing = cellGridOf(below.width, below.height, 80, GridType.SQUARE);
      expect(pieceCellOf(landing, piece, 80)).toBe(cellIndexOf(landing, 2, 9));
    });

    it('puts on the music of the table the room is carried down to', () => {
      const below = floorBelow();
      pitAt(5, 5, { warpCol: 2, warpRow: 9, warpTable: below.identifier });
      const music = vi.spyOn(TestBed.inject(TableBgmService), 'playFor').mockImplementation(() => undefined);

      service.walked(heroAt(4, 5), grid(), [at(4, 5), at(5, 5)]);

      expect(music).toHaveBeenCalledWith(below);
    });

    it('leaves the room where it is where the ground names no table', () => {
      pitAt(5, 5, { warpCol: 2, warpRow: 9 });
      const piece = heroAt(4, 5);

      service.walked(piece, grid(), [at(4, 5), at(5, 5)]);

      expect(TableSelecter.instance.viewTableIdentifier).toBe(table.identifier);
    });

    it('opens onto the table it lies on where the one it names is not in this room', () => {
      pitAt(5, 5, { warpCol: 2, warpRow: 9, warpTable: 'a-table-from-another-room' });
      const piece = heroAt(4, 5);

      service.walked(piece, grid(), [at(4, 5), at(5, 5)]);

      expect(TableSelecter.instance.viewTableIdentifier).toBe(table.identifier);
      expect(cellOf(piece)).toBe(at(2, 9));
    });
  });
});

describe('TriggerFireService and the ground a turn brings round', () => {
  let service: TriggerFireService;
  let table: GameTable;

  const grid = () => cellGridOf(table.width, table.height, GRID, GridType.SQUARE);
  const at = (col: number, row: number) => cellIndexOf(grid(), col, row);

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    table = new GameTable();
    table.width = 12;
    table.height = 12;
    table.gridSize = GRID;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    service = TestBed.inject(TriggerFireService);
    await service.fetchSpringAhead();
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  function fireAt(col: number, row: number, moment: TriggerMoment): void {
    const trigger = new TableTrigger();
    trigger.col = col;
    trigger.row = row;
    trigger.moment = moment;
    trigger.element = 'ライフ';
    trigger.amount = '3';
    trigger.initialize();
    table.appendChild(trigger);
  }

  function heroAt(col: number, row: number, hp = 20): GameCharacter {
    const piece = GameCharacter.create('英雄', 1, '');
    piece.location = { name: 'table', x: col * GRID, y: row * GRID };
    const resource = DataElement.create('ライフ', hp, { type: DataElementType.NUMBER_RESOURCE, currentValue: hp });
    piece.detailDataElement!.appendChild(resource);
    return piece;
  }

  const hpOf = (piece: GameCharacter) =>
    Number(DataElement.findElementByReference(piece.rootDataElement!, 'ライフ')!.currentValue);

  it('burns a piece standing in it as its turn opens', () => {
    fireAt(5, 5, 'turnStart');
    const piece = heroAt(5, 5);

    service.standingOn(piece, 'turnStart');

    expect(hpOf(piece)).toBe(17);
  });

  it('leaves a piece standing somewhere else alone', () => {
    fireAt(5, 5, 'turnStart');
    const piece = heroAt(2, 2);

    service.standingOn(piece, 'turnStart');

    expect(hpOf(piece)).toBe(20);
  });

  it('tells the opening of a turn from the closing of one', () => {
    fireAt(5, 5, 'turnEnd');
    const piece = heroAt(5, 5);

    service.standingOn(piece, 'turnStart');

    expect(hpOf(piece)).toBe(20);
  });

  it('leaves ground that answers to walking alone when a turn comes round', () => {
    fireAt(5, 5, 'stop');
    const piece = heroAt(5, 5);

    service.standingOn(piece, 'turnStart');
    service.standingOn(piece, 'turnEnd');

    expect(hpOf(piece)).toBe(20);
  });

  it('leaves ground that answers to the round alone when a piece merely walks over it', () => {
    fireAt(5, 5, 'turnStart');
    const piece = heroAt(4, 5);

    service.walked(piece, grid(), [at(4, 5), at(5, 5)]);

    expect(hpOf(piece)).toBe(20);
  });

  it('burns a piece standing in it every turn, since standing is not crossing', () => {
    fireAt(5, 5, 'turnStart');
    const piece = heroAt(5, 5);

    service.standingOn(piece, 'turnStart');
    service.standingOn(piece, 'turnStart');

    expect(hpOf(piece)).toBe(14);
  });
});

describe('TriggerFireService and how often ground has another go', () => {
  let service: TriggerFireService;
  let table: GameTable;
  let turnState: TurnState;

  const grid = () => cellGridOf(table.width, table.height, GRID, GridType.SQUARE);
  const at = (col: number, row: number) => cellIndexOf(grid(), col, row);

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    table = new GameTable();
    table.width = 12;
    table.height = 12;
    table.gridSize = GRID;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    turnState = TurnState.instance;
    turnState.round = 1;
    service = TestBed.inject(TriggerFireService);
    await service.fetchSpringAhead();
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  function swampAt(repeat: string): void {
    const trigger = new TableTrigger();
    trigger.col = 5;
    trigger.row = 5;
    trigger.repeat = repeat;
    trigger.element = 'ライフ';
    trigger.amount = '3';
    trigger.initialize();
    table.appendChild(trigger);
  }

  function heroWith(hp = 20): GameCharacter {
    const piece = GameCharacter.create('英雄', 1, '');
    const resource = DataElement.create('ライフ', hp, { type: DataElementType.NUMBER_RESOURCE, currentValue: hp });
    piece.detailDataElement!.appendChild(resource);
    return piece;
  }

  const hpOf = (piece: GameCharacter) =>
    Number(DataElement.findElementByReference(piece.rootDataElement!, 'ライフ')!.currentValue);
  const wadeIn = (piece: GameCharacter) => service.walked(piece, grid(), [at(4, 5), at(5, 5)]);

  it('takes from every piece that wades in, where it has one go apiece', () => {
    swampAt('oncePerPiece');
    const first = heroWith();
    const second = heroWith();

    wadeIn(first);
    wadeIn(second);

    expect(hpOf(first)).toBe(17);
    expect(hpOf(second)).toBe(17);
  });

  it('takes from the same piece once and no more, where it has one go apiece', () => {
    swampAt('oncePerPiece');
    const piece = heroWith();

    wadeIn(piece);
    wadeIn(piece);

    expect(hpOf(piece)).toBe(17);
  });

  it('is spent by whoever reaches it first, where it has one go at all', () => {
    swampAt('once');
    const first = heroWith();
    const second = heroWith();

    wadeIn(first);
    wadeIn(second);

    expect(hpOf(first)).toBe(17);
    expect(hpOf(second)).toBe(20);
  });

  it('comes round again with the round, where it has one go a round', () => {
    swampAt('oncePerRound');
    const piece = heroWith();

    wadeIn(piece);
    wadeIn(piece);
    turnState.round = 2;
    wadeIn(piece);

    expect(hpOf(piece)).toBe(14);
  });

  it('takes as often as it is walked into where nothing was said', () => {
    swampAt('');
    const piece = heroWith();

    wadeIn(piece);
    wadeIn(piece);

    expect(hpOf(piece)).toBe(14);
  });
});

describe('TriggerFireService before what sets ground off has been fetched', () => {
  let service: TriggerFireService;
  let table: GameTable;

  const grid = () => cellGridOf(table.width, table.height, GRID, GridType.SQUARE);
  const at = (col: number, row: number) => cellIndexOf(grid(), col, row);
  const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    table = new GameTable();
    table.width = 12;
    table.height = 12;
    table.gridSize = GRID;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    service = TestBed.inject(TriggerFireService);
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  function heroWith(hp: number): GameCharacter {
    const hero = GameCharacter.create('英雄', 1, '');
    const resource = DataElement.create('ライフ', hp, { type: DataElementType.NUMBER_RESOURCE, currentValue: hp });
    hero.detailDataElement!.appendChild(resource);
    return hero;
  }

  function hpOf(piece: GameCharacter): number {
    return Number(DataElement.findElementByReference(piece.rootDataElement!, 'ライフ')!.currentValue);
  }

  it('springs ground walked into once it is fetched, telling each step of the walk after it, in order', async () => {
    const trap = new TableTrigger();
    trap.col = 5;
    trap.row = 5;
    trap.element = 'ライフ';
    trap.amount = '3';
    trap.moment = 'enter';
    trap.initialize();
    table.appendChild(trap);
    const hero = heroWith(20);
    const heard: unknown[] = [];
    const stop = pieceStepped$.subscribe((event) => heard.push({ cell: event.cell, hp: hpOf(hero) }));

    const answered = service.walked(hero, grid(), [at(4, 5), at(5, 5), at(6, 5)]);
    const meanwhile = { hp: hpOf(hero), heard: heard.length };
    await service.fetchSpringAhead();
    await settle();
    stop();

    expect(answered).toEqual([]);
    expect(meanwhile).toEqual({ hp: 20, heard: 0 });
    expect(heard).toEqual([
      { cell: at(5, 5), hp: 17 },
      { cell: at(6, 5), hp: 17 },
    ]);
  });

  it('tells a step at once where no ground over the cell would go off and nothing is waiting', () => {
    const hero = heroWith(20);
    const heard: number[] = [];
    const stop = pieceStepped$.subscribe((event) => heard.push(event.cell));

    service.walked(hero, grid(), [at(4, 5), at(5, 5)]);
    stop();

    expect(heard).toEqual([at(5, 5)]);
  });
});
