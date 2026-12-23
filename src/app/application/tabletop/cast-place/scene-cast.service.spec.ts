import { TestBed } from '@angular/core/testing';
import { CastPlaceService } from '@axe/application/tabletop/cast-place/cast-place.service';
import { SceneCastService } from '@axe/application/tabletop/cast-place/scene-cast.service';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { PeerRole } from '@axe/domain/peer/peer-role';
import type { SceneCastMember, SceneCastPlace } from '@axe/domain/scene/scene-cast';
import { locationFor } from '@axe/domain/tabletop/cast-place/bench-standing';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';
import { CAST_CELL, type CastPlaceRoom, castPlaceRoom } from '@axe/testing/cast-place-room';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('SceneCastService', () => {
  let room: CastPlaceRoom;
  let cast: SceneCastService;
  let castPlaces: CastPlaceService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    room = castPlaceRoom();
    cast = TestBed.inject(SceneCastService);
    castPlaces = TestBed.inject(CastPlaceService);
  });

  afterEach(() => {
    room.leave();
    vi.restoreAllMocks();
  });

  /** A character of a scene, named by a mark it is given, at a cell or wherever there is room. */
  const member = (piece: GameCharacter, at?: [number, number], more: Partial<SceneCastPlace> = {}): SceneCastMember => {
    piece.sceneKey ||= `key-${piece.name}`;
    const place = at && { x: at[0], y: at[1], z: 0, altitude: 0, rotate: 0, surface: 'floor', ...more };
    return { key: piece.sceneKey, place: place ?? null };
  };
  const putOn = (members: readonly SceneCastMember[], table = room.table) => cast.putOn(members, table, cast.look());
  const placesOf = (pieces: readonly GameCharacter[]) =>
    pieces.map((piece) => [piece.location.name, ...room.cellOf(piece), piece.location.bench ?? '']);

  describe('taking down', () => {
    it('takes down who is in the scene and where each stands, in cells, those of one name apart', () => {
      const bench = room.place('bench', 0, 21, 6);
      const [first, second] = [room.piece('ゴブリン', 3, 4), room.piece('ゴブリン', 5.5, 6)];
      second.rotate = 90;
      second.altitude = 2;
      second.posZ = CAST_CELL / 2;
      room.piece('waiting', 0, 21, 1, bench);
      room.piece('away', 8, 8).setLocation('common');

      const members = cast.takeDown(room.table);

      expect(members.map(({ place }) => place)).toEqual([
        { x: 3, y: 4, z: 0, altitude: 0, rotate: 0, surface: 'floor' },
        { x: 5.5, y: 6, z: 0.5, altitude: 2, rotate: 90, surface: 'floor' },
      ]);
      expect(members.map(({ key }) => key)).toEqual([first.sceneKey, second.sceneKey]);
      expect(first.sceneKey).not.toBe(second.sceneKey);
    });

    it('takes down a rider and its mount, but no part of a body, which stands where its body does', () => {
      const [mount, rider, part] = [room.piece('mount', 3, 3), room.piece('rider', 3, 3), room.piece('part', 3, 3)];
      mount.mountable = '1';
      rider.ridingOn = mount.identifier;
      part.ridingOn = mount.identifier;
      part.rideSeat = 'part';

      expect(cast.takeDown(room.table).map(({ key }) => key)).toEqual([mount.sceneKey, rider.sceneKey]);
    });
  });

  describe('putting on', () => {
    it('stands those of the scene where it has them, from a bench, the inventory or the board, and benches the rest', () => {
      const bench = room.place('bench', 0, 21, 6);
      const [waiting, away, here, leaving] = [
        room.piece('waiting', 0, 21, 1, bench),
        room.piece('away', 0, 0),
        room.piece('here', 5, 5),
        room.piece('leaving', 6, 5),
      ];
      away.setLocation('common');

      const outcome = putOn([
        member(waiting, [2, 2], { altitude: 1, rotate: 180 }),
        member(away, [3, 2]),
        member(here, [4, 2], { z: 1 }),
      ]);

      expect(placesOf([waiting, away, here, leaving])).toEqual([
        ['table', 2, 2, ''],
        ['table', 3, 2, ''],
        ['table', 4, 2, ''],
        ['table', 0, 21, bench.identifier],
      ]);
      expect([waiting.altitude, waiting.rotate, here.posZ]).toEqual([1, 180, CAST_CELL]);
      expect(outcome).toEqual({ came: 3, benched: 1, stored: 0 });
    });

    it('puts those who leave among the things the room shares on a table with no bench', () => {
      const [staying, leaving] = [room.piece('staying', 3, 3), room.piece('leaving', 4, 3)];

      expect(putOn([member(staying, [3, 3])])).toEqual({ came: 1, benched: 0, stored: 1 });

      expect(leaving.location.name).toBe('common');
      expect(room.cellOf(staying)).toEqual([3, 3]);
    });

    it('sends everybody out for a scene nobody is in', () => {
      const bench = room.place('bench', 0, 21, 6);
      const pieces = [room.piece('a', 3, 3), room.piece('b', 4, 3)];

      expect(putOn([])).toEqual({ came: 0, benched: 2, stored: 0 });

      expect(pieces.map((piece) => piece.location.bench)).toEqual([bench.identifier, bench.identifier]);
    });

    it('sends those who leave to a bench of another table set on every table, laid out on it', () => {
      const bench = room.placeOnEveryTable('bench', 0, 21, 6);
      const pieces = [room.piece('a', 3, 3), room.piece('b', 4, 3)];

      expect(putOn([])).toEqual({ came: 0, benched: 2, stored: 0 });

      expect(placesOf(pieces)).toEqual([
        ['table', 0, 21, bench.identifier],
        ['table', 1, 21, bench.identifier],
      ]);
    });

    it('leaves who waits on a bench of another table set on every table waiting there, beside a bench of this table', () => {
      room.place('bench', 0, 23, 6);
      const bench = room.placeOnEveryTable('bench', 0, 21, 6);
      const waiting = room.piece('waiting', 0, 21, 1, bench);

      expect(putOn([])).toEqual({ came: 0, benched: 0, stored: 0 });
      expect(waiting.location.bench).toBe(bench.identifier);
    });

    it('closes the gap one coming in leaves on a bench of another table set on every table', () => {
      const bench = room.placeOnEveryTable('bench', 0, 21, 6);
      const [coming, waiting] = [room.piece('coming', 0, 21, 1, bench), room.piece('waiting', 1, 21, 1, bench)];

      putOn([member(coming, [3, 3])]);

      expect(room.cellOf(waiting)).toEqual([0, 21]);
    });

    it('stands one on a board of another table set on every table', () => {
      const elsewhere = new GameTable();
      elsewhere.initialize();
      onTestFinished(() => elsewhere.destroy());
      const board = WhiteBoard.create('board', 4, 4, 1);
      board.location = { name: 'table', x: 0, y: 0 };
      board.standsOnEveryTable = true;
      elsewhere.appendChild(board);
      const player = room.piece('player', 6, 5);

      putOn([member(player, [2, 2], { surface: board.identifier })]);

      expect(player.location.surface).toBe(board.identifier);
    });

    it('leaves alone who was not in the scene: out of the stage, put away, buried, or hidden by hand', () => {
      room.place('bench', 0, 21, 6);
      room.place('stage', 2, 2, 4, 4);
      const [outside, away, buried, hidden] = ['outside', 'away', 'buried', 'hidden'].map((name, col) =>
        room.piece(name, 10 + col, 10)
      );
      away.setLocation('common');
      buried.setLocation('graveyard');
      hidden.location = { ...hidden.location, name: 'concealed' };
      const before = placesOf([outside, away, buried, hidden]);

      const outcome = putOn([member(buried, [3, 3]), member(hidden, [4, 3])]);

      expect(placesOf([outside, away, buried, hidden])).toEqual(before);
      expect(outcome).toEqual({ came: 0, benched: 0, stored: 0 });
    });

    it('moves a mount with the rider the scene has, and takes neither for one to send away', () => {
      room.place('bench', 0, 21, 6);
      const [mount, rider] = [room.piece('mount', 5, 5), room.piece('rider', 5, 5)];
      mount.mountable = '1';
      rider.ridingOn = mount.identifier;

      putOn([member(rider, [8, 8])]);

      expect(placesOf([mount, rider])).toEqual([
        ['table', 8, 8, ''],
        ['table', 8, 8, ''],
      ]);
      expect(rider.ridingOn).toBe(mount.identifier);
    });

    it('fetches a rider put away back onto a mount that stands where the scene has it already', () => {
      const [mount, rider] = [room.piece('mount', 5, 5), room.piece('rider', 5, 5)];
      mount.mountable = '1';
      rider.ridingOn = mount.identifier;
      rider.setLocation('common');

      putOn([member(mount, [5, 5]), member(rider, [5, 5])]);

      expect(placesOf([mount, rider])).toEqual([
        ['table', 5, 5, ''],
        ['table', 5, 5, ''],
      ]);
    });

    it('brings in one it has no place for, or a place no longer there, beside those in the scene', () => {
      const bench = room.place('bench', 0, 21, 6);
      const [here, anywhere, lost] = [
        room.piece('here', 5, 5),
        room.piece('anywhere', 0, 21, 1, bench),
        room.piece('lost', 1, 21, 1, bench),
      ];

      putOn([member(here, [5, 5]), member(anywhere), member(lost, [1, 1], { surface: 'WhiteBoard_gone' })]);

      for (const piece of [anywhere, lost]) {
        const [col, row] = room.cellOf(piece);
        expect(castPlaces.isInScene(piece)).toBe(true);
        expect(Math.max(Math.abs(col - 5), Math.abs(row - 5))).toBeLessThanOrEqual(2);
      }
      expect(room.cellOf(anywhere)).not.toEqual(room.cellOf(lost));
    });

    it('stands one on the wall or the board the scene has it on', () => {
      const board = WhiteBoard.create('board', 4, 4, 1);
      board.location = { name: 'table', x: 0, y: 0 };
      room.table.appendChild(board);
      const [climber, player] = [room.piece('climber', 5, 5), room.piece('player', 6, 5)];

      putOn([
        member(climber, [3, 1], { surface: 'north-wall' }),
        member(player, [2, 2], { surface: board.identifier }),
      ]);

      expect([climber, player].map((piece) => piece.location.surface)).toEqual(['north-wall', board.identifier]);
    });

    it('keeps who waits where only the master sees it there, or on another such bench of the table', () => {
      const other = new GameTable();
      other.gridSize = CAST_CELL;
      other.initialize();
      const far = WhiteBoard.create('far', 6, 1, 0.2);
      far.place = 'bench';
      far.benchSeenBy = 'gm';
      far.location = { name: 'table', x: 0, y: 0 };
      other.appendChild(far);
      const secret = room.piece('secret', 0, 0);
      secret.location = locationFor(secret.location, far);
      room.place('bench', 0, 21, 6);

      putOn([]);
      expect(secret.location.bench).toBe(far.identifier);

      const near = room.place('bench', 0, 23, 6);
      near.benchSeenBy = 'gm';
      putOn([]);
      expect([secret.location.name, secret.location.bench]).toEqual(['concealed', near.identifier]);
      other.destroy();
    });

    it('leaves who waits where only the master sees it to the master', () => {
      const bench = room.place('bench', 0, 21, 6);
      bench.benchSeenBy = 'gm';
      const secret = room.piece('secret', 0, 21);
      secret.location = locationFor(secret.location, bench);
      const seen = room.piece('seen', 5, 5);
      const scene = [member(secret, [3, 3])];
      room.seat(PeerRole.Player);

      putOn(scene);

      expect(secret.location.name).toBe('concealed');
      expect(seen.location.name).toBe('common');
    });

    it('reads who was in the scene from before another table was shown', () => {
      const other = new GameTable();
      other.gridSize = CAST_CELL;
      other.initialize();
      const stage = room.place('stage', 2, 2, 4, 4);
      const [inside, outside] = [room.piece('inside', 3, 3), room.piece('outside', 10, 10)];
      expect(stage.parent).toBe(room.table);

      const before = cast.look();
      TableSelecter.instance.viewTableIdentifier = other.identifier;
      cast.putOn([], other, before);

      expect([inside, outside].map((piece) => piece.location.name)).toEqual(['common', 'table']);
      TableSelecter.instance.viewTableIdentifier = room.table.identifier;
      other.destroy();
    });
  });

  describe('putting back', () => {
    it('puts everybody back where they were, on a bench or put away, as high and turned as they were', () => {
      const bench = room.place('bench', 0, 21, 6);
      const [waiting, away, here] = [
        room.piece('waiting', 0, 21, 1, bench),
        room.piece('away', 0, 0),
        room.piece('here', 5, 5),
      ];
      away.setLocation('common');
      waiting.rotate = 30;
      const before = placesOf([waiting, away, here]);

      putOn([member(waiting, [2, 2], { altitude: 1, rotate: 180 }), member(away, [3, 2])]);
      expect(cast.canPutBack()).toBe(true);
      expect(cast.putBack()).toBe(3);

      expect(placesOf([waiting, away, here])).toEqual(before);
      expect([waiting.rotate, waiting.altitude]).toEqual([30, 0]);
      expect([cast.canPutBack(), cast.putBack()]).toEqual([false, 0]);
    });

    it('leaves one somebody has moved since', () => {
      const [moved, left] = [room.piece('moved', 5, 5), room.piece('left', 6, 5)];
      putOn([member(moved, [2, 2]), member(left, [3, 2])]);
      moved.location = { name: 'table', x: 9 * CAST_CELL, y: 9 * CAST_CELL };

      expect(cast.putBack()).toBe(1);

      expect([moved, left].map((piece) => room.cellOf(piece))).toEqual([
        [9, 9],
        [6, 5],
      ]);
    });

    it('has nothing to put back of a scene everybody stood in already', () => {
      const piece = room.piece('piece', 5, 5);

      putOn([member(piece, [5, 5])]);

      expect(cast.canPutBack()).toBe(false);
    });
  });
});
