import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { AdventureWardenService } from '@axe/application/adventure/adventure-warden.service';
import { MOVE_STEP_MS, PieceStepService } from '@axe/application/tabletop/piece-step.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { changeRunOptions } from '@axe/domain/adventure/run-records';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

describe('AdventureMarchService', () => {
  let warden: AdventureWardenService;
  let store: ObjectStore;
  let floor: LittleFloor;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    store = TestBed.inject(ObjectStore);
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    PeerCursor.myCursor.userId = 'me';
    warden = TestBed.inject(AdventureWardenService);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  async function floorOf(...rows: string[]): Promise<void> {
    floor = littleFloor(rows);
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
  }

  const at = (letter: string) => floor.standing(floor.piece(letter));
  const steps = (count: number) => vi.advanceTimersByTimeAsync(count * MOVE_STEP_MS);

  /** Carries a piece by hand along the first row to a column and lets go of it there. */
  function carry(letter: string, col: number): void {
    const piece = floor.piece(letter);
    warden.lifted(piece);
    piece.location = { ...piece.location, x: col * 50 };
    warden.setDown([piece]);
    warden.released();
  }

  function walk(letter: string, col: number): void {
    const [from] = at(letter);
    const towards = Math.sign(col - from);
    const way = Array.from({ length: Math.abs(col - from) + 1 }, (_, step) => ({
      x: (from + step * towards) * 50 + 25,
      y: 25,
    }));
    void warden.walk(floor.piece(letter), way);
  }

  it('has the others come up beside one that is put down, step by step', async () => {
    await floorOf('cba.......');
    carry('a', 7);
    expect([at('b'), at('c')]).toEqual([
      [1, 0],
      [0, 0],
    ]);
    await steps(2);
    expect([at('b')[0] > 1, at('b')[0] < 6]).toEqual([true, true]);
    await steps(8);
    expect([at('a'), at('b'), at('c')]).toEqual([
      [7, 0],
      [6, 0],
      [5, 0],
    ]);
  });

  it('has them go along with one that walks, and go on from where they are as it walks on', async () => {
    await floorOf('cba.......');
    walk('a', 5);
    await steps(2);
    walk('a', 8);
    await steps(12);
    expect([at('a'), at('b'), at('c')]).toEqual([
      [8, 0],
      [7, 0],
      [6, 0],
    ]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('has nobody walk on, the one put down or those behind, once the party is on another floor', async () => {
    await floorOf('cba.......');
    walk('a', 8);
    await steps(3);
    const other = new GameTable();
    other.initialize();
    const stood = ['a', 'b', 'c'].map(at);
    floor.run.tableIdentifier = other.identifier;
    await steps(12);
    expect(['a', 'b', 'c'].map(at)).toEqual(stood);
  });

  it('lets one turn back in a passage through those behind it', async () => {
    await floorOf('..cba.....');
    carry('a', 3);
    await steps(6);
    expect(at('a')).toEqual([3, 0]);
    expect(new Set(['a', 'b', 'c'].map((letter) => at(letter)[0])).size).toBe(3);
  });

  it('leaves the others where they are on an adventure told so, and in front of nobody who is in their way', async () => {
    await floorOf('b..c.a....');
    floor.run.options = changeRunOptions('', { marchesTogether: false });
    carry('a', 8);
    await steps(8);
    expect([at('b'), at('c')]).toEqual([
      [0, 0],
      [3, 0],
    ]);
    carry('a', 3);
    expect(at('a')).toEqual([4, 0]);
  });

  it('takes along neither the fallen, nor one somebody else in the room plays, nor one in a hand', async () => {
    await floorOf('dcb.a......');
    const other = new PeerCursor();
    Object.assign(other, { userId: 'other', role: PeerRole.Player });
    vi.spyOn(PeerCursor, 'linkedCursors').mockReturnValue([PeerCursor.myCursor, other]);
    rulesFieldOf(floor.piece('b'), 'hp')!.currentValue = 0;
    floor.piece('c').owner = 'other';
    other.carrying = floor.piece('d').sceneKey;
    carry('a', 8);
    await steps(8);
    expect([at('b'), at('c'), at('d')]).toEqual([
      [2, 0],
      [1, 0],
      [0, 0],
    ]);

    vi.mocked(PeerCursor.linkedCursors).mockReturnValue([PeerCursor.myCursor]);
    carry('a', 9);
    await steps(10);
    expect([at('b'), at('c')[0] > 2, at('d')[0] > 2]).toEqual([[2, 0], true, true]);
  });

  it('takes along none who can do nothing for now, as one who has been turned to stone', async () => {
    await floorOf('.cb.a......');
    const effects = [{ name: 'Gaze', from: 'x', condition: 'petrified', until: 'cured' }];
    floor.run.fighters = JSON.stringify({ [floor.piece('b').sceneKey]: { effects } });
    carry('a', 8);
    await steps(8);
    expect([at('b'), at('c')[0] > 2]).toEqual([[2, 0], true]);
  });

  it('takes along none who does as another would have it, as one whose curse has taken it over', async () => {
    await floorOf('.cb.a......');
    const effects = [{ name: 'Bite', from: 'x', until: 'cured', ails: 'curse', sways: true, boon: {} }];
    floor.run.fighters = JSON.stringify({ [floor.piece('b').sceneKey]: { effects } });
    carry('a', 8);
    await steps(8);
    expect([at('b'), at('c')[0] > 2]).toEqual([[2, 0], true]);
  });

  it('has only those who go quietly go along with one who does, taking twice as long', async () => {
    await floorOf('cba.......');
    const quiet = { hidden: 15 };
    floor.run.fighters = JSON.stringify({ [floor.piece('a').sceneKey]: quiet, [floor.piece('b').sceneKey]: quiet });
    carry('a', 7);
    await steps(6);
    expect([at('b')[0] < 6, at('c')]).toEqual([true, [0, 0]]);
    await steps(6);
    expect([at('b'), at('c')]).toEqual([
      [6, 0],
      [0, 0],
    ]);

    floor.run.fighters = '';
    floor.run.fighters = JSON.stringify({ [floor.piece('b').sceneKey]: quiet });
    carry('a', 8);
    await steps(12);
    expect([at('b'), at('c')]).toEqual([
      [7, 0],
      [6, 0],
    ]);
  });

  it('stops them short of where a foe would notice them, and of ground that has yet to be seen', async () => {
    await floorOf('ba........##', '##.#######..', '##........B.');
    floor.run.options = changeRunOptions('', { stopsAtNotice: false });
    const piece = floor.piece('a');
    warden.lifted(piece);
    piece.location = { ...piece.location, x: 5 * 50, y: 2 * 50 };
    warden.setDown([piece]);
    warden.released();
    await steps(12);
    expect(at('a')).toEqual([5, 2]);
    expect(at('b')[1]).toBeLessThan(2);

    vi.spyOn(TestBed.inject(VisionService), 'isCellShown').mockImplementation((_, cell) => cell % 12 < 3);
    const [before] = at('b');
    carry('a', 5);
    await steps(12);
    expect([before <= 2, at('b')[0] <= 2]).toEqual([true, true]);
  });

  it('has them go round the traps they know of, and stop on one they do not', async () => {
    await floorOf('ba........', '..........');
    floor.run.snares = JSON.stringify([{ id: 't0', kind: 'pit', tier: 0, cells: [3], known: true }]);
    carry('a', 8);
    await steps(12);
    expect([at('a'), at('b')[0] > 5]).toEqual([[8, 0], true]);

    floor.run.snares = JSON.stringify([{ id: 't0', kind: 'pit', tier: 0, cells: [3, 13], look: [1, 1] }]);
    floor.piece('a').location = { ...floor.piece('a').location, x: 250 };
    floor.piece('b').location = { ...floor.piece('b').location, x: 0, y: 0 };
    carry('a', 8);
    await steps(12);
    expect(at('b')[0]).toBe(3);
  });

  it('leaves off as a fight begins, and once one of them is taken up or moved by itself', async () => {
    await floorOf('cba.........');
    carry('a', 9);
    await steps(2);
    const went = at('b')[0];
    carry('b', 2);
    await steps(1);
    expect(at('b')).toEqual([2, 0]);
    expect(went).toBeGreaterThan(1);

    carry('a', 10);
    await steps(1);
    floor.run.fight = JSON.stringify({ bands: [], order: ['x'] });
    await steps(1);
    const held = [at('b'), at('c')];
    await steps(8);
    expect([at('b'), at('c')]).toEqual(held);
  });

  it('has one that was going along leave off as it is sent on a way of its own', async () => {
    await floorOf('.ba.........');
    carry('a', 9);
    await steps(3);
    const [col] = at('b');
    walk('b', col - 1);
    await steps(12);
    expect(at('b')).toEqual([col - 1, 0]);
  });

  it('never has one take two steps at a time, however the one they go with is moved about', async () => {
    await floorOf('ba..........');
    let going = 0;
    let most = 0;
    vi.spyOn(TestBed.inject(PieceStepService), 'step').mockImplementation(async () => {
      most = Math.max(most, ++going);
      await new Promise((rest) => setTimeout(rest, MOVE_STEP_MS));
      going--;
      return 0;
    });
    carry('a', 6);
    await steps(1.5);
    carry('a', 9);
    await steps(12);
    expect([most, going]).toEqual([1, 0]);
  });

  it('is nobody’s doing but that of the one who is moved, as to what may be taken back', async () => {
    await floorOf('ba.......');
    const unwatched = vi.spyOn(GameObject, 'unwatched');
    carry('a', 6);
    await steps(8);
    expect(unwatched.mock.calls.length).toBeGreaterThanOrEqual(4);
  });

  it('is not for a master who leads the adventure rather than going on it', async () => {
    await floorOf('ba.......');
    floor.run.options = changeRunOptions('', { masterExplores: false });
    carry('a', 6);
    await steps(8);
    expect([at('a'), at('b')]).toEqual([
      [6, 0],
      [0, 0],
    ]);
    expect(TestBed.inject(AdventureRunService).mayPlay(floor.piece('b'))).toBe(true);
  });
});
