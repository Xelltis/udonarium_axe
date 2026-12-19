import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AdventureBeginService } from '@axe/application/adventure/adventure-begin.service';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureRunService, type LeadBar } from '@axe/application/adventure/adventure-run.service';
import { SIGHT_MS } from '@axe/application/adventure/at-hand.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { typeOwnNumber } from '@axe/domain/adventure/own-hero';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { changeRunOptions, readRunOptions } from '@axe/domain/adventure/run-records';
import { HOUR_S, writeRunTime } from '@axe/domain/adventure/run-time';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { DungeonRunStatusComponent } from '@axe/features/dungeon-run/dungeon-run-status/dungeon-run-status.component';
import { A_WISH, ADVENTURE_PROVIDERS, guestOf, heroesIn } from '@axe/testing/adventure-room';

describe('DungeonRunStatusComponent', () => {
  let fixture: ComponentFixture<DungeonRunStatusComponent>;
  let run: DungeonRun;
  let store: ObjectStore;
  const barred = signal<LeadBar | null>(null);
  const ask = vi.fn<(asked: { message: string }) => Promise<boolean>>();

  beforeEach(async () => {
    barred.set(null);
    ask.mockReset().mockResolvedValue(true);
    TestBed.configureTestingModule({
      imports: [DungeonRunStatusComponent],
      providers: [...ADVENTURE_PROVIDERS, { provide: ConfirmService, useValue: { ask } }],
    });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    store = TestBed.inject(ObjectStore);
    const home = new GameTable();
    home.initialize();
    TableSelecter.instance.viewTableIdentifier = home.identifier;
    Object.defineProperty(TestBed.inject(AdventureRunService), 'barred', { value: barred });
    run = await TestBed.inject(AdventureBeginService).begin(A_WISH);
    fixture = TestBed.createComponent(DungeonRunStatusComponent);
    await settled();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  async function settled(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function all(testId: string): HTMLElement[] {
    return [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`)];
  }

  const said = (testId: string) => all(testId).map((one) => one.textContent?.replace(/\s+/g, ' ').trim());

  async function press(testId: string): Promise<void> {
    all(testId)[0].click();
    await settled();
  }

  it('tells where the room is and how each of the party stands, as it changes', async () => {
    expect(said('run-place')).toEqual(['大聖堂 地下1階']);
    expect(said('run-hero')).toHaveLength(4);
    const fighter = heroesIn(run)[0];
    const hp = rulesFieldOf(fighter, 'hp')!;
    const first = () => [said('run-hero-name')[0], said('run-hero-hp')[0]];
    expect(first()).toEqual(['戦士', `${hp.value}/${hp.value}`]);

    hp.currentValue = 3;
    await settled();
    expect(first()).toEqual(['戦士', `3/${hp.value}`]);

    hp.currentValue = -4;
    fighter.name = 'ガルド';
    await settled();
    expect(first()).toEqual(['ガルド', `0/${hp.value}`]);
  });

  it('tells what level the party have come to and how far the next one is, as far as they grow', async () => {
    const width = () => all('run-growth')[0].querySelector<HTMLElement>('[style]')!.style.width;
    expect([...said('run-level'), ...said('run-xp'), width()]).toEqual(['レベル1', '経験点 0/300', '0%']);
    run.xp = 600;
    await settled();
    expect([...said('run-level'), ...said('run-xp'), width()]).toEqual(['レベル2', '経験点 600/900', '50%']);
    run.xp = 7000;
    await settled();
    expect([...said('run-level'), ...said('run-xp')]).toEqual(['レベル5', '経験点 7000/14000']);
    run.xp = 400000;
    await settled();
    expect([...said('run-level'), ...said('run-xp'), width()]).toEqual([
      'レベル20',
      '経験点 400000（これ以上は上がりません）',
      '100%',
    ]);
  });

  it('tells the experience alone of a party that does not grow, and has the numbers of its own looked into', async () => {
    const guest = guestOf('勇者');
    typeOwnNumber(guest, 'level', 3);
    expect(all('run-numbers')).toHaveLength(0);
    run = await TestBed.inject(AdventureBeginService).begin({ ...A_WISH, heroes: [], own: [guest.identifier] });
    run.xp = 600;
    await settled();
    expect([said('run-level'), said('run-xp'), all('run-growth')[0].querySelector('[style]')]).toEqual([
      [],
      ['経験点 600'],
      null,
    ]);
    expect([said('run-hero-name'), said('run-hit-dice')]).toEqual([['勇者'], ['ヒットダイス 3/3']]);

    await press('run-numbers');
    expect(all('own-hero-form')).toHaveLength(1);
    await press('run-numbers');
    expect(all('own-hero-form')).toHaveLength(0);

    ask.mockResolvedValueOnce(false);
    await press('run-end');
    expect(ask.mock.calls[0][0].message).toContain('自分のキャラは、元の場所に戻ります');

    PeerCursor.myCursor.role = PeerRole.Guest;
    await settled();
    expect(all('run-numbers')).toHaveLength(0);
  });

  it('has the party rest while no fight is on, and tells how many hit dice each has left', async () => {
    const ask = vi.spyOn(TestBed.inject(AdventureRunService), 'ask').mockReturnValue();
    await press('run-shortRest');
    await press('run-longRest');
    expect(ask.mock.calls).toEqual([['shortRest'], ['longRest']]);

    const [fighter] = heroesIn(run);
    fighter.rulesKey = '5.2.1/@fighter/3';
    run.fighters = JSON.stringify({ [fighter.sceneKey]: { used: { hitDice: 2 } } });
    run.fight = JSON.stringify({ bands: ['0'], order: [fighter.sceneKey] });
    await settled();
    expect(said('run-hit-dice')).toEqual(['ヒットダイス 1/3', ...Array(3).fill('ヒットダイス 1/1')]);
    await press('run-longRest');
    expect(ask).toHaveBeenCalledTimes(2);
    ask.mockRestore();
  });

  /** Lets the board the panel goes by be looked over again, after what changed on it. */
  async function lookedOver(): Promise<void> {
    await vi.advanceTimersByTimeAsync(SIGHT_MS);
    await settled();
  }

  it('tells the time in the story, how long the party would wait for a long rest, and when one who fell comes round', async () => {
    vi.useFakeTimers();
    const [, cleric] = heroesIn(run);
    expect(said('run-clock')[0]).toContain('1日目 8:00');
    expect(said('run-longRest-note')).toEqual(['HP・呪文・ヒットダイスがすべて戻ります']);

    rulesFieldOf(cleric, 'hp')!.currentValue = 0;
    const at = (hour: number) => hour * HOUR_S + 20 * 60;
    run.storyTime = writeRunTime({ now: at(14), longEnded: at(7), wakes: { [cleric.sceneKey]: at(16) } });
    await lookedOver();
    expect(said('run-clock')[0]).toContain('1日目 14:20');
    expect(said('run-clock-wait')).toEqual(['次の長い休憩まで あと9時間']);
    expect(said('run-hero-wakes')).toEqual(['倒れています。あと2時間で目を覚まします']);
    expect(said('run-longRest-note')).toEqual(['9時間待ってから休みます。待つ間は1時間ずつ短い休憩を取ります']);
    expect(all('run-longRest')[0].hasAttribute('disabled')).toBe(false);
    rulesFieldOf(cleric, 'hp')!.currentValue = 4;
    await settled();
    expect(all('run-hero-wakes')).toEqual([]);

    run.edition = '5.1';
    run.storyTime = writeRunTime({ now: at(14), wakes: {} });
    await lookedOver();
    expect([all('run-clock-wait'), all('run-hero-wakes')]).toEqual([[], []]);
    expect(said('run-longRest-note')).toEqual(['HPと呪文がすべて、ヒットダイスが半分戻ります']);
  });

  it('says why the party may not rest, while a fight is on or a foe is in sight', async () => {
    vi.useFakeTimers();
    const notes = () => [...said('run-shortRest-note'), ...said('run-longRest-note')];
    const barred = () => ['run-shortRest', 'run-longRest'].map((id) => all(id)[0].hasAttribute('disabled'));
    vi.spyOn(TestBed.inject(AdventureBoardService), 'isSeen').mockReturnValue(true);
    run.storyTime = writeRunTime({ now: HOUR_S, wakes: {} });
    await lookedOver();
    expect(notes()).toEqual(Array(2).fill('敵が見えている間は休めません'));
    expect(barred()).toEqual([true, true]);

    run.fight = JSON.stringify({ bands: ['0'], order: [heroesIn(run)[0].sceneKey] });
    await settled();
    expect(notes()).toEqual(Array(2).fill('戦闘中は休めません'));
    expect(barred()).toEqual([true, true]);
  });

  it('has one of the party go quietly and openly again, and tells what their going unseen came to', async () => {
    const ask = vi.spyOn(TestBed.inject(AdventureRunService), 'ask').mockReturnValue();
    const [, cleric] = heroesIn(run);
    expect(said('run-sneak-1')[0]).toContain('隠れて進む');
    await press('run-sneak-1');
    run.fighters = JSON.stringify({ [cleric.sceneKey]: { hidden: 14 } });
    await settled();
    expect(said('run-sneak-1')[0]).toContain('隠れている（隠密 14）');
    await press('run-sneak-1');
    expect(ask.mock.calls).toEqual([
      ['sneak', cleric.sceneKey],
      ['walkOpenly', cleric.sceneKey],
    ]);
    run.fight = JSON.stringify({ bands: ['0'], order: [cleric.sceneKey] });
    await settled();
    expect(all('run-sneak-1')).toHaveLength(0);
    ask.mockRestore();
  });

  it('says whether the room explores, fights or waits', async () => {
    expect(said('run-state')).toEqual(['探索中']);
    run.fight = JSON.stringify({ bands: ['0'], order: [heroesIn(run)[0].sceneKey] });
    await settled();
    expect(said('run-state')).toEqual(['戦闘中']);
    run.paused = '1';
    await settled();
    expect(said('run-state')).toEqual(['一時停止中']);
  });

  it('stops what moves by itself and lets it go on, and changes how quickly it is shown', async () => {
    const before = said('run-pause');
    await press('run-pause');
    expect(run.isPaused).toBe(true);
    expect(said('run-pause')).not.toEqual(before);
    await press('run-pause');
    expect(run.isPaused).toBe(false);

    await press('run-pace-instant');
    await press('run-foe-look-coins');
    await press('run-strikesTheFallen');
    expect(readRunOptions(run.options)).toMatchObject({ pace: 'instant', foeLook: 'coins', strikesTheFallen: true });
  });

  it('ends it once it is sure, telling whether the floor is kept', async () => {
    ask.mockResolvedValueOnce(false);
    await press('run-end');
    expect(store.get(run.identifier)).toBe(run);

    await press('run-keepsFloors');
    await press('run-end');
    const [asked, askedKept] = ask.mock.calls.map(([{ message }]) => message);
    expect(askedKept).not.toBe(asked);
    expect(asked).not.toContain('自分のキャラ');
    expect(store.get(run.identifier)).toBeNull();
    expect(all('run-status')).toHaveLength(0);
  });

  it('ends nothing for one who may no longer lead by the time it is answered', async () => {
    ask.mockImplementationOnce(() => {
      barred.set('master');
      return Promise.resolve(true);
    });
    await press('run-end');
    expect(store.get(run.identifier)).toBe(run);
  });

  it('has the party go down once whoever leads is sure, where there are stairs and no fight is on', async () => {
    const asked = vi.spyOn(TestBed.inject(AdventureRunService), 'ask').mockReturnValue();
    ask.mockResolvedValueOnce(false);
    await press('run-descend');
    expect(asked).not.toHaveBeenCalled();
    await press('run-descend');
    expect(asked.mock.calls).toEqual([['descend']]);
    run.options = changeRunOptions(run.options, { keepsFloors: true });
    await settled();
    await press('run-descend');
    expect(ask.mock.calls.map(([{ message }]) => message)).toEqual([
      '大聖堂 地下2階へ降りますか？いまの階には戻れません。',
      '大聖堂 地下2階へ降りますか？いまの階には戻れません。',
      '大聖堂 地下2階へ降りますか？いまの階の卓は残ります。',
    ]);

    run.fight = JSON.stringify({ bands: ['0'], order: [heroesIn(run)[0].sceneKey] });
    await settled();
    expect((all('run-descend')[0] as HTMLButtonElement).disabled).toBe(true);
    run.fight = '';
    run.things = '';
    await settled();
    expect(all('run-descend')).toHaveLength(0);
    asked.mockRestore();
  });

  it('offers what comes next once it is over, and nothing of going on where they all fell', async () => {
    run.over = 'won';
    await settled();
    expect([said('run-state'), all('run-again').length, all('run-longRest').length, all('run-end').length]).toEqual([
      ['攻略'],
      1,
      1,
      0,
    ]);
    run.over = 'lost';
    await settled();
    expect([said('run-state'), all('run-again').length, all('run-longRest').length]).toEqual([['全滅'], 1, 0]);
    run.over = 'what';
    await settled();
    expect([said('run-state'), all('run-again').length, all('run-end').length]).toEqual([['探索中'], 0, 1]);
  });

  it('gives away no name that is kept from the reader', async () => {
    heroesIn(run)[0].hideName = true;
    await settled();
    expect(said('run-hero-name')[0]).toBe('戦士');
    PeerCursor.myCursor.role = PeerRole.Player;
    await settled();
    expect(said('run-hero-name')[0]).toBe('？？？');
  });

  it('only tells of it to a seat that does not lead it', async () => {
    barred.set('master');
    await settled();
    expect(said('run-hero')).toHaveLength(4);
    const leading = ['run-pause', 'run-end', 'run-shortRest', 'run-pace-quick', 'run-foe-look-coins', 'run-surprise'];
    for (const id of [...leading, 'run-descend']) expect(all(id)).toHaveLength(0);
  });
});
