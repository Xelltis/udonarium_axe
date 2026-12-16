import { TestBed } from '@angular/core/testing';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { JoinedWallsService } from '@axe/application/tabletop/joined-walls.service';
import { ModelFitService } from '@axe/application/tabletop/model-fit.service';
import { TableCameraService } from '@axe/application/tabletop/table-camera.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { ModelStorage } from '@axe/core/storage/model-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DEFAULT_TABLE_CAMERA_VIEW, pageOfTablePoint } from '@axe/domain/tabletop/camera/table-camera';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { DoorStyle, Terrain } from '@axe/domain/tabletop/terrain';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

/** A view of the table square-on and aslant, from its south-east. */
const ASLANT = { ...DEFAULT_TABLE_CAMERA_VIEW, rotateX: 55, rotateZ: 45, orthographic: true };
const CELL = 50;

describe('JoinedWallsService', () => {
  let walls: JoinedWallsService;
  let camera: TableCameraService;
  let table: GameTable;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    const fits = TestBed.inject(ModelFitService);
    vi.spyOn(fits, 'isJoined').mockReturnValue(true);
    vi.spyOn(fits, 'doorLeavesOf').mockReturnValue([
      { x: -0.43, z: 0.18, deg: -112 },
      { x: 0.43, z: 0.18, deg: 112 },
    ]);
    vi.spyOn(TestBed.inject(ModelStorage), 'get').mockImplementation(
      (identifier: string) => ({ isReady: true, url: `blob:${identifier}` }) as never
    );
    table = new GameTable();
    table.width = table.height = 20;
    table.gridSize = CELL;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    camera = TestBed.inject(TableCameraService);
    camera.setLayout({ left: 0, top: 0, width: 1280, height: 800, boardWidth: 1000, boardHeight: 1000 });
    camera.showView(ASLANT);
    walls = TestBed.inject(JoinedWallsService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  function block(x: number, y: number, width: number, depth: number, fields: Partial<Terrain> = {}): Terrain {
    const terrain = Terrain.create('壁', width, depth, 2, '', '');
    terrain.location = { name: 'table', x: x * CELL, y: y * CELL };
    terrain.modelIdentifier = 'wall_cathedral';
    terrain.isLocked = true;
    Object.assign(terrain, fields);
    table.appendChild(terrain);
    return terrain;
  }

  /** A room of open ground three cells across and three deep round (7, 7), a door in its east wall and an arch in its south one, and a piece in it. */
  function room() {
    const east = [block(9, 5, 1, 2), block(9, 8, 1, 2)];
    const south = [block(5, 9, 2, 1), block(8, 9, 1, 1)];
    const north = block(5, 5, 4, 1);
    const west = block(5, 6, 1, 3);
    const door = block(9.375, 7, 0.25, 1, { doorStyle: DoorStyle.SWING });
    const arch = block(7, 9, 1, 1, { wallLook: 'arch', altitude: 1.1, height: 0.9 });
    const piece = GameCharacter.create('騎士', 1, '');
    piece.location = { name: 'table', x: 7 * CELL, y: 7 * CELL };
    return { east, south, north, west, door, arch, piece };
  }

  it('says which blocks are drawn low and on which of their cells, the far walls and the door left standing', () => {
    const { east, south, north, west, door, arch } = room();
    const lowered = walls.lowered();
    const cells = (terrain: Terrain) => [...(lowered.get(terrain.identifier)?.low ?? [])].map((cell) => cell % 20);

    expect(east.map(cells)).toEqual([[9], [9, 9]]);
    expect(south.map(cells)).toEqual([[6], [8]]);
    expect([north, west, door].map((terrain) => lowered.has(terrain.identifier))).toEqual([false, false, false]);
    expect(lowered.get(arch.identifier)).toMatchObject({ away: true });
  });

  it.each(['pier', 'stump'])(
    'lowers a %s only while it stands in front of a piece, and not for being in its room',
    (wallLook) => {
      room();
      const pier = (x: number, y: number) =>
        block(x + 0.25, y + 0.25, 0.5, 0.5, { wallLook, modelIdentifier: 'wall_cathedral' });
      const [before, behind] = [pier(8, 8), pier(6, 6)];

      expect(walls.lowered().has(before.identifier)).toBe(true);
      expect(walls.lowered().has(behind.identifier)).toBe(false);
    }
  );

  it('lowers no wall too low to hide anything, nor any in a view no wall is lowered in', () => {
    const { east } = room();
    east[0].height = 1;
    TestBed.inject(ObjectChangeService).notifyChanged(east[0].identifier);
    expect(walls.lowered().has(east[0].identifier)).toBe(false);
    expect(walls.lowered().has(east[1].identifier)).toBe(true);

    camera.showView({ ...ASLANT, orthographic: false });
    expect(walls.lowered().size).toBe(0);
  });

  it('hangs the leaves of a door on the side of it a table is first looked at from, and on the other for one that opens the other way', () => {
    const { door } = room();
    const degOf = () => walls.doorways().get(door.identifier)!.gap.deg;
    expect(degOf()).toBe(270);

    door.doorMirrored = true;
    TestBed.inject(ObjectChangeService).notifyChanged(door.identifier);
    expect(degOf()).toBe(450);
  });

  describe('where a press lands', () => {
    /** What a press at where a point of the board is drawn lands on first. */
    const pressed = (x: number, y: number, z = 0) => {
      const page = pageOfTablePoint(camera.sceneMatrix()!, x * CELL, y * CELL, z * CELL);
      return TestBed.inject(TablePickService).pressedAt(page.x, page.y)?.target.id ?? null;
    };

    it('is on the ground seen behind a wall drawn low, and on the wall itself once it stands', () => {
      const { south } = room();
      expect(pressed(8.2, 8.2)).toBeNull();
      expect(pressed(8.5, 9.5, 0.34)).toBe(south[1].identifier);

      camera.showView({ ...ASLANT, orthographic: false });
      expect(pressed(8.2, 8.2)).not.toBeNull();
    });

    it('is on all that is drawn of a door, shut and open, but not on its opening once it is open', () => {
      const { door } = room();
      expect([pressed(9.7, 7.5, 0.5), pressed(9.5, 6.7, 1.8)]).toEqual([door.identifier, door.identifier]);

      door.isDoorOpen = true;
      TestBed.inject(ObjectChangeService).notifyChanged(door.identifier);
      expect(pressed(9.5, 7.3)).toBeNull();
      expect([pressed(9.5, 7.5, 1.9), pressed(9.9, 7.9, 1)]).toEqual([door.identifier, door.identifier]);
    });
  });
});
