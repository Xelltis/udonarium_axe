import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ImageService } from '@axe/application/storage/image.service';
import { PictureSizeService } from '@axe/application/storage/picture-size.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ConcealmentService } from '@axe/application/tabletop/concealment.service';
import { JoinedWallsService } from '@axe/application/tabletop/joined-walls.service';
import { type MoveWarden, MoveWardenService } from '@axe/application/tabletop/move-warden.service';
import { PiecePicturesService } from '@axe/application/tabletop/piece-pictures.service';
import { PlacingService } from '@axe/application/tabletop/placing.service';
import { StandingGroundService } from '@axe/application/tabletop/standing-ground.service';
import { TableCameraService } from '@axe/application/tabletop/table-camera.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { TablePiecesService } from '@axe/application/tabletop/table-pieces.service';
import { TableSurfaceService } from '@axe/application/tabletop/table-surface.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { ImageFile } from '@axe/core/storage/image-file';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Card } from '@axe/domain/card/card';
import { GameCharacter } from '@axe/domain/character/game-character';
import { Coin } from '@axe/domain/coin/coin';
import { DiceSymbol, DiceType } from '@axe/domain/dice/dice-symbol';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import { DEFAULT_TABLE_CAMERA_VIEW, pageOfTablePoint, TableLayout } from '@axe/domain/tabletop/camera/table-camera';
import { FloorPicture } from '@axe/domain/tabletop/floor-picture';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { GroundSurface } from '@axe/domain/tabletop/ground/ground-surface';
import { FLOOR_PICTURE_PICK_LAYER } from '@axe/domain/tabletop/pick/floor-picture-pick';
import { LoweredBlock } from '@axe/domain/tabletop/pick/lowered-pick';
import { RangeArea } from '@axe/domain/tabletop/range';
import { surfaceFrame } from '@axe/domain/tabletop/surface-space';
import { TableAmbience } from '@axe/domain/tabletop/table-ambience';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { DoorStyle, Terrain } from '@axe/domain/tabletop/terrain';
import { TerrainFogCover } from '@axe/domain/tabletop/terrain-cover';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';
import { lyingPicture } from '@axe/domain/tabletop/world/table-sprites';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const GRID = 50;
const layout: TableLayout = { left: 0, top: 0, width: 1280, height: 800, boardWidth: 1000, boardHeight: 1000 };

