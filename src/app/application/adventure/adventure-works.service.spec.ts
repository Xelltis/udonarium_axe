import { TestBed } from '@angular/core/testing';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureRestService } from '@axe/application/adventure/adventure-rest.service';
import { AdventureSpellService } from '@axe/application/adventure/adventure-spell.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import { keepBattle } from '@axe/domain/adventure/run-board';
import { readRunPouch, writeRunPouch } from '@axe/domain/adventure/run-pouch';
import { readFightersKept, readRunFight, readRunStanding } from '@axe/domain/adventure/run-records';
import { readRunThings } from '@axe/domain/adventure/run-things';
import { readRunTime } from '@axe/domain/adventure/run-time';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import type { AdventurerRole } from '@axe/domain/rules5e/adventurers';
import { asideUsesOf } from '@axe/domain/rules5e/casting-aside';
import type { HandOrder } from '@axe/domain/rules5e/hand';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { enterStanding } from '@axe/domain/rules5e/standing-spells';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';
import { rolls } from '@axe/testing/rules5e-fights';
import { seedKnowing } from '@axe/testing/wall-casters';

describe('AdventureWorksService', () => {
  let store: ObjectStore;
  let floor: LittleFloor;
  let said: string[];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    PeerCursor.createMyCursor();
    store = TestBed.inject(ObjectStore);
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

  /** A floor on which `a` knows a spell, the party with what the spells here use up. */
  async function knowing(rows: string[], spell: string, role: AdventurerRole, level: number): Promise<void> {
    floor = littleFloor(rows);
    const seed = seedKnowing(spell, role, level);
    floor.piece('a').rulesKey = writeRulesKey({ edition: '5.2.1', role, level, seed });
    const goods = {
      'material/gold-dust': 60,
      'material/diamond-dust': 450,
      'material/tuned-rod/250': 1,
    };
    floor.run.pouch = writeRunPouch({ ...readRunPouch(floor.run.pouch), goods, gold: 5000 });
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
  }

  const pouch = () => readRunPouch(floor.run.pouch);
  const read = (): AdventureBoard => TestBed.inject(AdventureBoardService).read(floor.run)!;
  const now = () => readRunTime(floor.run.storyTime).now;
  const isGone = (letter: string) => readFightersKept(floor.run.fighters)[floor.piece(letter).sceneKey]?.gone === true;
  const doors = () => floor.doors.map(({ isDoorOpen, isDoorLocked }) => [isDoorOpen, isDoorLocked]);

  function cast(spell: string, order: Omit<HandOrder, 'key'> = {}, way?: string, draw = () => 0.5): boolean {
    TestBed.inject(AdventureFightService).draw = draw;
    const board = read();
    const one = board.cast.find(({ piece }) => piece === floor.piece('a'))!;
    const use = asideUsesOf(board.battle, one.fighter).find(
      ({ name, way: by, ritual, isReady }) => name === spell && by === way && !ritual && isReady
    );
    return !!use && TestBed.inject(AdventureSpellService).cast(board, one, { key: use.key, ...order });
  }

  it('takes the lock off a door on the table by a spell that undoes it, the door left shut', async () => {
    await knowing(['a..=.'], 'knock', 'wizard', 5);
    expect(cast('knock', { at: 2 })).toBe(false);
    expect(cast('knock', { at: 3 })).toBe(true);
    expect(doors()).toEqual([[false, false]]);
    expect(said.join()).toContain('錠');
  });

  it('keeps a door a spell locked shut on the floor for good', async () => {
    await knowing(['a+.'], 'arcane-lock', 'wizard', 5);
    expect(cast('arcane-lock', { at: 1 })).toBe(true);
    expect(readRunStanding(floor.run.standing)).toMatchObject([{ spell: 'arcane-lock', cells: [1], bolts: true }]);
    expect(pouch()).toMatchObject({ gold: 5000, goods: { 'material/gold-dust': 35 } });
  });

  it('has the tainted water of a spring pure', async () => {
    await knowing(['a..~'], 'purify-food-and-drink', 'cleric', 1);
    floor.run.things = JSON.stringify(readRunThings(floor.run.things).map((one) => ({ ...one, foul: true })));
    expect(cast('purify-food-and-drink', { at: 2 })).toBe(true);
    expect(readRunThings(floor.run.things).map(({ kind, foul }) => [kind, foul])).toEqual([
      ['holyFountain', undefined],
    ]);
  });

  it('opens a door and a chest from afar with a hand of magic', async () => {
    await knowing(['a..+$.'], 'mage-hand', 'wizard', 1);
    expect(cast('mage-hand', { at: 3 })).toBe(true);
    expect(doors()).toEqual([[true, false]]);
    expect(cast('mage-hand', { at: 4 })).toBe(true);
    expect(readRunThings(floor.run.things).map(({ done }) => done)).toEqual([true]);
    expect(floor.standing(floor.piece('a'))).toEqual([0, 0]);
  });

  it('has the party be back from miles off once the hours are over that they walk', async () => {
    await knowing(['ab........'], 'teleport', 'wizard', 13);
    const before = now();
    expect(cast('teleport', { at: 8 }, undefined, rolls([20, 100], [2, 12], [4, 12]))).toBe(true);
    expect(now() - before).toBeGreaterThanOrEqual(2 * 3600);
    expect([isGone('a'), isGone('b')]).toEqual([false, false]);
  });

  it('has those gone to another plane stay off the floor till their spell brings them back', async () => {
    await knowing(['ab...'], 'plane-shift', 'cleric', 17);
    expect(cast('plane-shift', {}, 'go')).toBe(true);
    expect([isGone('a'), isGone('b')]).toEqual([true, true]);
    expect(cast('plane-shift', {}, 'return')).toBe(true);
    expect([isGone('a'), isGone('b')]).toEqual([false, false]);
  });

  it('has those on another plane rest there as long as anybody else, with nobody to come upon them', async () => {
    await knowing(['ab.#..', '...#.G', '......'], 'plane-shift', 'cleric', 17);
    cast('plane-shift', {}, 'go');
    rulesFieldOf(floor.piece('b'), 'hp')!.currentValue = 1;
    const began = now();
    TestBed.inject(AdventureFightService).draw = () => 0;
    TestBed.inject(AdventureRestService).rest(read(), 'longRest');
    expect(now() - began).toBe(8 * 3600);
    expect([floor.run.fight, isGone('b')]).toEqual(['', true]);
    expect(Number(rulesFieldOf(floor.piece('b'), 'hp')!.currentValue)).toBe(12);
  });

  it('ends a fight the whole party went out of by a spell without losing the adventure', async () => {
    await knowing(['ab.G..'], 'plane-shift', 'cleric', 17);
    const fights = TestBed.inject(AdventureFightService);
    fights.begin(floor.run, ['G']);
    const board = read();
    const { fighter } = board.cast.find(({ piece }) => piece === floor.piece('a'))!;
    fights.draw = () => 0.5;
    board.battle.turn = fighter.id;
    const use = handUsesOf(board.battle, fighter).find(({ name, way }) => name === 'plane-shift' && way === 'go')!;
    doByHand(board.battle, fighter, { key: use.key }, fights.draw);
    keepBattle(floor.run, board.battle, readRunFight(floor.run.fight)!);
    fights.finish(floor.run, 'foes');
    expect(said.at(-1)).toContain('冒険者が皆ほかの所へ去り、戦いが終わりました');
    expect([floor.run.isLost, isGone('a'), isGone('b')]).toEqual([false, true, true]);
  });

  it.each([
    ['misty-step', undefined, 'a...b'],
    ['dimension-door', 'alone', 'a~..b'],
  ])('moves one who casts %s with no fight on, by the way it goes: %s over %s', async (spell, way, row) => {
    await knowing([row], spell, 'wizard', 7);
    expect(cast(spell, { at: 3 }, way)).toBe(true);
    expect(floor.standing(floor.piece('a'))).toEqual([3, 0]);
  });

  it('takes a friend beside its caster along by a door through space', async () => {
    await knowing(['ab.#...'], 'dimension-door', 'wizard', 7);
    floor.piece('a').autoPlay = '1';
    expect(cast('dimension-door', { at: 5, targets: [floor.piece('b').sceneKey] }, 'together')).toBe(true);
    expect(floor.standing(floor.piece('a'))).toEqual([5, 0]);
    expect([4, 6]).toContain(floor.standing(floor.piece('b'))[0]);
  });

  it('opens a way through a wall for the time a spell gives it', async () => {
    await knowing(['a.#..'], 'passwall', 'wizard', 9);
    expect(cast('passwall', { at: 2 }, 'wall')).toBe(true);
    expect(readRunStanding(floor.run.standing)).toMatchObject([{ spell: 'passwall', passage: { cells: [2] } }]);
  });

  it('opens a way down through the floor, a pit for as long as the spell lasts and no trap of the floor', async () => {
    await knowing(['a.#..'], 'passwall', 'wizard', 9);
    expect(cast('passwall', { at: 1 }, 'floor-15')).toBe(true);
    expect(floor.run.snares).not.toContain('opening');
    const { battle } = read();
    expect(battle.snares).toContainEqual(expect.objectContaining({ kind: 'opening', cells: [1], deep: 15 }));
    expect(battle.ground.pits).toEqual([{ cells: [1], deep: 15 }]);
    floor.run.standing = '';
    expect(read().battle.ground.pits).toBeUndefined();
  });

  it('leaves a glyph on the floor for an hour and its diamond dust, for a foe to set off in the next fight', async () => {
    await knowing(['ab..#G', '......'], 'glyph-of-warding', 'wizard', 7);
    const before = now();
    expect(cast('glyph-of-warding', { at: 2 }, 'fire')).toBe(false);
    expect(cast('glyph-of-warding', { at: 1, asked: { of: ['within10'], words: [] } }, 'fire')).toBe(true);
    expect(now() - before).toBe(3600);
    expect(pouch()).toMatchObject({ gold: 5000, goods: { 'material/diamond-dust': 250 } });
    expect(said.at(-1)).toContain('「守りの印」を描いた');
    expect(readRunStanding(floor.run.standing)).toMatchObject([{ way: 'fire', centre: 1, glyph: { within: 10 } }]);
    TestBed.inject(AdventureFightService).begin(floor.run, ['G']);
    const { battle, cast: ones } = read();
    const { fighter: foe } = ones.find(({ piece }) => piece === floor.piece('G'))!;
    foe.at = 3;
    const beats = enterStanding(battle, foe, { at: 5 }, rolls());
    expect(beats[0]).toMatchObject({ is: 'works', name: 'glyph-of-warding', wrought: { is: 'wentOff' } });
    expect(battle.standing).toEqual([]);
  });
});
