import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureSeatService } from '@axe/application/adventure/adventure-seat.service';
import { AdventureStageService } from '@axe/application/adventure/adventure-stage.service';
import {
  AdventureTurnService,
  HAND_END,
  MOST_STEPS,
  STILL_ROUNDS,
} from '@axe/application/adventure/adventure-turn.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { changeRunOptions, readFightersKept, readRunBands, readRunFight } from '@axe/domain/adventure/run-records';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DataSummarySetting, SortOrder } from '@axe/domain/data/data-summary-setting';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { markProtocols } from '@axe/domain/peer/protocol-marks';
import type { Beat } from '@axe/domain/rules5e/battle';
import { HAND_WALK } from '@axe/domain/rules5e/hand';
import { ADVENTURE_PROVIDERS, floorInFight, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';
import { seededDraw } from '@axe/testing/rules5e-fights';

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
  async function fought(rows: readonly string[], foe?: string): Promise<LittleFloor> {
    const floor = littleFloor(rows, foe);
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
    expect(saves).toEqual([{ is: 'deathSave', who: floor.piece('a').sceneKey, face: 11, saved: 1, failed: 0 }]);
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

  describe('a turn played by a hand', () => {
    const LONGSWORD = 'action/blow/Longsword';
    let floor: LittleFloor;

    beforeEach(async () => {
      floor = await fought(['a.G...']);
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

    it('is taken up again where a seat left in the middle of showing something', async () => {
      floor.run.fight = JSON.stringify({ ...now(), busy: true });
      await turn.play(floor.run);
      expect(now().busy).toBe(false);
    });
  });
});