describe('TablePickService', () => {
  let service: TablePickService;
  let camera: TableCameraService;
  let table: GameTable;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    table = new GameTable();
    table.width = 20;
    table.height = 20;
    table.gridSize = GRID;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    camera = TestBed.inject(TableCameraService);
    camera.setLayout(layout);
    camera.showView(DEFAULT_TABLE_CAMERA_VIEW);
    service = TestBed.inject(TablePickService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  function blockAt(col: number, row: number, height = 2): Terrain {
    const terrain = Terrain.create('block', 1, 1, height, 'wall.png', 'floor.png');
    terrain.location = { name: 'table', x: col * GRID, y: row * GRID };
    table.appendChild(terrain);
    return terrain;
  }

  /** Ground standing as high everywhere on the board, in cells, read sample by sample. */
  function raisedGround(height: number) {
    return {
      isFlat: false,
      sampleAt: vi.fn((_i: number, _j: number) => height),
      paintAt: () => null,
      heightAt: () => height,
      extent: { i0: 0, j0: 0, i1: 40, j1: 40 },
    } satisfies GroundSurface;
  }

  /** Where the middle of a cell's top is drawn on the page. */
  function onPage(col: number, row: number, z: number): { x: number; y: number } {
    return pageOfTablePoint(camera.sceneMatrix()!, (col + 0.5) * GRID, (row + 0.5) * GRID, z);
  }

  async function settled(): Promise<void> {
    await Promise.resolve();
    await Promise.resolve();
  }

  it('lands on the block drawn at a point of the page, and on nothing beside it', async () => {
    const block = blockAt(5, 5);
    await settled();
    const top = onPage(5, 5, 2 * GRID);
    expect(service.pickAt(top.x, top.y)?.target.id).toBe(block.identifier);
    const bare = onPage(12, 12, 0);
    expect(service.pickAt(bare.x, bare.y)).toBeNull();
  });

  it('puts the nearer of two blocks on one line of sight first', async () => {
    const near = blockAt(5, 6, 6);
    const far = blockAt(5, 5, 1);
    await settled();
    // The camera looks from the south, so a tall block just south of a low one hides it.
    const hidden = onPage(5, 5, GRID);
    expect(service.allAt(hidden.x, hidden.y).map((hit) => hit.target.id)).toEqual([near.identifier, far.identifier]);
  });

  it('tells which points of the floor round a block the block itself hides, as the eye sees them', async () => {
    const block = blockAt(5, 5, 4);
    await settled();

    const sight = service.sightOf(block.identifier)!;

    // The camera looks from the south, so the floor just north of a tall block lies behind it.
    expect(sight('floor', 5.5 * GRID, 5 * GRID - 4)).toBe(true);
    expect(sight('floor', 5.5 * GRID, 6 * GRID + 4)).toBe(false);
    expect(service.sightOf('not-a-thing')).toBeNull();
  });

  it('tells which points a block stands between and the eye, and not one a block is round', async () => {
    const wall = blockAt(5, 5, 4);
    await settled();
    const behind = { x: 5.5 * GRID, y: 4.5 * GRID, z: GRID };
    const before = { x: 5.5 * GRID, y: 6.5 * GRID, z: GRID };
    const within = { x: 5.5 * GRID, y: 5.5 * GRID, z: GRID };

    expect(service.hiddenByBlocks([behind, before, within])).toEqual([true, false, false]);

    camera.showView({ ...DEFAULT_TABLE_CAMERA_VIEW, rotateX: 0, rotateZ: 0, orthographic: true });
    expect(service.hiddenByBlocks([behind, before, within])).toEqual([false, false, false]);

    camera.showView(DEFAULT_TABLE_CAMERA_VIEW);
    vi.spyOn(TestBed.inject(TablePiecesService), 'isBlockShown').mockImplementation((block) => block !== wall);
    expect(service.hiddenByBlocks([behind])).toEqual([false]);
  });

  it('tells again what is hidden as a wall is drawn low or stood up again', () => {
    const lowered = signal<ReadonlyMap<string, LoweredBlock>>(new Map());
    vi.spyOn(TestBed.inject(JoinedWallsService), 'lowered').mockImplementation(() => lowered());
    let asked = 0;
    const hidden = computed(() => {
      asked++;
      return service.hiddenByBlocks([{ x: 0, y: 0, z: 0 }]);
    });
    hidden();

    lowered.set(new Map());
    hidden();

    expect(asked).toBe(2);
  });

  it('has nothing hidden by a block behind the eye, nor before the table has a camera', async () => {
    camera.showView({ ...DEFAULT_TABLE_CAMERA_VIEW, positionZ: 2400 });
    const light = { x: 500, y: 500, z: 20 };
    const page = pageOfTablePoint(camera.sceneMatrix()!, light.x, light.y, light.z);
    const sight = service.rayAt(page.x, page.y)!;
    const past = sight.from! - 150;
    const block = blockAt(0, 0, 1);
    block.location = {
      name: 'table',
      x: sight.origin.x + sight.direction.x * past - GRID / 2,
      y: sight.origin.y + sight.direction.y * past - GRID / 2,
    };
    block.altitude = (sight.origin.z + sight.direction.z * past) / GRID - 0.5;
    await settled();
    expect(service.hiddenByBlocks([light])).toEqual([false]);
    camera.showView({ ...DEFAULT_TABLE_CAMERA_VIEW, positionZ: 2400, orthographic: true });
    expect(service.rayAt(page.x, page.y)!.from).toBeUndefined();

    camera.forget();
    expect(service.hiddenByBlocks([light, light])).toEqual([false, false]);
  });

  it('makes the targets of the blocks named alone, as it makes them all', async () => {
    const named = blockAt(2, 3);
    blockAt(5, 5);
    await settled();

    const all = service.targets();
    const some = service.targetsOf(new Set([named.identifier, 'not-a-block']));

    expect(some).toEqual([all.find((target) => target.id === named.identifier)]);
  });

  it('builds a block over again once it has moved', async () => {
    const block = blockAt(5, 5);
    await settled();
    const first = service.targets()[0];
    expect(service.targets()[0]).toBe(first);

    block.location = { name: 'table', x: 8 * GRID, y: 5 * GRID };
    await settled();
    expect(service.targets()[0]).not.toBe(first);
    const top = onPage(8, 5, 2 * GRID);
    expect(service.pickAt(top.x, top.y)?.target.id).toBe(block.identifier);
  });

  it('measures the ground under a block once, however often its target is asked for, while the ground stays as it is', async () => {
    blockAt(5, 5);
    await settled();
    const raised = raisedGround(1);
    vi.spyOn(TestBed.inject(StandingGroundService), 'surface').mockReturnValue(raised);

    service.targets();
    expect(raised.sampleAt).toHaveBeenCalled();
    raised.sampleAt.mockClear();
    service.targets();
    service.targets();

    expect(raised.sampleAt).not.toHaveBeenCalled();
  });

  it('lifts a block as the ground under it is raised, and keeps its target on other ground as high', async () => {
    const block = blockAt(5, 5);
    await settled();
    const surface = vi.spyOn(TestBed.inject(StandingGroundService), 'surface');
    surface.mockReturnValue(raisedGround(1));
    const first = service.targets()[0];

    surface.mockReturnValue(raisedGround(1));
    expect(service.targets()[0]).toBe(first);

    surface.mockReturnValue(raisedGround(3));
    expect(service.targets()[0]).not.toBe(first);
    const top = onPage(5, 5, 5 * GRID);
    expect(service.pickAt(top.x, top.y)?.target.id).toBe(block.identifier);
  });

  it('leaves out a block the fog lies over entirely', async () => {
    const block = blockAt(5, 5);
    await settled();
    const cover: TerrainFogCover = { cols: 1, rows: 1, cleared: [false] } as unknown as TerrainFogCover;
    vi.spyOn(TestBed.inject(VisionService), 'terrainFogCover').mockReturnValue(cover);
    const top = onPage(5, 5, 2 * GRID);
    expect(service.pickAt(top.x, top.y)).toBeNull();
    expect(block.identifier).toBeTruthy();
  });

  describe('a block the master put out of sight, drawn faint where it stood', () => {
    beforeEach(() => {
      PeerCursor.createMyCursor().role = PeerRole.GameMaster;
    });

    async function concealed(block: Terrain): Promise<Terrain> {
      TestBed.inject(ConcealmentService).conceal(block);
      await settled();
      return block;
    }

    it('takes a press of the table alone, and not what anything else asks of the table', async () => {
      const block = await concealed(blockAt(5, 5));
      const top = onPage(5, 5, 2 * GRID);

      expect(service.pickAt(top.x, top.y)).toBeNull();
      expect(service.pressedAt(top.x, top.y)).toBeNull();
      expect(service.pressedOrFaintAt(top.x, top.y)?.target.id).toBe(block.identifier);
    });

    it('gives way to a block on the table standing in front of it', async () => {
      const near = blockAt(5, 6, 6);
      const far = await concealed(blockAt(5, 5, 1));
      const hidden = onPage(5, 5, GRID);

      expect(service.faintAt(hidden.x, hidden.y)?.target.id).toBe(far.identifier);
      expect(service.pressedOrFaintAt(hidden.x, hidden.y)?.target.id).toBe(near.identifier);
    });

    it('takes no press from a player it is not drawn for', async () => {
      await concealed(blockAt(5, 5));
      PeerCursor.myCursor.role = PeerRole.Player;
      const top = onPage(5, 5, 2 * GRID);

      expect(service.pressedOrFaintAt(top.x, top.y)).toBeNull();
    });
  });

  it('has nothing to say before the table has a camera', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    expect(TestBed.inject(TablePickService).pickAt(100, 100)).toBeNull();
    expect(TestBed.inject(TablePickService).faceAt(100, 100)).toBeNull();
  });

  function boardAt(x: number, y: number, pitch = 0, rotate = 0): WhiteBoard {
    const board = new WhiteBoard();
    board.initialize();
    board.width = 8;
    board.height = 4;
    board.location = { name: 'table', x, y };
    board.pitch = pitch;
    board.rotate = rotate;
    table.appendChild(board);
    return board;
  }

  describe('where a point lands', () => {
    it('is on top of the block the line of sight meets, and on the floor beside it', async () => {
      blockAt(5, 5);
      await settled();
      const top = onPage(5, 5, 2 * GRID);
      const onTop = service.landingAt(top.x, top.y);
      expect(onTop.x).toBeCloseTo(5.5 * GRID, 6);
      expect(onTop.y).toBeCloseTo(5.5 * GRID, 6);
      expect(onTop.z).toBeCloseTo(2 * GRID, 6);

      const bare = onPage(12, 12, 0);
      expect(service.landingAt(bare.x, bare.y)).toMatchObject({ z: 0 });
      expect(service.landingAt(bare.x, bare.y).x).toBeCloseTo(12.5 * GRID, 6);
    });

    it('is on the floor’s plane beyond the edge of the table', () => {
      const beyond = pageOfTablePoint(camera.sceneMatrix()!, -300, 400, 0);
      const landed = service.landingAt(beyond.x, beyond.y);
      expect(landed.x).toBeCloseTo(-300, 6);
      expect(landed.y).toBeCloseTo(400, 6);
      expect(landed.z).toBe(0);
    });

    it('is on a board stood up where the board draws the point', async () => {
      const board = boardAt(300, 200, 90);
      await settled();
      const surfaces = TestBed.inject(TableSurfaceService);
      // Well up the board, clear of its foot on the floor.
      const onPage = surfaces.pageOf(board.identifier, 100, 50)!;
      const landed = service.landingAt(onPage.x, onPage.y);
      const expected = surfaces.boardPointOf(board.identifier, 100, 50)!;
      expect(expected.z).toBeGreaterThan(50);
      expect(landed.x).toBeCloseTo(expected.x, 6);
      expect(landed.y).toBeCloseTo(expected.y, 6);
      expect(landed.z).toBeCloseTo(expected.z, 6);
    });

    it('takes the point of the page as the point of the floor before the table has a camera', () => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
      expect(TestBed.inject(TablePickService).landingAt(40, 50)).toEqual({ x: 40, y: 50, z: 0 });
    });
  });

  describe('the face a point lands on', () => {
    it('is the floor where nothing else is', async () => {
      await settled();
      const bare = onPage(12, 12, 0);
      expect(service.faceAt(bare.x, bare.y)).toBe('floor');
    });

    it('is a board lying on the floor, over the floor it lies on', async () => {
      const board = boardAt(100, 100);
      await settled();
      const over = onPage(4, 3, 0);
      expect(service.faceAt(over.x, over.y)).toBe(board.identifier);
    });

    it.each(['bench', 'stage'])('is the floor under a %s, past the edge of the table too', async (place) => {
      boardAt(100, 100).place = place;
      boardAt(100, -400).place = place;
      await settled();
      const [over, beyond] = [onPage(4, 3, 0), onPage(4, -7, 0)];

      expect(service.faceAt(over.x, over.y)).toBe('floor');
      expect(service.faceAt(beyond.x, beyond.y)).toBe('floor');
    });

    it('is a wall only once the wall is drawn with a picture', async () => {
      table.showNorthWall = true;
      table.northWallImageIdentifier = 'north-picture';
      await settled();
      const onWall = TestBed.inject(TableSurfaceService).pageOf('north-wall', 500, 20)!;
      expect(service.faceAt(onWall.x, onWall.y)).not.toBe('north-wall');

      const picture = { isEmpty: false, url: 'blob:north-picture' } as unknown as ImageFile;
      vi.spyOn(TestBed.inject(ImageService), 'getEmptyOr').mockReturnValue(picture);
      expect(service.faceAt(onWall.x, onWall.y)).toBe('north-wall');
    });

    it('is the face what stands in the way stands on, once the line of sight stops at it', async () => {
      // A block on the floor stands over a board lying there: past the block the line of sight
      // reaches the board.
      boardAt(0, 0).height = 8;
      blockAt(4, 3, 2);
      await settled();
      const top = onPage(4, 3, 2 * GRID);
      expect(service.faceAt(top.x, top.y, { stopsAt: () => true })).toBe('floor');
      expect(service.faceAt(top.x, top.y)).not.toBe('floor');
    });

    it('passes through a face it is told to, and whatever stands on that face', async () => {
      const board = boardAt(100, 100);
      const onBoard = Terrain.create('on the board', 1, 1, 2, '', '');
      onBoard.location = { name: 'table', x: 100, y: 50, surface: board.identifier };
      table.appendChild(onBoard);
      await settled();
      const top = onPage(4, 3, 2 * GRID);
      const options = { excluding: new Set([board.identifier]), stopsAt: () => true };
      expect(service.faceAt(top.x, top.y, options)).toBe('floor');
    });
  });

  it('lands on a block stuck to a board where the board draws it, however the board is turned', async () => {
    const board = boardAt(300, 200, 60, 20);
    const onBoard = Terrain.create('on the board', 1, 1, 1, '', '');
    onBoard.location = { name: 'table', x: 50, y: 50, surface: board.identifier };
    table.appendChild(onBoard);
    await settled();
    const surfaces = TestBed.inject(TableSurfaceService);

    const front = surfaces.pageOf(board.identifier, 75, 75, GRID)!;
    expect(service.pickAt(front.x, front.y)?.target).toMatchObject({
      id: onBoard.identifier,
      surface: board.identifier,
    });
    const beside = surfaces.pageOf(board.identifier, 300, 75)!;
    expect(service.pickAt(beside.x, beside.y)).toBeNull();
  });

  it('lands on a block put on a wall where it runs out from the wall', async () => {
    const beam = Terrain.create('beam', 4, 1, 1, '', '');
    beam.location = { name: 'table', x: 100, y: 100, surface: 'north-wall' };
    table.appendChild(beam);
    await settled();

    const front = TestBed.inject(TableSurfaceService).pageOf('north-wall', 150, 125, GRID)!;
    expect(service.pickAt(front.x, front.y)?.target).toMatchObject({ id: beam.identifier, surface: 'north-wall' });
  });

  it('moves a block put on a wall with the wall, once the table is made larger', async () => {
    const beam = Terrain.create('beam', 4, 1, 1, '', '');
    beam.location = { name: 'table', x: 100, y: 100, surface: 'south-wall' };
    table.appendChild(beam);
    await settled();
    const before = JSON.stringify(service.targets().find((target) => target.id === beam.identifier)!.shapes);

    table.height += 4;
    await settled();

    const after = JSON.stringify(service.targets().find((target) => target.id === beam.identifier)!.shapes);
    expect(after).not.toBe(before);
  });

  it('lands on a die where its frame lies, and lets the blocks a piece lands on be picked apart from it', async () => {
    const die = DiceSymbol.create('D6', DiceType.D6, 1);
    die.location = { name: 'table', x: 5 * GRID, y: 5 * GRID };
    await settled();

    const frame = onPage(5, 5, 1);
    expect(service.pickAt(frame.x, frame.y)?.target).toMatchObject({ id: die.identifier, layer: 'dice-symbol' });
    expect(service.targets()).toEqual([]);
    expect(service.landingAt(frame.x, frame.y).z).toBe(0);
  });

  it('lands on a look laid over the ground where it covers the floor, behind a die lying in it, and beside it on nothing', async () => {
    const look = TableAmbience.create('marsh', 'swamp', 4, 4);
    look.location = { name: 'table', x: 4 * GRID, y: 4 * GRID };
    table.appendChild(look);
    const die = DiceSymbol.create('D6', DiceType.D6, 1);
    die.location = { name: 'table', x: 5 * GRID, y: 5 * GRID };
    await settled();

    const inside = onPage(7, 7, 0);
    expect(service.pickAt(inside.x, inside.y)?.target).toMatchObject({ id: look.identifier, layer: 'table-ambience' });
    const frame = onPage(5, 5, 1);
    expect(service.allAt(frame.x, frame.y).map((hit) => hit.target.id)).toEqual([die.identifier, look.identifier]);
    const beside = onPage(9, 6, 0);
    expect(service.pickAt(beside.x, beside.y)).toBeNull();
  });

  describe('a picture laid on the floor', () => {
    function laid(col: number, row: number, cells = 4): FloorPicture {
      const picture = FloorPicture.create('map', 'map', cells, cells);
      picture.location = { name: 'table', x: col * GRID, y: row * GRID };
      table.appendChild(picture);
      return picture;
    }

    function seatAs(role: PeerRole): void {
      PeerCursor.createMyCursor().role = role;
    }

    it('is landed on where it lies for a seat that may move it, behind a die lying on it', async () => {
      seatAs(PeerRole.Player);
      const picture = laid(4, 4);
      const die = DiceSymbol.create('D6', DiceType.D6, 1);
      die.location = { name: 'table', x: 5 * GRID, y: 5 * GRID };
      await settled();

      const inside = onPage(7, 7, 0);
      expect(service.pressedAt(inside.x, inside.y)?.target).toMatchObject({
        id: picture.identifier,
        layer: FLOOR_PICTURE_PICK_LAYER,
      });
      const frame = onPage(5, 5, 1);
      expect(service.allAt(frame.x, frame.y).map((hit) => hit.target.id)).toEqual([die.identifier, picture.identifier]);
      const beside = onPage(9, 6, 0);
      expect(service.pressedAt(beside.x, beside.y)).toBeNull();
    });

    it('is pressed as the bare table is once it is locked, and by a seat that may not change it', async () => {
      const picture = laid(4, 4);
      await settled();
      const inside = onPage(6, 6, 0);

      seatAs(PeerRole.Guest);
      expect(service.pressedAt(inside.x, inside.y)).toBeNull();
      expect(service.shownAt(inside.x, inside.y)).toEqual([]);

      seatAs(PeerRole.GameMaster);
      expect(service.pressedAt(inside.x, inside.y)?.target.id).toBe(picture.identifier);
      picture.isLock = true;
      TestBed.inject(ObjectChangeService).notifyChanged(picture.identifier);
      expect(service.pressedAt(inside.x, inside.y)).toBeNull();
    });

    it('is pressed as the bare table is while a thing is held ready to be placed', async () => {
      seatAs(PeerRole.Player);
      laid(4, 4);
      await settled();
      const inside = onPage(6, 6, 0);

      TestBed.inject(PlacingService).arm({ id: 'mask', icon: 'texture', name: 'mask', make: () => undefined });

      expect(service.pressedAt(inside.x, inside.y)).toBeNull();
    });

    it('passes a press through where its picture is clear', async () => {
      seatAs(PeerRole.Player);
      const picture = laid(4, 4);
      const sizes = TestBed.inject(PictureSizeService);
      vi.spyOn(sizes, 'maskOf').mockReturnValue({ width: 2, height: 1, alpha: new Uint8Array([0, 255]) });
      await settled();

      const clear = onPage(4, 6, 0);
      const solid = onPage(7, 6, 0);
      expect(service.pressedAt(clear.x, clear.y)).toBeNull();
      expect(service.pressedAt(solid.x, solid.y)?.target.id).toBe(picture.identifier);
    });

    it('keeps a press on a block locked in place in front of it, as on one with nothing behind', async () => {
      seatAs(PeerRole.Player);
      const picture = laid(0, 0, 20);
      const block = blockAt(5, 5);
      block.isLocked = true;
      await settled();
      const top = onPage(5, 5, 2 * GRID);

      expect(service.allAt(top.x, top.y).map((hit) => hit.target.id)).toEqual([block.identifier, picture.identifier]);
      expect(service.pressedAt(top.x, top.y)?.target.id).toBe(block.identifier);
    });

    it('is nothing a piece is put on or stopped by, and nothing the camera following a piece meets', async () => {
      seatAs(PeerRole.Player);
      laid(4, 4);
      await settled();
      const inside = onPage(6, 6, 0);

      expect(service.targets()).toEqual([]);
      expect(service.landingAt(inside.x, inside.y).z).toBe(0);
      expect(service.faceAt(inside.x, inside.y, { stopsAt: () => true })).toBe('floor');
    });

    it('makes the target of a picture named alone, as the screen over the table places it', async () => {
      seatAs(PeerRole.Player);
      const picture = laid(4, 4);
      laid(10, 10);
      await settled();

      expect(service.targetsOf(new Set([picture.identifier])).map((target) => target.id)).toEqual([picture.identifier]);
    });

    it('finds the locked pictures under a point, the nearer first, for a seat that may change them alone', async () => {
      seatAs(PeerRole.Player);
      const under = laid(4, 4);
      const over = laid(5, 5);
      const loose = laid(5, 5);
      under.isLock = true;
      over.isLock = true;
      over.zindex = 3;
      loose.zindex = 5;
      await settled();
      const point = onPage(6, 6, 0);

      expect(service.lockedFloorPicturesAt(point.x, point.y)).toEqual([over, under]);
      seatAs(PeerRole.Guest);
      expect(service.lockedFloorPicturesAt(point.x, point.y)).toEqual([]);
    });
  });

  it('lands on the card drawn over another where they overlap: the higher, and of two as high the later', async () => {
    vi.spyOn(TestBed.inject(PictureSizeService), 'sizeOf').mockReturnValue({ width: 2, height: 3 });
    const first = Card.create('first', 'front', 'back');
    first.location = { name: 'table', x: 5 * GRID, y: 5 * GRID };
    const second = Card.create('second', 'front', 'back');
    second.location = { name: 'table', x: 5 * GRID + 20, y: 5 * GRID + 20 };
    await settled();
    const overlap = pageOfTablePoint(camera.sceneMatrix()!, 5 * GRID + 60, 5 * GRID + 60, 0.15);

    expect(service.pickAt(overlap.x, overlap.y)?.target.id).toBe(second.identifier);

    first.zindex = 1;
    TestBed.inject(ObjectChangeService).notifyChanged(first.identifier);
    await settled();

    expect(service.pickAt(overlap.x, overlap.y)?.target.id).toBe(first.identifier);
  });

  it('hands a press on a block locked in place to a piece behind it on the same line of sight, but keeps one on a block not locked', async () => {
    const block = blockAt(5, 5);
    block.isLocked = true;
    const die = DiceSymbol.create('D6', DiceType.D6, 1);
    die.location = { name: 'table', x: 5 * GRID, y: 5 * GRID };
    await settled();
    const frame = onPage(5, 5, 1);

    expect(service.pickAt(frame.x, frame.y)?.target.id).toBe(block.identifier);
    expect(service.pressedAt(frame.x, frame.y)?.target.id).toBe(die.identifier);

    block.isLocked = false;
    expect(service.pressedAt(frame.x, frame.y)?.target.id).toBe(block.identifier);
  });

  it('takes a press on a range standing up off the table, and hands one to a piece within it', async () => {
    const range = RangeArea.create('aura', 1, 3, 100);
    range.type = 'CIRCLE';
    range.solidKind = 'sphere';
    range.location = { name: 'table', x: 5.5 * GRID, y: 5.5 * GRID };
    table.appendChild(range);
    const die = DiceSymbol.create('D6', DiceType.D6, 1);
    die.location = { name: 'table', x: 5 * GRID, y: 5 * GRID };
    await settled();

    const overDie = onPage(5, 5, 1);
    expect(service.pickAt(overDie.x, overDie.y)?.target.id).toBe(range.identifier);
    expect(service.pressedAt(overDie.x, overDie.y)?.target.id).toBe(die.identifier);
    const overGround = onPage(7, 5, 60);
    expect(service.pressedAt(overGround.x, overGround.y)?.target).toMatchObject({
      id: range.identifier,
      layer: 'range',
    });
  });

  it('keeps a press on a range standing up over a card lying under it, which is no piece to hand it to', async () => {
    vi.spyOn(TestBed.inject(PictureSizeService), 'sizeOf').mockReturnValue({ width: 2, height: 3 });
    const range = RangeArea.create('aura', 1, 3, 100);
    range.type = 'CIRCLE';
    range.solidKind = 'sphere';
    range.location = { name: 'table', x: 5.5 * GRID, y: 5.5 * GRID };
    table.appendChild(range);
    const card = Card.create('card', 'front', 'back');
    card.location = { name: 'table', x: 5 * GRID, y: 5 * GRID };
    await settled();
    const overCard = pageOfTablePoint(camera.sceneMatrix()!, 5 * GRID + 40, 5 * GRID + 60, 0.15);

    expect(service.allAt(overCard.x, overCard.y).map((hit) => hit.target.id)).toContain(card.identifier);
    expect(service.pressedAt(overCard.x, overCard.y)?.target.id).toBe(range.identifier);
  });

  it('keeps a press on a locked door, and on a locked switch, with a piece behind it', async () => {
    const door = blockAt(5, 5);
    door.isLocked = true;
    door.doorStyle = DoorStyle.SWING;
    const die = DiceSymbol.create('D6', DiceType.D6, 1);
    die.location = { name: 'table', x: 5 * GRID, y: 5 * GRID };
    await settled();
    const frame = onPage(5, 5, 1);

    expect(service.pressedAt(frame.x, frame.y)?.target.id).toBe(door.identifier);

    door.doorStyle = DoorStyle.NONE;
    expect(service.pressedAt(frame.x, frame.y)?.target.id).toBe(die.identifier);
    const held = new BoardSwitch();
    held.initialize();
    door.appendChild(held);
    expect(service.pressedAt(frame.x, frame.y)?.target.id).toBe(door.identifier);
  });

  it('passes a press, and the list of what lies under a point, through a block this seat is not shown, which still bears what is put down', async () => {
    const glass = blockAt(5, 5);
    glass.clearFaceImages();
    const die = DiceSymbol.create('D6', DiceType.D6, 1);
    die.location = { name: 'table', x: 5 * GRID, y: 5 * GRID };
    PeerCursor.createMyCursor().role = PeerRole.Player;
    await settled();
    const top = onPage(5, 5, 2 * GRID);
    const frame = onPage(5, 5, 1);

    expect(service.pressedAt(top.x, top.y)).toBeNull();
    expect(service.pressedAt(frame.x, frame.y)?.target.id).toBe(die.identifier);
    expect(service.shownAt(frame.x, frame.y).map((hit) => hit.target.id)).not.toContain(glass.identifier);
    expect(service.allAt(frame.x, frame.y).map((hit) => hit.target.id)).toContain(glass.identifier);
    expect(service.landingAt(top.x, top.y).z).toBeCloseTo(2 * GRID, 6);

    PeerCursor.myCursor.role = PeerRole.GameMaster;
    expect(service.pressedAt(top.x, top.y)?.target.id).toBe(glass.identifier);

    vi.spyOn(TestBed.inject(TablePiecesService), 'isBlockShown').mockReturnValue(false);
    expect(service.pressedAt(top.x, top.y)).toBeNull();
  });

  it('keeps a press on a block locked in place with no piece behind it, for its menu and its door', async () => {
    const block = blockAt(5, 5);
    block.isLocked = true;
    await settled();
    const top = onPage(5, 5, 2 * GRID);

    expect(service.pressedAt(top.x, top.y)?.target.id).toBe(block.identifier);
  });

  it('lands on a coin where its disc lies, and beside it on nothing', async () => {
    const coin = Coin.create('coin');
    coin.location = { name: 'table', x: 5 * GRID, y: 5 * GRID };
    await settled();

    const top = onPage(5, 5, 6);
    expect(service.pickAt(top.x, top.y)?.target).toMatchObject({ id: coin.identifier, layer: 'coin' });
    const corner = pageOfTablePoint(camera.sceneMatrix()!, 5 * GRID + 3, 5 * GRID + 3, 6);
    expect(service.pickAt(corner.x, corner.y)).toBeNull();
  });

  /** Stands a character a cell tall in cell (5, 5), its picture solid along its left half and clear along its right. */
  async function standHero(): Promise<GameCharacter> {
    const character = GameCharacter.create('hero', 1, 'hero-picture');
    character.location = { name: 'table', x: 5 * GRID, y: 5 * GRID };
    table.appendChild(character);
    vi.spyOn(TestBed.inject(ImageService), 'getEmptyOr').mockReturnValue({
      isEmpty: false,
      url: 'blob:hero',
    } as unknown as ImageFile);
    const pictures = TestBed.inject(PictureSizeService);
    vi.spyOn(pictures, 'sizeOf').mockReturnValue({ width: 2, height: 2 });
    // The picture is solid along its left half and clear along its right.
    vi.spyOn(pictures, 'maskOf').mockReturnValue({ width: 2, height: 2, alpha: new Uint8Array([255, 0, 255, 0]) });
    TestBed.inject(PiecePicturesService).show(character.identifier, {
      url: 'blob:pedestal',
      widthPx: GRID,
      heightPx: GRID,
    });
    await settled();
    return character;
  }

  /** Where the left and the right half of the hero's picture are drawn on the page, a quarter from its top. */
  function heroHalves(): { solid: { x: number; y: number }; clear: { x: number; y: number } } {
    const solid = pageOfTablePoint(
      camera.sceneMatrix()!,
      5 * GRID + GRID / 2 - 10,
      5 * GRID + GRID / 2,
      1 + GRID * 0.75
    );
    const clear = pageOfTablePoint(
      camera.sceneMatrix()!,
      5 * GRID + GRID / 2 + 10,
      5 * GRID + GRID / 2,
      1 + GRID * 0.75
    );
    return { solid, clear };
  }

  it('lands on a picture lying flat only inside the areas it is the piece within, as what of a range is painted', () => {
    const frame = surfaceFrame('floor', { widthPx: table.width * GRID, depthPx: table.height * GRID, wallHeightPx: 0 });
    const shape = [
      { x: 0, y: 0 },
      { x: 3 * GRID, y: 0 },
      { x: 0, y: 3 * GRID },
    ];
    const cell = [
      { x: 3 * GRID, y: 3 * GRID },
      { x: 4 * GRID, y: 3 * GRID },
      { x: 4 * GRID, y: 4 * GRID },
      { x: 3 * GRID, y: 4 * GRID },
    ];
    vi.spyOn(TestBed.inject(TablePiecesService), 'sprites').mockReturnValue([
      lyingPicture({ id: 'range-1', kind: 'range', frame, x: 5 * GRID, y: 5 * GRID }, 0.25, {
        url: 'blob:range',
        widthPx: 4 * GRID,
        heightPx: 4 * GRID,
        pickAreas: [shape, cell],
      }),
    ]);

    const inShape = onPage(5, 5, 0.25);
    const inCell = onPage(8, 8, 0.25);
    const between = onPage(7, 6, 0.25);
    expect(service.pickAt(inShape.x, inShape.y)?.target.id).toBe('range-1');
    expect(service.pickAt(inCell.x, inCell.y)?.target.id).toBe('range-1');
    expect(service.pickAt(between.x, between.y)).toBeNull();
  });

  it('lands on a range following the raised ground where the ground lifts it', () => {
    const frame = surfaceFrame('floor', { widthPx: table.width * GRID, depthPx: table.height * GRID, wallHeightPx: 0 });
    const raised: GroundSurface = {
      isFlat: false,
      sampleAt: () => 2,
      paintAt: () => null,
      heightAt: () => 2,
      extent: null,
    };
    vi.spyOn(TestBed.inject(StandingGroundService), 'surface').mockReturnValue(raised);
    const lying = lyingPicture({ id: 'range-1', kind: 'range', frame, x: 5 * GRID, y: 5 * GRID }, 0.25, {
      url: 'blob:range',
      widthPx: 2 * GRID,
      heightPx: 2 * GRID,
    });
    vi.spyOn(TestBed.inject(TablePiecesService), 'sprites').mockReturnValue([{ ...lying, drapes: { liftPx: 0.25 } }]);

    const onGround = onPage(5, 5, 2 * GRID + 0.25);
    expect(service.pickAt(onGround.x, onGround.y)?.target.id).toBe('range-1');
  });

  it('lands on no light that went with the wall it hangs on, and on it again as the wall stands', () => {
    const frame = surfaceFrame('floor', { widthPx: table.width * GRID, depthPx: table.height * GRID, wallHeightPx: 0 });
    const lying = lyingPicture({ id: 'lamp-1', kind: 'light-source', frame, x: 5 * GRID, y: 5 * GRID }, 0.25, {
      url: 'blob:lamp',
      widthPx: 2 * GRID,
      heightPx: 2 * GRID,
    });
    vi.spyOn(TestBed.inject(TablePiecesService), 'sprites').mockReturnValue([lying]);
    const gone = vi.spyOn(TestBed.inject(JoinedWallsService), 'goneLights').mockReturnValue(new Set(['lamp-1']));
    const at = onPage(5, 5, 0.25);

    expect(service.pickAt(at.x, at.y)).toBeNull();

    gone.mockReturnValue(new Set());
    expect(service.pickAt(at.x, at.y)?.target.id).toBe('lamp-1');
  });

  it('passes a press through the clear parts of a character’s picture, and lands on it where it is drawn', async () => {
    const character = await standHero();
    const { solid, clear } = heroHalves();

    expect(service.pickAt(solid.x, solid.y)?.target.id).toBe(character.identifier);
    expect(service.pickAt(clear.x, clear.y)).toBeNull();
  });

  describe('on an adventure', () => {
    beforeEach(() => {
      TestBed.inject(MoveWardenService).current = {} as MoveWarden;
    });

    afterEach(() => {
      TestBed.inject(MoveWardenService).current = null;
    });

    it('takes a character by the clear parts of its picture, unless another piece shows through them', async () => {
      const character = await standHero();
      const { clear } = heroHalves();
      expect(service.pressedAt(clear.x, clear.y)?.target.id).toBe(character.identifier);

      TestBed.inject(MoveWardenService).current = null;
      expect(service.pressedAt(clear.x, clear.y)).toBeNull();

      TestBed.inject(MoveWardenService).current = {} as MoveWarden;
      const behind = service.landingAt(clear.x, clear.y);
      const die = DiceSymbol.create('D6', DiceType.D6, 1);
      die.location = { name: 'table', x: Math.floor(behind.x / GRID) * GRID, y: Math.floor(behind.y / GRID) * GRID };
      await settled();
      expect(service.pressedAt(clear.x, clear.y)?.target.id).toBe(die.identifier);
    });

    it('keeps a press on a block standing in front of the clear part of a picture', async () => {
      await standHero();
      const { clear } = heroHalves();
      const block = blockAt(5, 6);
      await settled();
      expect(service.allAt(clear.x, clear.y)[0]?.target.id).toBe(block.identifier);

      expect(service.pressedAt(clear.x, clear.y)?.target.id).toBe(block.identifier);
      block.isLocked = true;
      expect(service.pressedAt(clear.x, clear.y)?.target.id).toBe(block.identifier);
    });

    it('gives a press on the clear part of a picture to a door seen through it', async () => {
      await standHero();
      const { clear } = heroHalves();
      const behind = service.landingAt(clear.x, clear.y);
      const door = blockAt(Math.floor(behind.x / GRID), Math.floor(behind.y / GRID));
      door.doorStyle = DoorStyle.SWING;
      await settled();
      expect(service.allAt(clear.x, clear.y)[0]?.target.id).toBe(door.identifier);

      expect(service.pressedAt(clear.x, clear.y)?.target.id).toBe(door.identifier);
      door.isLocked = true;
      expect(service.pressedAt(clear.x, clear.y)?.target.id).toBe(door.identifier);
    });

    it('presses a door just behind the wall a press lands on, and not one a cell farther off', async () => {
      const wall = blockAt(5, 6);
      wall.isLocked = true;
      const door = blockAt(5, 5);
      door.doorStyle = DoorStyle.SWING;
      await settled();
      const shared = pageOfTablePoint(camera.sceneMatrix()!, 5.5 * GRID, 6 * GRID, GRID);
      expect(service.allAt(shared.x, shared.y).map((hit) => hit.target.id)).toEqual([wall.identifier, door.identifier]);

      expect(service.pressedAt(shared.x, shared.y)?.target.id).toBe(door.identifier);
      door.doorStyle = DoorStyle.NONE;
      expect(service.pressedAt(shared.x, shared.y)?.target.id).toBe(wall.identifier);
      door.doorStyle = DoorStyle.SWING;
      TestBed.inject(MoveWardenService).current = null;
      expect(service.pressedAt(shared.x, shared.y)?.target.id).toBe(wall.identifier);

      TestBed.inject(MoveWardenService).current = {} as MoveWarden;
      door.location = { name: 'table', x: 5 * GRID, y: 3 * GRID };
      await settled();
      const backEdge = pageOfTablePoint(camera.sceneMatrix()!, 5.5 * GRID, 6 * GRID + 5, 2 * GRID);
      expect(service.allAt(backEdge.x, backEdge.y).map((hit) => hit.target.id)).toEqual([
        wall.identifier,
        door.identifier,
      ]);
      expect(service.pressedAt(backEdge.x, backEdge.y)?.target.id).toBe(wall.identifier);
    });
  });

  it('tells what of the floor a character’s picture hides and where its corners lie, and one standing in for a model hides as much', async () => {
    const character = await standHero();
    const { solid, clear } = heroHalves();
    const picture = TestBed.inject(TablePiecesService)
      .sprites()
      .find((sprite) => sprite.id === `${character.identifier}#picture`)!;
    const behindSolid = service.landingAt(solid.x, solid.y);
    const behindClear = service.landingAt(clear.x, clear.y);
    expect(behindSolid.z).toBe(0);

    const sight = service.pictureSightOf(picture)!;
    expect(sight.hides('floor', behindSolid.x, behindSolid.y)).toBe(true);
    expect(sight.hides('floor', behindClear.x, behindClear.y)).toBe(false);

    const forModel = service.pictureSightOf({ ...picture, hidden: true })!;
    expect(forModel.hides('floor', behindSolid.x, behindSolid.y)).toBe(true);
    expect(forModel.hides('floor', behindClear.x, behindClear.y)).toBe(false);
    expect(forModel.cornerOnPage(1)).toEqual(sight.cornerOnPage(1));
  });
});
