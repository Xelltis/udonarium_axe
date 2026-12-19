import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { AdventureStageService } from '@axe/application/adventure/adventure-stage.service';
import { AdventureTurnService, HAND_END } from '@axe/application/adventure/adventure-turn.service';
import { HandTurnService, HEARD_MS, NOWHERE } from '@axe/application/adventure/hand-turn.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { handOrder$, type HandOrderEvent } from '@axe/core/event/domain-events';
import { Network } from '@axe/core/network/network';
import { ObjectStore } from '@axe/core/sync/object-store';
import { readFightersKept, readRunFight } from '@axe/domain/adventure/run-records';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import type { HandUse } from '@axe/domain/rules5e/hand';
import { ADVENTURE_PROVIDERS, floorInFight, type LittleFloor } from '@axe/testing/adventure-room';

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
    store = TestBed.inject(ObjectStore);
    turn = TestBed.inject(AdventureTurnService);
    turns = TestBed.inject(TurnOrderService);
    fights = TestBed.inject(AdventureFightService);
    hand = TestBed.inject(HandTurnService);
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
    const floor = await floorInFight(['a.G...']);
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
    const floor = await floorInFight(['a..G..']);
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
    const floor = await floorInFight(['aG....']);
    hand.choose(useOf(LONGSWORD));
    hand.turnOn(floor.piece('G').sceneKey);
    expect(asked[0]).not.toHaveProperty('to');
  });

  it('does at once what there is nothing to point at for, and puts down what is taken up again', async () => {
    await floorInFight(['a..G..']);
    hand.choose(useOf(LONGSWORD));
    hand.choose(useOf(LONGSWORD));
    expect([hand.armed(), asked]).toEqual([null, []]);
    hand.choose({ ...useOf(LONGSWORD), isReady: false });
    expect(hand.armed()).toBeNull();
    hand.choose(useOf('action/plain/dodge'));
    expect(asked.map(({ key }) => key)).toEqual(['action/plain/dodge']);
  });

  it('asks for a walk only to where there is one, for the turn to end, and for getting up', async () => {
    const floor = await floorInFight(['a.#G', '..#.']);
    expect(hand.walkTo(3)).toBe(false);
    expect(asked).toEqual([]);
    expect(hand.walkTo(1)).toBe(true);
    expect(asked[0]).toMatchObject({ key: 'walk', to: 1 });
    await obeyed(floor);
    hand.end();
    expect(asked[1]).toMatchObject({ key: HAND_END });
  });

  it('holds a walk to be asked about, with the way there pointed, until it is walked or dropped', async () => {
    await floorInFight(['a....', 'G....']);
    hand.offer(2);
    expect([hand.offered(), hand.pointed(), asked]).toEqual([2, { who: null, cell: 2 }, []]);
    hand.putDown();
    expect([hand.offered(), hand.pointed()]).toEqual([null, NOWHERE]);

    hand.offer(2);
    hand.choose(useOf(LONGSWORD));
    expect(hand.offered()).toBeNull();
    expect(hand.takeOffer()).toBe(false);
    hand.putDown();

    hand.offer(2);
    expect(hand.takeOffer()).toBe(true);
    expect(hand.offered()).toBeNull();
    expect(asked).toMatchObject([{ key: 'walk', to: 2 }]);
  });

  it('forgets a walk asked about once the fight has come on', async () => {
    const floor = await floorInFight(['a....', 'G....']);
    const { who, nth } = now(floor);
    hand.offer(2);
    await turn.obey(floor.run, { who, nth, key: HAND_END }, PeerCursor.myCursor);
    await settled();
    expect(hand.offered()).toBeNull();
  });

  it('keeps the turn as it stood while what was done is being shown', async () => {
    const floor = await floorInFight(['a..G..']);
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
    const floor = await floorInFight(['a..G..']);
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
    const floor = await floorInFight(['a.G..H']);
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

  it('may strike at a foe in sight that is no part of the fight, without fear of being struck by it in passing', async () => {
    const floor = await floorInFight(['a.G....H.I']);
    const known = vi.spyOn(TestBed.inject(AdventureBoardService), 'isKnown');
    known.mockImplementation((_board, who) => who !== floor.piece('I').sceneKey);
    floor.run.fight = JSON.stringify({ ...now(floor), nth: now(floor).nth + 1 });
    await settled();
    hand.choose(useOf('action/blow/Javelin'));
    expect(hand.prospects().map(({ who }) => who)).toContain(floor.piece('H').sceneKey);
    expect(hand.turn()!.battle.fighters.map(({ id }) => id)).not.toContain(floor.piece('I').sceneKey);
    expect(hand.turn()!.battle.fighters.find(({ id }) => id === floor.piece('H').sceneKey)!.reacted).toBe(true);
  });

  it('says so where nothing comes of what was asked for, and lets something else be asked', async () => {
    const floor = await floorInFight(['a..G..']);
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
    const floor = await floorInFight(['a..G..']);
    const send = vi.spyOn(Network.instance, 'send').mockImplementation(() => undefined);
    floor.run.claim = '9:peer-b';
    await settled();
    send.mockClear();
    hand.walkTo(1);
    expect(asked).toEqual([]);
    expect(send.mock.calls.filter(([, to]) => to === 'peer-b')).toHaveLength(1);
  });

  it('shares what may be turned on several out only as it is told to, up to as many as it takes', async () => {
    const floor = await floorInFight(['a..G.H', '......'], 'a', { role: 'wizard' });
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

  it('shares out among those in reach already, as one walk is not up to each of them', async () => {
    const floor = await floorInFight([`a.G${'.'.repeat(26)}H`, '.'.repeat(30)], 'a', { role: 'wizard' });
    fights.join(floor.run, ['H']);
    await settled();
    hand.choose(useOf('action/spell/magic-missile/1'));
    const [near, far] = ['G', 'H'].map((letter) => floor.piece(letter).sceneKey);
    const within = () => new Set(hand.prospects().map(({ who }) => who));
    expect(within()).toEqual(new Set([near, far]));
    hand.pick(near);
    expect(hand.picked()).toEqual([]);
    hand.shareOut(true);
    expect(within()).toEqual(new Set([near]));
    hand.pick(far);
    expect(hand.picked()).toEqual([]);
  });

  it('means a blessing for as many of the party as it takes from the first', async () => {
    const floor = await floorInFight(['abcd.G'], 'a', { role: 'cleric' });
    hand.choose(useOf('action/spell/bless/1'));
    expect([hand.isPicking(), hand.picked().length]).toEqual([true, 3]);
    const left = ['a', 'b', 'c', 'd'].map((letter) => floor.piece(letter).sceneKey);
    const out = left.find((who) => !hand.picked().includes(who))!;
    hand.pick(out);
    expect(hand.picked()).toHaveLength(3);
    expect(hand.picked()).toContain(out);
  });

  it('tells what an area would take in, and turns it on a cell it may be turned on alone', async () => {
    const floor = await floorInFight(['a.G...', '......'], 'a', { role: 'wizard' });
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
    const floor = await floorInFight(['a.G...', '......'], 'a', { role: 'wizard' });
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
    const floor = await floorInFight(['a..G..']);
    const before = readFightersKept(floor.run.fighters);
    hand.choose(useOf(LONGSWORD));
    hand.prospects();
    expect(readFightersKept(floor.run.fighters)).toEqual(before);
  });
});
