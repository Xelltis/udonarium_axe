import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { SIGHT_MS } from '@axe/application/adventure/at-hand.service';
import { TableToolInHandService } from '@axe/application/tabletop/table-tool-in-hand.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import { changeRunOptions } from '@axe/domain/adventure/run-records';
import { HOUR_S, writeRunTime } from '@axe/domain/adventure/run-time';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { ExploreBandComponent } from '@axe/features/dungeon-run/explore-band/explore-band.component';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';
import { TranslocoService } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';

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
    const master = new PeerCursor();
    master.role = PeerRole.GameMaster;
    master.initialize();
    vi.spyOn(PeerCursor, 'linkedCursors').mockReturnValue([PeerCursor.myCursor, master]);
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
  const WORDS =
    '[data-testid="deed-name"],[data-testid="deed-whom"],[data-testid="deed-note"],[data-testid="deed-warning"]';
  /** What is written under the picture of a tile. */
  const wordsOf = (tile: Element) =>
    [...tile.querySelectorAll(WORDS)].map((one) => one.textContent!.trim()).join(' / ');
  const said = (id: string) => (found(id) ? wordsOf(found(id)!) : undefined);
  const tiles = () => [...fixture.nativeElement.querySelectorAll('button')].map((one: HTMLElement) => wordsOf(one));
  const pictureOf = (id: string) => found(id)!.querySelector('img')!.getAttribute('src');
  /** What is told of a tile as a mouse comes over it. */
  const told = (id: string) => {
    found(id)!.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
    fixture.detectChanges();
    const peek = found('explore-peek')?.querySelector('[role="tooltip"]');
    return peek ? [...peek.children].map((one) => one.textContent!.trim()) : null;
  };

  it('offers each band in sight to be struck, those of one name counted up', async () => {
    const ask = vi.spyOn(TestBed.inject(AdventureRunService), 'ask').mockImplementation(() => undefined);
    await shown();
    expect(found('explore-band-unaware')!.textContent).toContain('敵はまだ気づいていません');
    expect(tiles()).toEqual(['不意を打つ / 屍鬼×2', '不意を打つ / 影']);
    expect(pictureOf('first-strike-B')).toBe('./assets/images/deeds/explore/ambush.webp');
    expect(told('first-strike-B')).toEqual([
      '不意を打つ',
      '屍鬼×2',
      '不意打ちになります',
      '敵はイニシアチブを不利で振ります',
    ]);
    expect(found('first-strike-B')!.getAttribute('aria-label')).toBe(
      '屍鬼×2に先手を打つ 不意打ちになります 敵はイニシアチブを不利で振ります'
    );
    found('first-strike-B')!.click();
    expect(ask).toHaveBeenCalledWith('strikeFirst', 'B');
    fixture.detectChanges();
    expect(found('explore-peek')).toBeNull();
  });

  it('shows the face of a foe of each band, or where it has no picture, what its name begins with', async () => {
    await shown();
    const face = () => found('first-strike-B')!.querySelector('[onPicture]')!;
    expect(face().textContent!.trim()).toBe('屍');
    const picture = ImageStorage.instance.add('ghoul.webp');
    const held = floor.piece('B').imageDataElement!.getFirstElementByName('imageIdentifier')!;
    held.value = picture.identifier;
    await settled();
    expect(face().querySelector('img')!.getAttribute('src')).toBe(picture.url);
  });

  it('promises nothing of it on an adventure that does not go by ambushes', async () => {
    await shown();
    floor.run.options = changeRunOptions('', { surprise: false });
    await settled();
    expect(said('first-strike-D')).toBe('先手を打つ / 影');
    expect(told('first-strike-D')).toEqual(['先手を打つ', '影', 'こちらから仕掛けて、戦闘を始めます']);
  });

  it('tells of nobody this reader is not shown, and gives away no name that is kept from them', async () => {
    await shown();
    floor.piece('B').hideName = true;
    await settled();
    expect(said('first-strike-B')).toBe('不意を打つ / ？？？、屍鬼 2');

    vi.spyOn(TestBed.inject(VisionService), 'mayBeListed').mockImplementation(({ name }) => name === '影');
    floor.piece('a').hideName = true;
    await settled();
    expect([found('first-strike-B'), said('first-strike-D')]).toEqual([null, '不意を打つ / 影']);
  });

  it('follows who is in sight, and goes while there is nobody', async () => {
    await shown();
    floor.run.bands = floor.run.bands.replace('"id":"B"', '"roused":true,"id":"B"');
    await settled();
    expect([found('first-strike-B'), found('first-strike-D') !== null]).toEqual([null, true]);
    floor.run.bands = floor.run.bands.replace('"id":"D"', '"roused":true,"id":"D"');
    await settled();
    expect(found('explore-band')).toBeNull();
  });

  it('stands back while the foes are held, for a tool in the hand, and for a seat with nobody to play', async () => {
    await shown();
    floor.run.paused = '1';
    await settled();
    expect(found('explore-band')).toBeNull();
    floor.run.paused = '';
    await settled();
    expect(found('explore-band')).not.toBeNull();

    PeerCursor.myCursor.role = PeerRole.Guest;
    await settled();
    expect(found('explore-band')).toBeNull();
    PeerCursor.myCursor.role = PeerRole.Player;
    await settled();

    fixture.destroy();
    vi.spyOn(TestBed.inject(TableToolInHandService), 'isInHand').mockReturnValue(true);
    fixture = TestBed.createComponent(ExploreBandComponent);
    await settled();
    expect(found('explore-band')).toBeNull();
  });

  describe('by something to open', () => {
    const ask = () => vi.spyOn(TestBed.inject(AdventureRunService), 'ask').mockImplementation(() => undefined);
    async function about(...rows: string[]): Promise<void> {
      floor = littleFloor(rows);
      fixture = TestBed.createComponent(ExploreBandComponent);
      await settled();
    }

    it('offers those of one kind at one button, which opens the nearest of them by whoever is by it', async () => {
      const asked = ask();
      await about('$$..', '.a.%', '..b.', '$...');
      expect(tiles()).toEqual(['宝箱を開ける', '樽を壊す']);
      expect([pictureOf('open-treasureChest'), pictureOf('open-barrel')]).toEqual(
        ['treasure-chest', 'barrel'].map((kind) => `./assets/images/deeds/explore/open-${kind}.webp`)
      );
      expect(['open-treasureChest', 'open-barrel'].map((id) => found(id)!.textContent!.includes('×'))).toEqual([
        true,
        false,
      ]);
      expect(found('open-treasureChest')!.getAttribute('aria-label')).toBe('宝箱を開ける ×2');
      expect(told('open-barrel')).toEqual(['樽を壊す', 'bが行います']);
      expect(found('explore-band-unaware')).toBeNull();
      found('open-treasureChest')!.click();
      found('open-barrel')!.click();
      expect(asked.mock.calls).toEqual([
        ['open', floor.piece('a').sceneKey, 't1'],
        ['open', floor.piece('b').sceneKey, 't2'],
      ]);
    });

    it('offers a spring and a shrine to whoever is by them, and tells what they do', async () => {
      const asked = ask();
      await about('~a.b&');
      expect(tiles()).toEqual(['泉の水を飲む', '祠に祈る']);
      expect([pictureOf('open-holyFountain'), pictureOf('open-shrine')]).toEqual(
        ['holy-fountain', 'shrine'].map((kind) => `./assets/images/deeds/explore/open-${kind}.webp`)
      );
      const does = ['よい加護か、悪い呪いのどちらかを受けます', '効き目があるのは1度だけです'];
      expect(told('open-shrine')).toEqual(['祠に祈る', ...does, 'bが行います']);
      expect(found('open-shrine')!.getAttribute('aria-label')).toBe(['祠に祈る', ...does].join(' '));
      found('open-holyFountain')!.click();
      expect(asked.mock.calls).toEqual([['open', floor.piece('a').sceneKey, 't0']]);
    });

    it('offers a lever to whoever is by it, and tells what it does', async () => {
      const asked = ask();
      await about('!a..=');
      expect(tiles()).toEqual(['レバーを引く']);
      expect(pictureOf('open-lever')).toBe('./assets/images/deeds/explore/open-lever.webp');
      expect(told('open-lever')).toEqual(['レバーを引く', 'この階のどこかで、鍵のかかった扉が開きます', 'aが行います']);
      found('open-lever')!.click();
      expect(asked.mock.calls).toEqual([['open', floor.piece('a').sceneKey, 't0']]);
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
      expect(tiles()).toEqual(['樽を壊す', '宝箱を開ける']);

      floor.table.terrains.find(({ location }) => location.x === 200)!.destroy();
      await settled();
      expect(tiles()).toEqual(['宝箱を開ける']);
      rulesFieldOf(floor.piece('b'), 'hp')!.currentValue = 0;
      await settled();
      expect(found('explore-band')).toBeNull();
    });

    it('is for a seat that plays one of those by it, and not while the foes are held', async () => {
      await about('$a');
      expect(tiles()).toHaveLength(1);
      floor.run.paused = '1';
      await settled();
      expect(tiles()).toEqual([]);
      floor.run.paused = '';
      PeerCursor.myCursor.role = PeerRole.Guest;
      await settled();
      expect(tiles()).toEqual([]);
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

    it('offers to see to it, by whoever has the best hand for it', async () => {
      const ask = vi.spyOn(TestBed.inject(AdventureRunService), 'ask').mockImplementation(() => undefined);
      await about('5.2.1', [trap({}), trap({ id: 't1', kind: 'pit', cells: [3] })], 'a.b..');
      expect(tiles()).toEqual(['網の罠を外す', '落とし穴の蓋を固める']);
      expect(pictureOf('disarm-pit')).toBe('./assets/images/deeds/explore/disarm-pit.webp');
      floor.piece('b').rulesKey = writeRulesKey({ edition: '5.2.1', role: 'rogue', level: 1 });
      await settled();
      found('disarm-net')!.click();
      expect(ask.mock.calls).toEqual([['disarm', floor.piece('b').sceneKey, 't0']]);
    });

    it('says what it takes where it takes a roll, and offers one of a kind once', async () => {
      await about('5.1', [trap({}), trap({ id: 't1', cells: [5] })], 'a..', '...');
      expect(tiles()).toEqual(['網の罠を外す / 難易度15の判定']);
      expect(told('disarm-net')).toEqual(['網の罠を外す', '難易度15の判定', 'aが行います']);
      expect(found('disarm-net')!.getAttribute('aria-label')).toBe('網の罠を外す 難易度15の判定');
    });

    it('offers none that nobody stands by, knows of or has to see to any more', async () => {
      await about(
        '5.2.1',
        [trap({ cells: [4] }), trap({ id: 't1', known: false }), trap({ id: 't2', off: true })],
        'a.....'
      );
      expect(tiles()).toEqual([]);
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
      expect(said('light-k0')).toBe('火薬の樽に火をつける / 屍鬼×2 / cも巻き込まれます');
      expect(told('light-k0')!.slice(-2)).toEqual(['bが行います', 'cも巻き込まれます']);
      expect(found('light-k0')!.getAttribute('aria-label')).toBe(
        '火薬の樽に火をつけて、屍鬼×2を爆発に巻き込む cも巻き込まれます'
      );
      found('light-k0')!.click();
      expect(ask.mock.calls).toEqual([['light', floor.piece('b').sceneKey, 'k0']]);
      floor.piece('c').location = { name: 'table', x: 0, y: 50 };
      await settled();
      expect(said('light-k0')).toBe('火薬の樽に火をつける / 屍鬼×2');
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
      expect(fixture.nativeElement.querySelector('[data-testid^="light-"]')).toBeNull();
      PeerCursor.myCursor.role = PeerRole.Player;
      floor.run.snares = floor.run.snares.replace('"known":true', '"known":true,"sprung":1');
      await settled();
      expect(fixture.nativeElement.querySelector('[data-testid^="light-"]')).toBeNull();
    });

    it('gives away nobody this reader is not shown', async () => {
      await about('a....G*H');
      vi.spyOn(TestBed.inject(VisionService), 'mayBeListed').mockImplementation(({ name }) => name === '屍鬼 2');
      floor.piece('a').hideName = true;
      await settled();
      expect(said('light-k0')).toBe('火薬の樽に火をつける / 屍鬼 2');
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
      expect(tiles()).toEqual(['階段を降りる / 大聖堂 地下2階']);
      expect(told('go-down')).toEqual(['階段を降りる', '大聖堂 地下2階へ降りる', 'みんなで降ります']);
      expect(pictureOf('go-down')).toBe('./assets/images/deeds/explore/descend.webp');
      found('go-down')!.click();
      expect(ask.mock.calls).toEqual([['descend']]);

      floor.piece('b').location = { name: 'table', x: 450, y: 0 };
      await settled();
      expect(found('go-down')).toBeNull();
      rulesFieldOf(floor.piece('b'), 'hp')!.currentValue = 0;
      await settled();
      expect(found('go-down')).not.toBeNull();
    });

    it('stands back while the foes are held, for one who only watches, and after the whole party fell', async () => {
      await atStairs();
      floor.piece('b').location = { name: 'table', x: 200, y: 0 };
      const { run } = floor;
      const shows = async (): Promise<boolean> => {
        await settled();
        return found('go-down') !== null;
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

  describe('to rest', () => {
    /** A floor this seat leads the adventure on, `G` out of the sight of `a` and `b` behind a wall. */
    async function leading(rows = ['ab.#..', '...#.G']): Promise<void> {
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      floor = littleFloor(rows);
      fixture = TestBed.createComponent(ExploreBandComponent);
      await settled();
    }

    it('offers a short rest and a long one to the seat that leads, and tells what comes of each', async () => {
      const ask = vi.spyOn(TestBed.inject(AdventureRunService), 'ask').mockImplementation(() => undefined);
      await leading();
      expect(tiles()).toEqual(['短い休憩', '長い休憩']);
      expect([pictureOf('rest-short'), pictureOf('rest-long')]).toEqual(
        ['short', 'long'].map((kind) => `./assets/images/deeds/explore/rest-${kind}.webp`)
      );
      expect(told('rest-short')).toEqual(['短い休憩', '1時間休み、ヒットダイスを使ってHPを回復します']);
      expect(told('rest-long')).toEqual([
        '長い休憩',
        '8時間休み、HP・呪文・ヒットダイスがすべて戻ります',
        'この階には、まだ戦っていない起きた敵が1組います。長い休憩の間に来ることがあります（6回に1回）',
      ]);
      found('rest-short')!.click();
      found('rest-long')!.click();
      expect(ask.mock.calls).toEqual([['shortRest'], ['longRest']]);
    });

    it('waits out the hours before a long rest that may not be had yet, and tells till when, by either edition', async () => {
      await leading(['ab...']);
      floor.run.storyTime = writeRunTime({ now: 14 * HOUR_S + 20 * 60, longEnded: 7 * HOUR_S + 20 * 60, wakes: {} });
      await settled();
      expect(said('rest-long')).toBe('長い休憩 / 9時間待って');
      expect(told('rest-long')).toEqual([
        '長い休憩',
        '8時間休み、HP・呪文・ヒットダイスがすべて戻ります',
        '前の長い休憩を終えてから16時間たつまで取れません（1日目 23:20から）。押すと、それまで1時間ずつ短い休憩を取りながら待ってから休みます',
        'この階には来る敵がいないので、安全に休めます',
      ]);

      floor.run.edition = '5.1';
      floor.run.storyTime = writeRunTime({ now: 14 * HOUR_S, longBegan: 8 * HOUR_S, wakes: {} });
      await TestBed.inject(AdventureBoardService).prepare(floor.run);
      await settled();
      expect(said('rest-long')).toBe('長い休憩 / 18時間待って');
      expect(told('rest-long')!.slice(1, 3)).toEqual([
        '8時間休み、HPと呪文がすべて、ヒットダイスが半分戻ります',
        '前の長い休憩を始めてから24時間たつまで取れません（2日目 8:00から）。押すと、それまで1時間ずつ短い休憩を取りながら待ってから休みます',
      ]);
    });

    it('offers no rest with a foe in sight, while the foes are held, nor to a seat that does not lead', async () => {
      await leading(['ab..G']);
      expect(found('rest-short')).toBeNull();
      floor.run.bands = '[]';
      await settled();
      expect(tiles()).toEqual(['短い休憩', '長い休憩']);
      floor.run.paused = '1';
      await settled();
      expect(found('rest-short')).toBeNull();
      floor.run.paused = '';
      PeerCursor.myCursor.role = PeerRole.Player;
      await settled();
      expect(found('rest-short')).toBeNull();
    });
  });

  it('lays the kinds of what there is to do out apart from one another, and forgets one that has gone', async () => {
    floor = littleFloor(['$a.......G', '.%........']);
    floor.piece('G').name = '影';
    fixture = TestBed.createComponent(ExploreBandComponent);
    await settled();
    expect(tiles()).toEqual(['不意を打つ / 影', '宝箱を開ける', '樽を壊す']);
    expect(found('explore-band-tiles')!.querySelectorAll('[role="separator"]')).toHaveLength(1);

    expect(told('first-strike-G')).not.toBeNull();
    floor.run.bands = floor.run.bands.replace('"id":"G"', '"roused":true,"id":"G"');
    await settled();
    expect(found('explore-peek')).toBeNull();
    expect(found('explore-band-tiles')!.querySelectorAll('[role="separator"]')).toHaveLength(0);
  });

  it('follows the reader to another language', async () => {
    await shown();
    const transloco = TestBed.inject(TranslocoService);
    await firstValueFrom(transloco.load('en'));
    transloco.setActiveLang('en');
    await settled();
    expect(said('first-strike-D')).toBe('Ambush them / 影');
    transloco.setActiveLang('ja');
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
