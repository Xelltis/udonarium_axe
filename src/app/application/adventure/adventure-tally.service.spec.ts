import { TestBed } from '@angular/core/testing';
import { AdventureTallyService } from '@axe/application/adventure/adventure-tally.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { readRunBands } from '@axe/domain/adventure/run-records';
import { BEAT_MS, readRunTally } from '@axe/domain/adventure/run-tally';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

describe('AdventureTallyService', () => {
  let tallies: AdventureTallyService;
  let store: ObjectStore;
  let said: string[];
  let floor: LittleFloor;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    PeerCursor.createMyCursor();
    store = TestBed.inject(ObjectStore);
    tallies = TestBed.inject(AdventureTallyService);
    said = [];
    vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockImplementation((_, text) => {
      said.push(decodeI18nMessage(text, TestBed.inject(TRANSLATE_FN)));
      return null;
    });
    floor = littleFloor(['a.GHI']);
    const { run } = floor;
    run.bands = JSON.stringify(readRunBands(run.bands).map((band) => ({ ...band, boss: band.id === 'I' })));
    run.clock = Date.now();
    run.seed = 77;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  const fell = (letter: string): void => {
    rulesFieldOf(floor.piece(letter), 'hp')!.currentValue = 0;
  };

  it('counts what was done on this floor on top of those before it, without writing it down', () => {
    const { run } = floor;
    run.tally = JSON.stringify({ foes: 10, bosses: 1, floors: 1, ms: 5000 });
    fell('G');
    fell('I');
    vi.advanceTimersByTime(1000);
    expect(tallies.now(run)).toEqual({ foes: 12, bosses: 2, floors: 1, ms: 6000 });
    expect(readRunTally(run.tally).foes).toBe(10);
  });

  it('counts each floor once as the party leaves it', () => {
    const { run } = floor;
    fell('G');
    tallies.leaveFloor(run);
    expect(readRunTally(run.tally)).toMatchObject({ foes: 1, bosses: 0, floors: 1 });
    run.bands = '';
    expect(tallies.now(run).foes).toBe(1);
  });

  it('writes the time down once there is enough of it, and not what went by while the adventure stood still', () => {
    const { run } = floor;
    const written = () => readRunTally(run.tally).ms;
    vi.advanceTimersByTime(BEAT_MS - 1);
    tallies.beat(run);
    expect(written()).toBe(0);
    vi.advanceTimersByTime(1);
    tallies.beat(run);
    expect(written()).toBe(BEAT_MS);

    run.paused = '1';
    vi.advanceTimersByTime(BEAT_MS);
    tallies.beat(run);
    expect(written()).toBe(BEAT_MS);
    run.paused = '';
    vi.advanceTimersByTime(1000);
    expect(tallies.now(run).ms).toBe(BEAT_MS + 1000);

    vi.advanceTimersByTime(60 * BEAT_MS);
    tallies.beat(run);
    expect(written()).toBe(BEAT_MS);
  });

  it('ends an adventure once, and leaves what came of it as it was', () => {
    const { run } = floor;
    run.tally = JSON.stringify({ foes: 4, bosses: 1, floors: 1, ms: 65 * BEAT_MS });
    run.pouch = JSON.stringify({ gold: 351, items: {}, worn: {} });
    fell('H');
    tallies.close(run, 'lost');
    expect([run.end, run.isLost]).toEqual(['lost', true]);
    expect(said).toEqual([
      '大聖堂 地下1階で全滅しました\n時間 1時間5分・倒した敵 5体（ボス 1）・金貨 351枚・シード 77',
    ]);

    fell('G');
    vi.advanceTimersByTime(BEAT_MS);
    tallies.beat(run);
    tallies.close(run, 'won');
    expect([run.end, tallies.now(run).foes, tallies.now(run).ms]).toEqual(['lost', 5, 65 * BEAT_MS]);
    expect(said).toHaveLength(1);
  });

  it('tells of one that was left as left, without its being over', () => {
    tallies.tell(floor.run, 'left');
    expect([floor.run.end, said]).toEqual([
      null,
      ['大聖堂 地下1階で、ダンジョン探索を終えました\n時間 1分・倒した敵 0体（ボス 0）・金貨 0枚・シード 77'],
    ]);
  });
});
