import { TestBed } from '@angular/core/testing';
import { TableHistoryService } from '@axe/application/tabletop/history/table-history.service';
import { MovePlannerService } from '@axe/application/tabletop/move-planner.service';
import {
  HELD_STEP_MS,
  KEY_WALK_RESTS_MS,
  type KeyStep,
  PieceKeyWalkService,
} from '@axe/application/tabletop/piece-key-walk.service';
import { MOVE_STEP_MS } from '@axe/application/tabletop/piece-step.service';
import { TriggerFireService } from '@axe/application/tabletop/trigger-fire.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DataElement } from '@axe/domain/data/data-element';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GameTable, GridType } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { keepPlayersToOwnPieces, sitAsPlayerInRoom } from '@axe/testing/play-limits-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const GRID = 50;

describe('PieceKeyWalkService', () => {
  let walk: PieceKeyWalkService;
  let table: GameTable;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    table = new GameTable();
    table.width = 12;
    table.height = 12;
    table.gridSize = GRID;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    await TestBed.inject(TableHistoryService).start();
    vi.useFakeTimers();
    walk = TestBed.inject(PieceKeyWalkService);
  });

  afterEach(() => {
    walk.settle();
    vi.useRealTimers();
    vi.restoreAllMocks();
    Config.instance.moveStrict = false;
    Config.instance.piecesShareCells = null;
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  function pieceAt(col: number, row: number, size = 1): GameCharacter {
    const piece = GameCharacter.create('コマ', size, '');
    piece.location = { name: 'table', x: col * GRID, y: row * GRID };
    return piece;
  }

  function wallAt(col: number, row: number, height = 2): void {
    const wall = Terrain.create('壁', 1, 1, height, '', '');
    wall.location = { name: 'table', x: col * GRID, y: row * GRID };
    table.appendChild(wall);
  }

  const at = (piece: GameCharacter) => [piece.location.x / GRID, piece.location.y / GRID];
  const up: KeyStep = { bearing: 0, move: 'forward', held: false };

  /** Presses a key for the pieces and waits until the step has been taken. */
  async function press(pieces: readonly GameCharacter[], step: Partial<KeyStep> = {}): Promise<boolean> {
    const taken = walk.press(pieces, { ...up, ...step });
    await vi.advanceTimersByTimeAsync(MOVE_STEP_MS * 3);
    return taken;
  }

  it('walks a piece a cell the way the key points up the screen, however the table is turned', async () => {
    const piece = pieceAt(5, 5);

    expect(await press([piece])).toBe(true);
    expect(at(piece)).toEqual([5, 4]);
    await press([piece], { move: 'right' });
    expect(at(piece)).toEqual([6, 4]);
    await press([piece], { bearing: 90 });
    expect(at(piece)).toEqual([7, 4]);
    await press([piece], { bearing: 80, move: 'left' });
    expect(at(piece)).toEqual([7, 3]);
  });

  it('walks over a side of a hex on six keys, and leaves the two of them squares have no way for', async () => {
    const piece = pieceAt(5, 5);
    expect(await press([piece], { move: 'backLeft' })).toBe(false);

    table.gridType = GridType.HEX_VERTICAL;
    const before = piece.location.x;
    expect(await press([piece], { move: 'backLeft' })).toBe(true);
    expect(piece.location.x).not.toBe(before);
  });

  it('is stopped by a wall, by a piece standing there and by the edge of the board', async () => {
    const piece = pieceAt(5, 5);
    wallAt(5, 4);
    Config.instance.piecesShareCells = false;
    pieceAt(6, 5);
    const cornered = pieceAt(0, 0);

    await press([piece]);
    await press([piece], { move: 'right' });
    await press([cornered]);
    await press([cornered], { move: 'left' });

    expect(at(piece)).toEqual([5, 5]);
    expect(at(cornered)).toEqual([0, 0]);
  });

  it('walks several together, those in front making way for those behind, and leaves behind what is stopped', async () => {
    const back = pieceAt(5, 6);
    const front = pieceAt(5, 5);
    const stopped = pieceAt(8, 5);
    wallAt(8, 4);

    await press([back, front, stopped]);

    expect([back, front, stopped].map(at)).toEqual([
      [5, 5],
      [5, 4],
      [8, 5],
    ]);
  });

  it('takes the pieces a mount carries along once, and walks the mount of one riding it', async () => {
    const mount = pieceAt(5, 5, 2);
    mount.mountable = '1';
    const rider = pieceAt(5, 5);
    rider.ridingOn = mount.identifier;
    rider.rideSeat = 'rider';

    await press([rider, mount]);

    expect(at(mount)).toEqual([5, 4]);
  });

  it('takes the steps of one walk back at once, though the last has only just been taken', async () => {
    const history = TestBed.inject(TableHistoryService);
    const piece = pieceAt(5, 5);
    const other = pieceAt(7, 5);

    await press([piece, other]);
    await press([piece, other]);
    history.undo();

    expect([piece, other].map(at)).toEqual([
      [5, 5],
      [7, 5],
    ]);
  });

  it('counts a walk gone on with after a rest, or after a press of the pointer, as another', async () => {
    const history = TestBed.inject(TableHistoryService);
    const piece = pieceAt(5, 5);

    await press([piece]);
    await vi.advanceTimersByTimeAsync(KEY_WALK_RESTS_MS);
    await press([piece]);
    document.dispatchEvent(new Event('pointerdown'));
    await press([piece]);
    expect(at(piece)).toEqual([5, 2]);

    history.undo();
    expect(at(piece)).toEqual([5, 3]);
    history.undo();
    expect(at(piece)).toEqual([5, 4]);
  });

  it('sets off ground that waits for a walk to end once the piece has come to rest', async () => {
    const triggers = TestBed.inject(TriggerFireService);
    const stepped = vi.spyOn(triggers, 'stepped');
    const rested = vi.spyOn(triggers, 'rested');
    const piece = pieceAt(5, 5);

    await press([piece]);
    await press([piece]);
    expect(stepped.mock.calls.map((call) => call[3])).toEqual([false, false]);
    expect(rested).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(KEY_WALK_RESTS_MS);
    expect(rested).toHaveBeenCalledTimes(1);
  });

  it('moves nothing locked in place, nor another player’s piece where the room keeps players to their own', async () => {
    const locked = pieceAt(5, 5);
    locked.isLock = true;
    await press([locked]);
    expect(at(locked)).toEqual([5, 5]);

    const theirs = pieceAt(7, 5);
    theirs.owner = 'somebody';
    sitAsPlayerInRoom();
    keepPlayersToOwnPieces(true);
    await press([theirs]);
    keepPlayersToOwnPieces(false);
    expect(at(theirs)).toEqual([7, 5]);
  });

  it('takes a key held down no faster than it can be let go of, with no step to come once it is', async () => {
    const piece = pieceAt(5, 9);

    walk.press([piece], up);
    for (let ms = 0; ms < HELD_STEP_MS * 3; ms += 20) {
      await vi.advanceTimersByTimeAsync(20);
      walk.press([piece], { ...up, held: true });
    }
    const left = at(piece);
    await vi.advanceTimersByTimeAsync(HELD_STEP_MS * 3);

    expect(left).toEqual([5, 5]);
    expect(at(piece)).toEqual(left);
  });

  it('leaves the key alone with no piece on the table picked', async () => {
    const away = pieceAt(5, 5);
    away.location = { name: 'graveyard', x: 0, y: 0 };

    expect(await press([])).toBe(false);
    expect(await press([away])).toBe(false);
  });

  it('says why a mount nobody rides stays where it is', async () => {
    const show = vi.spyOn(TestBed.inject(SnackbarService), 'show').mockImplementation(() => {});
    const mount = pieceAt(5, 5);
    mount.mountable = '1';
    PeerCursor.myCursor.role = PeerRole.Player;

    await press([mount]);
    await press([mount], { held: true });

    expect(at(mount)).toEqual([5, 5]);
    expect(show).toHaveBeenCalledTimes(1);
  });

  describe('in a room that has every move worked out first', () => {
    beforeEach(() => {
      Config.instance.moveStrict = true;
    });

    it('draws the way on a cell at a time, back again, and leaves the piece until it is told to walk', async () => {
      const planner = TestBed.inject(MovePlannerService);
      const piece = pieceAt(5, 5);
      DataElement.findElementByReference(piece.rootDataElement!, '移動')!.value = 3;

      await press([piece]);
      await press([piece]);
      await press([piece], { move: 'right' });
      await press([piece], { move: 'left' });
      expect(planner.isPlanning()).toBe(true);
      expect(at(piece)).toEqual([5, 5]);

      const run = planner.run();
      await vi.advanceTimersByTimeAsync(MOVE_STEP_MS * 5);
      await run;
      expect(at(piece)).toEqual([5, 3]);
    });

    it('draws no further than the piece may go', async () => {
      const planner = TestBed.inject(MovePlannerService);
      const piece = pieceAt(5, 5);
      DataElement.findElementByReference(piece.rootDataElement!, '移動')!.value = 2;

      for (let k = 0; k < 4; k++) await press([piece]);
      const run = planner.run();
      await vi.advanceTimersByTimeAsync(MOVE_STEP_MS * 5);
      await run;

      expect(at(piece)).toEqual([5, 3]);
    });
  });
});
