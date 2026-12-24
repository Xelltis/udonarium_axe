import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureLookoutService } from '@axe/application/adventure/adventure-lookout.service';
import { AdventureSeatService } from '@axe/application/adventure/adventure-seat.service';
import { AdventureStageService } from '@axe/application/adventure/adventure-stage.service';
import {
  AdventureTurnService,
  HAND_ANSWER,
  HAND_END,
  MOST_STEPS,
  STILL_ROUNDS,
} from '@axe/application/adventure/adventure-turn.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { waitZeroTimeout } from '@axe/core/util/zero-timeout';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import { askGoingOn } from '@axe/domain/adventure/run-asks';
import { changeRunOptions, readFightersKept, readRunBands, readRunFight } from '@axe/domain/adventure/run-records';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DataSummarySetting, SortOrder } from '@axe/domain/data/data-summary-setting';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { markProtocols } from '@axe/domain/peer/protocol-marks';
import { PASS } from '@axe/domain/rules5e/asking';
import type { Beat } from '@axe/domain/rules5e/battle';
import { HAND_WALK, handUsesOf } from '@axe/domain/rules5e/hand';
import {
  ADVENTURE_PROVIDERS,
  floorInFight,
  type LittleFloor,
  littleFloor,
  regainInspiration,
  sayAlways,
  spendInspiration,
} from '@axe/testing/adventure-room';
import { seededDraw } from '@axe/testing/rules5e-fights';
import { seedKnowing } from '@axe/testing/wall-casters';

