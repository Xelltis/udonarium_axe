import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { SIGHT_MS } from '@axe/application/adventure/at-hand.service';
import { TableToolInHandService } from '@axe/application/tabletop/table-tool-in-hand.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import { changeRunOptions } from '@axe/domain/adventure/run-records';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { ExploreBandComponent } from '@axe/features/dungeon-run/explore-band/explore-band.component';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

describe('ExploreBandComponent', () => {
  let fixture: ComponentFixture<ExploreBandComponent>;
  let floor: LittleFloor;
  let store: ObjectStore;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ imports: [ExploreBandComponent], providers: ADVENTURE_PROVIDERS });
    store = TestBed.inject(ObjectStore);
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.Player;
    vi.spyOn(PeerCursor, 'linkedCursors').mockReturnValue([PeerCursor.myCursor]);
  });

  afterEach(() => {
    fixture?.destroy();
    vi.useRealTimers();
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  async function settled(): Promise<void> {
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(SIGHT_MS);
    fixture.detectChanges();
  }

  /** A floor where `B` and `C` are one band and `D` another, each too far off to notice `a`. */
  async function shown(): Promise<void> {
    floor = littleFloor(['a.........BC.D']);
    const [first, second, third] = JSON.parse(floor.run.bands) as { id: string; pieces: string[] }[];
    floor.run.bands = JSON.stringify([{ ...first, pieces: [...first.pieces, ...second.pieces] }, third]);
    ['屍鬼 1', '屍鬼 2', '影'].forEach((name, at) => (floor.piece('BCD'[at]).name = name));
    fixture = TestBed.createComponent(ExploreBandComponent);
    await settled();
  }

  const found = (id: string) => fixture.nativeElement.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
  const said = (id: string) => found(id)?.textContent?.replace(/\s+/g, ' ').trim();

  it('offers each band in sight to be struck, those of one name counted up', async () => {
    const ask = vi.spyOn(TestBed.inject(AdventureRunService), 'ask').mockImplementation(() => undefined);
    await shown();
    expect([said('first-strike-B'), said('first-strike-D')]).toEqual(['flash_on屍鬼×2', 'flash_on影']);
    expect(said('first-strike-note')).toBe('先手を打てば不意打ち：敵はイニシアチブを不利で振ります');
    found('first-strike-B')!.click();
    expect(ask).toHaveBeenCalledWith('strikeFirst', 'B');
    expect([said('first-strike-verb'), found('first-strike-B')!.getAttribute('aria-label')]).toEqual([
      '先手を打つ相手：',
      '屍鬼×2に先手を打つ',
    ]);
  });

  it('promises nothing of it on an adventure that does not go by ambushes', async () => {
    await shown();
    floor.run.options = changeRunOptions('', { surprise: false });
    await settled();
    expect([found('first-strike') !== null, found('first-strike-note')]).toEqual([true, null]);
  });

  it('tells of nobody this reader is not shown, and gives away no name that is kept from them', async () => {
    await shown();
    floor.piece('B').hideName = true;
    await settled();
    expect(said('first-strike-B')).toBe('flash_on？？？、屍鬼 2');

    vi.spyOn(TestBed.inject(VisionService), 'mayBeListed').mockImplementation(({ name }) => name === '影');
    floor.piece('a').hideName = true;
    await settled();
    expect([found('first-strike-B'), said('first-strike-D')]).toEqual([null, 'flash_on先手を打つ影']);
  });

  it('follows who is in sight, and goes while there is nobody', async () => {
    await shown();
    floor.run.bands = floor.run.bands.replace('"id":"B"', '"roused":true,"id":"B"');
    await settled();
    expect([found('first-strike-B'), found('first-strike-D') !== null]).toEqual([null, true]);
    floor.run.bands = floor.run.bands.replace('"id":"D"', '"roused":true,"id":"D"');
    await settled();
    expect(found('first-strike')).toBeNull();
  });

  it('stands back while the foes are held, for a tool in the hand, and for a seat with nobody to play', async () => {
    await shown();
    floor.run.paused = '1';
    await settled();
    expect(found('first-strike')).toBeNull();
    floor.run.paused = '';
    await settled();
    expect(found('first-strike')).not.toBeNull();

    PeerCursor.myCursor.role = PeerRole.Guest;
    await settled();
    expect(found('first-strike')).toBeNull();
    PeerCursor.myCursor.role = PeerRole.Player;
    await settled();

    fixture.destroy();
    vi.spyOn(TestBed.inject(TableToolInHandService), 'isInHand').mockReturnValue(true);
    fixture = TestBed.createComponent(ExploreBandComponent);
    await settled();
    expect(found('first-strike')).toBeNull();
  });

  describe('by something to open', () => {
    const ask = () => vi.spyOn(TestBed.inject(AdventureRunService), 'ask').mockImplementation(() => undefined);
    const opens = () =>
      [...fixture.nativeElement.querySelectorAll('[data-testid^="open-"]')].map((one: HTMLElement) =>
        one.textContent!.replace(/\s+/g, ' ').trim()
      );
    async function about(...rows: string[]): Promise<void> {
      floor = littleFloor(rows);
      fixture = TestBed.createComponent(ExploreBandComponent);
      await settled();
    }

    it('offers those of one kind at one button, which opens the nearest of them by whoever is by it', async () => {
      const asked = ask();
      await about('$$..', '.a.%', '..b.', '$...');
      expect(opens()).toEqual(['lock_open 宝箱を開ける ×2', 'gavel 樽を壊す']);
      expect(found('explore-band')).not.toBeNull();
      found('open-treasureChest')!.click();
      found('open-barrel')!.click();
      expect(asked.mock.calls).toEqual([
        ['open', floor.piece('a').sceneKey, 't1'],
        ['open', floor.piece('b').sceneKey, 't2'],
      ]);
    });

    it('has whoever is nearest to it open what several are by', async () => {
      const asked = ask();
      await about('a..', 'b$.');
      found('open-treasureChest')!.click();
      expect(asked.mock.calls).toEqual([['open', floor.piece('b').sceneKey, 't0']]);
    });

    it('offers nothing that is open, gone from the table, out of reach or beside somebody who is down', async () => {
      await about('$a..%b$');
      const things = JSON.parse(floor.run.things) as { id: string; done: boolean }[];
      floor.run.things = JSON.stringify(things.map((one) => (one.id === 't0' ? { ...one, done: true } : one)));
      await settled();
      expect(opens()).toEqual(['gavel 樽を壊す', 'lock_open 宝箱を開ける']);

      floor.table.terrains.find(({ location }) => location.x === 200)!.destroy();
      await settled();
      expect(opens()).toEqual(['lock_open 宝箱を開ける']);
      rulesFieldOf(floor.piece('b'), 'hp')!.currentValue = 0;
      await settled();
      expect(found('explore-band')).toBeNull();
    });

    it('is for a seat that plays one of those by it, and not while the foes are held', async () => {
      await about('$a');
      expect(opens()).toHaveLength(1);
      floor.run.paused = '1';
      await settled();
      expect(opens()).toEqual([]);
      floor.run.paused = '';
      PeerCursor.myCursor.role = PeerRole.Guest;
      await settled();
      expect(opens()).toEqual([]);
    });
  });

  describe('by a trap they know of', () => {
    const trap = (over: object) => ({ id: 't0', kind: 'net', tier: 0, cells: [1], known: true, ...over });
    async function about(edition: string, snares: object[], ...rows: string[]): Promise<void> {
      floor = littleFloor(rows);
      floor.run.edition = edition;
      floor.run.snares = JSON.stringify(snares);
      fixture = TestBed.createComponent(ExploreBandComponent);
      await settled();
    }
    const labels = () =>
      [...fixture.nativeElement.querySelectorAll('[data-testid^="disarm-"]')].map((one: HTMLElement) =>
        one.textContent!.replace(/\s+/g, ' ').trim()
      );

    it('offers to see to it, by whoever has the best hand for it', async () => {
      const ask = vi.spyOn(TestBed.inject(AdventureRunService), 'ask').mockImplementation(() => undefined);
      await about('5.2.1', [trap({}), trap({ id: 't1', kind: 'pit', cells: [3] })], 'a.b..');
      expect(labels()).toEqual(['pan_tool 網の罠を外す', 'pan_tool 落とし穴の蓋を固める']);
      floor.piece('b').rulesKey = writeRulesKey({ edition: '5.2.1', role: 'rogue', level: 1 });
      await settled();
      found('disarm-net')!.click();
      expect(ask.mock.calls).toEqual([['disarm', floor.piece('b').sceneKey, 't0']]);
    });

    it('says what it takes where it takes a roll, and offers one of a kind once', async () => {
      await about('5.1', [trap({}), trap({ id: 't1', cells: [5] })], 'a..', '...');
      expect(labels()).toEqual(['pan_tool 網の罠を外す 判定あり・難易度15']);
    });

    it('offers none that nobody stands by, knows of or has to see to any more', async () => {
      await about(
        '5.2.1',
        [trap({ cells: [4] }), trap({ id: 't1', known: false }), trap({ id: 't2', off: true })],
        'a.....'
      );
      expect(labels()).toEqual([]);
      expect(found('explore-band')).toBeNull();
    });
  });

  describe('in sight of foes by a keg of powder', () => {
    async function about(...rows: string[]): Promise<void> {
      floor = littleFloor(rows);
      for (const letter of 'GHI')
        if (floor.piece(letter)) floor.piece(letter).name = `屍鬼 ${letter.charCodeAt(0) - 70}`;
      fixture = TestBed.createComponent(ExploreBandComponent);
      await settled();
    }

    it('offers to light it, by the nearest who is out of the blast, with whom it would catch', async () => {
      const ask = vi.spyOn(TestBed.inject(AdventureRunService), 'ask').mockImplementation(() => undefined);
      await about('a.b..c*GH', '.........');
      expect(said('light-k0')).toBe('local_fire_department火をつける屍鬼×2warning cも巻き込まれます');
      expect(found('light-k0')!.getAttribute('aria-label')).toBe('火薬の樽に火をつけて、屍鬼×2を爆発に巻き込む');
      found('light-k0')!.click();
      expect(ask.mock.calls).toEqual([['light', floor.piece('b').sceneKey, 'k0']]);
      floor.piece('c').location = { name: 'table', x: 0, y: 50 };
      await settled();
      expect(said('light-k0')).toBe('local_fire_department火をつける屍鬼×2');
    });

    it('offers those that set one another off as one, and each of the others', async () => {
      await about('a..G*.*...*H');
      const lights = [...fixture.nativeElement.querySelectorAll('[data-testid^="light-"]')] as HTMLElement[];
      expect(lights.map(({ dataset }) => dataset['testid'])).toEqual(['light-k0', 'light-k2']);
    });

    it('offers none with no foe by it, gone up already, or for a seat with nobody to play', async () => {
      await about('a....G*...*');
      expect([found('light-k0') !== null, found('light-k1')]).toEqual([true, null]);
      PeerCursor.myCursor.role = PeerRole.Guest;
      await settled();
      expect(found('kegs-at-hand')).toBeNull();
      PeerCursor.myCursor.role = PeerRole.Player;
      floor.run.snares = floor.run.snares.replace('"known":true', '"known":true,"sprung":1');
      await settled();
      expect(found('kegs-at-hand')).toBeNull();
    });

    it('gives away nobody this reader is not shown', async () => {
      await about('a....G*H');
      vi.spyOn(TestBed.inject(VisionService), 'mayBeListed').mockImplementation(({ name }) => name === '屍鬼 2');
      floor.piece('a').hideName = true;
      await settled();
      expect(said('light-k0')).toBe('local_fire_department火をつける屍鬼 2');
    });
  });

  describe('by the stairs', () => {
    /** A floor with stairs at `x`, where `a` stands by them and `b` at a distance, nobody else about. */
    async function atStairs(): Promise<void> {
      floor = littleFloor(['a....b....']);
      floor.run.things = JSON.stringify([{ id: 'stairs', kind: 'stairs', x: 1, y: 0, w: 1, h: 1, done: false }]);
      fixture = TestBed.createComponent(ExploreBandComponent);
      await settled();
    }

    it('offers them once everybody on their feet is there', async () => {
      const ask = vi.spyOn(TestBed.inject(AdventureRunService), 'ask').mockImplementation(() => undefined);
      await atStairs();
      expect(found('explore-band')).toBeNull();
      floor.piece('b').location = { name: 'table', x: 200, y: 0 };
      await settled();
      expect([said('by-stairs'), found('first-strike')]).toEqual([
        'stairs 階段に着きました arrow_downward 大聖堂 地下2階へ降りる',
        null,
      ]);
      found('go-down')!.click();
      expect(ask.mock.calls).toEqual([['descend']]);

      floor.piece('b').location = { name: 'table', x: 450, y: 0 };
      await settled();
      expect(found('by-stairs')).toBeNull();
      rulesFieldOf(floor.piece('b'), 'hp')!.currentValue = 0;
      await settled();
      expect(found('by-stairs')).not.toBeNull();
    });

    it('stands back while the foes are held, for one who only watches, and after the whole party fell', async () => {
      await atStairs();
      floor.piece('b').location = { name: 'table', x: 200, y: 0 };
      const { run } = floor;
      const shows = async (): Promise<boolean> => {
        await settled();
        return found('by-stairs') !== null;
      };
      expect(await shows()).toBe(true);
      run.paused = '1';
      expect(await shows()).toBe(false);
      run.paused = '';
      run.over = 'lost';
      expect(await shows()).toBe(false);
      run.over = 'won';
      expect(await shows()).toBe(true);
      PeerCursor.myCursor.role = PeerRole.Guest;
      expect(await shows()).toBe(false);
    });
  });

  it('leaves no clock running behind it', async () => {
    await shown();
    const before = vi.getTimerCount();
    floor.piece('a').hideName = true;
    await vi.advanceTimersByTimeAsync(SIGHT_MS / 2);
    expect(vi.getTimerCount()).toBeGreaterThan(before);
    fixture.destroy();
    expect(vi.getTimerCount()).toBe(before);
  });
});
