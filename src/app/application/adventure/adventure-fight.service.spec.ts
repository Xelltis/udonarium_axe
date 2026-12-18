import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureClockService } from '@axe/application/adventure/adventure-clock.service';
import { AdventureFightService, HARM_SEEN_MS } from '@axe/application/adventure/adventure-fight.service';
import { AdventureRollsService } from '@axe/application/adventure/adventure-rolls.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectStore } from '@axe/core/sync/object-store';
import { LAST_FLOOR, zoneOfFloor } from '@axe/domain/adventure/adventure-zone';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import { changeRunOptions, readFightersKept, readRunBands, readRunFight } from '@axe/domain/adventure/run-records';
import { readRunTally } from '@axe/domain/adventure/run-tally';
import { HOUR_S, readRunTime, ROUND_S, RUN_DAWN_S } from '@axe/domain/adventure/run-time';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';
import { rolls } from '@axe/testing/rules5e-fights';

describe('AdventureFightService', () => {
  let fights: AdventureFightService;
  let store: ObjectStore;
  let said: string[];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    PeerCursor.createMyCursor();
    store = TestBed.inject(ObjectStore);
    fights = TestBed.inject(AdventureFightService);
    fights.draw = () => 0.5;
    said = [];
    vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockImplementation((_, text) => {
      said.push(decodeI18nMessage(text, TestBed.inject(TRANSLATE_FN)));
      return null;
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  async function laid(...rows: string[]): Promise<LittleFloor> {
    const floor = littleFloor(rows);
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    return floor;
  }

  async function xpOf({ run }: LittleFloor, winner: 'party' | 'foes'): Promise<string> {
    fights.begin(run, ['G']);
    fights.finish(run, winner);
    return said.at(-1)!;
  }

  const rousedOn = ({ run }: LittleFloor) => readRunBands(run.bands).flatMap(({ id, roused }) => (roused ? [id] : []));

  it('brings in those who hear the party, and not those who only hear the foes they fight', async () => {
    const floor = await laid('H.a......GI');
    fights.begin(floor.run, ['G']);
    expect(rousedOn(floor)).toContain('H');
    expect(rousedOn(floor)).not.toContain('I');
  });

  it('has the foes roll for the worse in an ambush, and loses them their first turn by the earlier rules', async () => {
    const floor = littleFloor(['a.........G'], 'skeleton');
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    fights.draw = rolls([1, 20], [20, 20], [1, 20]);
    fights.begin(floor.run, ['G'], { ambush: true });
    expect(readRunFight(floor.run.fight)!.ambush).toBe(true);
    expect(said[0]).toMatch(/^敵の不意を打ちました\n敵はイニシアチブを不利で振ります\n/);
    expect(said[0]).toMatch(/G \d+（20\/1\+\d）/);

    floor.run.fight = '';
    floor.run.edition = '5.1';
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    fights.begin(floor.run, ['G'], { ambush: true });
    expect(said[1]).toContain('\n敵は最初の手番に動けません\n');
    expect(readFightersKept(floor.run.fighters)[floor.piece('G').sceneKey].effects).toHaveLength(1);
  });

  it('tells the room of a die for who acts first that was rolled again', async () => {
    const floor = await laid('a.........G');
    const key = { edition: '5.2.1', role: 'rogue', level: 1 } as const;
    floor.piece('a').rulesKey = writeRulesKey(key);
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    fights.draw = rolls([1, 20], [16, 20]);
    fights.begin(floor.run, ['G']);
    expect(said[0]).toMatch(/\na \d+（16\+\d）、幸運で出目1を振り直し/);
  });

  it('shows the dice for who acts first once, and none of them for those who join later', async () => {
    const floor = await laid('a..G.......H');
    const shown = vi.spyOn(TestBed.inject(AdventureRollsService), 'test').mockReturnValue(900);
    const seen = () => shown.mock.calls.map(([, rolled]) => rolled.map(({ who, to, total }) => [who, to, total]));
    const [hero, foe] = [floor.piece('a').sceneKey, floor.piece('G').sceneKey];
    fights.begin(floor.run, ['G']);
    expect(fights.showOrder(floor.run)).toBe(900);
    expect(seen()[0].map(([who, to]) => [who, to])).toEqual([
      [hero, 'initiative'],
      [foe, 'initiative'],
    ]);
    const order = readRunFight(floor.run.fight)!.order;
    expect(order).toHaveLength(2);
    fights.join(floor.run, ['H'], { struckAt: true });
    expect(readRunFight(floor.run.fight)!.order).toHaveLength(3);
    fights.showOrder(floor.run);
    expect(seen()[1]).toEqual([]);
  });

  it('is a fight like any other for an adventure that does not go by ambushes', async () => {
    const floor = await laid('a.........G');
    floor.run.options = changeRunOptions('', { surprise: false });
    fights.begin(floor.run, ['G'], { ambush: true });
    expect(readRunFight(floor.run.fight)!.ambush).toBe(false);
    expect(said[0]).toMatch(/^戦闘開始\n/);
  });

  it('has only those who have made the party out join a fight going on', async () => {
    const floor = await laid('aG#####', '..#####', '..#####', '.......', '#####H.', '#####I.');
    const bands = readRunBands(floor.run.bands).map((band) => ({ ...band, mood: 'asleep' as const }));
    floor.run.bands = JSON.stringify(bands);
    fights.begin(floor.run, ['G']);
    floor.run.bands = JSON.stringify(readRunBands(floor.run.bands).map((band) => ({ ...band, mood: 'guard' })));
    expect(rousedOn(floor)).toEqual(['G']);
    fights.join(floor.run, ['H']);
    expect(rousedOn(floor)).toEqual(['G', 'H']);
    expect(readRunFight(floor.run.fight)!.order).toHaveLength(3);
  });

  it('begins with the nearest of those who make the party out, the rest held back where it would be too much', async () => {
    const floor = await laid('a....I.H.G');
    fights.begin(floor.run, ['G', 'H', 'I']);
    expect(rousedOn(floor)).toEqual(['I', 'H']);
  });

  it('is harder to begin with for an adventure that is to be so for more of them', async () => {
    const floor = await laid('ab...I.H.G');
    floor.run.grade = 'low';
    fights.begin(floor.run, ['G', 'H', 'I']);
    expect(rousedOn(floor)).toEqual(['I', 'H', 'G']);
  });

  it('is joined by those held back once there are fewer, and at once by those somebody has walked up to', async () => {
    const floor = await laid('a..GHI....J');
    fights.begin(floor.run, ['G', 'H']);
    expect(rousedOn(floor)).toEqual(['G', 'H']);
    fights.join(floor.run, ['J']);
    expect(rousedOn(floor)).toEqual(['G', 'H']);
    rulesFieldOf(floor.piece('G'), 'hp')!.currentValue = 0;
    fights.join(floor.run, ['J']);
    expect(rousedOn(floor)).toEqual(['G', 'H', 'J']);

    fights.join(floor.run, ['I']);
    expect(rousedOn(floor)).not.toContain('I');
    floor.piece('a').location = { name: 'table', x: 150, y: 0 };
    fights.join(floor.run, ['I']);
    expect(rousedOn(floor)).toContain('I');
  });

  it('is joined by whoever is struck at, however much that comes to', async () => {
    const floor = await laid('a..GH.....J');
    fights.begin(floor.run, ['G', 'H']);
    fights.join(floor.run, ['J'], { struckAt: true });
    expect(rousedOn(floor)).toEqual(['G', 'H', 'J']);
  });

  it('names those who join out of sight by nothing but marks, and those in sight by their names', async () => {
    const floor = await laid('H+a.G');
    fights.begin(floor.run, ['G']);
    const lines = said[0].split('\n');
    expect(lines.filter((line) => line.startsWith('a '))).toHaveLength(1);
    expect(lines.filter((line) => /^(G、？？？|？？？、G) \d+/.test(line))).toHaveLength(1);
    expect(said[0]).not.toContain('H');
  });

  it('rolls once for the foes of one kind, naming them all on its line and showing its one die', async () => {
    const floor = await laid('a..GH.......');
    const shown = vi.spyOn(TestBed.inject(AdventureRollsService), 'test').mockReturnValue(900);
    fights.draw = rolls([7, 20], [13, 20], [2, 20]);
    fights.begin(floor.run, ['G', 'H']);

    const lines = said[0].split('\n');
    expect(lines.filter((line) => /^(G、H|H、G) \d+（13\+\d+）$/.test(line))).toHaveLength(1);
    const [g, h] = ['G', 'H'].map((letter) => rulesFieldOf(floor.piece(letter), 'order')!.value);
    expect(g).toBe(h);
    fights.showOrder(floor.run);
    expect(shown.mock.calls[0][1]).toHaveLength(2);
  });

  it('puts everybody back as they go about once a fight is over', async () => {
    const floor = await laid('aG');
    fights.begin(floor.run, ['G']);
    expect(Number(rulesFieldOf(floor.piece('a'), 'order')!.value)).toBeGreaterThan(10);
    fights.finish(floor.run, 'party');
    expect(floor.run.fight).toBe('');
    expect(rulesFieldOf(floor.piece('a'), 'order')!.value).toBe('');
    expect(Number(rulesFieldOf(floor.piece('a'), 'initiative')!.value)).toBe(3);
    expect(said.at(-1)).toMatch(/^戦闘に勝ちました\n/);
  });

  it('has the rounds of a fight go by once it is over, and tells when those of the party who fell come round', async () => {
    const floor = await laid('abG');
    TestBed.inject(AdventureClockService).draw = () => 0.5;
    fights.begin(floor.run, ['G']);
    floor.run.fight = JSON.stringify({ ...JSON.parse(floor.run.fight), round: 3 });
    const down = floor.piece('b');
    rulesFieldOf(down, 'hp')!.currentValue = 0;
    down.downed = '1';
    fights.finish(floor.run, 'party');
    expect(said.at(-1)).toMatch(/\nbは気を失っています。3時間後に目を覚まします$/);
    expect(readRunTime(floor.run.storyTime)).toEqual({
      now: RUN_DAWN_S + 3 * ROUND_S,
      wakes: { [down.sceneKey]: RUN_DAWN_S + 3 * HOUR_S },
    });
  });

  it('gives the party alone what a fight they won was worth, and only for those they fought', async () => {
    const floor = await laid('abG#####', '..#####I');
    const alone = await xpOf(floor, 'party');
    expect([floor.run.xp, alone]).toEqual([25, '戦闘に勝ちました\n経験点：1人25点（合計25点）\nレベル2まであと275点']);
    await xpOf(floor, 'foes');
    expect([said.at(-2), floor.run.xp]).toEqual(['冒険者が全員倒れました', 25]);
  });

  it('is the end of the adventure where the party lost it', async () => {
    const floor = await laid('aG');
    fights.begin(floor.run, ['G']);
    fights.finish(floor.run, 'foes');
    expect([floor.run.end, said.at(-1)]).toEqual([
      'lost',
      '大聖堂 地下1階で全滅しました\n時間 1分・倒した敵 0体（ボス 0）・金貨 0枚・シード 0',
    ]);
  });

  it('is the end of it where the last boss there is fell in it, and not before', async () => {
    const floor = await laid('aGH');
    const { run } = floor;
    run.bands = JSON.stringify(readRunBands(run.bands).map((band) => ({ ...band, boss: band.id === 'H' })));
    const beat = (letter: string): void => {
      fights.begin(run, [letter]);
      rulesFieldOf(floor.piece(letter), 'hp')!.currentValue = 0;
      fights.finish(run, 'party');
    };
    run.zone = zoneOfFloor(LAST_FLOOR).id;
    run.floor = LAST_FLOOR;
    beat('G');
    expect(run.end).toBeNull();
    run.floor = LAST_FLOOR - 1;
    beat('H');
    expect(run.end).toBeNull();
    run.floor = LAST_FLOOR;
    rulesFieldOf(floor.piece('H'), 'hp')!.currentValue = 5;
    beat('H');
    expect([run.end, readRunTally(run.tally)]).toEqual(['won', expect.objectContaining({ foes: 2, bosses: 1 })]);
    const zone = TestBed.inject(TRANSLATE_FN)(`feature.dungeonRun.zone.${zoneOfFloor(LAST_FLOOR).id}`);
    expect(said.at(-1)).toMatch(new RegExp(`^${zone} 地下${LAST_FLOOR}階を攻略しました！\n.*倒した敵 2体（ボス 1）`));
  });

  describe('bands that come to harm with no fight on', () => {
    const fell = (floor: LittleFloor, letter: string) => (rulesFieldOf(floor.piece(letter), 'hp')!.currentValue = 0);

    it('come at the party in a moment, those with nobody left beaten there and then', async () => {
      const floor = await laid('a..G#####', '...H#####');
      vi.useFakeTimers();
      fell(floor, 'H');
      fights.harmed(floor.run, ['G', 'H']);
      expect([floor.run.fight, floor.run.xp, said]).toEqual([
        '',
        50,
        ['戦わずに敵の一団を倒しました\n経験点：1人50点（合計50点）\nレベル2まであと250点'],
      ]);
      fights.begin(floor.run, ['G']);
      expect(floor.run.fight).toBe('');
      vi.advanceTimersByTime(HARM_SEEN_MS);
      expect(readRunFight(floor.run.fight)).toMatchObject({ bands: ['G'], ambush: true });
    });

    it('come at it none the less where another seat has taken the adventure over, or it was held meanwhile', async () => {
      const floor = await laid('a..G#H');
      const stung = () => readRunBands(floor.run.bands).flatMap((band) => (band.stung ? [band.id] : []));
      vi.useFakeTimers();
      expect(fights.sendOn(floor.run)).toBe(false);
      floor.run.paused = '1';
      fights.harmed(floor.run, ['G']);
      vi.advanceTimersByTime(HARM_SEEN_MS);
      expect([floor.run.fight, stung()]).toEqual(['', ['G']]);
      floor.run.paused = '';
      expect([fights.sendOn(floor.run), fights.sendOn(floor.run), vi.getTimerCount()]).toEqual([true, true, 1]);
      vi.advanceTimersByTime(HARM_SEEN_MS);
      expect(readRunFight(floor.run.fight)).toMatchObject({ bands: ['G'], ambush: true });
      expect([stung(), fights.sendOn(floor.run)]).toEqual([[], false]);
    });

    it('are waited for no longer where nobody is left of them when they would come', async () => {
      const floor = await laid('a..G');
      vi.useFakeTimers();
      fights.harmed(floor.run, ['G']);
      fell(floor, 'G');
      vi.advanceTimersByTime(HARM_SEEN_MS);
      expect([floor.run.fight, fights.sendOn(floor.run)]).toEqual(['', false]);
    });

    it('come at nobody once the adventure is another or over', async () => {
      const floor = await laid('a..G');
      vi.useFakeTimers();
      fights.harmed(floor.run, ['G']);
      floor.run.over = 'lost';
      vi.advanceTimersByTime(HARM_SEEN_MS);
      expect(floor.run.fight).toBe('');
      floor.run.over = '';
      fights.harmed(floor.run, ['G']);
      const { run } = floor;
      run.destroy();
      vi.advanceTimersByTime(HARM_SEEN_MS);
      expect(run.fight).toBe('');
    });

    it('end the adventure where the last boss there is was one of them', async () => {
      const floor = await laid('a..G');
      floor.run.bands = JSON.stringify(readRunBands(floor.run.bands).map((band) => ({ ...band, boss: true })));
      floor.run.floor = LAST_FLOOR;
      fell(floor, 'G');
      fights.harmed(floor.run, ['G']);
      expect(floor.run.end).toBe('won');
    });

    it('leave no clock running behind them', async () => {
      const floor = await laid('a..G');
      vi.useFakeTimers();
      fights.harmed(floor.run, ['G']);
      TestBed.resetTestingModule();
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});
