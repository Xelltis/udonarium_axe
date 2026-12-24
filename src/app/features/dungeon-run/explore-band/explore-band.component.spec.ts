import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { AdventureShopService } from '@axe/application/adventure/adventure-shop.service';
import { SIGHT_MS } from '@axe/application/adventure/at-hand.service';
import { HandTurnService } from '@axe/application/adventure/hand-turn.service';
import { type FoundHere, SensedService } from '@axe/application/adventure/sensed.service';
import { TableToolInHandService } from '@axe/application/tabletop/table-tool-in-hand.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import { writeRunPouch } from '@axe/domain/adventure/run-pouch';
import { changeRunOptions } from '@axe/domain/adventure/run-records';
import { HOUR_S, writeRunTime } from '@axe/domain/adventure/run-time';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { ExploreBandComponent } from '@axe/features/dungeon-run/explore-band/explore-band.component';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';
import { TranslocoService } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import type { MockInstance } from 'vitest';

describe('ExploreBandComponent', () => {
  let fixture: ComponentFixture<ExploreBandComponent>;
  let floor: LittleFloor;
  let store: ObjectStore;
  let mayCast: MockInstance<HandTurnService['mayCast']>;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ imports: [ExploreBandComponent], providers: ADVENTURE_PROVIDERS });
    mayCast = vi.spyOn(TestBed.inject(HandTurnService), 'mayCast').mockReturnValue(false);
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

  /** A floor whose party has nothing at all between them. */
  function bareFloor(rows: string[]): LittleFloor {
    const made = littleFloor(rows);
    made.run.pouch = writeRunPouch({ gold: 0, items: {}, worn: {}, goods: {} });
    return made;
  }

  /** A floor where `B` and `C` are one band and `D` another, each too far off to notice `a`. */
  async function shown(rows = ['a.........BC.D']): Promise<void> {
    floor = bareFloor(rows);
    const [first, second, third] = JSON.parse(floor.run.bands) as { id: string; pieces: string[] }[];
    floor.run.bands = JSON.stringify([{ ...first, pieces: [...first.pieces, ...second.pieces] }, third]);
    ['屍鬼 1', '屍鬼 2', '影'].forEach((name, at) => (floor.piece('BCD'[at]).name = name));
    fixture = TestBed.createComponent(ExploreBandComponent);
    await settled();
  }

  it('tells which way what a spell looks for is, or that some of it is about, over what there is to do', async () => {
    const here: FoundHere[] = [
      { key: 'a', finding: { by: 'detect-magic', sort: 'magic' } },
      { key: 'b', finding: { by: 'detect-magic', sort: 'magic', cells: [1], spot: { cells: [1] } } },
      { key: 'c', finding: { by: 'locate-object', of: 'lever', way: 'northEast', feet: 40 }, what: 'レバー' },
      { key: 'd', finding: { by: 'locate-object', of: 'shrine', feet: 0 }, what: '祠' },
      { key: 'e', finding: { by: 'locate-object', of: 'keg' }, what: '火薬の樽' },
    ];
    Object.assign(TestBed.inject(SensedService), { found: signal(here) });
    mayCast = vi.spyOn(TestBed.inject(HandTurnService), 'mayCast').mockReturnValue(false);
    await shown();
    const lines = [...fixture.nativeElement.querySelectorAll('[data-testid="explore-band-finding"]')] as HTMLElement[];
    expect(lines.map((one) => one.textContent!.replace('auto_awesome', '').trim())).toEqual([
      '近くの見えない所に、魔法の気配があります',
      'レバーは北東の方角です',
      '祠はすぐそばです',
      '届く範囲に火薬の樽はありません',
    ]);
  });

  const found = (id: string) => fixture.nativeElement.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
  const WORDS =
    '[data-testid="deed-name"],[data-testid="deed-whom"],[data-testid="deed-note"],[data-testid="deed-warning"]';
  /** What is written under the picture of a tile. */
  const wordsOf = (tile: Element) =>
    [...tile.querySelectorAll(WORDS)].map((one) => one.textContent!.trim()).join(' / ');
  const said = (id: string) => (found(id) ? wordsOf(found(id)!) : undefined);
  /** What there is to do about the place, but for the getting ready of those who have something to choose, and the shop. */
  const tiles = () =>
    [
      ...fixture.nativeElement.querySelectorAll(
        'button:not([data-testid="explore-afresh"]):not([data-testid="go-shopping"])'
      ),
    ].map((one) => wordsOf(one as HTMLElement));
  const CHEST_BATTERED = '打ち壊す / 宝箱 / およそ3ラウンド';
  const pictureOf = (id: string) => found(id)!.querySelector('img')!.getAttribute('src');
  /** What is told of a tile as a mouse comes over it. */
  const told = (id: string) => {
    found(id)!.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
    fixture.detectChanges();
    const peek = found('explore-peek')?.querySelector('[role="tooltip"]');
    return peek ? [...peek.children].map((one) => one.textContent!.trim()) : null;
  };

  it('has the way to the shop, in the panel of the adventure, while the party may go there', async () => {
    const shows = vi.spyOn(TestBed.inject(RoomPanelService), 'show').mockImplementation(() => undefined);
    const shop = TestBed.inject(AdventureShopService);
    const bar = vi.spyOn(shop, 'mayShop').mockReturnValue(true);
    await shown();
    expect(said('go-shopping')).toBe('店で買う・売る');
    expect(shop.isIn()).toBe(false);
    found('go-shopping')!.click();
    expect([shop.isIn(), shows.mock.calls]).toEqual([true, [['dungeonRun']]]);
    fixture.destroy();
    bar.mockReturnValue(false);
    vi.spyOn(shop, 'barOf').mockReturnValue('away');
    await shown();
    expect(found('go-shopping')).toBeNull();
  });

  it('lays nothing to do out while somebody of the party is asked something, and all of it again after that', async () => {
    await shown();
    expect(tiles().length).toBeGreaterThan(0);
    const asked = { key: 'k', who: floor.piece('a').sceneKey, about: { is: 'check', who: 'a' } };
    const options = [{ id: 'x', name: 'Heroic Inspiration' }];
    floor.run.asks = JSON.stringify({
      asked: { ...asked, options },
      doing: { is: 'look' },
      nth: -1,
      tape: [],
      answers: [],
    });
    await settled();
    expect(found('explore-band')).toBeNull();
    floor.run.asks = '';
    await settled();
    expect(tiles().length).toBeGreaterThan(0);
  });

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

  it('follows who is in sight, and has nobody to strike while there is nobody', async () => {
    await shown();
    floor.run.bands = floor.run.bands.replace('"id":"B"', '"roused":true,"id":"B"');
    await settled();
    expect([found('first-strike-B'), found('first-strike-D') !== null]).toEqual([null, true]);
    floor.run.bands = floor.run.bands.replace('"id":"D"', '"roused":true,"id":"D"');
    await settled();
    expect(tiles()).toEqual([]);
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

  it('lays out what the first who has anything of their own casts and does, and stands back for that', async () => {
    mayCast.mockImplementation((_, { piece }) => piece === floor.piece('b'));
    floor = bareFloor(['ab$']);
    fixture = TestBed.createComponent(ExploreBandComponent);
    await settled();
    expect(tiles()).toEqual([CHEST_BATTERED, '宝箱を開ける', '呪文と特徴']);
    expect(told('explore-cast')).toEqual(['呪文と特徴', '呪文や儀式を唱えたり、自分の特徴を使ったりします']);
    found('explore-cast')!.click();
    await settled();
    expect(TestBed.inject(HandTurnService).turn()).toMatchObject({
      isAside: true,
      current: { mark: floor.piece('b').sceneKey },
    });
    expect(found('explore-band')).toBeNull();

    TestBed.inject(HandTurnService).end();
    await settled();
    expect(tiles()).toHaveLength(3);
  });

  it('lays out what the party carries for the first who may use any of it, with that list out', async () => {
    floor = bareFloor(['ab.']);
    floor.run.pouch = writeRunPouch({ gold: 0, items: { 'potion-of-healing': 1 }, worn: {}, goods: {} });
    fixture = TestBed.createComponent(ExploreBandComponent);
    await settled();
    expect(told('explore-items')).toEqual(['道具を使う', '巻物・薬・宝石など、持っている物を使います']);
    found('explore-items')!.click();
    await settled();
    const hand = TestBed.inject(HandTurnService);
    expect([hand.turn()?.current.mark, hand.turn()?.isAside, hand.led()]).toEqual([
      floor.piece('a').sceneKey,
      true,
      'items',
    ]);
    hand.end();
    floor.run.pouch = writeRunPouch({ gold: 0, items: { 'shield-1': 1 }, worn: {}, goods: {} });
    await settled();
    expect(found('explore-items')).toBeNull();
  });

  describe('by something to open', () => {
    const ask = () => vi.spyOn(TestBed.inject(AdventureRunService), 'ask').mockImplementation(() => undefined);
    async function about(...rows: string[]): Promise<void> {
      floor = bareFloor(rows);
      fixture = TestBed.createComponent(ExploreBandComponent);
      await settled();
    }

    it('offers those of one kind at one button, which opens the nearest of them by whoever is by it', async () => {
      const asked = ask();
      await about('$$..', '.a.%', '..b.', '$...');
      expect(tiles()).toEqual([CHEST_BATTERED, '宝箱を開ける', '樽を壊す']);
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
      expect(tiles()).toEqual([CHEST_BATTERED, '樽を壊す', '宝箱を開ける']);

      floor.table.terrains.find(({ location }) => location.x === 200)!.destroy();
      await settled();
      expect(tiles()).toEqual([CHEST_BATTERED, '宝箱を開ける']);
      rulesFieldOf(floor.piece('b'), 'hp')!.currentValue = 0;
      await settled();
      expect(tiles()).toEqual([]);
    });

    it('is for a seat that plays one of those by it, and not while the foes are held', async () => {
      await about('$a');
      expect(tiles()).toHaveLength(2);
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
      floor = bareFloor(rows);
      floor.run.edition = edition;
      floor.run.snares = JSON.stringify(snares);
      fixture = TestBed.createComponent(ExploreBandComponent);
      await settled();
    }

    it('offers each way there is to see to it', async () => {
      const roof = trap({ id: 't2', kind: 'roof', cells: [1], found: ['ceiling', 'wire'] });
      await about('5.2.1', [trap({}), trap({ id: 't1', kind: 'pit', cells: [3] }), roof], 'a.b..');
      expect(tiles()).toEqual([
        '仕掛けの線を切る / 落ちてくる網',
        'くさびを打って止める / 落とし穴',
        '仕掛けの線を切る / 崩れる天井',
        '打ち壊す / 落とし穴の蓋 / およそ6ラウンド',
      ]);
      expect(pictureOf('disarm-pit-wedge')).toBe('./assets/images/deeds/explore/disarm-pit.webp');
    });

    it('has whoever has the best hand for it see to it', async () => {
      const ask = vi.spyOn(TestBed.inject(AdventureRunService), 'ask').mockImplementation(() => undefined);
      await about('5.1', [trap({})], 'a.b..');
      floor.piece('b').rulesKey = writeRulesKey({ edition: '5.1', role: 'rogue', level: 1 });
      await settled();
      found('disarm-net-cut')!.click();
      expect(ask.mock.calls).toEqual([['disarm', floor.piece('b').sceneKey, 't0/cut']]);
    });

    it('offers to break a lid of a pit they know of and a locked door, by strength or by blows', async () => {
      const ask = vi.spyOn(TestBed.inject(AdventureRunService), 'ask').mockImplementation(() => undefined);
      await about('5.1', [trap({ kind: 'pit', cells: [0] })], '.a=', '...');
      const breakings = tiles().filter((one) => /力ずくで壊す|打ち壊す/.test(one));
      expect(breakings).toEqual([
        '力ずくで壊す / 扉 / 難易度15の判定',
        '打ち壊す / 扉 / およそ2ラウンド',
        '打ち壊す / 落とし穴の蓋 / およそ6ラウンド',
      ]);
      expect(pictureOf('burst-door')).toBe('./assets/images/deeds/explore/burst.webp');
      expect(told('burst-door')).toEqual(['力ずくで壊す', '扉', '難易度15の判定', 'aが行います']);
      found('burst-door')!.click();
      found('batter-door')!.click();
      const by = floor.piece('a').sceneKey;
      expect(ask.mock.calls).toEqual([
        ['burst', by, 'fix:door:2'],
        ['batter', by, 'fix:lock:2'],
      ]);
    });

    it('offers the lock of a door to be picked by the one of them that has the tools and stands by it', async () => {
      const ask = vi.spyOn(TestBed.inject(AdventureRunService), 'ask').mockImplementation(() => undefined);
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      await about('5.2.1', [], '.b=a', '....');
      expect(found('pick-lock')).toBeNull();
      const rogue = floor.piece('a');
      rogue.rulesKey = writeRulesKey({ edition: '5.2.1', role: 'rogue', level: 1 });
      await settled();
      expect(said('pick-lock')).toBe('扉の錠を開ける / 難易度15の判定');
      expect(told('pick-lock')).toEqual(['扉の錠を開ける', '難易度15の判定', 'aが行います']);
      found('pick-lock')!.click();
      expect(ask.mock.calls).toEqual([['unlock', rogue.sceneKey, '2']]);
      rogue.location = { ...rogue.location, x: 0, y: 50 };
      await settled();
      expect(found('pick-lock')).toBeNull();
    });

    it('offers to bring a ceiling down on purpose by the older rules, by whoever stands by it', async () => {
      const ask = vi.spyOn(TestBed.inject(AdventureRunService), 'ask').mockImplementation(() => undefined);
      await about('5.1', [trap({ kind: 'roof', found: ['ceiling', 'wire'] })], 'a..', '...');
      expect(tiles()).toEqual([
        '仕掛けの線を切る / 崩れる天井 / 難易度15の判定',
        '梁を倒して天井を落とす / 崩れる天井',
      ]);
      found('disarm-roof-knock-over')!.click();
      expect(ask.mock.calls).toEqual([['disarm', floor.piece('a').sceneKey, 't0/knock-over']]);
    });

    it('says what it takes where it takes a roll, and offers one of a kind once', async () => {
      await about('5.1', [trap({}), trap({ id: 't1', cells: [5] })], 'a..', '...');
      expect(tiles()).toEqual(['仕掛けの線を切る / 落ちてくる網 / 難易度15の判定']);
      expect(told('disarm-net-cut')).toEqual(['仕掛けの線を切る', '落ちてくる網', '難易度15の判定', 'aが行います']);
      expect(found('disarm-net-cut')!.getAttribute('aria-label')).toBe('仕掛けの線を切る 落ちてくる網 難易度15の判定');
    });

    it('offers none that nobody stands by, knows of or has to see to any more', async () => {
      await about(
        '5.2.1',
        [trap({ cells: [4] }), trap({ id: 't1', known: false }), trap({ id: 't2', off: true })],
        'a.....'
      );
      expect(tiles()).toEqual([]);
    });
  });

  describe('in sight of foes by a keg of powder', () => {
    async function about(...rows: string[]): Promise<void> {
      floor = bareFloor(rows);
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
      floor = bareFloor(['a....b....']);
      floor.run.things = JSON.stringify([{ id: 'stairs', kind: 'stairs', x: 1, y: 0, w: 1, h: 1, done: false }]);
      fixture = TestBed.createComponent(ExploreBandComponent);
      await settled();
    }

    it('offers them once everybody on their feet is there', async () => {
      const ask = vi.spyOn(TestBed.inject(AdventureRunService), 'ask').mockImplementation(() => undefined);
      await atStairs();
      expect(tiles()).toEqual([]);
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
      floor = bareFloor(rows);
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

    it('tells of what would shelter the party as it rests, and of no foes coming to a dwelling out of the world', async () => {
      await leading(['ab.#..', '...#.G', '......']);
      const left = { from: floor.piece('a').sceneKey, level: 3, turns: 24 * 600, centre: 0 };
      const admits = ['a', 'b'].map((letter) => floor.piece(letter).sceneKey);
      floor.run.standing = JSON.stringify([{ ...left, spell: 'tiny-hut', cells: [0, 1, 6, 7], admits }]);
      await settled();
      expect(told('rest-long')!.slice(-2)).toEqual([
        'この階には、まだ戦っていない起きた敵が1組います。長い休憩の間に来ることがあります（6回に1回）',
        '小さな小屋の中で休みます。来た敵は中へ入れず、休みが終わるまで外で待ちます',
      ]);
      floor.run.standing = JSON.stringify([{ ...left, spell: 'magnificent-mansion', dwelling: true }]);
      await settled();
      expect(told('rest-long')!.slice(2)).toEqual(['壮麗な館の中で休みます。休んでいる間、敵は来ません']);
    });

    it('waits out the hours before a long rest that may not be had yet, and tells till when, by either edition', async () => {
      await leading(['ab...']);
      floor.run.storyTime = writeRunTime({ now: 14 * HOUR_S + 20 * 60, longEnded: 7 * HOUR_S + 20 * 60, wakes: {} });
      await settled();
      expect(said('rest-long')).toBe('長い休憩 / 9時間待つ');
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
      expect(said('rest-long')).toBe('長い休憩 / 18時間待つ');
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

  it('calls to choose what came with a level by its name, and lays out whoever has that first', async () => {
    await shown(['ab........BC.D']);
    const [first, second] = ['a', 'b'].map(floor.piece);
    for (const piece of [first, second])
      piece.rulesKey = writeRulesKey({ edition: '5.2.1', role: 'fighter', level: 4, seed: 'k2x9' });
    const kept = JSON.parse(floor.run.fighters || '{}') as Record<string, object>;
    const mark = second.sceneKey;
    floor.run.fighters = JSON.stringify({ ...kept, [mark]: { ...kept[mark], grownFrom: 3 } });
    await settled();
    expect(said('explore-afresh')).toBe('成長で選ぶ');
    found('explore-afresh')!.click();
    await settled();
    expect([found('afresh-grown') !== null, found('afresh-pick-grows@4') !== null]).toEqual([true, true]);
  });

  it('lays out what one has to choose anew after a rest in place of the rest, and puts it away again', async () => {
    const ask = vi.spyOn(TestBed.inject(AdventureRunService), 'ask').mockImplementation(() => undefined);
    await shown();
    const mark = floor.piece('a').sceneKey;
    floor.piece('a').rulesKey = writeRulesKey({ edition: '5.2.1', role: 'ranger', level: 3, seed: 'k2x9' });
    const kept = JSON.parse(floor.run.fighters || '{}') as Record<string, object>;
    const rested = { ...kept, [mark]: { ...kept[mark], afresh: { after: 'shortRest' } } };
    floor.run.fighters = JSON.stringify(rested);
    await settled();
    expect(said('explore-afresh')).toBe('支度');
    found('explore-afresh')!.click();
    await settled();
    expect([found('explore-band'), found('afresh-band') !== null]).toEqual([null, true]);
    const prey = found('afresh-pick-hunters-prey') as HTMLSelectElement;
    prey.selectedIndex = 1;
    prey.dispatchEvent(new Event('change'));
    expect(ask).toHaveBeenCalledWith('choose', mark, 'pick/hunters-prey/horde-breaker');
    found('afresh-close')!.click();
    await settled();
    expect([found('explore-afresh') !== null, found('afresh-band')]).toEqual([true, null]);

    found('explore-afresh')!.click();
    const hp = rulesFieldOf(floor.piece('a'), 'hp')!;
    const whole = hp.currentValue;
    hp.currentValue = 0;
    await settled();
    hp.currentValue = whole;
    await settled();
    expect([found('explore-afresh') !== null, found('afresh-band')]).toEqual([true, null]);
  });

  it('lays the kinds of what there is to do out apart from one another, and forgets one that has gone', async () => {
    floor = bareFloor(['$a.......G', '.%........']);
    floor.piece('G').name = '影';
    fixture = TestBed.createComponent(ExploreBandComponent);
    await settled();
    const apart = (): number => found('explore-band-tiles')!.querySelectorAll('[role="separator"]').length;
    expect([tiles(), apart()]).toEqual([['不意を打つ / 影', CHEST_BATTERED, '宝箱を開ける', '樽を壊す'], 4]);

    expect(told('first-strike-G')).not.toBeNull();
    floor.run.bands = floor.run.bands.replace('"id":"G"', '"roused":true,"id":"G"');
    await settled();
    expect(found('explore-peek')).toBeNull();
    expect([tiles(), apart()]).toEqual([[CHEST_BATTERED, '宝箱を開ける', '樽を壊す'], 2]);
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
