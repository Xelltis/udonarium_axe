import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureCampService, type CampSheet } from '@axe/application/adventure/adventure-camp.service';
import { AdventureJourneyService } from '@axe/application/adventure/adventure-journey.service';
import { AdventureRestService } from '@axe/application/adventure/adventure-rest.service';
import { AdventureStayService } from '@axe/application/adventure/adventure-stay.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import { readRunCamp, type RunCamp, writeRunCamp } from '@axe/domain/adventure/run-camp';
import { readRunPouch, writeRunPouch } from '@axe/domain/adventure/run-pouch';
import { changeRunOptions, readFightersKept } from '@axe/domain/adventure/run-records';
import type { Camper } from '@axe/domain/adventure/watches';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import type { AfreshAsked } from '@axe/domain/rules5e/choosing-afresh';
import { FRESH_LARDER } from '@axe/domain/rules5e/fare';
import { GALLOPED } from '@axe/domain/rules5e/journeys';
import { NO_LIGHTS } from '@axe/domain/rules5e/lamps';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import {
  ADVENTURE_PROVIDERS,
  asAnimal,
  type LittleFloor,
  littleFloor,
  spendAllInspiration,
} from '@axe/testing/adventure-room';

const COUNTED: Partial<RunCamp> = { larder: FRESH_LARDER, lights: NO_LIGHTS };

