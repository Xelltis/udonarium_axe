import { TestBed } from '@angular/core/testing';
import { AdventureAfreshService, type AfreshSheet } from '@axe/application/adventure/adventure-afresh.service';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventurePartyService } from '@axe/application/adventure/adventure-party.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { readRulesKey, writeRulesKey } from '@axe/domain/adventure/rules-key';
import { keepFighters, type RunCast } from '@axe/domain/adventure/run-board';
import { readRunPouch, writeRunPouch } from '@axe/domain/adventure/run-pouch';
import { readFightersKept } from '@axe/domain/adventure/run-records';
import { readRunTime } from '@axe/domain/adventure/run-time';
import { DataElement } from '@axe/domain/data/data-element';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { adventurerOf, type AdventurerRole, hitDieOf } from '@axe/domain/rules5e/adventurers';
import type { Afresh } from '@axe/domain/rules5e/battle';
import { type AfreshAsked, writeAfresh } from '@axe/domain/rules5e/choosing-afresh';
import type { ClassPicks } from '@axe/domain/rules5e/class-choices';
import { gripOf } from '@axe/domain/rules5e/grips';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor, shelfOf } from '@axe/testing/adventure-room';
import { followersPicks } from '@axe/testing/rules5e-adventurers';

const SEED = 'k2x9';

