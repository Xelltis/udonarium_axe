import { TestBed } from '@angular/core/testing';
import { HandPlacesService } from '@axe/application/adventure/hand-places.service';
import { HandTurnService } from '@axe/application/adventure/hand-turn.service';
import { handOrder$, type HandOrderEvent } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { ADVENTURE_PROVIDERS, floorInFight, type LittleFloor } from '@axe/testing/adventure-room';
import { seedKnowing } from '@axe/testing/wall-casters';

const HALL = ['................', '.a....#.........', '......#.......G.'];
const COLS = HALL[0].length;
const at = (col: number, row: number): number => row * COLS + col;

describe('HandPlacesService', () => {
  let store: ObjectStore;
  let hand: HandTurnService;
  let places: HandPlacesService;
  let asked: HandOrderEvent[];
  let unsub: () => void;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    store = TestBed.inject(ObjectStore);
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    asked = [];
    unsub = handOrder$.subscribe((order) => asked.push(order));
  });

  afterEach(() => {
    unsub();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  async function begun(): Promise<LittleFloor> {
    const floor = await floorInFight(HALL, 'a', {
      role: 'wizard',
      level: 5,
      seed: seedKnowing('dancing-lights', 'wizard', 5),
    });
    hand = TestBed.inject(HandTurnService);
    places = TestBed.inject(HandPlacesService);
    TestBed.tick();
    return floor;
  }

  const take = (spell = 'dancing-lights') => {
    hand.choose(hand.turn()!.uses.find((one) => one.name === spell && one.isReady)!);
    TestBed.tick();
  };
  const pointAt = (cell: number | null) => hand.point({ who: null, cell });

  it('has none to put while nothing that puts up several has been taken up', async () => {
    await begun();
    expect([places.isPutting(), places.spots().size, places.so(), places.takes(at(3, 0))]).toEqual([
      false,
      0,
      null,
      false,
    ]);
  });

  it('puts one where it is pressed, up to four, and takes one away again pressed once more', async () => {
    await begun();
    take();
    expect([places.isPutting(), places.most(), places.isReady()]).toEqual([true, 4, false]);
    const four = [at(2, 0), at(4, 0), at(4, 2), at(2, 2)];
    for (const cell of four) places.press(cell);
    expect([places.points(), places.isFull(), places.isReady()]).toEqual([four, true, true]);
    places.press(at(5, 0));
    pointAt(at(5, 0));
    expect([places.points(), places.takes(at(5, 0)), places.takes(at(4, 0))]).toEqual([four, false, true]);
    expect([places.next(), places.shown()]).toEqual([null, places.so()]);
    places.press(at(4, 0));
    places.press(at(5, 0));
    expect(places.points()).toEqual([at(2, 0), at(4, 2), at(2, 2), at(5, 0)]);
    expect(asked).toEqual([]);
  });

  it('puts none in a wall nor off the floor', async () => {
    await begun();
    take();
    for (const cell of [at(6, 1), null]) places.press(cell);
    expect([places.points(), places.takes(at(6, 1)), places.takes(null)]).toEqual([[], false, false]);
  });

  it('shows what one more would shine on where the pointer is, and only where one may be put', async () => {
    await begun();
    take();
    places.press(at(2, 0));
    const alone = places.shown()!.taken.cells.length;
    pointAt(at(5, 0));
    expect([places.next(), places.shown()!.taken.cells.length > alone, places.so()!.taken.cells.length]).toEqual([
      at(5, 0),
      true,
      alone,
    ]);
    for (const cell of [at(2, 0), at(6, 1), null]) {
      pointAt(cell);
      expect([places.next(), places.shown()!.taken.cells.length]).toEqual([null, alone]);
    }
  });

  it('leaves out one that has a wall between it and its caster come to be, who has gone elsewhere', async () => {
    const floor = await begun();
    take();
    for (const cell of [at(4, 2), at(4, 0)]) places.press(cell);
    floor.piece('a').location = { name: 'table', x: 9 * 50, y: 0 };
    await new Promise<void>((done) => setTimeout(done));
    TestBed.tick();
    expect([places.points(), places.so()!.stray]).toEqual([[at(4, 0)], []]);
  });

  it('casts them all at once as asked, and not while one is too far from the rest', async () => {
    await begun();
    take();
    places.cast();
    places.press(at(2, 0));
    places.press(at(9, 0));
    expect([places.isReady(), places.so()!.stray]).toEqual([false, [at(2, 0), at(9, 0)]]);
    places.cast();
    expect(asked).toEqual([]);
    places.press(at(5, 0));
    places.cast();
    const key = hand.turn()!.uses.find(({ name }) => name === 'dancing-lights')!.key;
    expect(asked).toMatchObject([{ key, points: [at(2, 0), at(9, 0), at(5, 0)] }]);
  });

  it('forgets where they were as they are put down, or something else is taken up', async () => {
    await begun();
    take();
    places.press(at(2, 0));
    hand.putDown();
    expect([places.isPutting(), places.points()]).toEqual([false, []]);
    take();
    expect(places.points()).toEqual([]);
  });
});