describe('AdventureCampService', () => {
  let camps: AdventureCampService;
  let floor: LittleFloor;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    PeerCursor.createMyCursor();
    camps = TestBed.inject(AdventureCampService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    const store = TestBed.inject(ObjectStore);
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  async function party(
    camp: Partial<RunCamp> = COUNTED,
    rows: readonly string[] = ['ab..#G'],
    edition: RulesEdition = '5.2.1'
  ): Promise<void> {
    floor = littleFloor(rows);
    const { run, piece } = floor;
    run.edition = edition;
    for (const letter of ['a', 'b']) piece(letter).rulesKey = writeRulesKey({ edition, role: 'fighter', level: 1 });
    if (edition === '5.1') piece('G').rulesKey = writeRulesKey({ edition, monster: 'goblin' });
    run.camp = writeRunCamp({ ...readRunCamp(''), ...camp });
    run.pouch = writeRunPouch({ ...readRunPouch(''), gold: 5, goods: { rations: 3, waterskin: 2, torch: 4, oil: 1 } });
    await TestBed.inject(AdventureBoardService).prepare(run);
    spendAllInspiration(run);
  }

  const board = () => TestBed.inject(AdventureBoardService).read(floor.run)!;
  const castOf = (letter: string) => board().cast.find(({ mark }) => mark === floor.piece(letter).sceneKey)!;
  const sheet = (): CampSheet => camps.sheetOf(board(), castOf('a'));
  const choose = (asked: AfreshAsked, letter = 'a') => camps.choose(board(), castOf(letter), asked);
  const pick = (id: string, option: string) => choose({ is: 'pick', id, option });
  const allOf = ({ picks, stays }: CampSheet) => [...picks, ...stays];
  const valuesOf = () => Object.fromEntries(allOf(sheet()).map(({ id, value }) => [id, value]));
  const namesOf = (id: string) =>
    allOf(sheet())
      .find((one) => one.id === id)!
      .shelves.flatMap(({ options }) => options.map(({ name }) => name));

  it('lays out what one of the party may settle, each at the usual to begin with', async () => {
    await party();
    expect(valuesOf()).toEqual({
      'camp-watch': 'auto',
      'camp-eats': 'all',
      'camp-errand': 'none',
      'camp-pace': 'plain',
      'camp-lights': 'lit',
      'camp-living': 'modest',
      'camp-work': 'none',
    });
    expect(namesOf('camp-watch')[0]).toBe('自動（1–2時間目）');
    expect(namesOf('camp-living')).toContain('快適（1日2gp）');
    expect(sheet().countries.map(({ name }) => name)).toEqual(expect.arrayContaining(['草原', '街']));
  });

  it('writes down each of them as it is settled, and leaves nothing where it is the usual again', async () => {
    await party();
    const settled: [string, string][] = [
      ['camp-watch', '2'],
      ['camp-eats', 'half'],
      ['camp-errand', 'forage'],
      ['camp-pace', 'fast'],
      ['camp-lights', 'dark'],
      ['camp-living', 'poor'],
    ];
    for (const [id, option] of settled) expect(pick(id, option)).toBe(true);
    const { sceneKey } = floor.piece('a');
    expect(valuesOf()).toMatchObject(Object.fromEntries(settled));
    expect(readRunCamp(floor.run.camp)).toMatchObject({
      watches: { [sceneKey]: 2 },
      errands: { [sceneKey]: 'forage' },
      pace: 'fast',
      dark: true,
      living: 'poor',
      larder: FRESH_LARDER,
    });
    expect(readFightersKept(floor.run.fighters)[sceneKey].fare?.takes).toBe('half');
    const usual: [string, string][] = [
      ['camp-watch', 'auto'],
      ['camp-eats', 'all'],
      ['camp-errand', 'none'],
      ['camp-lights', 'lit'],
    ];
    for (const [id, option] of usual) pick(id, option);
    const { watches, errands, dark } = readRunCamp(floor.run.camp);
    expect([watches, errands, dark]).toEqual([{}, undefined, undefined]);
    expect(valuesOf()).toMatchObject(Object.fromEntries(usual));
  });

  it('has nobody settle what there is not, though that is still of this sheet', async () => {
    await party();
    const before = floor.run.camp;
    expect([pick('camp-pace', 'slow-ish'), pick('camp-watch', '9'), pick('fiendish-resilience', 'fire')]).toEqual([
      true,
      true,
      false,
    ]);
    expect(floor.run.camp).toBe(before);
    expect(choose({ is: 'pick', id: 'camp-pace', option: 'slow' }, 'G')).toBe(false);
    expect(floor.run.camp).toBe(before);
  });

  it('asks nobody about meals or lights where the party goes without counting those', async () => {
    await party({});
    expect(Object.keys(valuesOf())).toEqual(['camp-watch', 'camp-errand', 'camp-pace', 'camp-living', 'camp-work']);
    expect(sheet().left).toEqual([]);
  });

  it('tells what there is left to live and to see by', async () => {
    await party();
    expect(sheet().left).toEqual(['食料3日分', '水1ガロン', '松明4', '油1']);
    floor.run.options = changeRunOptions('', { supplies: false });
    expect(sheet().left).toEqual([]);
  });

  it('asks one who eats nothing about no meals, and one who never sleeps about no watch', async () => {
    await party(COUNTED, ['ab..#G'], '5.1');
    floor.piece('a').rulesKey = writeRulesKey({ edition: '5.1', role: 'monk', level: 15 });
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    expect(Object.keys(valuesOf())).not.toContain('camp-eats');
    expect(Object.keys(valuesOf())).toContain('camp-watch');
    const { sceneKey: mark } = floor.piece('a');
    const wakeful: Camper = { mark, repose: 'wakes', serves: true };
    vi.spyOn(TestBed.inject(AdventureRestService), 'campersOf').mockReturnValue([wakeful]);
    expect(Object.keys(valuesOf())).not.toContain('camp-watch');
  });

  it('gives the days of a stay to what it chose, by the kinds of that, and says how long it takes', async () => {
    await party(COUNTED, ['ab..#G'], '5.1');
    expect(namesOf('camp-work')).toEqual(
      expect.arrayContaining(['ゆっくり休む', '仕事をする', '竜語（250日・1日1gp）'])
    );
    pick('camp-work', 'learn/draconic');
    expect(valuesOf()['camp-work']).toBe('learn/draconic');
    expect(sheet().daysTillDone).toBe(250);
    expect(sheet().costOf(2)).toEqual({ cost: 6, coins: 5, isPaid: false });
    pick('camp-work', 'none');
    expect(readRunCamp(floor.run.camp).works).toBeUndefined();
  });

  it('has the party travel or stay somewhere as somebody asks for it, and says why it may not', async () => {
    await party();
    const go = vi.spyOn(TestBed.inject(AdventureJourneyService), 'go').mockReturnValue(undefined);
    const stay = vi.spyOn(TestBed.inject(AdventureStayService), 'stay').mockReturnValue(undefined);
    expect(choose({ is: 'travel', country: 'hill', hours: 6 })).toBe(true);
    expect(choose({ is: 'stay', days: 3 })).toBe(true);
    expect([go.mock.calls[0][1], stay.mock.calls[0][1]]).toEqual([{ is: 'travel', country: 'hill', hours: 6 }, 3]);
    expect(sheet().bar).toBeNull();
    await party(COUNTED, ['ab...G']);
    expect(sheet().bar).toBe('foesInSight');
  });

  it('has a gallop be asked for where the whole party rides, and told of as no more to be had till the mounts have rested', async () => {
    await party(COUNTED, ['a.m...#G', 'b.n...#.']);
    expect(sheet().gallop).toBeNull();
    for (const letter of ['m', 'n']) asAnimal(floor, letter);
    expect(sheet().gallop).toBeNull();
    const ride = (letter: string, on: string) => {
      floor.piece(on).mountable = '1';
      floor.piece(letter).ridingOn = floor.piece(on).identifier;
    };
    ride('a', 'm');
    expect(sheet().gallop).toBeNull();
    ride('b', 'n');
    expect(sheet().gallop).toBe('may');
    floor.run.fighters = JSON.stringify({ [floor.piece('n').sceneKey]: { effects: [{ name: GALLOPED, from: '' }] } });
    expect(sheet().gallop).toBe('tired');
  });
});
