import { TestBed } from '@angular/core/testing';
import { FirstPersonService } from '@axe/application/tabletop/first-person.service';
import { TableHistoryService } from '@axe/application/tabletop/history/table-history.service';
import { MovePlannerService } from '@axe/application/tabletop/move-planner.service';
import { PieceKeyWalkService } from '@axe/application/tabletop/piece-key-walk.service';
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
import { TableTrigger } from '@axe/domain/tabletop/table-trigger';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const GRID = 50;

/** Every way a piece is walked that can be taken back, each set going up the board from where the piece stands. */
const WALKS: readonly { readonly by: string; readonly begin: (piece: GameCharacter) => void }[] = [
  { by: 'a key', begin: (piece) => walkByKey(piece) },
  { by: 'a way of cells worked out', begin: (piece) => walkPlanned(piece) },
  {
    by: 'a way of straight legs worked out',
    begin: (piece) => {
      TableSelecter.instance.viewTable!.gridType = GridType.NONE;
      Config.instance.pathMove = true;
      walkPlanned(piece);
    },
  },
  { by: 'its own eye', begin: (piece) => void TestBed.inject(FirstPersonService).walkPiece(piece, 'forward') },
];

function walkByKey(piece: GameCharacter): void {
  TestBed.inject(PieceKeyWalkService).press([piece], { bearing: 0, move: 'forward', held: false });
}

/** Walks a piece three cells up the board along a way worked out. */
function walkPlanned(piece: GameCharacter): void {
  const planner = TestBed.inject(MovePlannerService);
  planner.begin(piece);
  for (let cell = 0; cell < 3; cell++) planner.stretch(0, 'forward');
  void planner.run();
}

describe('taking back a walk still going on', () => {
  let history: TableHistoryService;
  let table: GameTable;
  let piece: GameCharacter;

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
    history = TestBed.inject(TableHistoryService);
    await history.start();
    await TestBed.inject(TriggerFireService).fetchSpringAhead();
    vi.useFakeTimers();
    piece = GameCharacter.create('コマ', 1, '');
    piece.location = { name: 'table', x: 4 * GRID, y: 8 * GRID };
    DataElement.findElementByReference(piece.rootDataElement!, '移動')!.value = 5;
    history.record(() => {
      piece.location.x = 5 * GRID;
      piece.update();
    });
  });

  afterEach(() => {
    TestBed.inject(SnackbarService).dismiss();
    TestBed.inject(PieceKeyWalkService).settle();
    vi.useRealTimers();
    Config.instance.pathMove = false;
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  const at = () => [piece.location.x / GRID, piece.location.y / GRID];
  const shown = () => TestBed.inject(SnackbarService).current()?.message;
  const midStep = () => vi.advanceTimersByTimeAsync(MOVE_STEP_MS / 2);
  const longAfter = () => vi.advanceTimersByTimeAsync(5000);

  describe.each(WALKS)('by $by', ({ begin }) => {
    it('puts the piece back where the walk began, and leaves what was done before it to the next', async () => {
      begin(piece);
      await midStep();
      history.undo();
      await longAfter();
      expect([at(), shown()]).toEqual([[5, 8], '「コマ」の移動を元に戻しました']);

      history.undo();
      expect(at()).toEqual([4, 8]);
    });

    it('takes back as much as it is asked to while it goes on, and makes it again after', async () => {
      begin(piece);
      await midStep();
      history.undo();
      history.undo();
      history.redo();
      await longAfter();
      expect(at()).toEqual([5, 8]);

      history.redo();
      const [col, row] = at();
      expect(col).toBe(5);
      expect(row).toBeLessThan(8);
    });

    it('goes no further than the step being taken', async () => {
      begin(piece);
      await midStep();
      history.undo();
      await vi.advanceTimersByTimeAsync(MOVE_STEP_MS);
      expect(at()).toEqual([5, 8]);
    });

    it('has nothing to make again, and goes on', async () => {
      history.undo();
      begin(piece);
      await midStep();
      history.redo();
      expect(shown()).toBe('やり直せる操作はありません');
      await longAfter();
      const [col, row] = at();
      expect(col).toBe(4);
      expect(row).toBeLessThan(8);
    });
  });

  it('takes back the walk rather than the harm the ground did as the step being taken ended', async () => {
    const life = DataElement.findElementByReference(piece.rootDataElement!, 'HP')!;
    const full = life.currentValue;
    layTrap(5, 7, 'enter');

    walkByKey(piece);
    await midStep();
    history.undo();
    await longAfter();
    expect(at()).toEqual([5, 8]);
    expect(life.currentValue).toBe(Number(full) - 3);

    history.undo();
    expect([at(), life.currentValue]).toEqual([[5, 8], full]);
  });

  it('springs no ground that waits for a walk to end, where a walk by keys is taken back before it has', async () => {
    const life = DataElement.findElementByReference(piece.rootDataElement!, 'HP')!;
    const full = life.currentValue;
    layTrap(5, 7, 'stop');

    walkByKey(piece);
    await vi.advanceTimersByTimeAsync(MOVE_STEP_MS * 3);
    history.undo();
    await longAfter();

    expect([at(), life.currentValue]).toEqual([[5, 8], full]);
  });

  it('takes no step pressed ahead of taking a walk back, and one pressed after it', async () => {
    walkByKey(piece);
    walkByKey(piece);
    await midStep();
    history.undo();
    await longAfter();
    expect(at()).toEqual([5, 8]);

    walkByKey(piece);
    await midStep();
    history.undo();
    TestBed.inject(PieceKeyWalkService).press([piece], { bearing: 0, move: 'right', held: false });
    await longAfter();
    expect(at()).toEqual([6, 8]);
  });

  it('brings back what a mount walked by keys carries along, though a press of the pointer ended the walk mid-step', async () => {
    piece.mountable = '1';
    const rider = GameCharacter.create('騎手', 1, '');
    rider.location = { name: 'table', x: piece.location.x, y: piece.location.y };
    rider.ridingOn = piece.identifier;
    rider.rideSeat = 'rider';

    walkByKey(piece);
    await midStep();
    document.dispatchEvent(new Event('pointerdown'));
    await longAfter();
    expect(rider.location.y).toBe(7 * GRID);

    history.undo();
    expect([at(), rider.location.y / GRID]).toEqual([[5, 8], 8]);
  });

  it('puts back a piece caught halfway up a ledge', async () => {
    const ledge = Terrain.create('段', 1, 1, 1, '', '');
    ledge.location = { name: 'table', x: 5 * GRID, y: 7 * GRID };
    table.appendChild(ledge);
    walkByKey(piece);
    await midStep();
    expect(piece.location.y).not.toBe(8 * GRID);

    history.undo();
    await longAfter();
    expect([at(), piece.posZ]).toEqual([[5, 8], 0]);
  });

  function layTrap(col: number, row: number, moment: 'enter' | 'stop'): void {
    const trap = new TableTrigger();
    Object.assign(trap, { col, row, moment, element: 'HP', amount: '3' });
    trap.initialize();
    table.appendChild(trap);
  }
});
