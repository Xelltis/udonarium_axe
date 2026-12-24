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
import { handOrder$, type HandOrderEvent, partyOrder$, type PartyOrderEvent } from '@axe/core/event/domain-events';
import { Network } from '@axe/core/network/network';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import { askGoingOn } from '@axe/domain/adventure/run-asks';
import { readFightersKept, readRunFight } from '@axe/domain/adventure/run-records';
import { readRunTime, writeRunTime } from '@axe/domain/adventure/run-time';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import type { HandUse } from '@axe/domain/rules5e/hand';
import {
  ADVENTURE_PROVIDERS,
  floorInFight,
  type LittleFloor,
  littleFloor,
  regainInspiration,
  spendInspiration,
  webUp,
} from '@axe/testing/adventure-room';
import { seedKnowing } from '@axe/testing/wall-casters';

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
    expect([read.feet, read.mayStand, read.compelled, read.nth]).toEqual([30, false, null, now(floor).nth]);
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

  describe('of one on the wing', () => {
    /** Has somebody on a floor be on the wing. */
    function giveWings(floor: LittleFloor, name: string): void {
      const { sceneKey } = floor.piece(name);
      const kept = JSON.parse(floor.run.fighters) as Record<string, { effects?: unknown[] }>;
      const fly = { name: 'fly', from: sceneKey, boon: { fly: 60 } };
      const own = kept[sceneKey] ?? {};
      floor.run.fighters = JSON.stringify({ ...kept, [sceneKey]: { ...own, effects: [...(own.effects ?? []), fly] } });
    }

    /** Has a fight begun with the first of the party on the wing. */
    async function onTheWing(...rows: string[]): Promise<LittleFloor> {
      const floor = await floorInFight(rows);
      giveWings(floor, 'a');
      await settled();
      return floor;
    }

    it('lays out the ground come to as high up as was chosen, and has them go straight up there', async () => {
      const floor = await onTheWing('a..G..');
      expect(hand.turn()!.heights).toMatchObject({ now: 0, least: 0 });
      expect([hand.aloft(), hand.goAloft()]).toEqual([0, false]);

      hand.aimAloft(20);
      const { reach } = hand.turn()!;
      expect([hand.aloft(), reach.cells.includes(0), reach.upAt(0), reach.upAt(1)]).toEqual([20, true, 20, 20]);
      expect(hand.goAloft()).toBe(true);
      expect(asked.at(-1)).toMatchObject({ key: 'walk', to: 0, aloft: 20 });
      await obeyed(floor);
      expect([hand.turn()!.current.fighter.up, hand.aloft(), floor.piece('a').altitude]).toEqual([20, 20, 4]);
    });

    it('lets them choose no higher than their feet take them, nor a height below the ground', async () => {
      await onTheWing('a..G..');
      const { most } = hand.turn()!.heights!;
      hand.aimAloft(9995);
      expect(hand.aloft()).toBe(most);
      hand.aimAloft(-5);
      expect(hand.aloft()).toBe(0);
    });

    it('has them go up to right under a foe first, where that is the nearest they get to strike at it', async () => {
      const floor = await onTheWing('a..G..');
      spendInspiration(floor);
      giveWings(floor, 'G');
      floor.piece('G').altitude = 4;
      await settled();
      hand.aimAloft(20);
      hand.choose(useOf(LONGSWORD));
      hand.turnOn(floor.piece('G').sceneKey);
      expect(asked.at(-1)).toMatchObject({ key: LONGSWORD, to: 3, aloft: 20 });
      await obeyed(floor);
      expect([floor.standing(floor.piece('a')), hand.turn()!.current.fighter.up]).toEqual([[3, 0], 15]);
    });

    it('forgets the height chosen once their turn has gone on', async () => {
      const floor = await onTheWing('a..G..');
      hand.aimAloft(20);
      hand.walkTo(1);
      await obeyed(floor);
      expect(hand.aloft()).toBe(20);
      hand.aimAloft(0);
      hand.walkTo(0);
      await obeyed(floor);
      expect([hand.aloft(), hand.turn()!.current.fighter.up]).toEqual([0, undefined]);
    });

    it('has no height to choose for one who goes on foot', async () => {
      await floorInFight(['a..G..']);
      hand.aimAloft(20);
      expect([hand.turn()!.heights, hand.aloft(), hand.goAloft()]).toEqual([null, null, false]);
      hand.walkTo(1);
      expect(asked.at(-1)).not.toHaveProperty('aloft');
    });
  });

  it('asks for a blow by the blow and whom it is turned on, walking up to them', async () => {
    const floor = await floorInFight(['a..G..']);
    spendInspiration(floor);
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

  it('has a press on a friend a blow is not for be for the webs that hold them, and asks for those to be cut', async () => {
    const floor = await floorInFight(['ab.G..']);
    const { sceneKey: b } = floor.piece('b');
    const { sceneKey: foe } = floor.piece('G');
    const web = webUp(floor, 'b', 'G');
    const press = { who: b, cell: 1 };
    expect(hand.aimedAt(press)).toBe(press);
    hand.choose(useOf(LONGSWORD));
    expect(hand.prospects()).toMatchObject([{ who: foe }, { who: web, from: 0, is: 'hit' }]);
    expect(hand.aimedAt(press)).toEqual({ who: web, cell: 1 });
    expect(hand.aimedAt({ who: null, cell: 1 })).toEqual({ who: web, cell: 1 });
    for (const at of [
      { who: foe, cell: 3 },
      { who: null, cell: 2 },
      { who: floor.piece('a').sceneKey, cell: 0 },
    ]) {
      expect(hand.aimedAt(at)).toBe(at);
    }
    hand.turnOn(web);
    expect(asked).toMatchObject([{ key: LONGSWORD, targets: [web] }]);
    await obeyed(floor);
    expect(readFightersKept(floor.run.fighters)[b]?.effects ?? []).toEqual([]);
  });

  it('has a turn whose end was called for while something was being done over as soon as that is, and no other', async () => {
    const floor = await floorInFight(['a..G..']);
    spendInspiration(floor);
    const who = floor.piece('a').sceneKey;
    hand.choose(useOf(LONGSWORD));
    hand.turnOn(floor.piece('G').sceneKey);
    hand.end();
    expect(asked).toHaveLength(1);

    await obeyed(floor);
    TestBed.tick();
    expect(asked[1]).toMatchObject({ who, nth: now(floor).nth, key: HAND_END });

    floor.run.fight = JSON.stringify({ ...now(floor), busy: true });
    await settled();
    hand.end();
    floor.run.fight = JSON.stringify({ ...now(floor), busy: false, who: floor.piece('G').sceneKey });
    TestBed.tick();
    floor.run.fight = JSON.stringify({ ...now(floor), who });
    TestBed.tick();
    expect(asked).toHaveLength(2);
  });

  it('is busy while somebody is asked in the middle of it, though not for whoever waits for it to be quiet', async () => {
    const floor = await floorInFight(['aG....']);
    regainInspiration(floor);
    vi.useFakeTimers();
    const show = vi.spyOn(TestBed.inject(SnackbarService), 'show');
    const before = hand.turn();
    hand.choose(useOf(LONGSWORD));
    hand.turnOn(floor.piece('G').sceneKey);
    const quiet = vi.fn();
    void hand.quiet().then(quiet);
    await settled();
    expect(quiet).not.toHaveBeenCalled();
    await obeyed(floor);
    TestBed.tick();
    await settled();
    expect(askGoingOn(floor.run)).not.toBeNull();
    expect(quiet).toHaveBeenCalled();
    expect([hand.isBusy(), hand.turn()]).toEqual([true, before]);
    vi.advanceTimersByTime(HEARD_MS);
    expect(show).not.toHaveBeenCalled();
    hand.end();
    expect(asked).toHaveLength(1);
  });

  it('asks nothing cast on a hit where nothing taken up is cast immediately after one', async () => {
    await floorInFight(['aG....']);
    hand.castOnHit();
    hand.choose(useOf(LONGSWORD));
    hand.castOnHit();
    expect(asked).toEqual([]);
  });

  it('reads which way a spell compels the one whose turn it is to move, and asks for that', async () => {
    const floor = await floorInFight(['a..G..']);
    const [a, by] = [floor.piece('a').sceneKey, floor.piece('G').sceneKey];
    const on = { name: 'compulsion', from: by };
    floor.run.fighters = JSON.stringify({
      [a]: {
        effects: [
          { ...on, condition: 'charmed' },
          { ...on, boon: { compelled: true }, dc: 13, heading: 90 },
        ],
      },
    });
    expect(hand.turn()!.compelled).toEqual({ spell: 'compulsion', way: 'south' });
    expect(hand.turn()!.reach.cells).toEqual([]);
    hand.moveCompelled();
    expect(asked).toEqual([expect.objectContaining({ key: 'compelled' })]);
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

  it('waits to be told the way of what may be done several, and does at once what is left but one of them', async () => {
    const { run, piece } = await floorInFight(['a..G..'], 'a', { role: 'wizard', level: 3, seed: 'f' });
    const isLeft = () =>
      hand
        .turn()!
        .uses.filter(({ name }) => name === 'false-life')
        .map(({ isReady }) => isReady);
    expect(isLeft()).toEqual([true, true]);
    hand.choose(useOf('action/spell/false-life/1'));
    expect([asked, hand.armed()?.key]).toEqual([[], 'action/spell/false-life/1']);
    hand.putDown();
    const kept = readFightersKept(run.fighters);
    const { sceneKey } = piece('a');
    run.fighters = JSON.stringify({ ...kept, [sceneKey]: { ...kept[sceneKey], used: { 'slot:2': 2 } } });
    const fight = readRunFight(run.fight)!;
    run.fight = JSON.stringify({ ...fight, nth: fight.nth + 1 });
    await settled();
    expect(isLeft()).toEqual([true, false]);
    hand.choose(useOf('action/spell/false-life/1'));
    expect(asked.map(({ key }) => key)).toEqual(['action/spell/false-life/1']);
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
    expect(asked[0]).toMatchObject({ key: 'action/spell/magic-missile/1', targets: [other, other, foe] });
  });

  it('has the shots of a spell shared out one by one, evenly at first and afresh as another is picked', async () => {
    const floor = await floorInFight(['a..G.H', '...I..'], 'a', { role: 'wizard' });
    const [g, h, i] = ['G', 'H', 'I'].map((letter) => floor.piece(letter).sceneKey);
    fights.join(floor.run, ['H', 'I']);
    await settled();
    const shots = () => hand.shots() && [...hand.shots()!];
    hand.choose(useOf('action/spell/magic-missile/1'));
    expect(shots()).toBeNull();
    hand.shareOut(true);
    expect(shots()).toBeNull();
    hand.pick(g);
    expect(shots()).toEqual([[g, 3]]);
    expect([hand.mayShareAnew(g, 1), hand.mayShareAnew(g, -1)]).toEqual([false, false]);

    hand.pick(h);
    expect(shots()).toEqual([
      [g, 2],
      [h, 1],
    ]);
    expect([hand.mayShareAnew(h, 1), hand.mayShareAnew(h, -1)]).toEqual([true, false]);
    hand.shareAnew(h, 1);
    hand.shareAnew(h, 1);
    expect(shots()).toEqual([
      [g, 1],
      [h, 2],
    ]);
    hand.pick(i);
    hand.pick(i);
    expect(shots()).toEqual([
      [g, 2],
      [h, 1],
    ]);
    hand.shareAnew(g, -1);
    hand.turnOnPicked();
    expect(asked[0]).toMatchObject({ key: 'action/spell/magic-missile/1', targets: [g, h, h] });
  });

  it('shares no shots out of what has none', async () => {
    await floorInFight(['abcd.G'], 'a', { role: 'cleric' });
    hand.choose(useOf('action/spell/bless/1'));
    expect([hand.isPicking(), hand.shots()]).toEqual([true, null]);
    hand.turnOnPicked();
    expect(new Set(asked[0].targets).size).toBe(3);
    expect(asked[0].targets).toHaveLength(3);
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

  it('has the hit points a spell divides named one by one, by need at first and never more than one may get', async () => {
    const seed = seedKnowing('mass-heal', 'cleric', 17);
    const floor = await floorInFight(['abc..G'], 'a', { role: 'cleric', level: 17, seed });
    const [b, c] = ['b', 'c'].map((letter) => floor.piece(letter).sceneKey);
    const short = [
      ['b', 2],
      ['c', 9],
    ] as const;
    for (const [letter, hp] of short) rulesFieldOf(floor.piece(letter), 'hp')!.currentValue = hp;
    await settled();
    const { key } = hand.turn()!.uses.find(({ name }) => name === 'mass-heal')!;
    hand.choose(useOf(key));
    const divided = () => Object.fromEntries(hand.divided() ?? []);
    const only = (...ones: string[]) => {
      for (const who of [...hand.picked()].filter((one) => !ones.includes(one))) hand.pick(who);
      for (const who of ones.filter((one) => !hand.picked().includes(one))) hand.pick(who);
    };
    only(b, c);
    expect(divided()).toEqual({ [b]: 10, [c]: 3 });
    expect([hand.mostFor(b), hand.mostFor(c), hand.mostFor('nobody')]).toEqual([10, 3, 0]);

    hand.divide(b, 4.4);
    expect(divided()).toEqual({ [b]: 4, [c]: 3 });
    hand.divide(b, 99);
    hand.divide(c, 0);
    hand.divide('nobody', 5);
    hand.divide(c, Number.NaN);
    expect(divided()).toEqual({ [b]: 10, [c]: 1 });

    only(c);
    hand.divide(b, 5);
    expect(divided()).toEqual({ [c]: 1 });
    only(b, c);
    expect(divided()).toEqual({ [b]: 10, [c]: 1 });

    hand.turnOnPicked();
    expect(asked).toMatchObject([{ key }]);
    expect(Object.fromEntries(asked[0].targets!.map((who, nth) => [who, asked[0].shares![nth]]))).toEqual({
      [b]: 10,
      [c]: 1,
    });
    await obeyed(floor);
    expect(['b', 'c'].map((letter) => Number(rulesFieldOf(floor.piece(letter), 'hp')!.currentValue))).toEqual([12, 12]);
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

  it('does what may be done alone with nobody picked', async () => {
    const floor = await floorInFight(['ab...G'], 'a', { role: 'cleric', level: 15, seed: '1' });
    const key = 'action/spell/etherealness/8';
    hand.choose(useOf(key));
    const friend = floor.piece('b').sceneKey;
    expect([hand.isPicking(), hand.picked()]).toEqual([true, [friend]]);

    hand.pick(friend);
    expect(hand.picked()).toEqual([]);
    hand.turnOnPicked();
    expect(asked[0]).toMatchObject({ key, targets: [] });
  });

  it('has a sorcerer bend the spell taken up, go on with it bent at another level, and take that back', async () => {
    await floorInFight(['a..G..'], 'a', { role: 'sorcerer', level: 5 });
    const higher = (key: string): string => key.replace(/1$/, '2');
    const { uses } = hand.turn()!;
    const { key: first } = uses.find(
      ({ key, isReady }) => isReady && /^action\/spell\/.*\/1$/.test(key) && uses.some((one) => one.key === higher(key))
    )!;
    const second = higher(first);
    const quickly = () => hand.bends().find(({ way }) => way === 'quickened');
    expect(hand.bends()).toEqual([]);
    hand.choose(useOf(first));
    expect(quickly()).toMatchObject({ isOn: false, uses: 2, key: `${first}~quickened` });
    hand.bend(quickly()!.key);
    expect([hand.armed()!.key, quickly()!.isOn]).toEqual([`${first}~quickened`, true]);
    hand.chooseInstead(useOf(second));
    expect(hand.armed()!.key).toBe(`${second}~quickened`);
    hand.bend(quickly()!.key);
    expect([hand.armed()!.key, quickly()!.isOn]).toEqual([second, false]);
    expect(asked).toEqual([]);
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

  it('tells what goes out from where they stand would take in, wherever the hand points', async () => {
    const floor = await floorInFight(['aG.H..', '......'], 'a', { role: 'cleric', level: 2 });
    for (const foe of ['G', 'H'])
      floor.piece(foe).rulesKey = writeRulesKey({
        edition: '5.2.1',
        monster: foe === 'G' ? 'zombie' : 'goblin-warrior',
      });
    await settled();
    const use = hand.turn()!.uses.find(({ name }) => name === 'Turn Undead')!;
    expect(use.asks).toBe('around');
    hand.choose(use);
    for (const cell of [null, 4]) {
      hand.point({ who: null, cell });
      expect(hand.taken()!.caught.map(({ who }) => who)).toEqual([floor.piece('G').sceneKey]);
    }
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

  it('carries a weapon pulled away to the cell chosen for it, and asks for nothing before one is', async () => {
    const floor = await floorInFight(['a.G....', '.......', '.......'], 'a', { role: 'wizard', level: 9, seed: 't5' });
    const foe = floor.piece('G').sceneKey;
    hand.choose(useOf('action/spell/telekinesis/5/object'));
    expect(hand.carryOf(foe)).toMatchObject({
      weapons: ['Scimitar', 'Shortbow'],
      item: 'Scimitar',
      cell: null,
      feet: null,
    });
    expect(hand.carryOf(foe)!.cells).toContain(5);
    hand.turnOn(foe);
    expect(asked).toEqual([]);
    hand.carry({ cell: 5 });
    hand.carry({ item: 'Shortbow' });
    expect(hand.carryOf(foe)).toMatchObject({ item: 'Shortbow', cell: 5, feet: 15 });
    hand.carry({ item: 'Club', cell: 999 });
    expect(hand.carryOf(foe)).toMatchObject({ item: 'Scimitar', cell: null, feet: null });
    hand.carry({ item: 'Shortbow', cell: 5 });
    hand.drawAfresh();
    expect(hand.carryOf(foe)).toMatchObject({ item: 'Scimitar', cell: null });
    hand.carry({ item: 'Shortbow', cell: 5 });
    hand.turnOn(foe);
    expect(asked[0]).toMatchObject({
      key: 'action/spell/telekinesis/5/object',
      targets: [foe],
      at: 5,
      item: 'Shortbow',
    });
    await obeyed(floor);
    expect(now(floor).dropped).toEqual([{ who: foe, name: 'Shortbow', at: 5 }]);
  });

  it('reckons where a weapon may be put from where the caster would walk to first to reach its holder', async () => {
    const floor = await floorInFight([`a${'.'.repeat(14)}G...`, '.'.repeat(19)], 'a', {
      role: 'wizard',
      level: 9,
      seed: 't5',
    });
    const foe = floor.piece('G').sceneKey;
    hand.choose(useOf('action/spell/telekinesis/5/object'));
    expect(hand.prospects().find(({ who }) => who === foe)?.feet).toBeGreaterThan(0);
    const { cells } = hand.carryOf(foe)!;
    expect([cells.includes(14), cells.includes(16)]).toEqual([true, false]);
  });

  it('moves one gripped to the cell chosen, lifted as chosen, choosing where they stand at a second press', async () => {
    const floor = await floorInFight(['a.G....', '.......', '.......'], 'a', { role: 'wizard', level: 9, seed: 't5' });
    const foe = floor.piece('G').sceneKey;
    hand.choose(useOf('action/spell/telekinesis/5/creature'));
    expect(hand.carryOf(foe)).toMatchObject({ lifts: true, span: 1, weapons: [], here: 2, cell: null, lift: 0 });
    hand.carry({ lifted: true });
    expect(hand.carryOf(foe)!.isLifted).toBe(false);
    hand.turnOn(foe);
    expect(asked).toEqual([]);
    expect(hand.carryOf(foe)).toMatchObject({ cell: 2, feet: 0, lift: 30, isLifted: true });
    hand.carry({ cell: 12, lifted: false });
    expect(hand.carryOf(foe)).toMatchObject({ cell: 12, feet: 15, lift: 30, isLifted: false });
    hand.carry({ lifted: true });
    hand.turnOn(foe);
    expect(asked[0]).toMatchObject({ key: 'action/spell/telekinesis/5/creature', targets: [foe], at: 12, up: 30 });
  });

  it('asks for no lift where none is chosen, and keeps nothing chosen once it is put down', async () => {
    const floor = await floorInFight(['a.G....', '.......', '.......'], 'a', { role: 'wizard', level: 9, seed: 't5' });
    const foe = floor.piece('G').sceneKey;
    hand.choose(useOf('action/spell/telekinesis/5/object'));
    hand.carry({ cell: 5 });
    hand.putDown();
    hand.choose(useOf('action/spell/telekinesis/5/object'));
    expect(hand.carryOf(foe)).toMatchObject({ cell: null });
    expect(hand.carryOf('nobody')).toBeNull();
    hand.choose(useOf('action/spell/telekinesis/5/creature'));
    hand.carry({ cell: 12 });
    hand.turnOn(foe);
    expect(asked[0]).toMatchObject({ at: 12 });
    expect(asked[0]).not.toHaveProperty('up');
  });

  it('lifts one already up as far again, and tells how far one of a larger space is moved, each part as far', async () => {
    const floor = await floorInFight(['a.G.......', '..........', '..........'], 'a', {
      role: 'wizard',
      level: 9,
      seed: 't5',
    });
    const foe = floor.piece('G').sceneKey;
    const kept = readFightersKept(floor.run.fighters);
    floor.run.fighters = JSON.stringify({ ...kept, [foe]: { ...kept[foe], up: 10 } });
    hand.choose(useOf('action/spell/telekinesis/5/creature'));
    hand.carry({ cell: 12 });
    expect(hand.carryOf(foe)).toMatchObject({ cell: 12, feet: 10, lift: 40 });
    floor.run.fighters = JSON.stringify(kept);
    floor.piece('G').rulesKey = writeRulesKey({ edition: '5.2.1', monster: 'ogre' });
    await new Promise<void>((done) => setTimeout(done));
    hand.carry({ cell: 6 });
    expect(hand.carryOf(foe)).toMatchObject({ span: 2, cell: 6, feet: 20, lift: 30 });
  });

  it('casts an area on those picked of whom it catches, foes from the first, and on nobody before one is', async () => {
    const floor = await floorInFight(['a.....', '...GH.', '....b.'], 'a', { role: 'wizard', level: 9, seed: 't5' });
    const [foe, other, friend] = ['G', 'H', 'b'].map((letter) => floor.piece(letter).sceneKey);
    hand.choose(useOf('action/spell/sleep/1'));
    const onOf = (cell: number) => Object.fromEntries(hand.picksAt(cell)!.ones.map(({ who, isOn }) => [who, isOn]));
    expect(hand.picksAt(10)).toMatchObject({ by: 'choose', most: null, on: 2, isFull: false, isReady: true });
    expect(hand.picksAt(10)!.ones.find(({ who }) => who === friend)).toEqual({
      who: friend,
      isFriend: true,
      isOn: false,
    });
    hand.togglePick(10, friend);
    hand.togglePick(10, foe);
    expect(onOf(10)).toEqual({ [foe]: false, [other]: true, [friend]: true });
    expect(onOf(9)).toEqual({ [foe]: true, [other]: true });
    hand.togglePick(10, other);
    hand.togglePick(10, friend);
    expect(hand.picksAt(10)).toMatchObject({ on: 0, isReady: false });
    hand.turnOnCell(10);
    expect(asked).toEqual([]);
    hand.togglePick(10, friend);
    hand.turnOnCell(10);
    expect(asked[0]).toMatchObject({ key: 'action/spell/sleep/1', at: 10, targets: [friend] });
    expect(asked[0].spared).toBeUndefined();
  });

  it('spares those picked of whom an evocation catches, no more than it may, and forgets them as it is put down', async () => {
    const floor = await floorInFight(['abcG..', '...d..', '......'], 'a', { role: 'wizard', level: 9, seed: 't5' });
    const [b, c, d, foe] = ['b', 'c', 'd', 'G'].map((letter) => floor.piece(letter).sceneKey);
    hand.choose(useOf('action/spell/burning-hands/1'));
    const picks = hand.picksAt(8)!;
    expect(picks.ones.map(({ who }) => who).sort()).toEqual([b, c, d, foe].sort());
    expect(picks).toMatchObject({ by: 'spare', most: 2, on: 2, isFull: true, isReady: true, refused: 0 });
    const hit = picks.ones.find(({ who, isOn }) => who !== foe && isOn)!.who;
    hand.togglePick(8, hit);
    expect(hand.picksAt(8)).toMatchObject({ on: 2, refused: 1 });
    hand.putDown();
    hand.choose(useOf('action/spell/burning-hands/1'));
    expect(hand.picksAt(8)).toMatchObject({ on: 2, refused: 0 });
    hand.togglePick(8, foe);
    expect(hand.picksAt(8)).toMatchObject({ on: 2, refused: 1 });
    const spared = picks.ones.find(({ isOn }) => !isOn)!.who;
    hand.togglePick(8, spared);
    hand.togglePick(8, hit);
    expect(hand.picksAt(8)).toMatchObject({ on: 2, isFull: true, refused: 1 });
    hand.turnOnCell(8);
    expect(asked[0]).toMatchObject({ key: 'action/spell/burning-hands/1', at: 8 });
    expect([...asked[0].spared!].sort()).toEqual([b, c, d].filter((who) => who !== spared).sort());
    expect(asked[0].targets).toBeUndefined();
  });

  it('casts an evocation where it catches none but those it may spare, sparing them all', async () => {
    const floor = await floorInFight(['ab....', '......', '.....G'], 'a', { role: 'wizard', level: 9, seed: 't5' });
    const b = floor.piece('b').sceneKey;
    hand.choose(useOf('action/spell/burning-hands/1'));
    expect(hand.picksAt(1)).toMatchObject({ by: 'spare', on: 0, isReady: true });
    hand.turnOnCell(1);
    expect(asked[0]).toMatchObject({ key: 'action/spell/burning-hands/1', at: 1, spared: [b] });
  });

  it('forgets what was picked of an area as another spell is taken up', async () => {
    const floor = await floorInFight(['abcG..', '...d..', '......'], 'a', { role: 'wizard', level: 9, seed: 't5' });
    hand.choose(useOf('action/spell/burning-hands/1'));
    hand.togglePick(8, floor.piece('G').sceneKey);
    expect(hand.picksAt(8)).toMatchObject({ refused: 1 });
    hand.choose(useOf('action/spell/sleep/1'));
    expect(hand.picksAt(8)).toMatchObject({ by: 'choose', refused: 0 });
  });

  describe('with no fight on', () => {
    const CURE = 'action/spell/cure-wounds/1';
    let orders: PartyOrderEvent[];
    let stop: () => void;

    beforeEach(() => {
      orders = [];
      stop = partyOrder$.subscribe(({ from: _from, ...order }) => orders.push(order));
    });

    afterEach(() => stop());

    /** A floor on which `a` and `c` are clerics, `a` called for, and everybody is seen. */
    async function about(...rows: string[]): Promise<LittleFloor> {
      const floor = littleFloor(rows);
      for (const letter of ['a', 'c']) {
        const piece = floor.piece(letter);
        if (piece) piece.rulesKey = writeRulesKey({ edition: '5.2.1', role: 'cleric', level: 5 });
      }
      await TestBed.inject(AdventureBoardService).prepare(floor.run);
      hand.callFor(floor.piece('a').sceneKey);
      await settled();
      return floor;
    }

    it('lays out what somebody called for casts, and those who may be in their place, with nothing to walk', async () => {
      const floor = await about('abc..#G');
      const read = hand.turn()!;
      expect(read).toMatchObject({ isAside: true, feet: 0, mayStand: false, poises: [], compelled: null });
      expect(read.current.piece).toBe(floor.piece('a'));
      expect(read.casters.map(({ piece }) => piece.name)).toEqual(['a', 'b', 'c']);
      expect(read.uses.map(({ key }) => key)).toContain(CURE);
      expect(hand.walkTo(3)).toBe(false);

      hand.callFor(floor.piece('c').sceneKey);
      expect(hand.turn()!.current.piece).toBe(floor.piece('c'));
      hand.end();
      expect(hand.turn()).toBeNull();
    });

    it('asks for a spell of whoever leads, walking up to whom it is cast on however far they are', async () => {
      const floor = await about('a...........b');
      const [a, b] = ['a', 'b'].map((letter) => floor.piece(letter).sceneKey);
      hand.choose(useOf(CURE));
      expect(hand.prospects().find(({ who }) => who === b)).toMatchObject({ from: 11, feet: 55 });
      hand.turnOn(b);
      expect(orders).toEqual([
        { run: floor.run.identifier, doing: 'cast', who: a, order: { key: CURE, targets: [b], to: 11 } },
      ]);
      expect([asked, hand.isBusy()]).toEqual([[], true]);
      floor.run.storyTime = writeRunTime({ ...readRunTime(floor.run.storyTime), now: 99_999 });
      await settled();
      expect(hand.isBusy()).toBe(false);
    });

    it('holds what is pointed at nothing till it is said to be cast, for the time it takes to be seen first', async () => {
      await about('a..');
      const use = hand.turn()!.uses.find(({ name }) => name === 'thaumaturgy')!;
      hand.choose(use);
      expect([orders, hand.armed()?.key]).toEqual([[], use.key]);
      hand.doAsChosen();
      expect(orders).toMatchObject([{ doing: 'cast', order: { key: use.key } }]);
    });

    it('is nobody’s to call for but a seat’s that plays them, nor one who is down', async () => {
      const floor = await about('ab.');
      const isOf = vi.spyOn(TestBed.inject(AdventureRunService), 'mayPlay');
      isOf.mockImplementation((piece) => piece.name === 'b');
      hand.callFor(null);
      hand.callFor(floor.piece('a').sceneKey);
      expect(hand.turn()).toBeNull();
      hand.callFor(floor.piece('b').sceneKey);
      expect(hand.turn()!.casters.map(({ piece }) => piece.name)).toEqual(['b']);
      rulesFieldOf(floor.piece('b'), 'hp')!.currentValue = 0;
      floor.piece('b').downed = '1';
      await settled();
      hand.callFor(null);
      hand.callFor(floor.piece('b').sceneKey);
      expect(hand.turn()).toBeNull();
    });

    it('is forgotten once a fight has come between', async () => {
      const floor = await about('a...G');
      expect(hand.turn()).not.toBeNull();
      fights.begin(floor.run, ['G']);
      await settled();
      expect(hand.turn()).toBeNull();
      floor.run.fight = '';
      await settled();
      expect(hand.turn()).toBeNull();
    });
  });

  it('keeps nothing of the fighters it reads', async () => {
    const floor = await floorInFight(['a..G..']);
    const before = readFightersKept(floor.run.fighters);
    hand.choose(useOf(LONGSWORD));
    hand.prospects();
    expect(readFightersKept(floor.run.fighters)).toEqual(before);
  });
});
