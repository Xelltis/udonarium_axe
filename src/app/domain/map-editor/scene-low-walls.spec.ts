import { sceneLowWallsOf, withLowered } from '@axe/domain/map-editor/scene-low-walls';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { DEFAULT_FUNCTION_SPEC } from '@axe/domain/tabletop/function-paint';
import { GridType } from '@axe/domain/tabletop/game-table';
import { LOW_WALL_CELLS, towardEyeOf } from '@axe/domain/tabletop/world/near-walls';

const { placement: _placement, altitude: _altitude, ...plain } = DEFAULT_FUNCTION_SPEC.terrain;
const GRID = cellGridOf(7, 6, 50, GridType.SQUARE);

function wall(id: string, x: number, y: number, width: number, depth: number, model: string): SceneThing {
  const look = { ...plain, model, height: 2, blocksClimb: true };
  return { id, x, y, width, depth, turn: 0, lift: 0, look };
}

/** A room of four walls round the middle of the board. */
const roomOf = (model: string) => [
  wall('far', 3.5, 1.5, 5, 1, model),
  wall('near', 3.5, 4.5, 5, 1, model),
  wall('left', 1.5, 3, 1, 2, model),
  wall('right', 5.5, 3, 1, 2, model),
];

describe('sceneLowWallsOf()', () => {
  it('lowers the walls between the eye and the ground behind them, by their cells for a kit', () => {
    const { kit, blocks, all } = sceneLowWallsOf(roomOf('wall_crypt'), GRID, towardEyeOf(0));
    const lowered = [...kit!.cells].map((cell) => [cell % 7, Math.floor(cell / 7)]);

    expect(lowered).toContainEqual([3, 4]);
    expect(blocks.size).toBe(0);
    expect(all.has('near')).toBe(true);
  });

  it('lowers walls that are plain blocks as things, and leaves what they are on the table alone', () => {
    const room = roomOf('');
    const { kit, blocks } = sceneLowWallsOf(room, GRID, towardEyeOf(0));
    expect(kit).toBeNull();
    expect(blocks.has('near')).toBe(true);

    const drawn = withLowered(room, blocks);
    expect(drawn.find(({ id }) => id === 'near')!.look.height).toBe(LOW_WALL_CELLS);
    expect(room.find(({ id }) => id === 'near')!.look.height).toBe(2);
  });

  it('lowers nothing on a map without walls', () => {
    expect(sceneLowWallsOf([], GRID, towardEyeOf(0))).toEqual({ kit: null, blocks: new Set(), all: new Set() });
  });
});