describe('AdventureAfreshService', () => {
  let store: ObjectStore;
  let afresh: AdventureAfreshService;
  let floor: LittleFloor;
  let said: string[];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    PeerCursor.createMyCursor();
    store = TestBed.inject(ObjectStore);
    afresh = TestBed.inject(AdventureAfreshService);
    TestBed.inject(AdventureFightService).draw = () => 0.99;
    said = [];
    vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockImplementation((_, text) => {
      said.push(decodeI18nMessage(text, TestBed.inject(TRANSLATE_FN)));
      return null;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  const read = (): AdventureBoard => TestBed.inject(AdventureBoardService).read(floor.run)!;
  const one = (board = read(), letter = 'a'): RunCast => board.cast.find(({ piece }) => piece === floor.piece(letter))!;
  const sheet = (): AfreshSheet => {
    const board = read();
    return afresh.sheetOf(board, one(board));
  };
  const now = (): number => readRunTime(floor.run.storyTime).now;
  const told = (label: string): string =>
    `${DataElement.findElementByReference(floor.piece('a').rootDataElement!, label)?.value ?? ''}`;

  /** A floor of friends on which `a` is of a calling, having just finished a rest of some kind, or none. */
  async function out(
    {
      role,
      level = 9,
      edition = '5.2.1',
      picks,
    }: { role: AdventurerRole; level?: number; edition?: RulesEdition; picks?: ClassPicks },
    after?: Afresh['after'],
    seed: string | undefined = SEED
  ): Promise<void> {
    floor = littleFloor(['ab']);
    floor.run.edition = edition;
    floor.piece('a').rulesKey = writeRulesKey({ edition, role, level, seed, ...(picks ? { picks } : {}) });
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    if (after) keepFighters(floor.run, [{ ...one().fighter, afresh: { after } }]);
  }

  const ask = (asked: AfreshAsked): void =>
    TestBed.inject(AdventurePartyService).obey(
      floor.run,
      { doing: 'choose', who: floor.piece('a').sceneKey, what: writeAfresh(asked) },
      PeerCursor.myCursor
    );

  it('has a feature chosen anew as a rest is over, writes that on the sheet and tells the room', async () => {
    await out({ role: 'ranger' }, 'shortRest');
    const ofCalling = () => sheet().picks.filter(({ id }) => id !== 'arms');
    expect(ofCalling().map(({ label, value }) => [label, value])).toEqual([
      ['獲物の狩り方', 'colossus-slayer'],
      ['身を守る技', 'escape-the-horde'],
    ]);
    ask({ is: 'pick', id: 'hunters-prey', option: 'horde-breaker' });
    expect(readRulesKey(floor.piece('a').rulesKey)).toMatchObject({ picks: { 'hunters-prey': 'horde-breaker' } });
    expect(one().fighter.creature.traits?.some(({ name }) => name === 'Horde Breaker')).toBe(true);
    expect(told('特徴')).toContain('群れ崩し');
    expect(told('特徴')).not.toContain('巨人殺し');
    expect(said).toEqual(['aは「獲物の狩り方」を選び直しました：群れ崩し']);
    expect(ofCalling()[0].value).toBe('horde-breaker');
  });

  it('has nothing of a calling chosen anew with no rest just over, while the foes are held, or with nowhere to write it', async () => {
    await out({ role: 'ranger' });
    const before = floor.piece('a').rulesKey;
    ask({ is: 'pick', id: 'hunters-prey', option: 'horde-breaker' });
    await out({ role: 'ranger' }, 'shortRest');
    floor.run.paused = '1';
    ask({ is: 'pick', id: 'hunters-prey', option: 'horde-breaker' });
    floor.run.paused = '';
    expect([floor.piece('a').rulesKey, said]).toEqual([before, []]);
    const board = read();
    expect(afresh.mayChoose(board, one(board))).toBe(true);
    floor.piece('a').rulesKey = writeRulesKey({ edition: '5.2.1', role: 'ranger', level: 9 });
    const seedless = read();
    expect(afresh.sheetOf(seedless, one(seedless)).picks.map(({ id }) => id)).toEqual(['arms']);
  });

  describe('for one who has gained a level', () => {
    async function grown(level: number, from: number, role: AdventurerRole = 'fighter'): Promise<void> {
      await out({ role, level });
      keepFighters(floor.run, [{ ...one().fighter, grownFrom: from }]);
    }
    const ofLevel = () => sheet().picks.filter(({ isGrown }) => isGrown);
    const hpOf = (): number => Number(rulesFieldOf(floor.piece('a'), 'hp')!.value);

    it('lays out what came with it, as often as one likes, till that is settled on', async () => {
      await grown(4, 3);
      expect(sheet().isGrown).toBe(true);
      expect(ofLevel().map(({ id }) => id)).toEqual(expect.arrayContaining(['hp@4', 'grows@4', 'fighting-style@4']));
      const feat = () => ofLevel().find(({ id }) => id === 'grows@4')!;
      expect(feat().label).toBe('特技か能力値（レベル4）');
      expect(feat().options.map(({ name }) => name)).toEqual(
        expect.arrayContaining(['能力値を上げる', '多芸', '弓術'])
      );
      ask({ is: 'pick', id: 'grows@4', option: 'skilled' });
      ask({ is: 'pick', id: 'skilled@4.1', option: 'smiths-tools' });
      expect(ofLevel().find(({ id }) => id === 'skilled@4.1')!.label).toBe('多芸で習熟するもの1（レベル4）');
      expect(told('習熟した道具')).toContain('鍛冶道具+2');
      ask({ is: 'pick', id: 'grows@4', option: 'scores' });
      expect(told('習熟した道具')).not.toContain('鍛冶道具');
      ask({ is: 'pick', id: 'raises@4.1', option: 'cha' });
      expect(said).toEqual([
        'aは「特技か能力値（レベル4）」を選び直しました：多芸',
        'aは「多芸で習熟するもの1（レベル4）」を選び直しました：鍛冶道具',
        'aは「特技か能力値（レベル4）」を選び直しました：能力値を上げる',
        'aは「上げる能力値1（レベル4）」を選び直しました：魅力',
      ]);

      ask({ is: 'settle' });
      expect([sheet().isGrown, ofLevel()]).toEqual([false, []]);
      expect(readFightersKept(floor.run.fighters)[floor.piece('a').sceneKey].grownFrom).toBeUndefined();
      const settled = floor.piece('a').rulesKey;
      ask({ is: 'pick', id: 'grows@4', option: 'skilled' });
      expect(floor.piece('a').rulesKey).toBe(settled);
    });

    it('goes on in another calling where that is said, with all that brings to choose, and is told of by both', async () => {
      await out({ role: 'cleric', level: 3, picks: followersPicks({}) });
      keepFighters(floor.run, [{ ...one().fighter, grownFrom: 2 }]);
      const calling = ofLevel().find(({ id }) => id === 'calling@3')!;
      expect([calling.label, calling.value]).toEqual(['このレベルで進むクラス（レベル3）', 'cleric']);
      expect(calling.options.map(({ name }) => name)).toEqual(expect.arrayContaining(['僧侶', '魔術師']));
      const before = hpOf();
      ask({ is: 'pick', id: 'calling@3', option: 'wizard' });
      expect(readRulesKey(floor.piece('a').rulesKey)).toMatchObject({
        role: 'cleric',
        picks: { 'calling@3': 'wizard' },
      });
      expect(told('クラス')).toBe('僧侶2・魔術師1');
      expect(before - hpOf()).toBe(1);
      const wizards = ofLevel().filter(({ id }) => id.endsWith('~wizard'));
      expect(wizards.find(({ id }) => id === 'cantrip@1.1~wizard')?.label).toContain('（魔術師）（レベル3）');
      const face = hitDieOf({ role: 'cleric', edition: '5.2.1', seed: SEED }, 3, 'wizard');
      ask({ is: 'pick', id: 'hp@3', option: 'rolled' });
      expect(said.at(-1)).toBe(`a：レベル3のヒットダイスは、d6で${face}でした`);
    });

    it('rolls a hit die for the level once, before everybody', async () => {
      await grown(5, 4, 'wizard');
      const before = hpOf();
      const face = hitDieOf({ role: 'wizard', edition: '5.2.1', seed: SEED }, 5);
      ask({ is: 'pick', id: 'hp@5', option: 'rolled' });
      expect(said).toEqual([`a：レベル5のヒットダイスは、d6で${face}でした`]);
      expect(hpOf() - before).toBe(face - 4);
      expect(ofLevel().map(({ id }) => id)).not.toContain('hp@5');
      ask({ is: 'pick', id: 'hp@5', option: 'fixed' });
      expect([hpOf() - before, said.length]).toEqual([face - 4, 1]);
    });
  });

  it('has a spell changed for another, which by the older rules takes a time to pray once', async () => {
    await out({ role: 'cleric', edition: '5.1' }, 'longRest');
    const [prepares] = sheet().spells;
    const [gone, second] = prepares.gone;
    const [come, other] = prepares.comeFor(gone.id);
    const before = now();
    ask({ is: 'spell', by: 'prepares', gone: gone.id, come: come.id });
    expect(now() - before).toBe(prepares.seconds);
    expect(prepares.seconds).toBeGreaterThan(0);
    expect(said.join('\n')).toContain(`aは「${gone.name}」を「${come.name}」と入れ替えた`);
    const spells = one().fighter.creature.actions!.flatMap((each) => (each.kind === 'spells' ? each.spells : []));
    expect(spells.map(({ spell }) => spell)).toContain(come.id);
    ask({ is: 'spell', by: 'prepares', gone: second.id, come: other.id });
    expect(now() - before).toBe(prepares.seconds);
    expect(sheet().spells[0].gone.map(({ id }) => id)).toEqual(expect.arrayContaining([come.id, other.id]));
  });

  it('lists the spells there are to choose from by their levels', async () => {
    await out({ role: 'cleric' }, 'longRest');
    const [{ gone, comeFor }] = sheet().spells;
    for (const list of [gone, comeFor(gone[0].id)]) {
      expect(list.map(({ level }) => level)).toEqual(list.map(({ level }) => level).sort((a, b) => a - b));
    }
  });

  it('has a spell copied off a scroll over hours, for gold, which is in the book from then on', async () => {
    await out({ role: 'wizard' });
    const board = read();
    const spells = one(board).fighter.creature.actions!.flatMap((each) => (each.kind === 'spells' ? [each] : []));
    const holds = spells.flatMap(({ inscribes }) => inscribes?.holds ?? []);
    const { id } = board.shelf.spells.find(
      (spell) => spell.level === 2 && spell.classes?.includes('wizard') && !holds.includes(spell.id)
    )!;
    floor.run.pouch = writeRunPouch({ ...readRunPouch(''), items: { [`spell-scroll/${id}`]: 1 }, gold: 130 });
    expect(sheet().copies).toMatchObject([{ id, seconds: 14_400, gold: 100, dc: 12 }]);
    const before = now();
    ask({ is: 'copy', spell: id });
    expect(now() - before).toBe(14_400);
    const { items, gold } = readRunPouch(floor.run.pouch);
    expect([items[`spell-scroll/${id}`] ?? 0, gold]).toEqual([0, 30]);
    expect(readFightersKept(floor.run.fighters)[floor.piece('a').sceneKey].scribed).toEqual([id]);
    expect(said.join('\n')).toContain('書に書き写した');
    expect(sheet().copies).toEqual([]);
  });

  it('has names written into a book of shadows and struck out of it, and tells whose are in it', async () => {
    const { spells } = shelfOf('5.2.1');
    const taught = Array.from({ length: 200 }, (_, at) => `${at}`).find((seed) =>
      adventurerOf('warlock', 9, '5.2.1', { spells, seed }).traits?.some(({ keepsNamed }) => keepsNamed)
    );
    await out({ role: 'warlock' }, undefined, taught);
    expect(sheet().names!.all.map(({ name, isIn }) => [name, isIn])).toEqual([
      ['a', true],
      ['b', true],
    ]);
    const before = now();
    ask({ is: 'name', who: floor.piece('a').sceneKey });
    expect([now() - before, said.at(-1)]).toEqual([6, 'aの影の書にある名前：b']);
    ask({ is: 'name', who: floor.piece('b').sceneKey });
    expect(said.at(-1)).toBe('aの影の書には、だれの名前もありません');
    expect(sheet().names!.all.some(({ isIn }) => isIn)).toBe(false);
  });

  it('has the weapons one goes into a fight with chosen at any time without one, which lasts', async () => {
    await out({ role: 'ranger', picks: { past: 'acolyte' } });
    const [arms] = sheet().picks;
    expect([arms.id, arms.label, arms.value]).toEqual(['arms', '戦いの始めに持つもの', 'Longbow']);
    expect(arms.options.map(({ name }) => name)).toEqual(['長弓', '小剣', '曲刀', '小剣と曲刀', '何も持たない']);
    ask({ is: 'pick', id: 'arms', option: 'Shortsword+Scimitar' });
    expect(gripOf(read().battle, one().fighter)).toEqual(['Shortsword', 'Scimitar']);
    expect(sheet().picks[0].value).toBe('Shortsword+Scimitar');
    expect(said).toEqual(['aは「戦いの始めに持つもの」を選び直しました：小剣と曲刀']);
    ask({ is: 'pick', id: 'arms', option: 'Greatsword' });
    ask({ is: 'pick', id: 'arms', option: 'none' });
    expect([gripOf(read().battle, one().fighter), said.length]).toEqual([[], 2]);
  });

  it('has one kind of weapon mastered in place of another after a long rest', async () => {
    await out({ role: 'fighter' }, 'longRest');
    const mastered = sheet().picks.filter(({ id }) => id.startsWith('mastered-'));
    expect(mastered.map(({ value }) => value)).toEqual(Array.from({ length: 4 }, () => 'as-carried'));
    ask({ is: 'pick', id: 'mastered-1', option: 'maul' });
    expect(said).toEqual(['aは「極意を使う武器1」を選び直しました：大鎚']);
    expect(one().fighter.creature.arms?.masters).toMatchObject({ chosen: ['maul'], carried: 3 });
    expect(sheet().picks.map(({ id }) => id)).toEqual(['arms', 'mastered-1']);
  });
});
