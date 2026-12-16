import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { AdventureSeatService } from '@axe/application/adventure/adventure-seat.service';
import { AdventureStageService } from '@axe/application/adventure/adventure-stage.service';
import { AdventureTurnService, HAND_END } from '@axe/application/adventure/adventure-turn.service';
import { HandTurnService, HEARD_MS, NOWHERE } from '@axe/application/adventure/hand-turn.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { handOrder$, type HandOrderEvent } from '@axe/core/event/domain-events';
import { Network } from '@axe/core/network/network';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import { changeRunOptions, readFightersKept, readRunBands, readRunFight } from '@axe/domain/adventure/run-records';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DataSummarySetting, SortOrder } from '@axe/domain/data/data-summary-setting';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { markProtocols } from '@axe/domain/peer/protocol-marks';
import type { AdventurerRole } from '@axe/domain/rules5e/adventurers';
import type { HandUse } from '@axe/domain/rules5e/hand';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

describe('HandTurnService', () => {
  const LONGSWORD = 'action/blow/Longsword';
  let hand: HandTurnService;
  let turn: AdventureTurnService;
  let turns: TurnOrderService;
  let fights: AdventureFightService;
  let store: ObjectStore;
  let asked: HandOrderEvent[];
  let unsub: () => void;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    markProtocols(PeerCursor.myCursor);
    store = TestBed.inject(ObjectStore);
    turn = TestBed.inject(AdventureTurnService);
    turns = TestBed.inject(TurnOrderService);
    fights = TestBed.inject(AdventureFightService);
    hand = TestBed.inject(HandTurnService);
    fights.draw = () => 0.3;
    asked = [];
    unsub = handOrder$.subscribe(({ from: _from, ...order }) => asked.push(order));
  });

  afterEach(() => {
    unsub();
    vi.useRealTimers();
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  /** Sets a floor out with a fight begun on it, and the turn of one of them come. */
  async function fought(
    rows: readonly string[],
    goes = 'a',
    { role = 'fighter' }: { role?: AdventurerRole } = {}
  ): Promise<LittleFloor> {
    const floor = littleFloor(rows);
    floor.piece('a').rulesKey = writeRulesKey({ edition: '5.2.1', role, level: 1 });
    floor.run.options = changeRunOptions('', { pace: 'instant' });
    TestBed.inject(AdventureSeatService).claim(floor.run);
    TestBed.tick();
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    const summary = DataSummarySetting.instance;
    summary.sortTag = TestBed.inject(TRANSLATE_FN)('feature.dungeonRun.sheet.initiative');
    summary.sortOrder = SortOrder.DESC;
    fights.begin(floor.run, [readRunBands(floor.run.bands)[0].id]);
    for (const one of store.getObjects(GameCharacter)) rulesFieldOf(one, 'initiative')!.value = 5;
    rulesFieldOf(floor.piece(goes), 'initiative')!.value = 20;
    fights.startRounds();
    await turn.play(floor.run);
    await settled();
    return floor;
  }

  const settled = () => new Promise<void>((done) => queueMicrotask(done));
  const now = (floor: LittleFloor) => readRunFight(floor.run.fight)!;
  const useOf = (key: string): HandUse => hand.turn()!.uses.find((use) => use.key === key)!;
  /** Does whatever was last asked for, as the seat that runs the adventure does. */
  async function obeyed(floor: LittleFloor): Promise<void> {
    const { run: _run, ...order } = asked.at(-1)!;
    await turn.obey(floor.run, order, PeerCursor.myCursor);
    await settled();
  }

  it('tells of the turn of one a hand plays, and of no other', async () => {
    const floor = await fought(['a.G...']);
    const read = hand.turn()!;
    expect(read.current.piece).toBe(floor.piece('a'));
    expect([read.feet, read.mayStand, read.nth]).toEqual([30, false, now(floor).nth]);
    expect(read.uses.map(({ key }) => key)).toEqual(expect.arrayContaining([LONGSWORD, 'action/plain/dash']));

    floor.piece('a').autoPlay = '1';
    await settled();
    expect(hand.turn()).toBeNull();
    floor.piece('a').autoPlay = '';
    floor.run.paused = '1';
    await settled();
    expect(hand.turn()).toBeNull();
    floor.run.paused = '';
    await settled();
    expect(hand.turn()).not.toBeNull();
    turns.next();
    await settled();
    expect(hand.turn()).toBeNull();
  });

  it('asks for a blow by the blow and whom it is turned on, walking up to them', async () => {
    const floor = await fought(['a..G..']);
    const foe = floor.piece('G').sceneKey;
    hand.choose(useOf(LONGSWORD));
    expect(asked).toEqual([]);
    expect(hand.armed()?.key).toBe(LONGSWORD);
    expect(hand.prospects()).toMatchObject([{ who: foe, from: 2, feet: 10, is: 'hit' }]);

    hand.turnOn('nobody');
    expect(asked).toEqual([]);
    const { nth } = now(floor);
    hand.turnOn(foe);
    const who = floor.piece('a').sceneKey;
    expect(asked).toEqual([{ run: floor.run.identifier, who, nth, key: LONGSWORD, targets: [foe], to: 2 }]);
    expect([hand.armed(), hand.isBusy()]).toEqual([null, true]);

    hand.end();
    expect(asked).toHaveLength(1);
    await obeyed(floor);
    expect(hand.isBusy()).toBe(false);
    expect(floor.standing(floor.piece('a'))).toEqual([2, 0]);
    expect(useOf(LONGSWORD).isReady).toBe(false);
  });

  it('names no walk where they are in reach already', async () => {
    const floor = await fought(['aG....']);
    hand.choose(useOf(LONGSWORD));
    hand.turnOn(floor.piece('G').sceneKey);
    expect(asked[0]).not.toHaveProperty('to');
  });

  it('does at once what there is nothing to point at for, and puts down what is taken up again', async () => {
    await fought(['a..G..']);
    hand.choose(useOf(LONGSWORD));
    hand.choose(useOf(LONGSWORD));
    expect([hand.armed(), asked]).toEqual([null, []]);
    hand.choose({ ...useOf(LONGSWORD), isReady: false });
    expect(hand.armed()).toBeNull();
    hand.choose(useOf('action/plain/dodge'));
    expect(asked.map(({ key }) => key)).toEqual(['action/plain/dodge']);
  });

  it('asks for a walk only to where there is one, for the turn to end, and for getting up', async () => {
    const floor = await fought(['a.#G', '..#.']);
    expect(hand.walkTo(3)).toBe(false);
    expect(asked).toEqual([]);
    expect(hand.walkTo(1)).toBe(true);
    expect(asked[0]).toMatchObject({ key: 'walk', to: 1 });
    await obeyed(floor);
    hand.end();
    expect(asked[1]).toMatchObject({ key: HAND_END });
  });

  it('keeps the turn as it stood while what was done is being shown', async () => {
    const floor = await fought(['a..G..']);
    let during: unknown[] = [];
    vi.spyOn(TestBed.inject(AdventureStageService), 'show').mockImplementation(async () => {
      await settled();
      during = [hand.isBusy(), hand.turn()?.feet];
    });
    hand.walkTo(2);
    await obeyed(floor);
    expect(during).toEqual([true, 30]);
    expect(hand.turn()!.feet).toBe(20);
  });

  it('is played by the seat that may, a foe told to wait for a hand among them', async () => {
    const floor = await fought(['a..G..']);
    floor.piece('G').autoPlay = '0';
    turns.next();
    await turn.play(floor.run);
    await settled();
    expect(hand.turn()?.current.piece).toBe(floor.piece('G'));
    vi.spyOn(TestBed.inject(AdventureRunService), 'mayPlay').mockReturnValue(false);
    floor.run.fight = JSON.stringify({ ...now(floor), nth: now(floor).nth + 1 });
    await settled();
    expect(hand.turn()).toBeNull();
  });

  it('tells one of the party nothing of a foe nobody has seen, nor of ground that is not shown', async () => {
    const floor = await fought(['a.G..H']);
    fights.join(floor.run, ['H']);
    const known = vi.spyOn(TestBed.inject(AdventureBoardService), 'isKnown');
    known.mockImplementation((_board, who) => who !== floor.piece('H').sceneKey);
    vi.spyOn(TestBed.inject(VisionService), 'isCellShown').mockImplementation((_grid, cell) => cell !== 1);
    floor.run.fight = JSON.stringify({ ...now(floor), nth: now(floor).nth + 1 });
    await settled();
    const { battle, reach } = hand.turn()!;
    expect(battle.fighters.map(({ id }) => id)).toEqual([floor.piece('a').sceneKey, floor.piece('G').sceneKey]);
    expect(reach.cells).not.toContain(1);
  });

  it('says so where nothing comes of what was asked for, and lets something else be asked', async () => {
    const floor = await fought(['a..G..']);
    const show = vi.spyOn(TestBed.inject(SnackbarService), 'show').mockImplementation(() => undefined);
    vi.useFakeTimers();
    hand.walkTo(1);
    vi.advanceTimersByTime(HEARD_MS);
    expect(show).toHaveBeenCalledTimes(1);
    expect(hand.isBusy()).toBe(false);

    hand.walkTo(1);
    floor.run.fight = JSON.stringify({ ...now(floor), nth: now(floor).nth + 1 });
    await settled();
    vi.advanceTimersByTime(HEARD_MS);
    expect(show).toHaveBeenCalledTimes(1);
  });

  it('asks the seat that runs the adventure where that is another', async () => {
    const floor = await fought(['a..G..']);
    const send = vi.spyOn(Network.instance, 'send').mockImplementation(() => undefined);
    floor.run.claim = '9:peer-b';
    await settled();
    send.mockClear();
    hand.walkTo(1);
    expect(asked).toEqual([]);
    expect(send.mock.calls.filter(([, to]) => to === 'peer-b')).toHaveLength(1);
  });

  it('shares what may be turned on several out only as it is told to, up to as many as it takes', async () => {
    const floor = await fought(['a..G.H', '......'], 'a', { role: 'wizard' });
    const [foe, other] = ['G', 'H'].map((letter) => floor.piece(letter).sceneKey);
    fights.join(floor.run, ['H']);
    await settled();
    hand.choose(useOf('action/spell/magic-missile/1'));
    expect([hand.armed()?.most, hand.isPicking(), hand.picked()]).toEqual([3, false, []]);
    hand.turnOnPicked();
    expect(asked).toEqual([]);

    hand.shareOut(true);
    hand.pick(foe);
    hand.pick(other);
    hand.pick('nobody');
    expect([hand.isPicking(), hand.picked()]).toEqual([true, [foe, other]]);
    hand.pick(foe);
    expect(hand.picked()).toEqual([other]);
    hand.pick(foe);
    hand.turnOnPicked();
    expect(asked[0]).toMatchObject({ key: 'action/spell/magic-missile/1', targets: [other, foe] });
  });

  it('means a blessing for as many of the party as it takes from the first', async () => {
    const floor = await fought(['abcd.G'], 'a', { role: 'cleric' });
    hand.choose(useOf('action/spell/bless/1'));
    expect([hand.isPicking(), hand.picked().length]).toEqual([true, 3]);
    const left = ['a', 'b', 'c', 'd'].map((letter) => floor.piece(letter).sceneKey);
    const out = left.find((who) => !hand.picked().includes(who))!;
    hand.pick(out);
    expect(hand.picked()).toHaveLength(3);
    expect(hand.picked()).toContain(out);
  });

  it('tells what an area would take in, and turns it on a cell it may be turned on alone', async () => {
    const floor = await fought(['a.G...', '......'], 'a', { role: 'wizard' });
    hand.choose(useOf('action/spell/burning-hands/1'));
    expect(hand.takenAt(1)!.caught).toEqual([{ who: floor.piece('G').sceneKey, isFriend: false }]);
    expect(hand.takenAt(0)).toBeNull();
    hand.turnOnCell(0);
    expect(asked).toEqual([]);
    hand.turnOnCell(1);
    expect(asked[0]).toMatchObject({ key: 'action/spell/burning-hands/1', at: 1 });
    expect(hand.pointed()).toEqual(NOWHERE);
  });

  it('points what is put at a place where it does the most good from the first, and follows the hand from there', async () => {
    const floor = await fought(['a.G...', '......'], 'a', { role: 'wizard' });
    expect(hand.taken()).toBeNull();
    hand.choose(useOf('action/spell/burning-hands/1'));
    expect(hand.pointed().cell).not.toBeNull();
    expect(hand.taken()!.caught.map(({ who }) => who)).toEqual([floor.piece('G').sceneKey]);
    hand.point({ who: null, cell: 6 });
    expect(hand.taken()!.caught).toEqual([]);
    hand.point(NOWHERE);
    expect(hand.taken()).toBeNull();
  });

  it('keeps nothing of the fighters it reads', async () => {
    const floor = await fought(['a..G..']);
    const before = readFightersKept(floor.run.fighters);
    hand.choose(useOf(LONGSWORD));
    hand.prospects();
    expect(readFightersKept(floor.run.fighters)).toEqual(before);
  });
});
