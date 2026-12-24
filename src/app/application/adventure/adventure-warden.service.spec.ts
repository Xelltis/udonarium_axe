import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureTurnService } from '@axe/application/adventure/adventure-turn.service';
import { AdventureWardenService } from '@axe/application/adventure/adventure-warden.service';
import { HandTurnService } from '@axe/application/adventure/hand-turn.service';
import { HeldPlacesService } from '@axe/application/tabletop/held-places.service';
import { PieceStepService } from '@axe/application/tabletop/piece-step.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { handOrder$, type HandOrderEvent } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { DEFAULT_RUN_OPTIONS } from '@axe/domain/adventure/run-records';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { pieceCornerOn } from '@axe/domain/tabletop/move/piece-on-grid';
import { ADVENTURE_PROVIDERS, floorInFight, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

const WAITS = '返事を待っているあいだは動かせません';

describe('AdventureWardenService', () => {
  let warden: AdventureWardenService;
  let store: ObjectStore;
  let told: string[];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    store = TestBed.inject(ObjectStore);
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.Player;
    warden = TestBed.inject(AdventureWardenService);
    told = [];
    vi.spyOn(TestBed.inject(SnackbarService), 'show').mockImplementation((text) => void told.push(`${text}`));
    vi.spyOn(TestBed.inject(PieceStepService), 'step').mockImplementation((piece, table, grid, cell) => {
      piece.location = { ...piece.location, ...pieceCornerOn(grid, piece, table.gridSize, cell) };
      return Promise.resolve(0);
    });
  });

  afterEach(() => {
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  async function floorOf(...rows: string[]): Promise<LittleFloor> {
    const floor = littleFloor(rows);
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    return floor;
  }

  /** Carries a piece by hand to a cell and lets go of it there. */
  function carry(piece: GameCharacter, col: number, row: number): void {
    warden.lifted(piece);
    piece.location = { ...piece.location, x: col * 50, y: row * 50 };
    warden.setDown([piece]);
    warden.released();
  }

  const way = (...cells: [number, number][]) => cells.map(([col, row]) => ({ x: col * 50 + 25, y: row * 50 + 25 }));

  it('leaves a piece put down where it could have walked to', async () => {
    const floor = await floorOf('a.....', '.###..', '......');
    carry(floor.piece('a'), 5, 2);
    expect(floor.standing(floor.piece('a'))).toEqual([5, 2]);
    expect(told).toEqual([]);
  });

  it('has nobody go anywhere while somebody is asked something with no fight on, and says so', async () => {
    const floor = await floorOf('ab....', '......');
    const { sceneKey } = floor.piece('b');
    const options = [{ id: 'yes', name: 'Yes' }];
    const asked = { key: 'the ask', who: sceneKey, about: { is: 'check', who: sceneKey }, options };
    floor.run.asks = JSON.stringify({ asked, doing: { is: 'look' }, nth: -1, tape: [], answers: [] });
    carry(floor.piece('a'), 3, 1);
    expect(floor.standing(floor.piece('a'))).toEqual([0, 0]);
    expect(await warden.walk(floor.piece('a'), way([0, 1], [1, 1]))).toBe(false);
    expect(floor.standing(floor.piece('a'))).toEqual([0, 0]);
    expect(told).toEqual([WAITS, WAITS]);

    floor.run.asks = '';
    carry(floor.piece('a'), 3, 1);
    expect(floor.standing(floor.piece('a'))).toEqual([3, 1]);
  });

  it('puts one back that was carried through a wall to where there is no way', async () => {
    const floor = await floorOf('a.#...', '..#...');
    carry(floor.piece('a'), 4, 0);
    expect(floor.standing(floor.piece('a'))).toEqual([0, 0]);
    expect(told).toEqual(['そこへは歩いて行けません']);
  });

  it('stops one at a shut door on its way and opens it, and lets it by once it stands open', async () => {
    const floor = await floorOf('a.#...', '..+...', '..#...');
    carry(floor.piece('a'), 4, 1);
    expect(floor.standing(floor.piece('a'))).toEqual([1, 1]);
    expect(floor.doors[0].isDoorOpen).toBe(true);

    carry(floor.piece('a'), 4, 1);
    expect(floor.standing(floor.piece('a'))).toEqual([4, 1]);
  });

  it('stops one where a foe first makes it out, rather than where it was put down', async () => {
    const floor = await floorOf('a#B#......', '.#.#......', '..........');
    carry(floor.piece('a'), 9, 2);
    expect(floor.standing(floor.piece('a'))).toEqual([1, 2]);
  });

  it('lets it go on where the room has it not stopped', async () => {
    const floor = await floorOf('a#B#......', '.#.#......', '..........');
    floor.run.options = JSON.stringify({ ...DEFAULT_RUN_OPTIONS, stopsAtNotice: false });
    carry(floor.piece('a'), 9, 2);
    expect(floor.standing(floor.piece('a'))).toEqual([9, 2]);
  });

  it('puts nobody on top of another', async () => {
    const floor = await floorOf('a..b..');
    floor.run.options = JSON.stringify({ ...DEFAULT_RUN_OPTIONS, marchesTogether: false });
    carry(floor.piece('a'), 3, 0);
    expect(floor.standing(floor.piece('a'))).toEqual([2, 0]);
  });

  it('goes no farther than the party has seen of the floor', async () => {
    const floor = await floorOf('a.......');
    vi.spyOn(TestBed.inject(VisionService), 'isCellShown').mockImplementation((_, cell) => cell < 4);
    carry(floor.piece('a'), 7, 0);
    expect(floor.standing(floor.piece('a'))).toEqual([3, 0]);
  });

  it('has no say in a foe, nor in what a master who leads the adventure moves', async () => {
    const floor = await floorOf('a.#B..', '..#...');
    carry(floor.piece('B'), 0, 1);
    expect(floor.standing(floor.piece('B'))).toEqual([0, 1]);

    floor.run.options = JSON.stringify({ ...DEFAULT_RUN_OPTIONS, masterExplores: false });
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    carry(floor.piece('a'), 4, 1);
    expect(floor.standing(floor.piece('a'))).toEqual([4, 1]);
  });

  it('says on this seat which piece is carried for as long as it is', async () => {
    const floor = await floorOf('a..');
    const piece = floor.piece('a');
    warden.lifted(piece);
    expect(PeerCursor.myCursor.carrying).toBe(piece.sceneKey);
    warden.released();
    expect(PeerCursor.myCursor.carrying).toBe('');
  });

  it('holds the piece it carries to where it was taken up for the sight, until it is put down', async () => {
    const floor = await floorOf('a.....');
    const piece = floor.piece('a');
    const held = TestBed.inject(HeldPlacesService);
    const from = { x: piece.location.x, y: piece.location.y };

    warden.lifted(piece);
    piece.location = { ...piece.location, x: 250, y: 0 };

    expect(held.asSeen(piece).location).toEqual(expect.objectContaining(from));

    warden.setDown([piece]);
    warden.released();

    expect(held.asSeen(piece)).toBe(piece);
  });

  it('tells what putting one of the party down would come to for as long as it is carried', async () => {
    const floor = await floorOf('a.#...', '..+...', '..#...');
    const piece = floor.piece('a');
    warden.lifted(piece);
    const carry = warden.carry()!;
    const plan = carry.foresee!(10);
    expect([carry.piece, carry.from, plan!.stop, plan!.way[plan!.steps]]).toEqual([piece, 0, 'door', 7]);
    expect(floor.doors[0].isDoorOpen).toBe(false);

    warden.setDown([piece]);
    warden.released();
    expect(warden.carry()).toBeNull();
  });

  it('tells nothing before of putting down a foe, nor anything a master who leads the adventure carries', async () => {
    const floor = await floorOf('a.#B..', '..#...');
    warden.lifted(floor.piece('B'));
    expect(warden.carry()).toMatchObject({ piece: floor.piece('B'), foresee: null });
    warden.released();

    floor.run.options = JSON.stringify({ ...DEFAULT_RUN_OPTIONS, masterExplores: false });
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    warden.lifted(floor.piece('a'));
    expect(warden.carry()).toMatchObject({ piece: floor.piece('a'), foresee: null });
  });

  it('stands one of the adventure it carries on the ground it would walk onto, never on top of a wall', async () => {
    const floor = await floorOf('a.#$..', '......');
    const piece = floor.piece('a');
    const over = (col: number) => warden.footingAt(piece, col * 50 + 25, 25);
    expect([over(2), over(3)]).toEqual([0, 50]);

    warden.lifted(piece);
    piece.posZ = 50;
    expect([over(1), over(2), over(3)]).toEqual([0, 0, 50]);

    floor.run.options = JSON.stringify({ ...DEFAULT_RUN_OPTIONS, masterExplores: false });
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    expect(over(2)).toBeNull();
  });

  it('leaves where anything else carried stands to what is under it', async () => {
    const floor = await floorOf('a.#...');
    const stranger = GameCharacter.create('旅人', 1, '');
    stranger.location = { name: 'table', x: 250, y: 0 };
    floor.table.appendChild(stranger);
    expect(warden.footingAt(stranger, 125, 25)).toBeNull();
  });

  it('holds what other hands in the room carry, and lets it go once they put it down', async () => {
    const floor = await floorOf('ab....');
    const other = floor.piece('b');
    const held = TestBed.inject(HeldPlacesService);
    const from = { x: other.location.x, y: other.location.y };

    warden.holdCarried(new Set([other.sceneKey, 'nobody']));
    other.location = { ...other.location, x: 250, y: 0 };

    expect(held.asSeen(other).location).toEqual(expect.objectContaining(from));
    expect(held.asSeen(floor.piece('a'))).toBe(floor.piece('a'));

    warden.holdCarried(new Set());

    expect(held.asSeen(other)).toBe(other);
  });

  it('walks a piece as far along a way as it may go, and has no say in a foe', async () => {
    const floor = await floorOf('a#B#......', '.#.#......', '..........');
    const all = way([0, 0], [0, 1], [1, 2], [2, 2], [3, 2], [4, 2]);
    await warden.walk(floor.piece('a'), all);
    expect(floor.standing(floor.piece('a'))).toEqual([1, 2]);
    expect(warden.walk(floor.piece('B'), all)).toBeNull();
  });

  it('leaves how far anybody goes to the rules of the room while there is no fight', async () => {
    const floor = await floorOf('a....B');
    expect(['a', 'B'].map((letter) => warden.saysHowFar(floor.piece(letter)))).toEqual([false, false]);
  });

  it('stops walking as a fight begins', async () => {
    const floor = await floorOf('a.....', '..#...');
    const fight = JSON.stringify({ bands: [], order: ['x'], standing: [], who: '', round: 0 });
    let steps = 0;
    vi.spyOn(TestBed.inject(PieceStepService), 'step').mockImplementation(() => {
      if (++steps === 2) floor.run.fight = fight;
      return Promise.resolve(0);
    });
    await warden.walk(floor.piece('a'), way([0, 0], [1, 0], [2, 0], [3, 0], [4, 0]));
    expect(steps).toBe(2);
  });

  describe('in a fight', () => {
    let hand: HandTurnService;
    let asked: HandOrderEvent[];
    let unsub: () => void;

    beforeEach(() => {
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      hand = TestBed.inject(HandTurnService);
      asked = [];
      unsub = handOrder$.subscribe((order) => asked.push(order));
    });

    afterEach(() => unsub());

    async function fought(...rows: string[]): Promise<LittleFloor> {
      const floor = await floorInFight(rows);
      hand.turn();
      return floor;
    }

    it('stands one it carries on the ground it would walk onto as well', async () => {
      const floor = await fought('a.#$....G');
      expect([2, 3].map((col) => warden.footingAt(floor.piece('a'), col * 50 + 25, 25))).toEqual([0, 50]);
    });

    it('asks for the walk of the one whose turn it is, put back where it was taken up', async () => {
      const floor = await fought('a.......G');
      carry(floor.piece('a'), 3, 0);
      expect(floor.standing(floor.piece('a'))).toEqual([0, 0]);
      expect(asked).toMatchObject([{ key: 'walk', to: 3 }]);
      expect(told).toEqual([]);

      carry(floor.piece('a'), 7, 0);
      expect([asked.length, told, floor.standing(floor.piece('a'))]).toEqual([1, [], [0, 0]]);
    });

    it('asks first about a walk put down where leaving a foe would draw a blow, put back meanwhile', async () => {
      const floor = await fought('a....', 'G....');
      warden.lifted(floor.piece('a'));
      expect(warden.carry()!.foresee).toBeNull();
      floor.piece('a').location = { ...floor.piece('a').location, x: 100, y: 0 };
      warden.setDown([floor.piece('a')]);
      warden.released();
      expect(floor.standing(floor.piece('a'))).toEqual([0, 0]);
      expect([asked, told, hand.offered()]).toEqual([[], [], 2]);

      hand.takeOffer();
      expect(asked).toMatchObject([{ key: 'walk', to: 2 }]);
    });

    it('puts one back that was carried farther than it has feet left for, and says so', async () => {
      const floor = await fought('a..........G');
      carry(floor.piece('a'), 7, 0);
      expect(floor.standing(floor.piece('a'))).toEqual([0, 0]);
      expect([asked, told]).toEqual([[], ['この手番の残りでは、そこまで歩けません']]);
    });

    it('puts one of the party back whose turn it is not, and has no say in a foe', async () => {
      const floor = await fought('ab.....G');
      carry(floor.piece('b'), 3, 0);
      carry(floor.piece('G'), 4, 0);
      expect([floor.piece('b'), floor.piece('G')].map(floor.standing)).toEqual([
        [1, 0],
        [4, 0],
      ]);
      expect([asked, told]).toEqual([[], ['戦闘中は、そのコマの手番に動かせます']]);
    });

    it('says how far the party and whoever is played by hand go, until the fight is held', async () => {
      const floor = await fought('ab.....G');
      const says = () => ['a', 'b', 'G'].map((letter) => warden.saysHowFar(floor.piece(letter)));
      expect(says()).toEqual([true, true, false]);
      floor.run.paused = '1';
      expect(says()).toEqual([false, false, false]);
    });

    it('lets everybody put things right while the fight is held', async () => {
      const floor = await fought('ab..........G');
      floor.run.paused = '1';
      carry(floor.piece('b'), 9, 0);
      expect(floor.standing(floor.piece('b'))).toEqual([9, 0]);
      expect(warden.walk(floor.piece('b'), way([9, 0], [8, 0]))).toBeNull();
    });

    it('reads the turn from where the piece was taken up for as long as it is carried', async () => {
      const floor = await fought('a..........G');
      const piece = floor.piece('a');
      const told = () => new Promise<void>((done) => queueMicrotask(done));
      const before = hand.turn()!;
      warden.lifted(piece);
      piece.location = { ...piece.location, x: 300, y: 0 };
      await told();
      expect(hand.turn()!.reach.cells).toEqual(before.reach.cells);
      warden.released();
      await told();
      expect(hand.turn()!.current.fighter.at).toBe(6);
    });

    it('has one sent along a way ask for that walk, and settles once it has been walked', async () => {
      const floor = await fought('ab.......G');
      const [a, b] = ['a', 'b'].map(floor.piece);
      expect(await warden.walk(b, way([1, 0], [2, 0]))).toBe(false);
      expect(told).toEqual(['戦闘中は、そのコマの手番に動かせます']);

      let went: boolean | null = null;
      void warden.walk(a, way([0, 0], [1, 0], [2, 0], [3, 0]))!.then((gone) => (went = gone));
      expect(asked).toMatchObject([{ key: 'walk', to: 3 }]);
      TestBed.tick();
      await Promise.resolve();
      expect(went).toBeNull();
      const { run: _run, ...order } = asked[0];
      await TestBed.inject(AdventureTurnService).obey(floor.run, order, PeerCursor.myCursor);
      await vi.waitFor(() => {
        TestBed.tick();
        expect(went).toBe(true);
      });
      expect(floor.standing(a)).toEqual([3, 0]);
      expect(warden.walk(floor.piece('G'), way([9, 0], [8, 0]))).toBeNull();
    });
  });
});
