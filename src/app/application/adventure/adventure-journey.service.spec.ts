import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureClockService } from '@axe/application/adventure/adventure-clock.service';
import { AdventureDeedsService } from '@axe/application/adventure/adventure-deeds.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureJourneyService } from '@axe/application/adventure/adventure-journey.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectStore } from '@axe/core/sync/object-store';
import { readRunCamp, type RunCamp, writeRunCamp } from '@axe/domain/adventure/run-camp';
import { readRunPouch, writeRunPouch } from '@axe/domain/adventure/run-pouch';
import { changeRunOptions, readFightersKept } from '@axe/domain/adventure/run-records';
import { HOUR_S, readRunTime } from '@axe/domain/adventure/run-time';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { FRESH_LARDER } from '@axe/domain/rules5e/fare';
import type { Journey } from '@axe/domain/rules5e/journeys';
import {
  ADVENTURE_PROVIDERS,
  asAnimal,
  type LittleFloor,
  littleFloor,
  spendAllInspiration,
} from '@axe/testing/adventure-room';

const PLAIN: Journey = { country: 'grassland', hours: 4 };

describe('AdventureJourneyService', () => {
  let journeys: AdventureJourneyService;
  let said: string[];
  let floor: LittleFloor;
  let faces: number[];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    PeerCursor.createMyCursor();
    journeys = TestBed.inject(AdventureJourneyService);
    faces = [];
    const draw = () => ((faces.shift() ?? 11) - 0.5) / 20;
    TestBed.inject(AdventureFightService).draw = draw;
    TestBed.inject(AdventureClockService).draw = draw;
    vi.spyOn(TestBed.inject(AdventureDeedsService), 'isAskable').mockReturnValue(false);
    said = [];
    vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockImplementation((_, text) => {
      said.push(decodeI18nMessage(text, TestBed.inject(TRANSLATE_FN)));
      return null;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    const store = TestBed.inject(ObjectStore);
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  async function party(
    rows: readonly string[],
    camp: (mark: (letter: string) => string) => Partial<RunCamp> = () => ({})
  ) {
    floor = littleFloor(rows);
    const { run } = floor;
    if (rows.join('').includes('m')) asAnimal(floor, 'm');
    run.camp = writeRunCamp({ ...readRunCamp(''), ...camp(mark) });
    run.pouch = writeRunPouch({ ...readRunPouch(''), goods: { rations: 1, waterskin: 1 } });
    await TestBed.inject(AdventureBoardService).prepare(run);
    spendAllInspiration(run);
  }

  const mark = (letter: string) => floor.piece(letter).sceneKey;
  const go = (journey: Journey = PLAIN) => journeys.go(TestBed.inject(AdventureBoardService).read(floor.run)!, journey);
  const hourNow = () => readRunTime(floor.run.storyTime).now / HOUR_S;
  const tiredness = (letter: string) =>
    (readFightersKept(floor.run.fighters)[mark(letter)]?.effects ?? []).filter(
      ({ condition }) => condition === 'exhaustion'
    ).length;

  it('gets the party so many miles in its hours, the board staying as it is', async () => {
    await party(['ab..#G']);
    go();
    expect(hourNow()).toBe(12);
    expect(said[0]).toBe('草原を4時間かけて12マイル進みました（ふつう）');
    expect(['a', 'b'].map((one) => floor.standing(floor.piece(one)))).toEqual([
      [0, 0],
      [1, 0],
    ]);
  });

  it('hardly gets on with more to carry than it can', async () => {
    await party(['ab..#G']);
    floor.run.pouch = writeRunPouch({ ...readRunPouch(floor.run.pouch), goods: { barrel: 100 } });
    go();
    expect(said[0]).toContain('2.2');
  });

  it('goes at the pace it chose, as far as the country lets it', async () => {
    await party(['ab.'], () => ({ pace: 'fast' }));
    go({ ...PLAIN, road: true });
    go({ country: 'swamp', hours: 2 });
    expect(said).toEqual([
      '草原を4時間かけて16マイル進みました（急ぐ）',
      '沼地を2時間かけて4マイル進みました（ゆっくり）',
    ]);
  });

  it('may lose its way with somebody who sees to that, and then gets nowhere for all its hours', async () => {
    const goneAs = async (face: number, isSeenTo: boolean) => {
      await party(['ab.'], (at) => (isSeenTo ? { errands: { [at('b')]: 'navigate' } } : {}));
      faces = [face];
      said = [];
      go({ country: 'forest', hours: 4 });
      return [hourNow(), said[0].includes('迷い')];
    };
    expect(await goneAs(1, true)).toEqual([12, true]);
    expect(await goneAs(20, true)).toEqual([12, false]);
    expect(await goneAs(1, false)).toEqual([12, false]);
  });

  it('has whoever looks for something to eat find a day of it, written down with the goods', async () => {
    const foundAs = async (face: number) => {
      await party(['a..'], (at) => ({ larder: { ...FRESH_LARDER, water: 0 }, errands: { [at('a')]: 'forage' } }));
      faces = [face];
      go({ country: 'forest', hours: 8 });
      const { goods } = readRunPouch(floor.run.pouch);
      return [goods?.['rations'], readFightersKept(floor.run.fighters)[mark('a')]?.fare?.drank ?? 0];
    };
    expect(await foundAs(20)).toEqual([2, 1]);
    expect(await foundAs(1)).toEqual([1, 0]);
  });

  it('is tired by more than eight hours on its feet in a day, whatever those are made up of', async () => {
    await party(['ab.']);
    faces = [1, 1];
    go({ country: 'grassland', hours: 8 });
    expect(['a', 'b'].map(tiredness)).toEqual([0, 0]);
    faces = [1, 20];
    go({ country: 'grassland', hours: 1 });
    expect(['a', 'b'].map(tiredness)).toEqual([1, 0]);
  });

  it('is out of the heat of the place the adventure is in', async () => {
    await party(['ab.'], () => ({ larder: { ...FRESH_LARDER, water: 0 } }));
    floor.run.zone = 'caverns';
    floor.run.options = changeRunOptions('', { dry: true });
    faces = Array(12).fill(1);
    go({ ...PLAIN, hours: 3 });
    expect(['a', 'b'].map(tiredness)).toEqual([0, 0]);
    const clock = TestBed.inject(AdventureClockService);
    clock.pass(TestBed.inject(AdventureBoardService).read(floor.run)!, 3 * HOUR_S);
    for (const letter of ['a', 'b']) expect(tiredness(letter)).toBeGreaterThan(0);
  });

  describe('with animals', () => {
    const boardNow = () => TestBed.inject(AdventureBoardService).read(floor.run)!;
    const effectsOf = (letter: string) =>
      (readFightersKept(floor.run.fighters)[mark(letter)]?.effects ?? []).map(({ name }) => name);
    const gallopAway = (): string => {
      said = [];
      go({ ...PLAIN, gallop: true });
      return said[0];
    };

    async function riding(goods: Record<string, number> = {}): Promise<void> {
      await party(['a.m..', '.....']);
      const [rider, mount] = ['a', 'm'].map(floor.piece);
      mount.mountable = '1';
      rider.ridingOn = mount.identifier;
      floor.run.pouch = writeRunPouch({ ...readRunPouch(floor.run.pouch), goods });
    }

    it('may gallop for the first hour of it, and not again before they have rested', async () => {
      await riding();
      expect(journeys.gallopOf(boardNow())).toBe('may');
      expect(gallopAway()).toContain('15マイル');
      expect([effectsOf('m'), effectsOf('a')]).toEqual([['galloped'], []]);
      expect(journeys.gallopOf(boardNow())).toBe('tired');
      expect(gallopAway()).toContain('12マイル');
      expect(effectsOf('m')).toEqual(['galloped']);
    });

    it('goes no faster for what it was not asked to, for animals nobody sits on, nor with too much to carry', async () => {
      await riding();
      go();
      expect([said[0].includes('12マイル'), effectsOf('m')]).toEqual([true, []]);
      await riding({ barrel: 100 });
      expect(journeys.gallopOf(boardNow())).toBeNull();
      gallopAway();
      expect(effectsOf('m')).toEqual([]);
      await party(['a.m..', '.....']);
      expect(journeys.gallopOf(boardNow())).toBeNull();
    });

    it('tires them of a day too long as it does everybody else, but for those a spell called up', async () => {
      const tiredBy = async (isCalled: boolean) => {
        await party(['ab.m..', '......']);
        if (isCalled) floor.run.fighters = JSON.stringify({ [mark('m')]: { called: { id: 'riding-horse' } } });
        faces = Array(6).fill(1);
        go({ ...PLAIN, hours: 9 });
        return ['a', 'b', 'm'].map(tiredness);
      };
      expect(await tiredBy(false)).toEqual([1, 1, 1]);
      expect(await tiredBy(true)).toEqual([1, 1, 0]);
    });
  });

  it('is not for a party that sees a foe, for no hours, nor for more than are in a day of walking', async () => {
    const isLeft = async (rows: string[], hours: number) => {
      await party(rows);
      go({ ...PLAIN, hours });
      return hourNow() > 8;
    };
    expect(await isLeft(['a.#G'], 1)).toBe(true);
    expect(await isLeft(['a..G'], 1)).toBe(false);
    expect(await isLeft(['a.#G'], 0)).toBe(false);
    expect(await isLeft(['a.#G'], 17)).toBe(false);
  });
});
