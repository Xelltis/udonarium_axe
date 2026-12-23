import { TestBed } from '@angular/core/testing';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { CastPlaceKeeperService } from '@axe/application/tabletop/cast-place/cast-place-keeper.service';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { CONCEALED_LOCATION } from '@axe/domain/tabletop/board-switch/concealed-place';
import { CAST_CELL, type CastPlaceRoom, castPlaceRoom } from '@axe/testing/cast-place-room';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('CastPlaceKeeperService', () => {
  let room: CastPlaceRoom;
  let keeper: CastPlaceKeeperService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    room = castPlaceRoom();
    keeper = TestBed.inject(CastPlaceKeeperService);
  });

  afterEach(() => room.leave());

  it('stands those waiting on a bench side by side from its top left, closing the gaps', () => {
    const bench = room.place('bench', 0, 21, 6);
    const [a, b, c] = [
      room.piece('a', 1, 21, 1, bench),
      room.piece('b', 3, 21, 1, bench),
      room.piece('c', 5, 21, 1, bench),
    ];
    const away = room.piece('away', 4, 21);

    keeper.layOut(bench);

    expect([a, b, c].map(room.cellOf)).toEqual([
      [0, 21],
      [1, 21],
      [2, 21],
    ]);
    expect(room.cellOf(away)).toEqual([4, 21]);
  });

  it('makes the bench deeper for those it has no room for, and no deeper than it is kept once they leave', () => {
    const bench = room.place('bench', 0, 21, 2);
    const pieces = ['a', 'b', 'c', 'd', 'e'].map((name, index) => room.piece(name, index % 2, 21, 1, bench));

    keeper.layOut(bench);

    expect(bench.height).toBe(3);
    expect(pieces.map((piece) => room.cellOf(piece).join()).sort()).toEqual(['0,21', '0,22', '0,23', '1,21', '1,22']);

    for (const piece of pieces.slice(1)) piece.location = { name: 'common', x: 0, y: 0 };
    bench.benchRows = '2';
    keeper.layOut(bench);

    expect(bench.height).toBe(2);
  });

  it('moves the bench behind a deepening one along, with those waiting on it', () => {
    const bench = room.place('bench', 0, 21, 2);
    const behind = room.place('bench', 0, 23, 2);
    const waiting = room.piece('waiting', 0, 23, 1, behind);
    for (const name of ['a', 'b', 'c', 'd', 'e']) room.piece(name, 0, 21, 1, bench);

    keeper.layOut(bench);

    expect(behind.location.y).toBe(25 * CAST_CELL);
    expect(room.cellOf(waiting)).toEqual([0, 25]);
  });

  it('moves a bench of another table set on every table along behind a deepening one', () => {
    const bench = room.place('bench', 0, 21, 2);
    const behind = room.placeOnEveryTable('bench', 0, 23, 2);
    for (const name of ['a', 'b', 'c', 'd', 'e']) room.piece(name, 0, 21, 1, bench);

    keeper.layOut(bench);

    expect(behind.location.y).toBe(25 * CAST_CELL);
  });

  it('brings a rider along on its mount, taking no cell of its own', () => {
    const bench = room.place('bench', 0, 21, 6);
    const mount = room.piece('mount', 2, 21, 2, bench);
    mount.mountable = '1';
    const rider = room.piece('rider', 2, 21, 1, bench);
    rider.ridingOn = mount.identifier;
    const after = room.piece('after', 5, 21, 1, bench);

    keeper.layOut(bench);

    expect([mount, rider, after].map(room.cellOf)).toEqual([
      [0, 21],
      [0.5, 21.5],
      [2, 21],
    ]);
  });

  it('writes nothing for a bench already in order', () => {
    const bench = room.place('bench', 0, 21, 6);
    bench.rotate = 30;
    const pieces = ['a', 'b', 'c'].map((name) => room.piece(name, 2, 21, 1, bench));
    keeper.layOut(bench);
    const places = pieces.map((piece) => piece.location);

    keeper.layOut(bench);

    expect(pieces.map((piece) => piece.location)).toEqual(places);
    expect(pieces.every((piece, index) => piece.location === places[index])).toBe(true);
  });

  it('keeps those on a bench only the master sees out of sight, and leaves them to the master', () => {
    const bench = room.place('bench', 0, 21, 6);
    const piece = room.piece('piece', 3, 21, 1, bench);
    bench.benchSeenBy = 'gm';

    room.seat(PeerRole.Player);
    keeper.layOut(bench);
    expect(piece.location.name).toBe('table');

    room.seat(PeerRole.GameMaster);
    keeper.layOut(bench);
    expect(piece.location).toEqual({
      name: CONCEALED_LOCATION,
      x: 0,
      y: 21 * CAST_CELL,
      bench: bench.identifier,
    });

    bench.benchSeenBy = '';
    keeper.layOut(bench);
    expect(piece.location.name).toBe('table');
  });

  it('goes round a piece this seat may not move where it would have to make way', () => {
    const bench = room.place('bench', 0, 21, 6);
    const held = room.piece('held', 2, 21, 1, bench);
    const mine = room.piece('mine', 4, 21, 1, bench);
    vi.spyOn(TestBed.inject(RolePermissionService), 'canHandle').mockImplementation((thing) => thing !== held);

    keeper.layOut(bench);

    expect([held, mine].map(room.cellOf)).toEqual([
      [2, 21],
      [0, 21],
    ]);
  });

  describe('keep()', () => {
    it('brings those on a place along to where it was moved and turned to', () => {
      const bench = room.place('bench', 0, 21, 4);
      const [a, b] = [room.piece('a', 0, 21, 1, bench), room.piece('b', 1, 21, 1, bench)];
      const was = keeper.record(bench);
      bench.location = { name: 'table', x: 10 * CAST_CELL, y: 25 * CAST_CELL };
      bench.rotate = 180;

      keeper.keep(bench, was);

      expect([a, b].map(room.cellOf)).toEqual([
        [13, 26],
        [12, 26],
      ]);
    });

    it('brings those on a stage along, but for one moved since', () => {
      const stage = room.place('stage', 2, 2, 6, 3);
      const [stood, moved, beside] = [room.piece('a', 3, 3), room.piece('b', 4, 3), room.piece('c', 12, 3)];
      const was = keeper.record(stage);
      stage.location = { name: 'table', x: 7 * CAST_CELL, y: 2 * CAST_CELL };
      moved.location = { name: 'table', x: 9 * CAST_CELL, y: 3 * CAST_CELL };

      keeper.keep(stage, was);

      expect([stood, moved, beside].map(room.cellOf)).toEqual([
        [8, 3],
        [9, 3],
        [12, 3],
      ]);
    });
  });

  it('sets what an older version put on a place as on a board on the floor there', () => {
    const bench = room.place('bench', 3, 21, 6);
    const stage = room.place('stage', 2, 2, 6, 3);
    const [waiting, playing] = [room.piece('a', 1, 0), room.piece('b', 2, 1)];
    waiting.location = { name: 'table', x: CAST_CELL, y: 0, surface: bench.identifier };
    playing.location = { name: 'table', x: 2 * CAST_CELL, y: CAST_CELL, surface: stage.identifier };

    keeper.takeInFromOlder();

    expect(waiting.location).toEqual({
      name: 'table',
      x: 4 * CAST_CELL,
      y: 21 * CAST_CELL,
      bench: bench.identifier,
    });
    expect(playing.location).toEqual({ name: 'table', x: 4 * CAST_CELL, y: 3 * CAST_CELL });
  });

  it('lets go of a piece clear of its bench or whose bench is gone, one out of sight staying so', () => {
    const bench = room.place('bench', 0, 21, 6);
    const [on, clear] = [room.piece('on', 0, 21, 1, bench), room.piece('clear', 5, 5, 1, bench)];
    const lost = room.piece('lost', 1, 1);
    lost.location = { name: CONCEALED_LOCATION, x: CAST_CELL, y: CAST_CELL, bench: 'no-such-bench' };

    keeper.clearStrays();

    expect(on.location.bench).toBe(bench.identifier);
    expect(clear.location).toEqual({ name: 'table', x: 5 * CAST_CELL, y: 5 * CAST_CELL });
    expect(lost.location).toEqual({ name: CONCEALED_LOCATION, x: CAST_CELL, y: CAST_CELL });
  });
});
