import { TestBed } from '@angular/core/testing';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { StoreyViewService } from '@axe/application/tabletop/storey-view.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import type { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { LightSource } from '@axe/domain/tabletop/light-source';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import type { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { beMyself } from '@axe/testing/peer-context-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { layUpperFloor, standWall } from '@axe/testing/upper-storey';

const GRID = 50;

describe('StoreyViewService', () => {
  let service: StoreyViewService;
  let table: GameTable;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    beMyself('me');
    table = viewed(new GameTable());
  });

  afterEach(() => {
    PeerCursor.myCursor = null!;
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  function viewed(made: GameTable): GameTable {
    made.width = 20;
    made.height = 12;
    made.gridSize = GRID;
    made.initialize();
    TableSelecter.instance.viewTableIdentifier = made.identifier;
    return made;
  }

  /** A house of two storeys over the left half of the table, open over its sixth column. */
  function house(): void {
    layUpperFloor(table, { col: 0, row: 0, width: 6, height: 12 });
    layUpperFloor(table, { col: 7, row: 0, width: 3, height: 12 });
  }

  function pieceAt(col: number, posZ = 0, owner = ''): GameCharacter {
    const piece = GameCharacter.create('piece', 1, '');
    piece.location = { name: 'table', x: col * GRID, y: 3 * GRID };
    piece.posZ = posZ;
    piece.owner = owner;
    return piece;
  }

  function make(): StoreyViewService {
    return (service = TestBed.inject(StoreyViewService));
  }

  /** Tells of a change of a thing, as the room does. */
  function touch({ identifier }: GameObject): void {
    TestBed.inject(ObjectChangeService).notifyChanged(identifier);
  }

  function pick(piece: TabletopObject | null): void {
    const className = piece?.aliasName ?? '';
    TestBed.inject(SelectionSignalService).selectedObject.set(piece && { identifier: piece.identifier, className });
  }

  it('has one storey, all of it shown, on a table of the ground alone', () => {
    const wall = standWall(table, { col: 2, row: 2, width: 1, height: 1 });
    const piece = pieceAt(2, 100);
    make();

    expect([service.count(), service.floors(), service.shown()]).toEqual([1, null, Infinity]);
    expect([service.isBlockShown(wall), service.isPieceShown(piece), service.isPieceInView(piece)]).toEqual([
      true,
      true,
      true,
    ]);
    expect(service.storeyOf(piece)).toBe(1);
  });

  it('shows the whole of a building to a seat with no piece of its own and none picked', () => {
    house();
    layUpperFloor(table, { col: 0, row: 0, width: 4, height: 4 }, 3);
    make();

    expect([service.count(), service.shown(), service.numbers()]).toEqual([3, 3, [1, 2, 3]]);
  });

  it('tells the pieces of a storey from the rest, and which storey what is laid at a height lies on', () => {
    const [low, high] = [pieceAt(2), pieceAt(2, 100)];
    make();
    expect(service.onStorey([low, high], 1)).toEqual([low, high]);
    house();
    touch(table);
    expect([1, 2].map((storey) => service.onStorey([low, high], storey))).toEqual([[low], [high]]);
    expect([0, 100].map((posZ) => service.storeyAt(2.5 * GRID, 3.5 * GRID, posZ))).toEqual([1, 2]);
  });

  it('goes by the piece picked, and by the seat’s own while none is', () => {
    house();
    const mine = pieceAt(8, 100, 'me');
    const other = pieceAt(2);
    make();

    expect([service.goesBy(), service.shown()]).toEqual([mine, 2]);
    pick(other);
    expect([service.goesBy(), service.shown()]).toEqual([other, 1]);
    pick(null);
    expect(service.shown()).toBe(2);
  });

  it('shows the storey a stair comes up to before the piece on it is there', () => {
    house();
    pieceAt(6, 60, 'me');
    make();

    expect(service.shown()).toBe(2);
  });

  it('shows what was chosen, until another table is in view', () => {
    house();
    pieceAt(8, 100, 'me');
    make();

    service.choice.set(1);
    expect(service.shown()).toBe(1);
    // No higher than there is, as for one chosen before a storey was taken away.
    service.choice.set(9);
    expect(service.shown()).toBe(2);

    table = viewed(new GameTable());
    house();
    touch(TableSelecter.instance);
    expect(service.choice()).toBe('auto');
  });

  it('draws neither the blocks nor the pieces of a storey over the one shown', () => {
    house();
    const [below, above] = [pieceAt(2), pieceAt(3, 100)];
    const wall = standWall(table, { col: 1, row: 1, width: 1, height: 1 }, 2);
    make().choice.set(1);

    expect([service.isBlockShown(wall), service.isPieceShown(above), service.isPieceShown(below)]).toEqual([
      false,
      false,
      true,
    ]);
    expect([service.isPieceInView(above), service.isPieceInView(below)]).toEqual([false, true]);
  });

  it('keeps out of view what stands under a floor shown, but not where that is open or ends', () => {
    house();
    const [under, open, outside, above] = [pieceAt(2), pieceAt(6), pieceAt(15), pieceAt(8, 100)];
    make().choice.set(2);

    const inView = [under, open, outside, above].map((piece) => service.isPieceInView(piece));
    expect(inView).toEqual([false, true, true, true]);
    // It is there all the same, drawn under the floor.
    expect(service.isPieceShown(under)).toBe(true);
  });

  it('reckons a lamp as high as it hangs', () => {
    house();
    const lamp = LightSource.create('lamp');
    lamp.location = { name: 'table', x: 2 * GRID, y: 3 * GRID };
    lamp.altitude = 3;
    table.appendChild(lamp);
    make();

    expect(service.storeyOf(lamp)).toBe(2);
  });

  it('sees all of the building out of a piece in it, on the storey that stands on', () => {
    house();
    const piece = pieceAt(2);
    make().choice.set(2);
    service.looksOutOf.set(piece.identifier);

    expect([service.shown(), service.level()]).toEqual([Infinity, 1]);
    expect(service.isPieceInView(pieceAt(3, 100))).toBe(true);
    // What the ground is lit by is still what shines on it, not through the floor over it.
    expect(service.isPointInView({ x: 125, y: 125, z: 125 })).toBe(false);
  });

  it('goes by the piece its camera follows whatever was chosen, cut at the storey that is on', () => {
    house();
    const piece = pieceAt(2);
    make().choice.set(2);
    service.follows.set(piece.identifier);

    expect([service.shown(), service.level()]).toEqual([1, 1]);
  });

  it('tells which storey is seen at a point, how high its floor is, and what is built about a piece', () => {
    house();
    const [ground, upper] = [1, 2].map((storey) => standWall(table, { col: 1, row: 1, width: 1, height: 1 }, storey));
    make();

    expect([service.storeySeenAt(2 * GRID, 100), service.storeySeenAt(6.5 * GRID, 100)]).toEqual([2, 1]);
    expect([service.floorPxOf(1), service.floorPxOf(2)]).toEqual([0, 100]);
    expect(service.builtAround(pieceAt(3), table.terrains)).toEqual([ground]);
    expect(service.builtAround(pieceAt(3, 100), table.terrains)).toContain(upper);
  });

  it('takes in a floor laid while it is looked at', () => {
    make();
    expect(service.count()).toBe(1);

    house();
    touch(table);

    expect(service.count()).toBe(2);
  });
});
