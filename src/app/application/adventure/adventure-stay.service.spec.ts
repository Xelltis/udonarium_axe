import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureClockService } from '@axe/application/adventure/adventure-clock.service';
import { AdventureDeedsService } from '@axe/application/adventure/adventure-deeds.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureStayService } from '@axe/application/adventure/adventure-stay.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import { readRunCamp, type RunCamp, writeRunCamp } from '@axe/domain/adventure/run-camp';
import { readRunPouch, type RunPouch, writeRunPouch } from '@axe/domain/adventure/run-pouch';
import { changeRunOptions, type FighterKept, readFightersKept } from '@axe/domain/adventure/run-records';
import { DAY_S, HOUR_S, readRunTime } from '@axe/domain/adventure/run-time';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import type { AdventurerRole } from '@axe/domain/rules5e/adventurers';
import type { EffectOn } from '@axe/domain/rules5e/battle';
import { FRESH_LARDER, skinsHold } from '@axe/domain/rules5e/fare';
import { NO_LIGHTS } from '@axe/domain/rules5e/lamps';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor, spendAllInspiration } from '@axe/testing/adventure-room';

describe('AdventureStayService', () => {
  let stays: AdventureStayService;
  let said: string[];
  let floor: LittleFloor;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    PeerCursor.createMyCursor();
    stays = TestBed.inject(AdventureStayService);
    const draw = () => 0.5;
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
    { edition = '5.2.1', pouch = {}, camp = {} }: Partial<{ edition: RulesEdition; pouch: object; camp: object }> = {}
  ): Promise<void> {
    floor = littleFloor(rows);
    const { run, piece } = floor;
    if (edition === '5.1') {
      run.edition = edition;
      for (const letter of rows.join('').match(/[a-z]/g)!)
        piece(letter).rulesKey = writeRulesKey({ edition, role: 'fighter', level: 1 });
    }
    run.pouch = writeRunPouch({ ...readRunPouch(''), gold: 100, ...(pouch as Partial<RunPouch>) });
    run.camp = writeRunCamp({ ...readRunCamp(''), ...(camp as Partial<RunCamp>) });
    await TestBed.inject(AdventureBoardService).prepare(run);
    spendAllInspiration(run);
  }

  const read = () => TestBed.inject(AdventureBoardService).read(floor.run)!;
  const stay = (days: number) => stays.stay(read(), days);
  const mark = (letter: string) => floor.piece(letter).sceneKey;
  const goldOf = () => readRunPouch(floor.run.pouch).gold;
  const keptOf = (letter: string): FighterKept => readFightersKept(floor.run.fighters)[mark(letter)] ?? {};
  const hpOf = (letter: string) => Number(rulesFieldOf(floor.piece(letter), 'hp')!.currentValue);
  const keep = (letter: string, kept: FighterKept): void => {
    const all = readFightersKept(floor.run.fighters);
    floor.run.fighters = JSON.stringify({ ...all, [mark(letter)]: { ...all[mark(letter)], ...kept } });
  };

  /** A party in a town with the tools to carve, some of it of a calling of their own at the fifth level, and what they chose. */
  async function carvers(
    roles: Readonly<Record<string, AdventurerRole>>,
    chosen: Readonly<Record<string, string>>
  ): Promise<void> {
    await party(['ab.'], { pouch: { gold: 9999, goods: { 'woodcarvers-tools': 1 } } });
    for (const [letter, role] of Object.entries(roles)) {
      floor.piece(letter).rulesKey = writeRulesKey({ edition: '5.2.1', role, level: 5 });
      keep(letter, { learnt: ['woodcarvers-tools'] });
    }
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    const works = Object.fromEntries(Object.entries(chosen).map(([letter, work]) => [mark(letter), work]));
    floor.run.camp = writeRunCamp({ ...readRunCamp(''), works });
  }

  it('costs the party its living for each of the days, and has it wake after them as from a long rest', async () => {
    await party(['ab...#G']);
    rulesFieldOf(floor.piece('a'), 'hp')!.currentValue = 3;
    keep('a', { used: { 'Second Wind': 2 } });
    stay(3);
    expect(goldOf()).toBe(94);
    expect(readRunTime(floor.run.storyTime)).toMatchObject({
      now: 8 * HOUR_S + 3 * DAY_S,
      longBegan: 3 * DAY_S,
      longEnded: 8 * HOUR_S + 3 * DAY_S,
    });
    expect([hpOf('a'), keptOf('a').used]).toEqual([12, undefined]);
    expect(said[0]).toBe('町で3日過ごしました（暮らしは「質素」、費用は6gp）');
    expect(said.join()).toContain('4日目 8:00になりました');
    expect(floor.standing(floor.piece('b'))).toEqual([1, 0]);
  });

  it('is not for a party that has not the money, that sees a foe, or for no days', async () => {
    const isLeft = async (rows: string[], gold: number, days: number) => {
      await party(rows, { pouch: { gold } });
      stay(days);
      return readRunTime(floor.run.storyTime).now > 8 * HOUR_S;
    };
    expect(await isLeft(['a..#G'], 2, 2)).toBe(true);
    expect(await isLeft(['a..#G'], 1, 2)).toBe(false);
    expect(await isLeft(['a...G'], 2, 2)).toBe(false);
    expect(await isLeft(['a..#G'], 2, 0)).toBe(false);
    expect(await isLeft(['a..#G'], 99_999, 366)).toBe(false);
  });

  it('is paid for those of the party who are alive', async () => {
    await party(['ab.']);
    keep('b', { dead: true });
    rulesFieldOf(floor.piece('b'), 'hp')!.currentValue = 0;
    expect(stays.ahead(read(), 10).cost).toBe(1000);
  });

  it('says what it would come to beforehand, by how they live', async () => {
    await party(['ab.'], { camp: { living: 'wealthy' } });
    expect(stays.ahead(read(), 10)).toMatchObject({ cost: 8000, coins: 10_000, isPaid: true, living: 'wealthy' });
    expect(stays.ahead(read(), 13)).toMatchObject({ cost: 10_400, isPaid: false });
  });

  it('has one taught what it chose, some of it now and the rest at another time', async () => {
    await party(['a..'], { edition: '5.1', pouch: { gold: 600 } });
    floor.run.camp = writeRunCamp({ ...readRunCamp(''), works: { [mark('a')]: 'learn/draconic' } });
    expect(stays.daysTillDone(read())).toBe(250);
    stay(100);
    expect(goldOf()).toBe(400);
    expect(keptOf('a').learnt).toBeUndefined();
    expect(stays.daysTillDone(read())).toBe(150);
    stay(150);
    expect(keptOf('a').learnt).toEqual(['draconic']);
    expect(readRunCamp(floor.run.camp).begun).toBeUndefined();
    expect(read().battle.fighters[0].creature.tongues).toContain('draconic');
    expect(said.join('\n')).toContain('aが竜語を身につけました');
    expect(stays.worksFor(read(), read().cast[0]).chosen).toBeUndefined();
    expect(stays.daysTillDone(read())).toBe(0);
  });

  it('has those who make the same thing do so together, and what they make be among the goods', async () => {
    const camp = { works: {} };
    await party(['ab.'], { pouch: { goods: { 'smiths-tools': 2, crowbar: 1 } }, camp });
    for (const letter of ['a', 'b']) keep(letter, { learnt: ['smiths-tools'] });
    const works = { [mark('a')]: 'make/crowbar', [mark('b')]: 'make/crowbar' };
    floor.run.camp = writeRunCamp({ ...readRunCamp(''), works });
    const { all, chosen } = stays.worksFor(read(), read().cast[0]);
    expect(all.length).toBeGreaterThan(3);
    expect(chosen).toMatchObject({ kind: 'make', what: 'crowbar', days: 1, cost: 100 });
    stay(1);
    expect(readRunPouch(floor.run.pouch).goods).toMatchObject({ crowbar: 3, 'smiths-tools': 2 });
    expect(goldOf()).toBe(96);
    expect(said[0]).toContain('（2）');
  });

  it('has what weapons and ammunition somebody makes be among what it fights with', async () => {
    await party(['ab.'], { pouch: { goods: { 'woodcarvers-tools': 1 } } });
    keep('b', { learnt: ['woodcarvers-tools'] });
    const packOf = () => read().cast.find((one) => one.mark === mark('b'))!.fighter.creature.arms!.pack;
    const before = packOf();
    floor.run.camp = writeRunCamp({ ...readRunCamp(''), works: { [mark('b')]: 'make/ammo/arrow' } });
    expect(stays.worksFor(read(), read().cast[1]).chosen).toMatchObject({ days: 1, cost: 50 });
    stay(1);
    expect(packOf().ammo?.arrow ?? 0).toBe((before.ammo?.arrow ?? 0) + 20);
    floor.run.camp = writeRunCamp({ ...readRunCamp(''), works: { [mark('b')]: 'make/weapon/club' } });
    stay(1);
    expect(packOf().weapons.find(({ of }) => of === 'club')?.count).toBe(
      (before.weapons.find(({ of }) => of === 'club')?.count ?? 0) + 1
    );
    expect(readRunPouch(floor.run.pouch).goods).toEqual({ 'woodcarvers-tools': 1 });
    expect(said.filter((one) => /bが.*を作りました（(1|20)）/.test(one))).toHaveLength(2);
  });

  it('has what something of magic is made of be there or not, by where the party is, and asked after once in a week', async () => {
    const work = 'make/wand-of-the-war-mage-1';
    await carvers({ a: 'wizard' }, { a: work });
    const chosen = () => stays.worksFor(read(), read().cast[0]).chosen;
    expect(chosen()).toMatchObject({ days: 10, making: { chance: 25 } });
    expect(stays.ahead(read(), 3).cost).toBe(600 + 20_000);
    stay(3);
    expect(goldOf()).toBe(9999 - 6);
    expect(said[0]).toContain('の材料は、1回探しても見つかりませんでした（見つかるのは25%、探し直せるのは7日後）');
    expect(readRunCamp(floor.run.camp).sought).toEqual({ [work]: readRunTime(floor.run.storyTime).now + 4 * DAY_S });
    expect(stays.ahead(read(), 3).cost).toBe(600);
    expect(stays.daysTillDone(read())).toBe(14);

    floor.run.options = changeRunOptions(floor.run.options, { market: 'city' });
    expect(chosen()).toMatchObject({ making: { chance: 75 } });
    stay(5);
    expect(readRunCamp(floor.run.camp)).toMatchObject({ begun: { [work]: 1 } });
    expect(readRunCamp(floor.run.camp).sought).toBeUndefined();
    stay(9);
    expect(readRunPouch(floor.run.pouch).items).toEqual({ 'wand-of-the-war-mage-1': 1 });
  });

  it('has one who could not make something itself help another who has chosen to', async () => {
    const [web, club] = ['make/wand-of-web', 'make/weapon/club'];
    const helpedBy = (letter: string): string[] => {
      const one = read().cast.find(({ mark: at }) => at === mark(letter))!;
      return stays.worksFor(read(), one).all.flatMap((work) => (work.helps ? [work.what] : []));
    };
    await carvers({ a: 'wizard', b: 'warlock' }, { b: web });
    expect([helpedBy('a'), helpedBy('b')]).toEqual([[], []]);
    await carvers({ a: 'wizard', b: 'warlock' }, { a: club });
    expect(helpedBy('b')).toEqual([]);
    await carvers({ a: 'wizard', b: 'warlock' }, { a: web, b: web });
    expect([helpedBy('a'), helpedBy('b')]).toEqual([[], ['wand-of-web']]);
    expect(stays.daysTillDone(read())).toBe(5);
    const hp = rulesFieldOf(floor.piece('a'), 'hp')!;
    const whole = hp.currentValue;
    hp.currentValue = 0;
    keep('a', { dead: true });
    expect(helpedBy('b')).toEqual([]);
    hp.currentValue = whole;
    keep('a', { dead: undefined });
    TestBed.inject(AdventureClockService).draw = () => 0.1;
    stay(5);
    expect(readRunPouch(floor.run.pouch).items).toEqual({ 'wand-of-web': 1 });
  });

  it('has one who gives three days to it get well of what keeps its hit points from coming back', async () => {
    await party(['a..'], { edition: '5.1', camp: {} });
    const chill: EffectOn = { name: 'Chill Touch', from: mark('a'), until: 'cured', boon: { unhealed: true } };
    keep('a', { effects: [chill] });
    floor.run.camp = writeRunCamp({ ...readRunCamp(''), works: { [mark('a')]: 'mend/vigour' } });
    stay(2);
    expect(keptOf('a').effects).toEqual([chill]);
    TestBed.inject(AdventureClockService).draw = () => 0.9;
    stay(3);
    expect(keptOf('a').effects ?? []).toEqual([]);
  });

  it('has the party fed and its skins full, and its lights put out for the while and lit again', async () => {
    await party(['ab.'], {
      pouch: { goods: { rations: 2, waterskin: 1 } },
      camp: { larder: { ...FRESH_LARDER, water: 0 }, lights: NO_LIGHTS },
    });
    keep('a', { lamp: { id: 'torch', left: 400 }, fare: { ate: 0, drank: 0, hungry: 2 } });
    stay(2);
    expect(keptOf('a')).toMatchObject({ lamp: { id: 'torch', left: 400 }, fare: { ate: 1, drank: 1 } });
    expect(keptOf('a').fare?.hungry).toBeUndefined();
    expect(keptOf('a').effects ?? []).toEqual([]);
    expect(readRunPouch(floor.run.pouch).goods).toEqual({ rations: 2, waterskin: 1 });
    expect(readRunCamp(floor.run.camp).larder?.water).toBe(skinsHold({ waterskin: 1 }));
  });
});