describe('AdventureTurnService', () => {
  let turn: AdventureTurnService;
  let turns: TurnOrderService;
  let fights: AdventureFightService;
  let store: ObjectStore;
  let shown: Beat[][];
  let said: string[];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    markProtocols(PeerCursor.myCursor);
    store = TestBed.inject(ObjectStore);
    turn = TestBed.inject(AdventureTurnService);
    turns = TestBed.inject(TurnOrderService);
    fights = TestBed.inject(AdventureFightService);
    fights.draw = () => 0.5;
    shown = [];
    said = [];
    const stage = TestBed.inject(AdventureStageService);
    const show = stage.show.bind(stage);
    vi.spyOn(stage, 'show').mockImplementation((board, beats) => {
      shown.push([...beats]);
      return show(board, beats);
    });
    vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockImplementation((kind, text) => {
      if (kind === 'adventure') said.push(decodeI18nMessage(text, TestBed.inject(TRANSLATE_FN)));
      return null;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  /** Sets a floor out with the fight on it begun and the round open, nobody having acted yet. */
  async function fought(
    rows: readonly string[],
    foe?: string,
    ready: (floor: LittleFloor) => void = () => undefined
  ): Promise<LittleFloor> {
    const floor = littleFloor(rows, foe);
    ready(floor);
    floor.run.options = changeRunOptions('', { pace: 'instant' });
    TestBed.inject(AdventureSeatService).claim(floor.run);
    TestBed.tick();
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    const summary = DataSummarySetting.instance;
    summary.sortTag = TestBed.inject(TRANSLATE_FN)('feature.dungeonRun.sheet.order');
    summary.sortOrder = SortOrder.DESC;
    fights.begin(floor.run, [readRunBands(floor.run.bands)[0].id]);
    return floor;
  }

  const nowOf = ({ run }: LittleFloor) => readRunFight(run.fight)!;
  const hpOf = (piece: GameCharacter) => rulesFieldOf(piece, 'hp')!;
  /** Has one of them go before all the rest. */
  const first = (floor: LittleFloor, letter: string) => {
    for (const one of store.getObjects(GameCharacter)) rulesFieldOf(one, 'order')!.value = 5;
    rulesFieldOf(floor.piece(letter), 'order')!.value = 20;
  };

  it('plays a foe’s turn to its end and hands the round on to one a hand plays', async () => {
    const floor = await fought(['a.G...']);
    first(floor, 'G');
    fights.startRounds();
    await turn.play(floor.run);

    expect(shown.flat().some((beat) => beat.is === 'attack' && beat.who === floor.piece('G').sceneKey)).toBe(true);
    expect(turns.currentIdentifier).toBe(floor.piece('a').identifier);
    expect(readRunFight(floor.run.fight)).toMatchObject({ who: floor.piece('a').sceneKey, round: 1 });

    const before = shown.length;
    await turn.play(floor.run);
    expect(shown.length).toBe(before);
  });

  describe('what takes long to work out', () => {
    /** Has every look at the clock find that much time has gone by, so that everything is broken off as often as it may be. */
    const slowly = (): void => {
      let clock = 0;
      vi.spyOn(performance, 'now').mockImplementation(() => (clock += 20));
    };

    /** Goes on till what is done in a turn that has begun is being worked out. */
    const midway = async (): Promise<void> => {
      while (!shown.flat().some(({ is }) => is === 'turn')) await waitZeroTimeout();
      for (let more = 0; more < 5; more++) await waitZeroTimeout();
    };

    it('is worked out again where somebody was healed by hand meanwhile', async () => {
      const floor = await fought(['a.G...']);
      first(floor, 'G');
      fights.startRounds();
      slowly();
      const playing = turn.play(floor.run);
      await midway();
      expect(shown.flat().some((beat) => beat.is === 'attack')).toBe(false);
      const hp = hpOf(floor.piece('a'));
      GameObject.batch(() => ((hp.value = 500), (hp.currentValue = 500)));
      await playing;
      expect(shown.flat().some((beat) => beat.is === 'attack' && beat.who === floor.piece('G').sceneKey)).toBe(true);
      expect(Number(hp.currentValue)).toBeGreaterThan(400);
      expect(turns.currentIdentifier).toBe(floor.piece('a').identifier);
    });

    it('comes to nothing where the fight is stopped meanwhile', async () => {
      const floor = await fought(['a.G...']);
      first(floor, 'G');
      fights.startRounds();
      slowly();
      const playing = turn.play(floor.run);
      await midway();
      floor.run.paused = '1';
      await playing;
      expect(shown.flat().some((beat) => beat.is === 'attack')).toBe(false);
    });
  });

  it('counts what a foe that fell brought by the turns it would have had, though it lies on the table no more', async () => {
    const floor = await fought(['a.G...H'], 'skeleton');
    const { run } = floor;
    fights.join(run, ['H'], { struckAt: true });
    first(floor, 'a');
    const [a, g] = [floor.piece('a').sceneKey, floor.piece('G').sceneKey];
    fights.startRounds();
    await turn.play(run);
    const effects = [
      { name: 'Bite', from: g, condition: 'poisoned', turns: 3 },
      { name: 'Web', from: g, condition: 'restrained', until: 'sourceStart' },
    ];
    run.fighters = JSON.stringify({ ...JSON.parse(run.fighters), [a]: { effects } });
    floor.piece('G').setLocation('graveyard');
    const kept = () => (readFightersKept(run.fighters)[a].effects ?? []).map(({ name, turns: left }) => [name, left]);
    await turn.obey(run, { who: a, nth: nowOf(floor).nth, key: HAND_END }, PeerCursor.myCursor);
    expect(nowOf(floor)).toMatchObject({ who: a, round: 2 });
    expect(kept()).toEqual([['Bite', 2]]);
  });

  it('fights a whole fight out where everybody sees to themselves, and puts an end to the rounds', async () => {
    const floor = await fought(['a..G..', 'b.....']);
    fights.draw = seededDraw(3);
    for (const letter of ['a', 'b']) floor.piece(letter).autoPlay = '1';
    fights.startRounds();
    await turn.play(floor.run);

    expect(floor.run.fight).toBe('');
    expect(turns.phase).toBe('idle');
    expect(floor.piece('G').location.name).toBe('graveyard');
    expect(said.at(-1)).toContain('戦闘に勝ちました\n');
    expect(readFightersKept(floor.run.fighters)[floor.piece('a').sceneKey].effects ?? []).toEqual([]);
  });

  describe('one that takes two turns in the first round', () => {
    /** Whose turns come one after another, everybody ending theirs at once, a thief of a level going at 20. */
    async function turnsOf(level: number, others: Readonly<Record<string, number>>, most: number): Promise<string[]> {
      const floor = await fought(['a.G.b.'], undefined, ({ piece }) => {
        piece('a').rulesKey = writeRulesKey({ edition: '5.2.1', role: 'rogue', level });
      });
      for (const [letter, order] of Object.entries({ a: 20, ...others })) {
        rulesFieldOf(floor.piece(letter), 'order')!.value = order;
        floor.piece(letter).autoPlay = '0';
      }
      fights.startRounds();
      const letters = new Map(['a', 'G', 'b'].map((letter) => [floor.piece(letter).sceneKey, letter]));
      const had: string[] = [];
      while (had.length < most) {
        await turn.play(floor.run);
        const { who, nth, round } = nowOf(floor);
        had.push(`${letters.get(who)}${round}`);
        await turn.obey(floor.run, { who, nth, key: HAND_END }, PeerCursor.myCursor);
      }
      const now = nowOf(floor);
      return [...had, `${letters.get(now.who)}${now.round}`];
    }

    it('has the second at its initiative less 10, and one turn in each round after', async () => {
      expect(await turnsOf(17, { G: 15, b: 5 }, 6)).toEqual(['a1', 'G1', 'a1', 'b1', 'a2', 'G2', 'b2']);
      expect(shown.flat().filter((beat) => beat.is === 'use' && beat.name === 'Thief’s Reflexes')).toHaveLength(1);
    });

    it('has it right after the first where nobody comes between, and last where all do', async () => {
      expect(await turnsOf(17, { G: 5, b: 4 }, 4)).toEqual(['a1', 'a1', 'G1', 'b1', 'a2']);
      for (const object of store.getObjects()) if (object !== PeerCursor.myCursor) store.remove(object);
      expect(await turnsOf(17, { G: 19, b: 18 }, 4)).toEqual(['a1', 'G1', 'b1', 'a1', 'a2']);
    });

    it('has none before level 17', async () => {
      expect(await turnsOf(16, { G: 15, b: 5 }, 3)).toEqual(['a1', 'G1', 'b1', 'a2']);
    });
  });

  it('ends the fight as the last of the party goes down', async () => {
    const floor = await fought(['aG....'], 'ogre');
    fights.draw = () => 0.94;
    first(floor, 'G');
    fights.startRounds();
    await turn.play(floor.run);
    expect(Number(hpOf(floor.piece('a')).currentValue)).toBe(0);
    expect([floor.run.fight, turns.phase, said.at(-2)]).toEqual(['', 'idle', '冒険者が全員倒れました']);
    expect([floor.run.end, said.at(-1)]).toEqual(['lost', expect.stringContaining('全滅しました')]);
    expect(floor.piece('a').downed).toBe('1');
  });

  it('rolls a death save for one who is down, and goes on', async () => {
    const floor = await fought(['a...b', '#####', '....G']);
    floor.piece('G').autoPlay = '0';
    first(floor, 'a');
    hpOf(floor.piece('a')).currentValue = 0;
    fights.startRounds();
    await turn.play(floor.run);
    const saves = shown.flat().filter(({ is }) => is === 'deathSave');
    expect(saves).toMatchObject([
      { who: floor.piece('a').sceneKey, roll: { total: 11 }, made: true, saved: 1, failed: 0 },
    ]);
    expect(turns.currentIdentifier).not.toBe(floor.piece('a').identifier);
  });

  it('takes a foe struck down by hand off the table, and one whose last fell so for beaten', async () => {
    const floor = await fought(['a.G...']);
    first(floor, 'a');
    fights.startRounds();
    await turn.play(floor.run);
    hpOf(floor.piece('G')).currentValue = 0;
    await turn.play(floor.run);
    expect(floor.piece('G').location.name).toBe('graveyard');
    expect(floor.run.fight).toBe('');
  });

  it('goes on with a troll that lies there, which gets up again as its turn begins unless it was burnt', async () => {
    for (const isBurnt of [false, true]) {
      const floor = await fought(['a.G...'], 'troll');
      const { run } = floor;
      const troll = floor.piece('G');
      hpOf(troll).currentValue = '0';
      const fallen = { name: 'fallen', from: troll.sceneKey, condition: 'unconscious' };
      run.fighters = JSON.stringify({
        ...JSON.parse(run.fighters || '{}'),
        [troll.sceneKey]: { effects: [fallen], hurtBy: isBurnt ? ['fire'] : [] },
      });
      first(floor, 'G');
      fights.startRounds();
      await turn.play(run);

      const isUp = Number(hpOf(troll).currentValue) > 0;
      expect([isUp, readRunFight(run.fight) !== null]).toEqual(isBurnt ? [false, false] : [true, true]);
      for (const object of store.getObjects()) if (object !== PeerCursor.myCursor) store.remove(object);
    }
  });

  it('has what wears off at the end of a turn do so before the next begins', async () => {
    const floor = await fought(['a.G...']);
    const mark = floor.piece('a').sceneKey;
    first(floor, 'a');
    floor.piece('G').autoPlay = '0';
    fights.startRounds();
    await turn.play(floor.run);
    const scared = { name: 'Dread', from: '', condition: 'frightened', save: { ability: 'wis', dc: 5 } };
    floor.run.fighters = JSON.stringify({ [mark]: { effects: [scared] } });
    turns.next();
    await turn.play(floor.run);
    const kinds = shown.at(-1)!.map((beat) => `${beat.is} ${beat.who === mark ? 'a' : 'G'}`);
    expect(kinds).toEqual(['save a', 'condition a', 'turn G']);
  });

  it('has one that acts between turns do so as the turn of another ends', async () => {
    const floor = await fought(['a.G...'], 'lich');
    spendInspiration(floor);
    first(floor, 'a');
    fights.startRounds();
    await turn.play(floor.run);
    turns.next();
    floor.piece('G').autoPlay = '1';
    await turn.play(floor.run);
    const beats = shown.flat();
    const begins = beats.findIndex((beat) => beat.is === 'turn' && beat.who === floor.piece('G').sceneKey);
    const did = beats.slice(0, begins).filter((beat) => 'who' in beat && beat.who === floor.piece('G').sceneKey);
    expect(begins).toBeGreaterThan(0);
    expect(did.length).toBeGreaterThan(0);
  });

  it('goes past the turn of a foe still going down, which begins none', async () => {
    const floor = await fought(['a.G.H.']);
    fights.join(floor.run, ['H']);
    first(floor, 'G');
    hpOf(floor.piece('G')).currentValue = 0;
    floor.piece('H').autoPlay = '0';
    vi.spyOn(TestBed.inject(AdventureStageService), 'fall').mockReturnValue();
    fights.startRounds();
    await turn.play(floor.run);
    const turnsBegun = shown.flat().flatMap((beat) => (beat.is === 'turn' ? [beat.who] : []));
    expect(turnsBegun).toHaveLength(1);
    expect(turnsBegun).not.toContain(floor.piece('G').sceneKey);
  });

  it('stops where it is told to, and on a seat that does not run the adventure', async () => {
    const floor = await fought(['a.G...']);
    first(floor, 'G');
    fights.startRounds();
    floor.run.paused = '1';
    await turn.play(floor.run);
    expect(shown).toEqual([]);

    floor.run.paused = '';
    const runs = vi.spyOn(TestBed.inject(AdventureSeatService), 'runs').mockReturnValue(false);
    await turn.play(floor.run);
    expect(shown).toEqual([]);
    runs.mockRestore();
  });

  it('goes on from where another seat left off, without beginning a turn twice', async () => {
    const floor = await fought(['a.G...']);
    const foe = floor.piece('G');
    first(floor, 'G');
    fights.startRounds();
    floor.run.fight = JSON.stringify({ ...readRunFight(floor.run.fight), who: foe.sceneKey, round: 1 });
    floor.run.fighters = JSON.stringify({ [foe.sceneKey]: { spent: { action: true, feet: 30, dashed: 0, walks: 1 } } });
    await turn.play(floor.run);
    const turnsBegun = shown.flat().flatMap((beat) => (beat.is === 'turn' ? [beat.who] : []));
    expect(turnsBegun).toEqual([floor.piece('a').sceneKey]);
    expect(shown.flat().some((beat) => beat.is === 'attack')).toBe(false);
  });

  it('brings in whoever has come to see the party as a turn begins', async () => {
    const floor = await fought(['a.G.#..H', '####....'].map((row) => row.padEnd(8, '.')));
    const [, other] = readRunBands(floor.run.bands);
    expect(other.roused).toBe(false);
    floor.piece('H').location = { ...floor.piece('H').location, x: 150, y: 0 };
    first(floor, 'a');
    fights.startRounds();
    await turn.play(floor.run);
    expect(readRunBands(floor.run.bands)[1].roused).toBe(true);
    expect(readRunFight(floor.run.fight)!.order).toContain(floor.piece('H').sceneKey);
    expect(said.some((line) => line.startsWith('敵が加わりました'))).toBe(true);
  });

  it('presses on past the turn of one of the fight who is gone, and waits for a piece that is none of it', async () => {
    const floor = await fought(['a.G.H.']);
    const bands = readRunBands(floor.run.bands).map((band) => ({ ...band, roused: true }));
    floor.run.bands = JSON.stringify(bands);
    const order = ['a', 'G', 'H'].map((letter) => floor.piece(letter).sceneKey);
    floor.run.fight = JSON.stringify({ ...readRunFight(floor.run.fight), order });
    fights.startRounds();
    const guest = GameCharacter.create('客', 1, '');
    const current = vi.spyOn(turns, 'currentIdentifier', 'get').mockReturnValue(guest.identifier);
    const next = vi.spyOn(turns, 'next').mockImplementation(() => undefined);
    await turn.play(floor.run);
    expect(next).not.toHaveBeenCalled();

    current.mockReturnValue(floor.piece('G').identifier);
    floor.piece('G').setLocation('common');
    await turn.play(floor.run);
    const most = next.mock.calls.length;
    expect(most).toBeGreaterThan(0);
    await turn.play(floor.run);
    expect(next.mock.calls.length).toBe(most);
  });

  it('lets no turn go on for ever', async () => {
    const floor = await fought(['a.G...']);
    first(floor, 'G');
    fights.startRounds();
    const steps = vi.spyOn(TestBed.inject(AdventureStageService), 'show').mockImplementation(() => {
      floor.run.fighters = '';
      return Promise.resolve();
    });
    await turn.play(floor.run);
    const ofTheFoe = steps.mock.calls.filter(([, beats]) => beats[0]?.who === floor.piece('G').sceneKey);
    expect(ofTheFoe).toHaveLength(MOST_STEPS + 1);
    expect(turns.currentIdentifier).toBe(floor.piece('a').identifier);
  });

  it('holds a fight nobody can get at anybody in, and says so', async () => {
    const floor = await fought(['a..#..G', '...#...']);
    floor.piece('a').autoPlay = '1';
    fights.startRounds();
    await turn.play(floor.run);
    expect(floor.run.isPaused).toBe(true);
    expect(turns.round).toBe(STILL_ROUNDS + 1);
    expect(said.at(-1)).toContain(`${STILL_ROUNDS}ラウンドのあいだ、だれも傷つきませんでした`);

    floor.run.paused = '';
    await turn.play(floor.run);
    expect(floor.run.isPaused).toBe(true);
    expect(turns.round).toBeGreaterThan(STILL_ROUNDS + 5);
  });

  it('leaves a fight nobody is hurt in to a hand that has a turn in it', async () => {
    const floor = await fought(['a..#..G', '...#...']);
    fights.startRounds();
    for (let round = 0; round < STILL_ROUNDS + 3; round++) {
      await turn.play(floor.run);
      const { who, nth } = readRunFight(floor.run.fight)!;
      await turn.obey(floor.run, { who, nth, key: HAND_END }, PeerCursor.myCursor);
    }
    expect(floor.run.isPaused).toBe(false);
    expect(turns.round).toBeGreaterThan(STILL_ROUNDS + 1);
  });

  it('lets a fight somebody is hurt in go on, however long it takes', async () => {
    const floor = await fought(['aG']);
    fights.draw = seededDraw(5);
    floor.piece('a').autoPlay = '1';
    for (const letter of ['a', 'G']) {
      const hp = hpOf(floor.piece(letter));
      hp.value = hp.currentValue = 100;
    }
    fights.startRounds();
    let longest = 0;
    const next = turns.next.bind(turns);
    vi.spyOn(turns, 'next').mockImplementation(() => {
      next();
      longest = Math.max(longest, turns.round);
    });
    await turn.play(floor.run);
    expect(floor.run.isPaused).toBe(false);
    expect(longest).toBeGreaterThan(STILL_ROUNDS + 2);
  });

  it('keeps one who goes by itself out of the sight of a band that is no part of the fight', async () => {
    const floor = await fought(['a...............G', '..........H......']);
    first(floor, 'a');
    floor.piece('a').autoPlay = '1';
    fights.startRounds();
    const { sceneKey } = floor.piece('a');
    vi.spyOn(turns, 'next').mockImplementation(() => void (floor.run.paused = '1'));
    await turn.play(floor.run);
    expect(shown.flat().some((beat) => beat.is === 'walk' && beat.who === sceneKey)).toBe(true);
    expect(10 - floor.standing(floor.piece('a'))[0]).toBeGreaterThan(5);
  });

  it('brings a band it strikes at into the fight, and none it only walks by', async () => {
    const floor = await floorInFight(['a.G....H']);
    const walk = { who: nowOf(floor).who, nth: nowOf(floor).nth, key: HAND_WALK, to: 1 };
    await turn.obey(floor.run, walk, PeerCursor.myCursor);
    expect(readRunBands(floor.run.bands)[1].roused).toBeFalsy();

    const { who, nth } = nowOf(floor);
    const javelin = { who, nth, key: 'action/blow/Javelin', targets: [floor.piece('H').sceneKey] };
    await turn.obey(floor.run, javelin, PeerCursor.myCursor);
    expect(readRunBands(floor.run.bands)[1].roused).toBe(true);
    expect(shown.flat().find((beat) => beat.is === 'attack')).toMatchObject({ target: floor.piece('H').sceneKey });
  });

  it('plays nothing once the room is on another adventure', async () => {
    const floor = await fought(['a.G...']);
    first(floor, 'G');
    fights.startRounds();
    vi.spyOn(DungeonRun, 'current').mockReturnValue(null);
    await turn.play(floor.run);
    expect(shown).toEqual([]);
  });

  it('has a store of healing end what a hand asks it to, and nothing it does not know of', async () => {
    const floor = await floorInFight(['ab.G..'], 'a', { role: 'paladin', level: 3 });
    const b = floor.piece('b');
    hpOf(b).currentValue = 6;
    floor.run.fighters = JSON.stringify({
      [b.sceneKey]: { effects: [{ name: 'Venom', from: 'x', condition: 'poisoned' }] },
    });
    const { nth } = nowOf(floor);
    const key = 'bonus/deed/Lay on Hands';
    const order = { who: floor.piece('a').sceneKey, nth, key, targets: [b.sceneKey], amount: 2 };
    await turn.obey(floor.run, { ...order, cures: ['poisoned', 'bogus'] }, PeerCursor.myCursor);
    const kept = readFightersKept(floor.run.fighters);
    expect([Number(hpOf(b).currentValue), kept[b.sceneKey].effects ?? []]).toEqual([8, []]);
    expect(kept[floor.piece('a').sceneKey].used).toMatchObject({ 'Lay on Hands pool': 7 });
  });

  describe('one that stops time', () => {
    const KEY = 'action/spell/time-stop/9';
    let floor: LittleFloor;

    beforeEach(async () => {
      const seed = seedKnowing('time-stop', 'wizard', 17);
      floor = await floorInFight(['ab.G..'], 'a', { role: 'wizard', level: 17, seed });
      floor.piece('G').autoPlay = '0';
    });

    const now = () => nowOf(floor);
    const whose = () => 'abG'.split('').find((one) => floor.piece(one).identifier === turns.currentIdentifier);
    const obey = (over: object) =>
      turn.obey(
        floor.run,
        { who: floor.piece('a').sceneKey, nth: now().nth, ...over } as Parameters<typeof turn.obey>[1],
        PeerCursor.myCursor
      );

    it('has so many turns more in a row, each ended as it says so, before the next in the round', async () => {
      await obey({ key: KEY });
      const seen: (string | undefined)[] = [];
      for (let ends = 0; ends < 6 && whose() === 'a'; ends++) {
        await obey({ key: HAND_END });
        seen.push(whose());
      }
      expect(seen.slice(0, -1).every((letter) => letter === 'a')).toBe(true);
      expect(seen).toHaveLength(4);
      expect(now().round).toBe(1);
      expect(said.filter((line) => line.includes('時が止まっている'))).toHaveLength(3);
      expect(said.filter((line) => line.includes('時が動き出した'))).toHaveLength(1);
      expect(Object.values(readFightersKept(floor.run.fighters)).some((one) => one.frozen || one.stopsTime)).toBe(
        false
      );
    });

    it('has time go on again at what it does to a foe, and no turn more after this one', async () => {
      await obey({ key: KEY });
      await obey({ key: HAND_END });
      const kept = () => readFightersKept(floor.run.fighters)[floor.piece('G').sceneKey];
      expect([whose(), kept()?.frozen]).toEqual(['a', true]);
      const { battle, cast } = TestBed.inject(AdventureBoardService).read(floor.run)!;
      const { fighter } = cast.find(({ piece }) => piece === floor.piece('a'))!;
      const { key } = handUsesOf(battle, fighter).find(({ sort, as }) => sort === 'blow' && as === 'action')!;
      await obey({ key, targets: [floor.piece('G').sceneKey], to: 2 });
      expect(kept()?.frozen).toBeUndefined();
      await obey({ key: HAND_END });
      expect(whose()).not.toBe('a');
    });
  });

  describe('a turn played by a hand', () => {
    const LONGSWORD = 'action/blow/Longsword';
    let floor: LittleFloor;

    beforeEach(async () => {
      floor = await fought(['a.G...']);
      sayAlways(floor, 'Savage Attacker');
      first(floor, 'a');
      fights.startRounds();
      await turn.play(floor.run);
    });

    const mark = (letter: string) => floor.piece(letter).sceneKey;
    const now = () => readRunFight(floor.run.fight)!;
    const asks = (over: object = {}) => ({
      who: mark('a'),
      nth: now().nth,
      key: LONGSWORD,
      targets: [mark('G')],
      ...over,
    });
    const obey = (over: object = {}) => turn.obey(floor.run, asks(over), PeerCursor.myCursor);

    it('does what it asks for, walking up to whom it is turned on, and waits for more', async () => {
      const { nth } = now();
      fights.draw = () => 0.3;
      spendInspiration(floor);
      shown.length = 0;
      await obey({ to: 1 });
      expect(shown.flat().map(({ is }) => is)).toEqual(['walk', 'attack']);
      expect(floor.standing(floor.piece('a'))).toEqual([1, 0]);
      expect(now()).toMatchObject({ who: mark('a'), nth: nth + 1, busy: false });
      expect(turns.currentIdentifier).toBe(floor.piece('a').identifier);
    });

    it('is over as it says so, and the next begins', async () => {
      floor.piece('G').autoPlay = '0';
      await obey({ key: HAND_END });
      expect(now().who).toBe(mark('G'));
      expect(turns.currentIdentifier).toBe(floor.piece('G').identifier);
    });

    it('is not moved by what was asked before the last thing done, or of somebody whose turn it is not', async () => {
      shown.length = 0;
      await obey({ to: 1, nth: now().nth - 1 });
      await obey({ who: mark('G') });
      await obey({ targets: [mark('a')] });
      floor.run.fight = JSON.stringify({ ...now(), busy: true });
      await obey({ to: 1 });
      expect(shown).toEqual([]);
    });

    it('is not over for one whose turn has yet to begin', async () => {
      floor.piece('G').autoPlay = '0';
      turns.next();
      await obey({ who: mark('G'), key: HAND_END });
      expect(turns.currentIdentifier).toBe(floor.piece('G').identifier);
      expect(now().who).toBe(mark('a'));
    });

    it('is not moved while the fight is held, by a seat that may not, or once it goes by itself', async () => {
      shown.length = 0;
      floor.run.paused = '1';
      await obey({ to: 1 });
      floor.run.paused = '';
      const other = new PeerCursor('other');
      other.role = PeerRole.Guest;
      await turn.obey(floor.run, asks({ to: 1 }), other);
      expect(shown).toEqual([]);
      floor.piece('a').autoPlay = '1';
      await obey({ to: 1 });
      expect(shown).toEqual([]);
    });

    it('holds whatever is asked for while the last thing is still being shown', async () => {
      const seen: boolean[] = [];
      vi.spyOn(TestBed.inject(AdventureStageService), 'show').mockImplementation(async () => {
        seen.push(now().busy);
        await turn.obey(floor.run, asks({ key: HAND_END }), PeerCursor.myCursor);
      });
      await obey({ to: 1 });
      expect(seen).toEqual([true]);
      expect([now().busy, turns.currentIdentifier]).toEqual([false, floor.piece('a').identifier]);
    });

    it('sees to what is asked for as the last of the fight is still being played on, once that is over', async () => {
      const stage = TestBed.inject(AdventureStageService);
      const show = stage.show.bind(stage);
      const second = vi.fn();
      vi.spyOn(stage, 'show').mockImplementationOnce(async (...shows) => {
        await show(...shows);
        floor.run.fight = JSON.stringify({ ...now(), busy: false });
        second(await obey({ key: HAND_END }));
      });
      floor.piece('G').autoPlay = '0';
      await obey({ to: 1 });
      expect(second).toHaveBeenCalledOnce();
      expect(turns.currentIdentifier).toBe(floor.piece('G').identifier);
    });

    it('is taken up again where a seat left in the middle of showing something', async () => {
      floor.run.fight = JSON.stringify({ ...now(), busy: true });
      await turn.play(floor.run);
      expect(now().busy).toBe(false);
    });
  });

  describe('somebody a hand plays who has to be asked', () => {
    const LONGSWORD = 'action/blow/Longsword';
    let floor: LittleFloor;

    const mark = (letter: string) => floor.piece(letter).sceneKey;
    const asked = () => askGoingOn(floor.run);
    const beats = () => shown.flat().map(({ is }) => is);
    /** Draws the faces of a d20 one after another, and the same for ever after the last. */
    const d20s = (...faces: number[]) => {
      let at = 0;
      return () => (faces[Math.min(at++, faces.length - 1)] - 0.5) / 20;
    };
    const strike = (over: object = {}) => {
      const order = { who: mark('a'), nth: nowOf(floor).nth, key: LONGSWORD, targets: [mark('G')], ...over };
      return turn.obey(floor.run, order, PeerCursor.myCursor);
    };
    const answer = (pick: string, over: object = {}, seat = PeerCursor.myCursor) => {
      const { asked: one, nth } = asked()!;
      const order = { who: one.who, nth, key: HAND_ANSWER, answer: { key: one.key, pick }, ...over };
      return turn.obey(floor.run, order, seat);
    };

    beforeEach(async () => {
      floor = await floorInFight(['aG....']);
      regainInspiration(floor);
      sayAlways(floor, 'Savage Attacker');
      shown.length = 0;
    });

    it('is asked before anything comes of what was done, and it goes on from the same dice as they answer', async () => {
      const before = nowOf(floor);
      fights.draw = d20s(4, 19, 11);
      await strike();
      expect(asked()).toMatchObject({
        nth: before.nth,
        doing: { is: 'order', who: mark('a') },
        asked: {
          who: mark('a'),
          about: { is: 'attack', who: mark('a'), at: mark('G'), name: 'Longsword', faces: [4], made: false },
          options: [{ id: 'Heroic Inspiration', left: 1 }],
        },
      });
      expect([shown, nowOf(floor)]).toEqual([[], before]);

      await answer('Heroic Inspiration');
      expect(beats().slice(0, 2)).toEqual(['attack', 'hurt']);
      expect(shown.flat()[0]).toMatchObject({ roll: { faces: [19], again: { by: 'Heroic Inspiration', from: 4 } } });
      expect([floor.run.asks, nowOf(floor).nth]).toEqual(['', before.nth + 1]);
      expect(readFightersKept(floor.run.fighters)[mark('a')].used).toMatchObject({ 'Heroic Inspiration': 1 });
    });

    it('lets it be where they say so, and is asked afresh the next time', async () => {
      fights.draw = d20s(4);
      await strike();
      await answer(PASS);
      expect(beats()).toEqual(['attack']);
      expect(shown.flat()[0]).toMatchObject({ hit: false, roll: { faces: [4] } });
      expect(readFightersKept(floor.run.fighters)[mark('a')].used ?? {}).not.toHaveProperty('Heroic Inspiration');
      expect(asked()).toBeNull();
    });

    it('is asked about those who come in for a blow aimed at them first, which is struck once they have answered', async () => {
      floor.run.destroy();
      vi.spyOn(TestBed.inject(AdventureLookoutService), 'noticing').mockReturnValue([]);
      floor = await fought(['G..a..H.'], undefined, ({ run, piece }) => {
        run.edition = '5.1';
        piece('a').rulesKey = writeRulesKey({ edition: '5.1', role: 'bard', level: 3, seed: 's' });
        for (const foe of [piece('G'), piece('H')]) foe.rulesKey = writeRulesKey({ edition: '5.1', monster: 'goblin' });
      });
      const words = { options: [{ id: 'Cutting Words' }] };
      expect(asked()).toMatchObject({ doing: { is: 'begin' }, asked: { ...words, about: { who: mark('G') } } });
      await answer(PASS);
      first(floor, 'a');
      fights.startRounds();
      await turn.play(floor.run);
      shown.length = 0;

      await strike({ key: 'action/blow/Rapier', targets: [mark('H')], to: 5 });
      expect(asked()).toMatchObject({
        doing: { is: 'join', struckAt: true },
        then: [{ is: 'order', who: mark('a') }],
        asked: { ...words, about: { is: 'check', who: mark('H') } },
      });
      expect(shown.flat()).toEqual([]);
      await answer(PASS);
      expect(asked()).toBeNull();
      expect(nowOf(floor).order).toContain(mark('H'));
      expect(shown.flat()).toContainEqual(expect.objectContaining({ is: 'attack', who: mark('a'), target: mark('H') }));
    });

    it('does nothing else a hand asks for meanwhile, and hears no answer from a seat that may not give it', async () => {
      fights.draw = d20s(4, 19);
      await strike();
      await strike({ key: 'action/plain/dash', targets: [] });
      const other = new PeerCursor('other');
      other.role = PeerRole.Guest;
      await answer('Heroic Inspiration', {}, other);
      await answer('Heroic Inspiration', { answer: { key: 'something else', pick: 'Heroic Inspiration' } });
      await answer('Heroic Inspiration', { who: mark('G') });
      expect(shown).toEqual([]);
      expect(asked()).not.toBeNull();
    });

    it('is asked again where the board was moved about meanwhile, for what comes of it now', async () => {
      fights.draw = d20s(4, 19);
      await strike();
      rulesFieldOf(floor.piece('G'), 'ac')!.value = 99;
      await answer('Heroic Inspiration');
      expect(shown.flat()[0]).toMatchObject({ ac: 99, hit: false });
    });

    it('settles it by itself once nobody is there to be asked', async () => {
      fights.draw = d20s(4, 19);
      await strike();
      floor.piece('a').autoPlay = '1';
      await turn.play(floor.run);
      expect(shown.flat().find(({ is }) => is === 'attack')).toMatchObject({ roll: { faces: [19] } });
      expect(floor.run.asks).toBe('');
    });

    it('is asked whether to strike at a foe that walks out of its reach in the turn of that foe', async () => {
      spendInspiration(floor);
      floor.piece('G').autoPlay = '0';
      await strike({ key: HAND_END, targets: [] });
      shown.length = 0;
      fights.draw = d20s(18);
      const walk = { who: mark('G'), nth: nowOf(floor).nth, key: HAND_WALK, to: 4 };
      await turn.obey(floor.run, walk, PeerCursor.myCursor);
      expect(asked()!.asked).toMatchObject({ who: mark('a'), about: { is: 'leaves', who: mark('G') } });
      expect(floor.standing(floor.piece('G'))).toEqual([1, 0]);
      await answer(PASS);
      expect(beats()).toEqual(['walk']);
      expect(floor.standing(floor.piece('G'))).toEqual([4, 0]);
    });
  });

  describe('those who may change places in the order before the first turn', () => {
    let floor: LittleFloor;

    const mark = (letter: string) => floor.piece(letter).sceneKey;
    const asked = () => askGoingOn(floor.run)?.asked;
    const orderOn = (letter: string) => Number(rulesFieldOf(floor.piece(letter), 'order')!.value);
    const answer = (pick: string) => {
      const { who, key } = asked()!;
      const order = { who, nth: nowOf(floor).nth, key: HAND_ANSWER, answer: { key, pick } };
      return turn.obey(floor.run, order, PeerCursor.myCursor);
    };

    beforeEach(async () => {
      floor = await fought(['a.b...', '......', '....G.']);
      const rolled = { a: 18, G: 10, b: 7 };
      for (const [letter, total] of Object.entries(rolled)) rulesFieldOf(floor.piece(letter), 'order')!.value = total;
      const order = [mark('a'), mark('G'), mark('b')];
      floor.run.fight = JSON.stringify({ ...nowOf(floor), order, swaps: [mark('a'), mark('b')] });
      floor.piece('G').autoPlay = '0';
    });

    it('are asked one after another, and the first turn goes to whoever comes first once they have been', async () => {
      await turn.play(floor.run);
      expect([turns.phase, asked()?.who, asked()?.options.map(({ id }) => id)]).toEqual([
        'idle',
        mark('a'),
        [mark('b')],
      ]);

      await answer(mark('b'));
      expect([turns.phase, asked()]).toMatchObject(['idle', { who: mark('b'), about: { who: mark('a') } }]);
      await answer('swap');
      expect(shown.flat()).toEqual([{ is: 'swap', who: mark('a'), with: mark('b') }]);
      expect([orderOn('a'), orderOn('b'), orderOn('G')]).toEqual([7, 18, 10]);
      expect([turns.phase, asked()?.who, asked()?.about.at]).toEqual(['idle', mark('b'), undefined]);

      await answer(PASS);
      expect([turns.round, turns.currentIdentifier]).toEqual([1, floor.piece('b').identifier]);
      expect(nowOf(floor)).toMatchObject({ who: mark('b'), order: [mark('b'), mark('G'), mark('a')] });
      expect(nowOf(floor)).not.toHaveProperty('swaps');
    });

    it('are asked, where they rolled the same, who of them acts first', async () => {
      rulesFieldOf(floor.piece('b'), 'order')!.value = 18;
      floor.run.fight = JSON.stringify({ ...nowOf(floor), swaps: [] });
      const [first, other] = ['a', 'b'].sort((one, two) => mark(one).localeCompare(mark(two)));
      await turn.play(floor.run);
      expect([turns.phase, asked()?.who, asked()?.about.is]).toEqual(['idle', mark(first), 'ties']);

      await answer(mark(other));
      expect(shown.flat()[0]).toEqual({ is: 'tied', who: mark(other), order: [mark(other), mark(first)] });
      expect([orderOn(other), orderOn(first), orderOn('G')]).toEqual([18, 17.9, 10]);
      expect([turns.round, turns.currentIdentifier]).toEqual([1, floor.piece(other).identifier]);
      expect(nowOf(floor).order).toEqual([mark(other), mark(first), mark('G')]);
    });

    it('are passed over where they are gone from the table', async () => {
      floor.piece('a').setLocation('graveyard');
      floor.run.fight = JSON.stringify({ ...nowOf(floor), swaps: [mark('a')] });
      await turn.play(floor.run);
      expect([turns.round, asked()]).toEqual([1, undefined]);
    });

    it('may do so no more once the round has been begun', async () => {
      fights.startRounds();
      await turn.play(floor.run);
      expect([turns.currentIdentifier, asked()]).toEqual([floor.piece('a').identifier, undefined]);
      expect(nowOf(floor)).not.toHaveProperty('swaps');
    });
  });
});
