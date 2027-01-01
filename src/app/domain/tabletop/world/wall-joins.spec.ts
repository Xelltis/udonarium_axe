import { cellsOfBox } from '@axe/domain/map-editor/rooms';
import { cellCenterOf, cellGridOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/grid-type';
import type { WallLook } from '@axe/domain/tabletop/wall-look';
import { type JoinableBlock, joinsStanding, wallJoinsOf } from '@axe/domain/tabletop/world/wall-joins';

describe('wallJoinsOf()', () => {
  const grid = cellGridOf(6, 6, 50, GridType.SQUARE);
  const at = (col: number, row: number) => cellIndexOf(grid, col, row);
  const wall = (owner: string, cells: number[], model = 'timber_frame_wall'): JoinableBlock => ({
    owner,
    model,
    gap: null,
    cells,
  });

  it('reaches a run out along itself and round its corner into the run beside it, as far as the side of each cell', () => {
    const joins = wallJoinsOf(grid, [
      wall('row', [at(1, 1), at(2, 1), at(3, 1)]),
      wall('column', [at(1, 2), at(1, 3)]),
    ]);

    const row = joins.get('row')!;
    expect(row.map((cell) => [cell.x, cell.y])).toEqual([
      [75, 75],
      [125, 75],
      [175, 75],
    ]);
    expect(row[0].arms).toEqual([
      { deg: 0, lengthPx: 25 },
      { deg: 90, lengthPx: 25 },
    ]);
    expect(row[1].arms.map((arm) => arm.deg)).toEqual([0, 180]);
    expect(row[2].arms.map((arm) => arm.deg)).toEqual([180]);
    expect(joins.get('column')![0].arms.map((arm) => arm.deg)).toEqual([90, 270]);
  });

  it('joins the walls of each storey among themselves, and to none over or under them', () => {
    const upstairs = (owner: string, cells: number[]) => ({ ...wall(owner, cells), storey: 2 });
    const joins = wallJoinsOf(grid, [
      wall('below', [at(1, 1), at(2, 1)]),
      upstairs('above', [at(2, 1), at(3, 1)]),
      upstairs('beside', [at(4, 1)]),
    ]);

    expect(joins.get('below')!.map(({ arms }) => arms.map(({ deg }) => deg))).toEqual([[0], [180]]);
    expect(joins.get('above')!.map(({ arms }) => arms.map(({ deg }) => deg))).toEqual([[0], [0, 180]]);
    expect(joins.get('beside')!.map(({ arms }) => arms.map(({ deg }) => deg))).toEqual([[180]]);
  });

  it('runs a wall on into a door hung in it, and leaves the door as it hangs', () => {
    const door: JoinableBlock = { owner: 'door', model: '', gap: 'door', cells: [at(2, 1)] };
    const joins = wallJoinsOf(grid, [wall('left', [at(1, 1)]), door, wall('right', [at(3, 1)])]);

    expect(joins.get('left')![0].arms.map((arm) => arm.deg)).toEqual([0]);
    expect(joins.get('right')![0].arms.map((arm) => arm.deg)).toEqual([180]);
    expect(joins.has('door')).toBe(false);
  });

  it('joins no wall to one drawn as another model, and leaves out a block that reaches out to nothing', () => {
    const joins = wallJoinsOf(grid, [wall('house', [at(1, 1)]), wall('fence', [at(2, 1)], 'rail_fence')]);

    expect(joins.size).toBe(0);
  });

  it('reaches out to each of the six sides of a hex, whichever way the hexes stand', () => {
    for (const type of [GridType.HEX_HORIZONTAL, GridType.HEX_VERTICAL]) {
      const hexes = cellGridOf(6, 6, 50, type);
      const middle = cellIndexOf(hexes, 2, 2);
      const around: number[] = [];
      for (let col = 0; col < 6; col++)
        for (let row = 0; row < 6; row++) if (col !== 2 || row !== 2) around.push(cellIndexOf(hexes, col, row));
      const joins = wallJoinsOf(hexes, [
        { owner: 'middle', model: 'log_wall', gap: null, cells: [middle] },
        { owner: 'rest', model: 'log_wall', gap: null, cells: around },
      ]);

      const arms = joins.get('middle')![0].arms;
      expect(arms).toHaveLength(6);
      const turns = arms.map((arm) => arm.deg).sort((a, b) => a - b);
      expect(turns.slice(1).map((deg, index) => Math.round(deg - turns[index]))).toEqual([60, 60, 60, 60, 60]);
      expect(new Set(arms.map((arm) => Math.round(arm.lengthPx))).size).toBe(1);
    }
  });

  it('tells which of its arms reach out to a door or an arch rather than to wall', () => {
    const arch: JoinableBlock = {
      owner: 'arch',
      model: 'wall_cathedral',
      gap: 'arch',
      cells: [at(2, 1)],
      look: 'arch',
    };
    const joins = wallJoinsOf(grid, [
      wall('left', [at(0, 1), at(1, 1)], 'wall_cathedral'),
      arch,
      wall('right', [at(3, 1)], 'wall_cathedral'),
    ]);

    expect(joins.get('left')![1].arms).toEqual([
      { deg: 0, lengthPx: 25, gap: 'arch' },
      { deg: 180, lengthPx: 25 },
    ]);
    expect(joins.get('right')![0].arms).toEqual([{ deg: 180, lengthPx: 25, gap: 'arch' }]);

    const shared = wallJoinsOf(grid, [
      wall('left', [at(1, 1)], 'wall_cathedral'),
      arch,
      wall('over', [at(2, 1)], 'wall_cathedral'),
    ]);
    expect(shared.get('left')![0].arms).toEqual([{ deg: 0, lengthPx: 25 }]);
  });

  it('runs a wall right up to a door of some other make, as to more wall', () => {
    const door: JoinableBlock = { owner: 'door', model: 'door_wood', gap: 'door', cells: [at(2, 1)] };
    const joins = wallJoinsOf(grid, [wall('left', [at(1, 1)], 'wall_cathedral'), door]);

    expect(joins.get('left')![0].arms).toEqual([{ deg: 0, lengthPx: 25 }]);
  });

  it('gives a stretch the look of the cell at either end, the same from both where both wear one', () => {
    const dressed = (owner: string, cell: number, look?: WallLook) => ({ ...wall(owner, [cell]), look });
    const joins = wallJoinsOf(grid, [
      dressed('plain', at(0, 1)),
      dressed('grate', at(1, 1), 'grate'),
      dressed('window', at(2, 1), 'window'),
    ]);
    const looks = (owner: string) => joins.get(owner)![0].arms.map((arm) => arm.look);

    expect(looks('plain')).toEqual(['grate']);
    expect(looks('grate')).toEqual(['grate', 'grate']);
    expect(looks('window')).toEqual(['grate']);
  });

  it('has an arm that wears the look of the wall beside it stand as that one does, and every other as its own', () => {
    const joins = wallJoinsOf(grid, [
      wall('plain', [at(0, 1), at(1, 1)]),
      { ...wall('window', [at(2, 1)]), look: 'window' },
    ]);
    const plain = joins.get('plain')!;
    expect(plain.map(({ arms }) => arms.map(({ lookOf }) => lookOf))).toEqual([[undefined], ['window', undefined]]);
    const spans = { plain: { basePx: 0, heightPx: 125 }, window: { basePx: 25, heightPx: 100 } };
    const spanOf = (owner: string) => spans[owner as keyof typeof spans];

    const stood = joinsStanding('plain', plain, spanOf);
    expect(stood[1].arms.map(({ stands }) => stands)).toEqual([spans.window, undefined]);
    expect(stood[0]).toBe(plain[0]);
    expect(joinsStanding('window', joins.get('window')!, spanOf)).toBe(joins.get('window'));
    expect(joinsStanding('plain', plain, () => spans.plain)).toBe(plain);
  });

  it('counts how far along a straight run of one look each cell of it stands, from the end it begins at, afresh past a door', () => {
    const door: JoinableBlock = { owner: 'door', model: '', gap: 'door', cells: [at(4, 1)] };
    const blocks = [
      wall('left', [at(0, 1)]),
      { ...wall('first', [at(1, 1)]), look: 'panel' as const },
      { ...wall('rest', [at(2, 1), at(3, 1)]), look: 'panel' as const },
      door,
      { ...wall('past', [at(5, 1)]), look: 'panel' as const },
    ];
    const joins = wallJoinsOf(grid, blocks);
    const along = (owner: string) => joins.get(owner)!.map((cell) => cell.along);

    expect([along('left'), along('first'), along('rest')]).toEqual([[undefined], [1], [2, 3]]);
    expect(along('past')).toEqual([undefined]);
    // A wall that comes to it from the side ends the run there.
    const crossed = wallJoinsOf(grid, [...blocks, wall('aside', [at(2, 2)])]);
    expect(crossed.get('rest')!.map((cell) => cell.along)).toEqual([undefined, 1]);
  });

  describe('of a wall drawn otherwise out of doors', () => {
    /** A house of two rooms with a wall between them, and a stretch of wall that runs out from it. */
    const house = (model: string) => {
      const round: number[] = [];
      for (let col = 0; col < 5; col++) for (let row = 0; row < 5; row++) round.push(at(col, row));
      const open = new Set([at(1, 1), at(1, 2), at(1, 3), at(3, 1), at(3, 2), at(3, 3)]);
      return wallJoinsOf(grid, [
        wall(
          'house',
          round.filter((cell) => !open.has(cell)),
          model
        ),
        wall('out', [at(5, 2)], model),
      ]);
    };
    const armAt = (model: string, owner: string, col: number, row: number, deg: number) => {
      const [x, y] = [25 + col * 50, 25 + row * 50];
      const cell = house(model)
        .get(owner)!
        .find((one) => one.x === x && one.y === y)!;
      return cell.arms.find((arm) => arm.deg === deg)!;
    };

    it('tells of each arm on which of its hands a room lies', () => {
      // Along the wall to the north, to the east: the room is on the right, and out of doors on the left.
      expect(armAt('ship_wall', 'house', 1, 0, 0).indoors).toEqual([false, true]);
      expect(armAt('ship_wall', 'house', 1, 0, 180).indoors).toEqual([true, false]);
      expect(armAt('ship_wall', 'house', 2, 2, 90).indoors).toEqual([true, true]);
      expect(armAt('ship_wall', 'out', 5, 2, 180).indoors).toEqual([false, false]);
      expect(armAt('ship_wall', 'house', 0, 0, 0).indoors).toEqual([false, true]);
    });

    it('keeps what a cell of it wears to that cell, and tells nothing of the kind of any other wall', () => {
      const run = (model: string) =>
        wallJoinsOf(grid, [
          wall('plain', [at(0, 1), at(2, 1)], model),
          { ...wall('lit', [at(1, 1)], model), look: 'window' },
        ]);
      const ship = run('ship_wall');
      expect(ship.get('lit')![0].wears).toBe('window');
      expect(ship.get('plain')!.map(({ wears }) => wears)).toEqual(['', '']);
      expect([...ship.values()].flat().flatMap(({ arms }) => arms.map(({ look }) => look))).toEqual(
        Array.from({ length: 4 }, () => undefined)
      );
      const plain = run('timber_frame_wall');
      expect(plain.get('plain')![0]).toEqual({
        x: 25,
        y: 75,
        arms: [{ deg: 0, lengthPx: 25, look: 'window', lookOf: 'lit' }],
      });
    });

    it('tells where the front of a shop goes on over the next cell, open or shut, or over the door made for it', () => {
      const cellOf = (col: number, model: string, look: 'stall' | 'shut' | null, gap: 'door' | null = null) => ({
        ...wall(`${col}`, [at(col, 1)], model),
        ...(look ? { look } : {}),
        gap,
      });
      const onIn = (door: string) => {
        const joins = wallJoinsOf(grid, [
          cellOf(0, 'shop_wall', null),
          cellOf(1, 'shop_wall', 'stall'),
          cellOf(2, 'shop_wall', 'shut'),
          cellOf(3, door, null, 'door'),
          cellOf(4, 'shop_wall', null),
        ]);
        return [0, 1, 2, 4].map((col) =>
          joins.get(`${col}`)![0].arms.flatMap(({ deg, isOn }) => (isOn ? [deg === 0 ? 'on' : 'back'] : []))
        );
      };
      expect(onIn('door_shop')).toEqual([[], ['on'], ['on', 'back'], []]);
      expect(onIn('door_wood')).toEqual([[], ['on'], ['back'], []]);
    });

    it('stands a corner between two cells where a wall turns there, as from a side to one aslant, and none in a room of straight walls', () => {
      // Along to the east, and from there down aslant as a stair.
      const stair = [at(0, 0), at(1, 0), at(2, 0), at(2, 1), at(3, 1), at(3, 2), at(4, 2), at(4, 3), at(4, 4)];
      const corners = (model: string, cells: number[], on = grid) =>
        wallJoinsOf(on, [wall('run', cells, model)])
          .get('run')!
          .filter(({ arms }) => arms.length < 1)
          .map(({ x, y }) => [x, y]);
      expect(corners('ship_wall', stair)).toEqual([
        [100, 25],
        [225, 150],
      ]);
      expect(corners('timber_frame_wall', stair)).toEqual([]);
      for (const type of [GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL]) {
        const board = cellGridOf(12, 12, 50, type);
        const { edge } = cellsOfBox({ col: 1, row: 1, width: 8, height: 7 }, board, 'ship_wall');
        expect(corners('ship_wall', edge, board)).toEqual([]);
      }
    });

    it('tells it on hexes, by the corner of the cell either hand lies at', () => {
      const hexes = cellGridOf(9, 9, 50, GridType.HEX_VERTICAL);
      const { edge } = cellsOfBox({ col: 1, row: 1, width: 7, height: 7 }, hexes);
      const joins = wallJoinsOf(hexes, [{ owner: 'round', model: 'izba_wall', gap: null, cells: edge }]);
      const middle = cellCenterOf(hexes, cellIndexOf(hexes, 4, 4));
      const arms = joins.get('round')!.flatMap(({ x, y, arms: own }) => own.map((arm) => ({ x, y, arm })));
      expect(arms.length).toBeGreaterThan(30);
      for (const { x, y, arm } of arms) {
        const turn = (arm.deg * Math.PI) / 180;
        // Which hand the middle of the room lies on.
        const toRight = Math.cos(turn) * (middle.y - y) - Math.sin(turn) * (middle.x - x) > 0;
        expect(arm.indoors).toEqual([!toRight, toRight]);
      }
    });
  });

  it('has a low wall reach to the middle of a taller one of another make it ends at, with no stub of that toward it', () => {
    const joins = wallJoinsOf(grid, [
      wall('side', [at(0, 1)], 'ship_wall'),
      wall('rail', [at(1, 1), at(2, 1)], 'ship_rail_wall'),
    ]);
    const cells = joins.get('rail')!;
    expect(cells.map(({ x, arms }) => [x, arms.map(({ deg }) => deg)])).toEqual([
      [75, [0, 180]],
      [125, [180]],
      [25, [0]],
    ]);
    expect(joins.has('side')).toBe(false);
  });

  it('takes ground come into by a gap left in its wall for a room all the same, and a lane between two houses for none', () => {
    const wide = cellGridOf(12, 9, 50, GridType.SQUARE);
    const cellAt = (col: number, row: number) => cellIndexOf(wide, col, row);
    const { edge } = cellsOfBox({ col: 1, row: 1, width: 5, height: 5 }, wide);
    const gap = cellAt(3, 5);
    const sidesOf = (cells: readonly number[], name: string, cell: number) => {
      const at = cellCenterOf(wide, cell);
      const joins = wallJoinsOf(wide, [{ owner: name, model: 'ship_wall', gap: null, cells }]).get(name)!;
      return joins
        .find(({ x, y }) => x === at.x && y === at.y)!
        .arms.map(({ indoors }) => indoors!.filter(Boolean).length);
    };
    const left = edge.filter((cell) => cell !== gap);
    expect(sidesOf(left, 'room', cellAt(3, 1))).toEqual([1, 1]);
    const lane = [1, 2, 3, 4, 5, 6].flatMap((row) => [cellAt(8, row), cellAt(10, row)]);
    expect(sidesOf(lane, 'lane', cellAt(8, 3))).toEqual([0, 0]);
  });

  it('tells the nook where two walls of a court meet on hexes for out of doors, as the rest of it is', () => {
    const hexes = cellGridOf(16, 14, 50, GridType.HEX_VERTICAL);
    const boxes = [
      { col: 1, row: 1, width: 13, height: 6 },
      { col: 1, row: 6, width: 5, height: 6 },
      { col: 9, row: 6, width: 5, height: 6 },
    ];
    const cells = [...new Set(boxes.flatMap((box) => cellsOfBox(box, hexes, 'mud_wall').edge))];
    const joins = wallJoinsOf(hexes, [{ owner: 'house', model: 'mud_wall', gap: null, cells }]).get('house')!;
    const left = cellCenterOf(hexes, cellIndexOf(hexes, 5, 6)).x;
    const right = cellCenterOf(hexes, cellIndexOf(hexes, 9, 6)).x;
    const along = joins.filter(({ x, y }) => x > left + 1 && x < right - 1 && y > 260 && y < 380);
    expect(along.length).toBeGreaterThan(2);
    // The room to the north of it, and the court to the south.
    for (const { arms } of along) expect(arms.map(({ indoors }) => indoors!.filter(Boolean).length)).toEqual([1, 1]);
  });

  it.each(['pier', 'stump'] as const)('stands a %s alone, reaching out to nothing and reached by nothing', (look) => {
    const joins = wallJoinsOf(grid, [{ ...wall('alone', [at(1, 1)]), look }, wall('beside', [at(2, 1), at(3, 1)])]);

    expect(joins.get('alone')).toEqual([{ x: 75, y: 75, arms: [], look }]);
    expect(joins.get('beside')![0].arms.map((arm) => arm.deg)).toEqual([0]);
  });
});
