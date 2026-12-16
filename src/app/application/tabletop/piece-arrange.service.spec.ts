import { TestBed } from '@angular/core/testing';
import { ArrangeablePiecesService } from '@axe/application/tabletop/arrangeable-pieces.service';
import { PieceArrangeService } from '@axe/application/tabletop/piece-arrange.service';
import { GameCharacter } from '@axe/domain/character/game-character';
import { Party } from '@axe/domain/party/party';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { cellColRow, cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { pieceCellOf } from '@axe/domain/tabletop/move/piece-on-grid';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const GRID = 50;

describe('PieceArrangeService', () => {
  let service: PieceArrangeService;
  let arrangeable: ArrangeablePiecesService;
  let table: GameTable;
  const made: (Party | GameCharacter | Terrain)[] = [];
  const wasMe = PeerCursor.myCursor;
  const wasOrder = Config.instance.factionOrder;

  const seat = (role: PeerRole) => {
    PeerCursor.myCursor = {
      userId: 'me',
      role,
      isGameMaster: role === PeerRole.GameMaster,
    } as PeerCursor;
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    service = TestBed.inject(PieceArrangeService);
    arrangeable = TestBed.inject(ArrangeablePiecesService);
    table = new GameTable();
    table.width = 20;
    table.height = 20;
    table.gridSize = GRID;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    seat(PeerRole.GameMaster);
  });

  afterEach(() => {
    PeerCursor.myCursor = wasMe;
    Config.instance.factionOrder = wasOrder;
    for (const object of made.splice(0)) object.destroy();
    table.destroy();
  });

  const pressAt = (col: number, row: number) => ({ x: col * GRID + GRID / 2, y: row * GRID + GRID / 2, z: 0 });

  const pieceAt = (name: string, col: number, row: number, size = 1): GameCharacter => {
    const character = GameCharacter.create(name, size, '');
    character.location = { name: 'table', x: col * GRID, y: row * GRID };
    made.push(character);
    return character;
  };

  const makeParty = (name: string): Party => {
    const party = new Party();
    party.name = name;
    party.initialize();
    made.push(party);
    return party;
  };

  const grid = () => cellGridOf(table.width, table.height, table.gridSize, table.gridType);
  const cellOf = (character: GameCharacter) => {
    const { col, row } = cellColRow(grid(), pieceCellOf(grid(), character, GRID));
    return [col, row];
  };

  describe('lining up the pieces chosen', () => {
    it('lines them up from the cell pressed in the order they stand, and says how many', () => {
      const low = pieceAt('low', 3, 9);
      const right = pieceAt('right', 8, 1);
      const left = pieceAt('left', 1, 1);

      const outcome = service.arrangeAt(pressAt(5, 5), [low, right, left]);

      expect(outcome).toEqual({ moved: 3, left: 0 });
      expect([cellOf(left), cellOf(right), cellOf(low)]).toEqual([
        [5, 5],
        [6, 5],
        [7, 5],
      ]);
    });

    it('passes over a wall and a piece standing in the row', () => {
      const wall = Terrain.create('壁', 1, 1, 2, '', '');
      wall.location = { name: 'table', x: 6 * GRID, y: 5 * GRID };
      table.appendChild(wall);
      made.push(wall);
      pieceAt('bystander', 7, 5);
      const party = [pieceAt('a', 0, 0), pieceAt('b', 1, 0), pieceAt('c', 2, 0)];

      service.arrangeAt(pressAt(5, 5), party);

      expect(party.map(cellOf)).toEqual([
        [5, 5],
        [8, 5],
        [9, 5],
      ]);
    });

    it('sets them on the floor and brings along a rider with its mount', () => {
      const horse = pieceAt('horse', 0, 0);
      horse.mountable = '1';
      const rider = pieceAt('rider', 0, 0);
      rider.ridingOn = horse.identifier;
      rider.rideSeat = 'rider';
      const walker = pieceAt('walker', 3, 0);
      walker.posZ = 80;

      service.arrangeAt(pressAt(5, 5), [rider, walker]);

      expect(cellOf(horse)).toEqual([5, 5]);
      expect([rider.location.x, rider.location.y]).toEqual([horse.location.x, horse.location.y]);
      expect(cellOf(walker)).toEqual([6, 5]);
      expect(walker.posZ).toBe(0);
    });

    it('chooses only pieces on the floor that this seat may move', () => {
      const free = pieceAt('free', 0, 0);
      const locked = pieceAt('locked', 1, 0);
      locked.isLock = true;
      const hung = pieceAt('hung', 2, 0);
      hung.location = { name: 'table', x: 0, y: 0, surface: 'north-wall' };
      const away = pieceAt('away', 3, 0);
      away.setLocation('graveyard');
      const ids = [free, locked, hung, away, table].map((one) => one.identifier);

      expect(arrangeable.among(ids)).toEqual([free]);

      seat(PeerRole.Guest);
      expect(arrangeable.among(ids)).toEqual([]);
    });
  });

  describe('lining up the whole table', () => {
    it('puts each party in rows of its own in the order the sides are taken, then the rest, a row apart', () => {
      const first = makeParty('first');
      const second = makeParty('second');
      Config.instance.factionOrder = [second.identifier, first.identifier].join(',');
      const a = pieceAt('a', 9, 9);
      a.partyIdentifier = first.identifier;
      const b = pieceAt('b', 8, 8);
      b.partyIdentifier = second.identifier;
      const npc = pieceAt('npc', 7, 7);
      npc.isNpc = true;
      const pc = pieceAt('pc', 6, 6);
      const locked = pieceAt('locked', 15, 15);
      locked.isLock = true;

      const outcome = service.arrangeAllAt(pressAt(1, 1));

      expect(outcome).toEqual({ moved: 4, left: 0 });
      expect([cellOf(b), cellOf(a), cellOf(pc), cellOf(npc)]).toEqual([
        [1, 1],
        [1, 3],
        [1, 5],
        [1, 7],
      ]);
      expect(cellOf(locked)).toEqual([15, 15]);
    });

    it('moves a rider with its mount rather than on a cell of its own', () => {
      const horse = pieceAt('horse', 9, 9);
      horse.mountable = '1';
      const rider = pieceAt('rider', 9, 9);
      rider.ridingOn = horse.identifier;
      rider.rideSeat = 'rider';

      const outcome = service.arrangeAllAt(pressAt(1, 1));

      expect(outcome.moved).toBe(1);
      expect(cellOf(horse)).toEqual([1, 1]);
      expect(cellOf(rider)).toEqual([1, 1]);
    });

    it('is the master’s alone', () => {
      const piece = pieceAt('piece', 9, 9);
      seat(PeerRole.Player);

      expect(arrangeable.canArrangeAll()).toBe(false);
      expect(service.arrangeAllAt(pressAt(1, 1))).toEqual({ moved: 0, left: 0 });
      expect(cellOf(piece)).toEqual([9, 9]);
    });
  });

  describe('shifting pieces apart', () => {
    it('shifts two of three on one cell beside it and leaves the rest alone', () => {
      const first = pieceAt('first', 4, 4);
      const second = pieceAt('second', 4, 4);
      const third = pieceAt('third', 4, 4);
      const apart = pieceAt('apart', 10, 10);

      expect(arrangeable.overlapping().length).toBe(2);
      expect(service.shiftApart()).toEqual({ moved: 2, left: 0 });

      expect(cellOf(first)).toEqual([4, 4]);
      expect(cellOf(apart)).toEqual([10, 10]);
      const shifted = [cellOf(second), cellOf(third)];
      for (const [col, row] of shifted) expect(Math.max(Math.abs(col - 4), Math.abs(row - 4))).toBe(1);
      expect(shifted[0]).not.toEqual(shifted[1]);
      expect(arrangeable.overlapping().length).toBe(0);
    });

    it('shifts nothing a guest asks for', () => {
      pieceAt('first', 4, 4);
      pieceAt('second', 4, 4);
      seat(PeerRole.Guest);

      expect(arrangeable.overlapping().length).toBe(0);
      expect(service.shiftApart()).toEqual({ moved: 0, left: 0 });
    });
  });

  describe('putting back', () => {
    it('puts every piece back where it stood and at its height, once', () => {
      const one = pieceAt('one', 0, 0);
      one.posZ = 30;
      const two = pieceAt('two', 3, 3);

      service.arrangeAt(pressAt(5, 5), [one, two]);
      expect(service.putBack()).toBe(2);

      expect([one.location.x, one.location.y, one.posZ]).toEqual([0, 0, 30]);
      expect(cellOf(two)).toEqual([3, 3]);
      expect(service.putBack()).toBe(0);
    });

    it('leaves a piece somebody has moved since where it now is', () => {
      const one = pieceAt('one', 0, 0);
      const two = pieceAt('two', 3, 3);

      service.arrangeAt(pressAt(5, 5), [one, two]);
      two.location = { name: 'table', x: 12 * GRID, y: 12 * GRID };

      expect(service.putBack()).toBe(1);
      expect(cellOf(one)).toEqual([0, 0]);
      expect(cellOf(two)).toEqual([12, 12]);
    });

    it('puts back pieces shifted apart', () => {
      pieceAt('first', 4, 4);
      const second = pieceAt('second', 4, 4);

      service.shiftApart();
      expect(service.putBack()).toBe(1);
      expect(cellOf(second)).toEqual([4, 4]);
    });
  });
});
