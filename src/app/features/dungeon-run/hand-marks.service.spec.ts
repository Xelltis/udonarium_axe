import { TestBed } from '@angular/core/testing';
import { HandPlacesService } from '@axe/application/adventure/hand-places.service';
import { HandTurnService, NOWHERE } from '@axe/application/adventure/hand-turn.service';
import { HandWallService } from '@axe/application/adventure/hand-wall.service';
import { FloorCanvasesService } from '@axe/application/tabletop/floor-canvases.service';
import { RulerService } from '@axe/application/tabletop/ruler.service';
import { SpellWallsService } from '@axe/application/tabletop/spell-walls.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { HandMarksService } from '@axe/features/dungeon-run/hand-marks.service';
import { HandPressService } from '@axe/features/dungeon-run/hand-press.service';
import { ADVENTURE_PROVIDERS, floorInFight, type LittleFloor, webUp } from '@axe/testing/adventure-room';
import { seedKnowing } from '@axe/testing/wall-casters';

const CELL = 50;

describe('HandMarksService', () => {
  let store: ObjectStore;
  let floor: LittleFloor;
  let hand: HandTurnService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...ADVENTURE_PROVIDERS, HandMarksService, HandPressService] });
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
      .map(({ box }) => [Math.round(box.x / CELL) + 0, Math.round((box.x + box.width) / CELL) - 1]);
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
    const pointAtG = () => hand.point({ who: floor.piece('G').sceneKey, cell: null });
    pointAtG();
    const all = () => ['hand-reach', 'hand-pointed'].map(laid);
    const before = all();
    expect(before.every((one) => one.length > 0)).toBe(true);
    const ruler = TestBed.inject(RulerService);
    ruler.inHand.set(true);
    expect(all()).toEqual([[], []]);
    ruler.inHand.set(false);
    pointAtG();
    expect(all()).toEqual(before);
  });

  it('lays where a weapon pulled away may be put once its holder is pressed, and the cell chosen for it', async () => {
    await begun(['a.G...........', '..............'], 'a', { role: 'wizard', level: 9, seed: 't5' });
    const g = floor.piece('G').sceneKey;
    take('action/spell/telekinesis/5/object');
    expect(laid('hand-reach')).toEqual([[0, 6]]);
    TestBed.inject(HandPressService).press({ who: g, cell: null }, false);
    expect(laid('hand-reach')).toEqual([[0, 8]]);
    hand.point({ who: null, cell: 6 });
    expect(laid('hand-reach')).toEqual([
      [0, 8],
      [6, 6],
    ]);
    hand.point({ who: null, cell: 12 });
    expect(laid('hand-reach')).toEqual([[0, 8]]);
    hand.carry({ cell: 5 });
    expect(laid('hand-reach')).toEqual([
      [0, 8],
      [5, 5],
    ]);
    hand.putDown();
    expect(laid('hand-reach')).toEqual([[0, 6]]);
  });

  it('lays the space one gripped would take up, found from a press anywhere in it', async () => {
    await begun(['a.G.......', '..........', '..........'], 'a', { role: 'wizard', level: 9, seed: 't5' });
    floor.piece('G').rulesKey = writeRulesKey({ edition: '5.2.1', monster: 'ogre' });
    await new Promise<void>((done) => setTimeout(done));
    const g = floor.piece('G').sceneKey;
    take('action/spell/telekinesis/5/creature');
    TestBed.tick();
    TestBed.inject(HandPressService).press({ who: g, cell: null }, false);
    const space = [0, 9];
    expect(laid('hand-reach')).toEqual([space]);
    const takes = [19, 15, 29, 0].map((cell) => {
      hand.point({ who: null, cell });
      return laid('hand-reach').slice(1);
    });
    expect(takes).toEqual([[[8, 9]], [[5, 6]], [[8, 9]], []]);
    hand.carry({ cell: 4 });
    expect(laid('hand-reach')).toEqual([space, [4, 5]]);
  });

  it('rings the one pressed loud while the pointer is elsewhere', async () => {
    await begun(['a.G...........', '..............'], 'a', { role: 'wizard', level: 9, seed: 't5' });
    const g = floor.piece('G').sceneKey;
    take('action/spell/telekinesis/5/object');
    const ring = () => {
      TestBed.tick();
      return TestBed.inject(FloorCanvasesService)
        .all()
        .filter(({ id }) => id.startsWith('hand-pointed'))
        .map(({ box }) => box.width);
    };
    hand.point({ who: null, cell: 9 });
    const quiet = ring();
    TestBed.inject(HandPressService).press({ who: g, cell: null }, false);
    hand.point({ who: null, cell: 9 });
    expect(ring()).toEqual([quiet[0] + 3]);
  });

  /** Has every stroke drawn on the floor be kept, and answers with those of what is laid afresh each time it is asked. */
  function strokesDrawn(): () => { readonly colour: unknown; readonly width: unknown; readonly dash: string }[] {
    const strokes: { readonly colour: unknown; readonly width: unknown; readonly dash: string }[] = [];
    let dash = '';
    const drawn: Record<string | symbol, unknown> = {};
    const context = new Proxy(drawn, {
      get: (_, key) => {
        if (key in drawn) return drawn[key];
        if (key === 'setLineDash') return (given: number[]) => (dash = given.join());
        if (key === 'stroke')
          return () => strokes.push({ colour: drawn['strokeStyle'], width: drawn['lineWidth'], dash });
        return () => undefined;
      },
    });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
    return () => {
      strokes.length = 0;
      TestBed.tick();
      return [...strokes];
    };
  }

  it('ticks those picked of whom an area catches, and rings faint those left out of it', async () => {
    await begun(['a.....', '...GH.', '....b.'], 'a', { role: 'wizard', level: 9, seed: 't5' });
    const drawn = strokesDrawn();
    const looks = () => {
      const strokes = drawn();
      const ticks = strokes.filter(({ colour, width }) => colour === 'rgb(255, 209, 102)' && width === 5);
      return [ticks.length, strokes.filter((one) => one.width === 3 && one.dash === '6,5').length];
    };
    take('action/spell/sleep/1');
    hand.point({ who: null, cell: 10 });
    expect(looks()).toEqual([2, 1]);
    hand.togglePick(10, floor.piece('b').sceneKey);
    expect(looks()).toEqual([3, 0]);
    hand.togglePick(10, floor.piece('G').sceneKey);
    hand.togglePick(10, floor.piece('H').sceneKey);
    expect(looks()).toEqual([1, 2]);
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

  it('rings a friend a blow may be turned on as well in the colour of friends, once that is asked for', async () => {
    await begun(['ab.G..']);
    const drawn = strokesDrawn();
    const coloursOf = () => {
      const colours = new Set(drawn().map(({ colour }) => colour));
      return ['rgb(255, 86, 72)', 'rgb(118, 232, 142)'].filter((colour) => colours.has(colour));
    };
    take('action/blow/Longsword');
    expect(coloursOf()).toEqual(['rgb(255, 86, 72)']);
    hand.turnOnAny(true);
    expect(coloursOf()).toEqual(['rgb(255, 86, 72)', 'rgb(118, 232, 142)']);
  });

  it('lays the ground where the webs that hold a friend may be struck, brighter once they are pointed at', async () => {
    await begun(['ab...G#']);
    const web = webUp(floor, 'b', 'G');
    take('action/blow/Longsword');
    const rung = laid('hand-pointed');
    expect(rung).toHaveLength(2);
    expect(rung).toContainEqual([1, 1]);
    const widths = () => {
      TestBed.tick();
      return TestBed.inject(FloorCanvasesService)
        .all()
        .filter(({ id, box }) => id.startsWith('hand-pointed') && Math.round(box.x / CELL) === 1)
        .map(({ box }) => box.width);
    };
    const [quiet] = widths();
    hand.point({ who: web, cell: 1 });
    expect(widths()[0]).toBeGreaterThan(quiet);
  });

  it('lays where lights may be put, all those put shine on with the next of them, and each where it is', async () => {
    const seed = seedKnowing('dancing-lights', 'wizard', 5);
    await begun(['a............#.G', '................'], 'a', { role: 'wizard', level: 5, seed });
    const lights = TestBed.inject(HandPlacesService);
    hand.choose(hand.turn()!.uses.find(({ name }) => name === 'dancing-lights')!);
    expect([laid('hand-reach'), laid('hand-pointed')]).toEqual([[[0, 15]], []]);
    lights.press(3);
    expect(laid('hand-pointed')).toEqual([[1, 5]]);
    hand.point({ who: null, cell: 6 });
    expect(laid('hand-pointed')).toEqual([[1, 8]]);
    lights.press(6);
    hand.point(NOWHERE);
    expect(laid('hand-pointed')).toEqual([[1, 8]]);
    hand.putDown();
    expect(laid('hand-pointed')).toEqual([]);
  });

  it('stands a wall up faint as it is drawn, with the ground beside it that would burn, and takes it down again', async () => {
    const rows = ['a.........', '..........', '..........', '..........', '#########.', '.........G'];
    await begun(rows, 'a', { role: 'sorcerer', level: 9, seed: seedKnowing('wall-of-fire', 'sorcerer', 9) });
    const at = (across: number, down: number) => down * 10 + across;
    const standing = TestBed.inject(SpellWallsService);
    const seen = () => {
      TestBed.tick();
      return standing.all().map(({ stuff, faint }) => [stuff, faint]);
    };
    const walls = TestBed.inject(HandWallService);
    const wall = hand.turn()!.uses.find((one) => one.name === 'wall-of-fire' && one.way === 'straight' && one.isReady)!;
    hand.choose(wall);
    expect([seen(), laid('hand-pointed')]).toEqual([[], []]);
    walls.press({ who: null, cell: at(5, 0) });
    hand.point({ who: null, cell: at(5, 3) });
    expect(seen()).toEqual([['flame', true]]);
    expect(laid('hand-pointed').length).toBeGreaterThan(0);
    hand.putDown();
    expect([seen(), laid('hand-pointed')]).toEqual([[], []]);
  });

  it('tells the lights near enough one another from one that is not', async () => {
    const seed = seedKnowing('dancing-lights', 'wizard', 5);
    await begun(['a............#.G', '................'], 'a', { role: 'wizard', level: 5, seed });
    const lights = TestBed.inject(HandPlacesService);
    const drawn = strokesDrawn();
    hand.choose(hand.turn()!.uses.find(({ name }) => name === 'dancing-lights')!);
    const looks = () => {
      const strokes = drawn();
      return ['rgb(255, 250, 225)', 'rgb(255, 86, 72)'].map(
        (of) => strokes.filter(({ colour, dash }) => colour === of && dash === (of.endsWith('72)') ? '8,6' : '')).length
      );
    };
    lights.press(1);
    const [edges, none] = looks();
    expect([edges > 0, none]).toEqual([true, 0]);
    lights.press(3);
    expect(looks()).toEqual([edges * 2, 0]);
    lights.press(10);
    expect(looks()).toEqual([edges * 2, edges]);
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
