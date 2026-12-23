import { TestBed } from '@angular/core/testing';
import { CastPlaceKeeperService } from '@axe/application/tabletop/cast-place/cast-place-keeper.service';
import { CastPlaceWatchService } from '@axe/application/tabletop/cast-place/cast-place-watch.service';
import { TransientPlacementService } from '@axe/application/tabletop/transient-placement.service';
import { objectChanged$ } from '@axe/core/sync/object-event-extension';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { CAST_CELL, type CastPlaceRoom, castPlaceRoom } from '@axe/testing/cast-place-room';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('CastPlaceWatchService', () => {
  let room: CastPlaceRoom;

  /** Tells of a change to a thing as one of this seat's, or of another's. */
  const tell = (thing: TabletopObject, isSendFromSelf: boolean) =>
    objectChanged$.emit({ identifier: thing.identifier, aliasName: thing.aliasName, isSendFromSelf });

  const seats = (...cursors: PeerCursor[]) => vi.spyOn(PeerCursor, 'linkedCursors').mockReturnValue(cursors);
  const anotherMaster = (peerId: string) => ({ peerId, role: PeerRole.GameMaster, isGameMaster: true }) as PeerCursor;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    room = castPlaceRoom();
    seats(PeerCursor.myCursor!);
  });

  afterEach(() => {
    room.leave();
    vi.useRealTimers();
  });

  function watched() {
    TestBed.inject(CastPlaceWatchService);
    vi.advanceTimersByTime(1000);
  }

  it('closes the gap of a piece this seat put away, at once', () => {
    const bench = room.place('bench', 0, 21, 6);
    const [a, b] = [room.piece('a', 0, 21, 1, bench), room.piece('b', 1, 21, 1, bench)];
    watched();

    a.setLocation('common');
    tell(a, true);
    vi.advanceTimersByTime(150);

    expect(room.cellOf(b)).toEqual([0, 21]);
  });

  it('brings those on a place along as this seat turns it, once it is let go of', () => {
    const bench = room.place('bench', 0, 21, 4);
    const piece = room.piece('a', 0, 21, 1, bench);
    watched();
    const transient = TestBed.inject(TransientPlacementService);
    transient.place(bench.identifier, { surface: 'floor', x: 0, y: 0, z: 0 });

    bench.rotate = 180;
    tell(bench, true);
    vi.advanceTimersByTime(500);
    expect(room.cellOf(piece)).toEqual([0, 21]);

    transient.release(bench.identifier);
    vi.advanceTimersByTime(150);
    expect(room.cellOf(piece)).toEqual([3, 22]);
  });

  it('brings those on a stage of another table set on every table along as this seat turns it', () => {
    const stage = room.placeOnEveryTable('stage', 0, 0, 4, 1);
    const piece = room.piece('a', 0, 0);
    watched();
    const transient = TestBed.inject(TransientPlacementService);
    transient.place(stage.identifier, { surface: 'floor', x: 0, y: 0, z: 0 });

    stage.rotate = 180;
    tell(stage, true);
    transient.release(stage.identifier);
    vi.advanceTimersByTime(150);

    expect(room.cellOf(piece)).not.toEqual([0, 0]);
  });

  it('puts what another seat changed in order once that seat is done, on one seat alone', () => {
    const bench = room.place('bench', 0, 21, 6);
    const [a, b] = [room.piece('a', 0, 21, 1, bench), room.piece('b', 1, 21, 1, bench)];
    watched();

    seats(PeerCursor.myCursor!, anotherMaster('peer-a'));
    a.location = { name: 'common', x: 0, y: 0 };
    tell(a, false);
    vi.advanceTimersByTime(1000);
    expect(room.cellOf(b)).toEqual([1, 21]);

    seats(PeerCursor.myCursor!, anotherMaster('peer-z'));
    a.location = { name: 'table', x: 5 * CAST_CELL, y: 21 * CAST_CELL, bench: bench.identifier };
    tell(a, false);
    vi.advanceTimersByTime(500);
    expect(room.cellOf(b)).toEqual([1, 21]);
    vi.advanceTimersByTime(500);
    expect([b, a].map(room.cellOf)).toEqual([
      [0, 21],
      [1, 21],
    ]);
  });

  it('leaves a piece only moved about by another seat to it', () => {
    const bench = room.place('bench', 0, 21, 6);
    const piece = room.piece('a', 0, 21, 1, bench);
    watched();
    const layOut = vi.spyOn(TestBed.inject(CastPlaceKeeperService), 'layOut');

    piece.location = { ...piece.location, x: 3 * CAST_CELL };
    tell(piece, false);
    vi.advanceTimersByTime(1000);

    expect(layOut).not.toHaveBeenCalled();
  });

  it('lays nothing out for the pieces of a room as they arrive', () => {
    const bench = room.place('bench', 0, 21, 6);
    watched();
    const layOut = vi.spyOn(TestBed.inject(CastPlaceKeeperService), 'layOut');

    const late = room.piece('late', 3, 21, 1, bench);
    tell(late, false);
    vi.advanceTimersByTime(1000);

    expect(layOut).not.toHaveBeenCalled();
    expect(room.cellOf(late)).toEqual([3, 21]);
  });

  it('lets a piece clear of its bench off it once the room has been still for a while', () => {
    const bench = room.place('bench', 0, 21, 6);
    const piece = room.piece('a', 5, 5, 1, bench);
    watched();

    tell(piece, false);
    vi.advanceTimersByTime(5000);
    expect(piece.location.bench).toBe(bench.identifier);

    vi.advanceTimersByTime(6000);
    expect(piece.location.bench).toBeUndefined();
  });
});
