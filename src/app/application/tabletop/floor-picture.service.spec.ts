import { TestBed } from '@angular/core/testing';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { FloorPictureService } from '@axe/application/tabletop/floor-picture.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import type { IPeerContext } from '@axe/core/network/peer-context';
import { setPeerContextProvider } from '@axe/core/network/peer-context-source';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { FloorPicture, MAX_FLOOR_PICTURES } from '@axe/domain/tabletop/floor-picture';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { GridType } from '@axe/domain/tabletop/grid-type';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('FloorPictureService', () => {
  const original = PeerCursor.myCursor;
  let service: FloorPictureService;
  let table: GameTable;

  function seatAs(role: PeerRole): void {
    PeerCursor.myCursor = { identifier: 'floor-picture-spec-cursor', role } as PeerCursor;
  }

  /** A picture on the table, copied by hand as a piece is: happy-dom refuses the dotted names a copy is made through. */
  function laid(name: string, zindex = 0): FloorPicture {
    const picture = FloorPicture.create(name, 'map', 2, 2);
    picture.zindex = zindex;
    picture.location = { name: 'table', x: 100, y: 200 };
    table.appendChild(picture);
    vi.spyOn(picture, 'clone').mockImplementation(() => {
      const copy = FloorPicture.create(picture.name, picture.imageIdentifier, picture.width, picture.height);
      copy.location = { ...picture.location };
      copy.isLock = picture.isLock;
      copy.zindex = picture.zindex;
      return copy as never;
    });
    return picture;
  }

  function fill(upTo: number): void {
    while (table.floorPictures.length < upTo) table.appendChild(FloorPicture.create('敷物', 'rug', 1, 1));
  }

  /** Another seat linked to the room, on a version that knows the pictures laid on the floor or not. */
  function seatLinked(peerId: string, knows: boolean): PeerCursor {
    const cursor = new PeerCursor(`floor-picture-spec-${peerId}`);
    cursor.initialize();
    cursor.peerId = peerId;
    if (knows) cursor.floorPictureProtocol = '1';
    return cursor;
  }

  beforeEach(() => {
    setPeerContextProvider({
      peerContext: { userId: 'floor-picture-spec' } as IPeerContext,
      peerContexts: [],
      peerIds: ['older', 'newer'],
      peerId: 'mine',
    });
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    service = TestBed.inject(FloorPictureService);
    table = new GameTable();
    table.gridSize = 50;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    seatAs(PeerRole.Player);
  });

  afterEach(() => {
    table.destroy();
    PeerCursor.myCursor = original;
    vi.restoreAllMocks();
  });

  it('lets the game master and a player lay and change the pictures, and not a guest', () => {
    for (const [role, may] of [
      [PeerRole.GameMaster, true],
      [PeerRole.Player, true],
      [PeerRole.Guest, false],
    ] as const) {
      seatAs(role);
      expect(service.canEdit(), role).toBe(may);
    }
  });

  describe('laying one', () => {
    const wide = { identifier: 'map', name: '地図', size: { width: 800, height: 400 } };

    it('lays it with its middle on the point, its longer side four cells and the other in proportion, unlocked and wholly opaque', () => {
      const picture = service.lay(table, wide, { x: 500, y: 300 })!;

      expect(table.floorPictures).toEqual([picture]);
      expect([picture.name, picture.imageIdentifier, picture.width, picture.height]).toEqual(['地図', 'map', 4, 2]);
      expect([picture.location.x, picture.location.y]).toEqual([400, 250]);
      expect([picture.isLock, picture.rotate, picture.opacity]).toEqual([false, 0, 1]);
    });

    it('lays it square where the size of the picture is not known', () => {
      const picture = service.lay(table, { ...wide, size: null }, { x: 500, y: 300 })!;

      expect([picture.width, picture.height]).toEqual([4, 4]);
    });

    it('lays it over every picture already there', () => {
      const under = laid('下', 7);

      const picture = service.lay(table, wide, { x: 500, y: 300 })!;

      expect(picture.zindex).toBeGreaterThan(under.zindex);
    });

    it('lays nothing for a guest, on a table no longer in view, or on a table that holds as many as it may', () => {
      seatAs(PeerRole.Guest);
      expect(service.lay(table, wide, { x: 0, y: 0 })).toBeNull();

      seatAs(PeerRole.Player);
      const other = new GameTable();
      other.initialize();
      expect(service.lay(other, wide, { x: 0, y: 0 })).toBeNull();
      expect(other.floorPictures).toEqual([]);
      other.destroy();

      fill(MAX_FLOOR_PICTURES);
      expect(service.lay(table, wide, { x: 0, y: 0 })).toBeNull();
      expect(table.floorPictures).toHaveLength(MAX_FLOOR_PICTURES);
      expect(TestBed.inject(SnackbarService).current()).toBeNull();
    });

    it('says nothing of its own as it lays one, whoever asks it to', () => {
      seatLinked('older', false);

      service.lay(table, wide, { x: 500, y: 300 });

      expect(TestBed.inject(SnackbarService).current()).toBeNull();
    });

    it('keeps its middle on a board of hexes, which runs short of as many cells as the table counts', () => {
      table.width = 10;
      table.height = 10;
      table.gridType = GridType.HEX_HORIZONTAL;

      const off = service.lay(table, wide, { x: 260, y: 480 })!;
      const on = service.lay(table, wide, { x: 260, y: 300 })!;

      expect(off.location.x + 100).toBeCloseTo(275, 5);
      expect(off.location.y + 50).toBeCloseTo(9 * 1.5 * (50 / Math.sqrt(3)), 5);
      expect([on.location.x + 100, on.location.y + 50]).toEqual([260, 300]);
    });

    it('keeps its middle on the board, however far off it the point lies', () => {
      table.width = 10;
      table.height = 8;

      const picture = service.lay(table, wide, { x: -300, y: 900 })!;

      expect([picture.location.x + 100, picture.location.y + 50]).toEqual([0, 400]);
    });
  });

  describe('telling this seat', () => {
    it('says that a table holds as many pictures as it may, counting those put out of sight', () => {
      const snackbar = TestBed.inject(SnackbarService);
      expect(service.hasRoomOn(table)).toBe(true);
      expect(snackbar.current()).toBeNull();

      fill(MAX_FLOOR_PICTURES);
      expect(service.hasRoomOn(table)).toBe(false);
      expect(snackbar.current()?.message).toContain(String(MAX_FLOOR_PICTURES));
    });

    it('says how many in the room run a version that knows nothing of the pictures, where any do', () => {
      const snackbar = TestBed.inject(SnackbarService);
      const older = seatLinked('older', false);
      seatLinked('newer', true);

      expect(service.unawareSeats()).toBe(1);
      service.tellUnawareSeats();
      expect(snackbar.current()?.message).toContain('1');

      snackbar.dismiss();
      older.floorPictureProtocol = '1';
      TestBed.inject(ObjectChangeService).notifyChanged(older.identifier);
      expect(service.unawareSeats()).toBe(0);
      service.tellUnawareSeats();
      expect(snackbar.current()).toBeNull();
    });
  });

  it('lets a seat that may change the pictures take hold of one that is not locked alone', () => {
    const picture = laid('地図');
    expect(service.canTake(picture)).toBe(true);

    picture.isLock = true;
    expect(service.canTake(picture)).toBe(false);

    picture.isLock = false;
    seatAs(PeerRole.Guest);
    expect(service.canTake(picture)).toBe(false);
  });

  describe('copying one', () => {
    it('lays an unlocked copy a cell down and to the right, over every picture there', () => {
      const original = laid('地図');
      original.isLock = true;
      const top = laid('上', 9);

      const copy = service.copy(original)!;

      expect(copy.parent).toBe(table);
      expect([copy.location.x, copy.location.y]).toEqual([150, 250]);
      expect(copy.isLock).toBe(false);
      expect(copy.zindex).toBeGreaterThan(top.zindex);
    });

    it('copies nothing for a guest, or onto a table that holds as many as it may', () => {
      const original = laid('地図');

      seatAs(PeerRole.Guest);
      expect(service.copy(original)).toBeNull();

      seatAs(PeerRole.Player);
      fill(MAX_FLOOR_PICTURES);
      expect(service.copy(original)).toBeNull();
      expect(table.floorPictures).toHaveLength(MAX_FLOOR_PICTURES);
    });
  });

  describe('putting one over or under the rest', () => {
    it('puts it over or under every other picture of its table', () => {
      const [low, middle, high] = [laid('低', 1), laid('中', 2), laid('高', 3)];

      service.bringToFront(low);
      expect(low.zindex).toBeGreaterThan(high.zindex);

      service.sendToBack(high);
      expect(high.zindex).toBeLessThan(middle.zindex);
    });

    it('leaves the order alone for a guest', () => {
      const [low, high] = [laid('低', 1), laid('高', 3)];
      seatAs(PeerRole.Guest);

      service.bringToFront(low);
      service.sendToBack(high);

      expect([low.zindex, high.zindex]).toEqual([1, 3]);
    });
  });
});
