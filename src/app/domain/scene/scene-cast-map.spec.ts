import type { GameCharacter } from '@axe/domain/character/game-character';
import { PeerRole } from '@axe/domain/peer/peer-role';
import type { SceneCastPlace } from '@axe/domain/scene/scene-cast';
import { middleOnMap, placeOnMap } from '@axe/domain/scene/scene-cast-map';
import { GridType } from '@axe/domain/tabletop/grid-type';
import type { WhiteBoard } from '@axe/domain/tabletop/white-board';
import { CAST_CELL, type CastPlaceRoom, castPlaceRoom } from '@axe/testing/cast-place-room';

describe('the map of a scene', () => {
  let room: CastPlaceRoom;

  beforeEach(() => {
    room = castPlaceRoom();
    room.seat(PeerRole.GameMaster);
  });

  afterEach(() => room.leave());

  const standing = (x: number, y: number, more: Partial<SceneCastPlace> = {}): SceneCastPlace => ({
    x,
    y,
    z: 0,
    altitude: 0,
    rotate: 0,
    surface: 'floor',
    ...more,
  });
  const inCells = ({ x, y }: { x: number; y: number }) => [x / CAST_CELL, y / CAST_CELL];
  const dropped = (piece: GameCharacter, col: number, row: number, was: SceneCastPlace | null = null, free = false) => {
    const { x, y } = placeOnMap(room.table, piece, { x: col * CAST_CELL, y: row * CAST_CELL }, was, free);
    return [x, y];
  };

  it('shows a piece by its middle, a large one by the middle of all the cells it covers', () => {
    const [one, two] = [room.piece('one', 0, 0), room.piece('two', 0, 0, 2)];

    expect(inCells(middleOnMap(room.table, standing(3, 4), one))).toEqual([3.5, 4.5]);
    expect(inCells(middleOnMap(room.table, standing(3, 4), two))).toEqual([4, 5]);
  });

  it('shows a piece on a wall at the foot of it, and one on a board on the ground the board covers', () => {
    const piece = room.piece('one', 0, 0);
    const board = room.place('stage', 6, 6, 4, 4) as WhiteBoard;

    expect(inCells(middleOnMap(room.table, standing(3, 1, { surface: 'north-wall' }), piece))[1]).toBeCloseTo(0);
    const onBoard = inCells(middleOnMap(room.table, standing(1, 2, { surface: board.identifier }), piece));
    expect(onBoard[0]).toBeCloseTo(7.5);
    expect(onBoard[1]).toBeCloseTo(8.5);
  });

  it('shows a piece on a board of another table set on every table on the ground the board covers', () => {
    const piece = room.piece('one', 0, 0);
    const board = room.placeOnEveryTable('stage', 6, 6, 4, 4);

    const onBoard = inCells(middleOnMap(room.table, standing(1, 2, { surface: board.identifier }), piece));

    expect(onBoard[0]).toBeCloseTo(7.5);
    expect(onBoard[1]).toBeCloseTo(8.5);
  });

  it('puts a piece down on the cell under the point, as the table snaps one, and just there when free', () => {
    const [one, two] = [room.piece('one', 0, 0), room.piece('two', 0, 0, 2)];

    expect(dropped(one, 3.7, 4.2)).toEqual([3, 4]);
    expect(dropped(two, 4.1, 5.2)).toEqual([3, 4]);
    expect(dropped(one, 3.75, 4.25, null, true)).toEqual([3.25, 3.75]);
    room.table.gridSnap = false;
    expect(dropped(one, 3.75, 4.25)).toEqual([3.25, 3.75]);
  });

  it('puts a piece down on the cells of a hex table, where the table itself would have it', () => {
    room.table.gridType = GridType.HEX_VERTICAL;
    const piece = room.piece('one', 0, 0);

    const first = placeOnMap(room.table, piece, { x: 3.4 * CAST_CELL, y: 4.3 * CAST_CELL }, null);
    const again = placeOnMap(room.table, piece, middleOnMap(room.table, first, piece), null);

    expect([again.x, again.y]).toEqual([expect.closeTo(first.x, 3), expect.closeTo(first.y, 3)]);
  });

  it('keeps a piece on the table, facing and flying as the scene had it, on the floor again', () => {
    const piece = room.piece('one', 0, 0);
    const was = standing(1, 1, { altitude: 2, rotate: 90, z: 3, surface: 'north-wall' });

    const place = placeOnMap(room.table, piece, { x: -400, y: 99 * CAST_CELL }, was, true);

    expect(place).toEqual(standing(-0.5, 19.5, { altitude: 2, rotate: 90 }));
  });
});
