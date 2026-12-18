import { TestBed } from '@angular/core/testing';
import { HandTurnService, NOWHERE } from '@axe/application/adventure/hand-turn.service';
import { FloorCanvasesService } from '@axe/application/tabletop/floor-canvases.service';
import { RulerService } from '@axe/application/tabletop/ruler.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { HandMarksService } from '@axe/features/dungeon-run/hand-marks.service';
import { ADVENTURE_PROVIDERS, floorInFight, type LittleFloor } from '@axe/testing/adventure-room';

const CELL = 50;

describe('HandMarksService', () => {
  let store: ObjectStore;
  let floor: LittleFloor;
  let hand: HandTurnService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...ADVENTURE_PROVIDERS, HandMarksService] });
    store = TestBed.inject(ObjectStore);
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  async function begun(...given: Parameters<typeof floorInFight>): Promise<void> {
    floor = await floorInFight(...given);
    hand = TestBed.inject(HandTurnService);
    TestBed.inject(HandMarksService);
  }

  /** The cells each mark of a kind reaches over, as the first and the last column of them. */
  const laid = (kind: string) => {
    TestBed.tick();
    return TestBed.inject(FloorCanvasesService)
      .all()
      .filter(({ id }) => id.startsWith(kind))
      .map(({ box }) => [Math.round(box.x / CELL), Math.round((box.x + box.width) / CELL) - 1]);
  };
  const take = (key: string) => hand.choose(hand.turn()!.uses.find((use) => use.key === key)!);

  it('lays the ground that can be walked to, and takes it up again with the turn', async () => {
    await begun(['a.........G']);
    expect(laid('hand-reach')).toEqual([[1, 6]]);
    expect(laid('hand-pointed')).toEqual([]);
    floor.piece('a').autoPlay = '1';
    await new Promise<void>((done) => queueMicrotask(done));
    expect(laid('hand-reach')).toEqual([]);
  });

  it('takes up all it laid while a tool is in hand', async () => {
    await begun(['a....G#H']);
    take('action/blow/Longsword');
    hand.point({ who: floor.piece('G').sceneKey, cell: null });
    const all = () => ['hand-reach', 'hand-pointed'].map(laid);
    const before = all();
    expect(before.every((one) => one.length > 0)).toBe(true);
    const ruler = TestBed.inject(RulerService);
    ruler.inHand.set(true);
    expect(all()).toEqual([[], []]);
    ruler.inHand.set(false);
    expect(all()).toEqual(before);
  });

  it('draws the way to the cell pointed at, and none to one that cannot be walked to', async () => {
    await begun(['a.b.......G']);
    hand.point({ who: null, cell: 4 });
    expect(laid('hand-pointed')).toEqual([[0, 4]]);
    hand.point({ who: null, cell: 2 });
    expect(laid('hand-pointed')).toEqual([]);
    hand.point({ who: null, cell: 8 });
    expect(laid('hand-pointed')).toEqual([]);
  });

  it('rings whom something may be turned on, with the way up to them once they are pointed at', async () => {
    await begun(['a....G#H']);
    take('action/blow/Longsword');
    expect(laid('hand-pointed')).toEqual([[5, 5]]);
    hand.point({ who: floor.piece('G').sceneKey, cell: null });
    expect(laid('hand-pointed')).toEqual([[0, 5]]);
    hand.point(NOWHERE);
    expect(laid('hand-pointed')).toEqual([[5, 5]]);
  });

  it('lays where something thrown may land in place of where to walk, and what it would take in', async () => {
    await begun(['a.......#.G', '...........'], 'a', { role: 'wizard' });
    const walked = laid('hand-reach');
    take('action/spell/burning-hands/1');
    hand.point({ who: null, cell: 1 });
    expect(laid('hand-reach')).not.toEqual(walked);
    expect(laid('hand-pointed')).toEqual([[1, 3]]);
  });
});
