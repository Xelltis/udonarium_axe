import type { TabletopOverlapService } from '@axe/application/ui/tabletop-overlap.service';
import { GameCharacter } from '@axe/domain/character/game-character';
import { GameTable, GridType } from '@axe/domain/tabletop/game-table';
import { FLAT_GROUND, type GroundSurface, groundSurfaceOf } from '@axe/domain/tabletop/ground/ground-surface';
import { layTreads, type TreadPlace } from '@axe/domain/tabletop/ground/tread-laying';
import type { Terrain } from '@axe/domain/tabletop/terrain';
import { layUpperFloor, standWall } from '@axe/testing/upper-storey';
import { MovableFooting, type MovableFootingPlace } from '@axe/ui/directives/movable-footing';

const GRID = 50;

/** The ground with a stair on its sixth row from the eighth column up to the fifth, two cells high at the head of it. */
function stairs(): GroundSurface {
  const places: TreadPlace[] = [];
  for (let b = 20; b < 24; b++) for (let a = 16; a < 28; a++) places.push([a, b]);
  const step = (a: number) => ({ height: ((28 - a) / 12) * 2, face: 'timber', dressed: true }) as const;
  return groundSurfaceOf(layTreads([], places, step));
}

describe('MovableFooting', () => {
  let table: GameTable;
  let piece: GameCharacter;
  let place: { -readonly [K in keyof MovableFootingPlace]: MovableFootingPlace[K] };

  beforeEach(() => {
    table = new GameTable();
    table.width = table.height = 12;
    table.gridSize = GRID;
    table.initialize();
    piece = GameCharacter.create('piece', 1, '');
    piece.location = { name: 'table', x: 8 * GRID, y: 5 * GRID };
    place = { piece, posX: 8 * GRID, posY: 5 * GRID, posZ: 0, width: GRID, height: GRID };
  });

  afterEach(() => {
    table.destroy();
    piece.destroy();
  });

  /** The footing of the piece in hand over the blocks of the table, picked up where it stands. */
  function takenUp(ground: GroundSurface = FLAT_GROUND): MovableFooting {
    const entries = () =>
      [...table.terrains, piece].map((object) => ({
        object,
        rootElement: document.createElement('div'),
        widthPx: (object as Terrain).width * GRID || GRID,
        heightPx: (object as Terrain).depth * GRID || GRID,
      }));
    const footing = new MovableFooting({
      overlap: { entries } as unknown as TabletopOverlapService,
      rolePermission: { isGameMaster: () => false } as never,
      heldPiece: { take: () => undefined, held: () => null } as never,
      warden: { current: null } as never,
      place,
      floorOnly: () => false,
      gridSize: () => GRID,
      gridType: () => GridType.SQUARE,
      ground: () => ground,
    });
    footing.takeUp();
    return footing;
  }

  function house(): void {
    layUpperFloor(table, { col: 0, row: 0, width: 12, height: 5 });
    layUpperFloor(table, { col: 0, row: 5, width: 4, height: 1 });
    layUpperFloor(table, { col: 7, row: 5, width: 5, height: 1 });
    layUpperFloor(table, { col: 0, row: 6, width: 12, height: 6 });
  }

  /** A line of sight that meets the board so far along and leans over by a share of a cell for each cell up. */
  const sightAt =
    (col: number, lean = 0) =>
    (height: number) => ({ x: (col + 0.5) * GRID + height * lean, y: 5.5 * GRID });

  it('looks for a piece on the board itself on a table with nothing to go up', () => {
    standWall(table, { col: 2, row: 2, width: 1, height: 1 });

    expect(takenUp().heldUnder(sightAt(6))).toBeNull();
  });

  it('carries a piece up a stair to the storey it leads to, and along that', () => {
    house();
    const footing = takenUp(stairs());
    const heights = [7, 6, 5, 4, 3, 2].map((col) => footing.heldUnder(sightAt(col))!.z);

    expect(heights[0]).toBe(0);
    expect(heights.at(-1)).toBe(2 * GRID);
    // Down again by the way it came, and not by dropping through the floor.
    expect(footing.heldUnder(sightAt(8))!.z).toBe(2 * GRID);
  });

  it('keeps a piece under the floor over it, where it is carried from beneath', () => {
    house();
    const footing = takenUp(stairs());

    expect(footing.heldUnder(sightAt(9))!.z).toBe(0);
    expect(footing.heldUnder(sightAt(10))!.z).toBe(0);
  });

  it('stands a piece where the sight meets the height it stands at there', () => {
    const terrace: TreadPlace[] = [];
    for (let b = 0; b < 48; b++) for (let a = 0; a < 48; a++) terrace.push([a, b]);
    const raised = groundSurfaceOf(layTreads([], terrace, () => ({ height: 2, face: 'rock', dressed: false })));
    const footing = takenUp(raised);

    const at = footing.heldUnder(sightAt(5, 0.5))!;
    expect(at.x).toBe(5.5 * GRID + 2 * GRID * 0.5);
  });

  it('is put on a block whose side is pointed at, and at the foot of a floor whose edge the sight goes past', () => {
    const block = standWall(table, { col: 3, row: 5, width: 1, height: 1 });
    block.blocksClimb = false;
    const terrace: TreadPlace[] = [[40, 40]];
    const raised = groundSurfaceOf(layTreads([], terrace, () => ({ height: 1, face: 'rock', dressed: false })));
    // The sight leans back over the board as it goes down: over the block's side, whose top it goes past in front of.
    const aside = (height: number) => ({ x: 3.5 * GRID + height * 0.8, y: 5.5 * GRID });

    expect(takenUp(raised).heldUnder(aside)).toEqual({ x: 3.5 * GRID, y: 5.5 * GRID, z: 2 * GRID });

    block.destroy();
    layUpperFloor(table, { col: 0, row: 0, width: 4, height: 12 });
    place.posX = 2 * GRID;
    place.posZ = 2 * GRID;
    expect(takenUp(raised).heldUnder(aside)).toEqual({ x: 3.5 * GRID + 2 * GRID * 0.8, y: 5.5 * GRID, z: 0 });
  });

  it('is held as high as it is drawn, for it to be found just where it was as it is taken up', () => {
    const terrace: TreadPlace[] = [];
    for (let b = 0; b < 48; b++) for (let a = 0; a < 48; a++) terrace.push([a, b]);
    const raised = groundSurfaceOf(layTreads([], terrace, () => ({ height: 1.5, face: 'rock', dressed: false })));
    const footing = takenUp(raised);

    expect(footing.heldAt()).toBe(1.5 * GRID);
    const middle = { x: place.posX + GRID / 2, y: place.posY + GRID / 2 };
    const throughMiddle = (height: number) => ({ x: middle.x + (height - footing.heldAt()) * 0.5, y: middle.y });
    expect(footing.heldUnder(throughMiddle)).toMatchObject(middle);

    place.posZ = 20;
    expect(takenUp().heldAt()).toBe(20);
  });

  it('is stopped by a wall of the storey it is on, and not by one over or under that', () => {
    layUpperFloor(table, { col: 0, row: 0, width: 12, height: 12 });
    standWall(table, { col: 5, row: 5, width: 1, height: 1 }, 2);
    const carry = (posZ: number) => {
      place.posX = 8 * GRID;
      place.posZ = posZ;
      piece.posZ = posZ;
      const footing = takenUp();
      place.posX = 3 * GRID;
      footing.holdAtBlocks(8 * GRID, 5 * GRID);
      return place.posX;
    };

    expect(carry(0)).toBe(3 * GRID);
    expect(carry(2 * GRID)).toBeGreaterThan(5 * GRID);
  });
});
