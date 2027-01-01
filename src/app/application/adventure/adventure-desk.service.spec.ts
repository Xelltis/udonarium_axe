import { TestBed } from '@angular/core/testing';
import { AdventureBeginService } from '@axe/application/adventure/adventure-begin.service';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureClockService } from '@axe/application/adventure/adventure-clock.service';
import { AdventureDeskService, LOOK_MS, ROUND_EVERY_MS } from '@axe/application/adventure/adventure-desk.service';
import { AdventureFightService, HARM_SEEN_MS } from '@axe/application/adventure/adventure-fight.service';
import { AdventurePartyService } from '@axe/application/adventure/adventure-party.service';
import { AdventurePatrolService } from '@axe/application/adventure/adventure-patrol.service';
import { ROLL_TEMPOS } from '@axe/application/adventure/adventure-rolls.service';
import { AdventureSeatService } from '@axe/application/adventure/adventure-seat.service';
import { AdventureTallyService } from '@axe/application/adventure/adventure-tally.service';
import { AdventureTurnService, HAND_ANSWER } from '@axe/application/adventure/adventure-turn.service';
import { AdventureWardenService } from '@axe/application/adventure/adventure-warden.service';
import { FightAskService } from '@axe/application/adventure/fight-ask.service';
import { FIGHT_TOLD_MS, FightCallService } from '@axe/application/adventure/fight-call.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { HeldPlacesService } from '@axe/application/tabletop/held-places.service';
import { MoveWardenService } from '@axe/application/tabletop/move-warden.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { callHandOrder, callPartyOrder, NO_FIGHT_NTH } from '@axe/core/event/domain-events';
import type { RollsShownEvent } from '@axe/core/event/rolls-shown';
import { Network } from '@axe/core/network/network';
import { localDispatch } from '@axe/core/network/network-messaging';
import { ObjectStore } from '@axe/core/sync/object-store';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { askGoingOn, nthOf } from '@axe/domain/adventure/run-asks';
import { DEFAULT_RUN_OPTIONS, readRunBands, readRunFight } from '@axe/domain/adventure/run-records';
import { heroesOf } from '@axe/domain/adventure/run-sides';
import { readRunSnares } from '@axe/domain/adventure/run-snares';
import { HOUR_S, readRunTime, RUN_DAWN_S } from '@axe/domain/adventure/run-time';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { Party } from '@axe/domain/party/party';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { markProtocols } from '@axe/domain/peer/protocol-marks';
import { PASS } from '@axe/domain/rules5e/asking';
import { reachOf } from '@axe/domain/rules5e/battle-ground';
import { FloorPicture } from '@axe/domain/tabletop/floor-picture';
import { cellColRow } from '@axe/domain/tabletop/fog/cell-grid';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { A_WISH, ADVENTURE_PROVIDERS, foesIn, heroesIn, spendAllInspiration } from '@axe/testing/adventure-room';

/** How long the dice rolled for who goes first are watched before the first turn, with a little over. */
const DICE_MS = ROLL_TEMPOS.plain!.test + ROLL_TEMPOS.plain!.readMany + 200;

describe('AdventureDeskService', () => {
  let begins: AdventureBeginService;
  let seat: AdventureSeatService;
  let store: ObjectStore;
  const said: string[] = [];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    markProtocols(PeerCursor.myCursor);
    store = TestBed.inject(ObjectStore);
    const home = new GameTable();
    home.initialize();
    TableSelecter.instance.viewTableIdentifier = home.identifier;
    begins = TestBed.inject(AdventureBeginService);
    seat = TestBed.inject(AdventureSeatService);
    TestBed.inject(AdventureFightService).draw = () => 0.5;
    said.length = 0;
    vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockImplementation((kind, text) => {
      if (kind === 'adventure') said.push(decodeI18nMessage(text, TestBed.inject(TRANSLATE_FN)));
      return null;
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  async function went(over: Partial<typeof A_WISH> = {}): Promise<DungeonRun> {
    const run = await begins.begin({ ...A_WISH, ...over });
    spendAllInspiration(run);
    vi.useFakeTimers();
    TableSelecter.instance.viewTableIdentifier = run.tableIdentifier;
    TestBed.inject(AdventureDeskService);
    await settled();
    return run;
  }

  async function settled(ms = LOOK_MS * 3): Promise<void> {
    for (let turn = 0; turn < 3; turn++) {
      TestBed.tick();
      await vi.advanceTimersByTimeAsync(ms / 3);
    }
  }

  /** Has whoever is asked something let it by, as a wizard that knows how to break a fall is for whoever falls. */
  async function passed(run: DungeonRun): Promise<void> {
    for (let asked = 0; asked < 4 && askGoingOn(run); asked += 1) {
      TestBed.inject(FightAskService).answer(PASS);
      await settled();
    }
  }

  /** Stands a hero on a free cell two steps from a foe. */
  function bring(hero: GameCharacter, run: DungeonRun, foe: GameCharacter): void {
    const board = TestBed.inject(AdventureBoardService).read(run)!;
    const { grid, battle, cast } = board;
    const from = Math.round(foe.location.y / 50) * grid.cols + Math.round(foe.location.x / 50);
    const { feet } = reachOf(battle.ground, { at: from, span: 1 }, 10);
    const taken = new Set(cast.map(({ fighter }) => fighter.at));
    const cell = feet.findIndex((one, at) => one === 10 && !taken.has(at));
    hero.location = { ...hero.location, x: (cell % grid.cols) * 50, y: Math.floor(cell / grid.cols) * 50 };
  }

  it('runs an adventure on one seat, and says so on it', async () => {
    const run = await went();
    expect(seat.runs()).toBe(true);
    expect(run.claim).toMatch(/^1:/);
    expect(run.fight).toBe('');
  });

  it('has a say in how pieces get about for as long as there is an adventure', async () => {
    const moves = TestBed.inject(MoveWardenService);
    expect(moves.current).toBeNull();
    const run = await went();
    expect(moves.current).toBe(TestBed.inject(AdventureWardenService));
    run.destroy();
    await settled();
    expect(moves.current).toBeNull();
  });

  it('has what a hand asks for done, on the seat that runs the adventure and of that adventure alone', async () => {
    const run = await went();
    const obey = vi.spyOn(TestBed.inject(AdventureTurnService), 'obey').mockResolvedValue();
    const order = { who: 'hero', nth: 2, key: 'walk', to: 4 };
    callHandOrder({ run: run.identifier, ...order }, null);
    expect(obey.mock.calls).toEqual([[run, order, PeerCursor.myCursor]]);

    callHandOrder({ run: 'another', ...order }, null);
    localDispatch('HAND_ORDER', { run: run.identifier, ...order }, 'nobody-here');
    vi.spyOn(seat, 'runs').mockReturnValue(false);
    callHandOrder({ run: run.identifier, ...order }, null);
    expect(obey).toHaveBeenCalledTimes(1);
  });

  it('has what somebody answers with no fight on reach the seat that runs the adventure', async () => {
    const run = await went();
    const [{ sceneKey: who }] = heroesIn(run);
    const asked = { key: 'the ask', who, about: { is: 'check', who }, options: [{ id: 'yes', name: 'Yes' }] };
    const obey = vi.spyOn(TestBed.inject(AdventureTurnService), 'obey').mockResolvedValue();
    run.asks = JSON.stringify({ asked, doing: { is: 'look' }, nth: nthOf(run.fight), tape: [], answers: [] });
    TestBed.inject(FightAskService).answer('yes');
    const answer = { key: 'the ask', pick: 'yes' };
    const order = { who, nth: NO_FIGHT_NTH, key: HAND_ANSWER, answer };
    expect(obey.mock.calls).toEqual([[run, order, PeerCursor.myCursor]]);
  });

  it('has the party do what a seat asks for, on the seat that runs the adventure', async () => {
    const run = await went();
    const obey = vi.spyOn(TestBed.inject(AdventurePartyService), 'obey').mockReturnValue();
    callPartyOrder({ run: run.identifier, doing: 'shortRest' }, null);
    expect(obey.mock.calls).toEqual([[run, { doing: 'shortRest' }, PeerCursor.myCursor]]);
    callPartyOrder({ run: 'another', doing: 'shortRest' }, null);
    vi.spyOn(seat, 'runs').mockReturnValue(false);
    callPartyOrder({ run: run.identifier, doing: 'shortRest' }, null);
    expect(obey).toHaveBeenCalledTimes(1);
  });

  it('begins a fight as somebody is made out, everybody in it rolling at once, and only once', async () => {
    const run = await went();
    const [hero] = heroesIn(run);
    const [band] = foesIn(run);
    said.length = 0;

    bring(hero, run, band[0]);
    await settled();

    const fight = readRunFight(run.fight)!;
    const roused = readRunBands(run.bands).filter((one) => one.roused);
    expect(roused.map(({ id }) => id)).toContain('0');
    expect(fight.bands).toEqual(expect.arrayContaining(roused.map(({ id }) => id)));
    const inIt = [...heroesIn(run), ...roused.flatMap(({ id }) => foesIn(run)[Number(id)])];
    expect(fight.order).toHaveLength(inIt.length);
    expect(inIt.every((piece) => !piece.hideInventory)).toBe(true);
    expect(rulesFieldOf(hero, 'order')!.value).toBe(14);
    expect(said).toHaveLength(1);
    expect(said[0].split('\n')).toHaveLength(inIt.length + 1);
    expect(said[0]).toContain('戦士 14（11+3）');

    await settled();
    expect(said).toHaveLength(1);
  });

  it('looks for nobody and lets no time go by while somebody is asked something with no fight on', async () => {
    const run = await went();
    const [hero] = heroesIn(run);
    const [band] = foesIn(run);
    hero.owner = 'me';
    PeerCursor.myCursor.userId = 'me';
    const about = { is: 'check', who: hero.sceneKey };
    const asked = { key: 'the ask', who: hero.sceneKey, about, options: [{ id: 'yes', name: 'Yes' }] };
    run.asks = JSON.stringify({ asked, doing: { is: 'broken' }, nth: -1, tape: [], answers: [] });
    const walked = vi.spyOn(TestBed.inject(AdventureClockService), 'walked');
    bring(hero, run, band[0]);
    await settled();
    expect(readRunFight(run.fight)).toBeNull();
    expect(walked).not.toHaveBeenCalled();

    run.asks = '';
    await settled();
    expect(readRunFight(run.fight)).not.toBeNull();
    expect(walked).toHaveBeenCalled();
  });

  it('gives the first turn to whoever rolled highest, once the dice are seen and nobody would change places', async () => {
    const run = await went();
    const rolls: RollsShownEvent[] = [];
    vi.spyOn(Network.instance, 'send').mockImplementation((sent) => {
      const { eventName, data } = sent as { eventName: string; data: unknown };
      if (eventName === 'ROLLS_SHOWN') rolls.push(data as RollsShownEvent);
    });
    const turns = TestBed.inject(TurnOrderService);
    bring(heroesIn(run)[0], run, foesIn(run)[0][0]);
    await settled();
    expect(turns.round).toBe(0);

    await settled(FIGHT_TOLD_MS);
    expect([turns.round, rolls.length]).toEqual([0, 1]);
    const inIt = readRunFight(run.fight)!.order.length;
    expect(rolls[0].rolls.length).toBeGreaterThanOrEqual(heroesIn(run).length);
    expect(rolls[0].rolls.length).toBeLessThanOrEqual(inIt);
    await settled(DICE_MS);

    expect([turns.round, askGoingOn(run)?.asked.about.is]).toEqual([0, 'order']);
    while (askGoingOn(run)?.asked.about.is === 'order') {
      TestBed.inject(FightAskService).answer(PASS);
      await settled();
    }
    expect(turns.round).toBe(1);
    expect(turns.currentIdentifier).toBe(turns.orderedCharacters()[0].identifier);
    expect(turns.orderedCharacters().map(({ sceneKey }) => sceneKey)).toHaveLength(
      readRunFight(run.fight)!.order.length
    );
  });

  it('has the turns played once the round is open, and each time the round moves on', async () => {
    const play = vi.spyOn(TestBed.inject(AdventureTurnService), 'play').mockResolvedValue();
    const run = await went();
    bring(heroesIn(run)[0], run, foesIn(run)[0][0]);
    await settled();
    expect(readRunFight(run.fight)).not.toBeNull();
    expect(play).not.toHaveBeenCalled();

    await settled(FIGHT_TOLD_MS + DICE_MS);
    expect(play).toHaveBeenCalledWith(run);
    await settled();
    play.mockClear();
    TestBed.inject(TurnOrderService).next();
    await settled();
    expect(play).toHaveBeenCalledWith(run);

    await settled();
    play.mockClear();
    run.paused = '1';
    await settled();
    expect(play).not.toHaveBeenCalled();
  });

  it('calls out a fight this seat saw begin, and none that was going on as it came', async () => {
    const call = TestBed.inject(FightCallService);
    const run = await went();
    expect([call.near(), call.calling()]).toEqual([true, false]);

    bring(heroesIn(run)[0], run, foesIn(run)[0][0]);
    await settled();
    expect(call.calling()).toBe(true);
    expect(call.sides().heroes).toHaveLength(heroesIn(run).length);
    const inIt = readRunFight(run.fight)!.order.length - heroesIn(run).length;
    expect(call.sides().foes.reduce((sum, { count }) => sum + count, 0)).toBe(inIt);
    await settled(FIGHT_TOLD_MS + 200);
    expect(call.calling()).toBe(false);

    begins.end(run);
    await settled();
    expect(call.near()).toBe(false);
  });

  it('calls out an ambush as one, and foes springing out at the party as such', async () => {
    const run = await went();
    run.fight = JSON.stringify({ bands: ['0'], order: [heroesIn(run)[0].sceneKey], ambush: true });
    await settled();
    const call = TestBed.inject(FightCallService);
    expect([call.calling(), call.ambush(), call.sprung()]).toEqual([true, true, false]);
    run.fight = '';
    await settled();
    run.fight = JSON.stringify({ bands: ['0'], order: [heroesIn(run)[0].sceneKey], sprung: true });
    await settled();
    expect([call.calling(), call.ambush(), call.sprung()]).toEqual([true, false, true]);
  });

  it('calls out nothing of a fight that came with the room', async () => {
    const called = vi.spyOn(TestBed.inject(FightCallService), 'call');
    const first = await begins.begin(A_WISH);
    first.fight = JSON.stringify({ bands: ['0'], order: [heroesIn(first)[0].sceneKey] });
    expect(readRunFight(first.fight)).not.toBeNull();
    vi.useFakeTimers();
    TestBed.inject(AdventureDeskService);
    await settled();
    expect(called).not.toHaveBeenCalled();
  });

  it('shows the floor corner on with the party in the middle, once a floor, and the room as it was after it', async () => {
    const tabletop = TestBed.inject(TabletopService);
    const focus = TestBed.inject(SelectionSignalService).focusCoordinate;
    const run = await went();
    const at = heroesIn(run).map(({ location }) => location);
    const middle = (axis: 'x' | 'y') => at.reduce((sum, one) => sum + one[axis] + 25, 0) / at.length;
    expect(tabletop.isometric()).toBe(true);
    expect(focus()).toMatchObject({ x: middle('x'), y: middle('y') });
    expect(focus()!.acrossPx).toBeGreaterThan(0);

    const first = focus();
    heroesIn(run)[0].location = { ...heroesIn(run)[0].location, x: 0 };
    run.paused = '1';
    await settled();
    expect(focus()).toBe(first);

    run.floor = 2;
    await settled();
    expect(focus()).not.toBe(first);

    begins.end(run);
    await settled();
    expect(tabletop.isometric()).toBe(false);
  });

  it('leaves the view alone while another board is being looked at', async () => {
    const tabletop = TestBed.inject(TabletopService);
    const home = TableSelecter.instance.viewTableIdentifier;
    const run = await begins.begin(A_WISH);
    TableSelecter.instance.viewTableIdentifier = home;
    vi.useFakeTimers();
    TestBed.inject(AdventureDeskService);
    await settled();
    expect(tabletop.isometric()).toBe(false);

    TableSelecter.instance.viewTableIdentifier = run.tableIdentifier;
    await settled();
    expect(tabletop.isometric()).toBe(true);
  });

  it('has a trap go off under who comes to stand on it, and marks it on the floor', async () => {
    const run = await went();
    const { grid, cast } = TestBed.inject(AdventureBoardService).read(run)!;
    const { piece, fighter } = cast[0];
    run.snares = JSON.stringify([{ id: 't0', kind: 'pit', tier: 0, cells: [fighter.at], look: [1, 1] }]);
    run.paused = '1';
    await settled();
    expect(readRunSnares(run.snares)[0].sprung).toBeUndefined();
    const marks = () => run.table!.children.filter((child): child is FloorPicture => child instanceof FloorPicture);
    const before = marks().length;

    run.paused = '';
    await settled();
    await passed(run);
    expect(readRunSnares(run.snares)[0]).toMatchObject({ known: true, sprung: 1 });
    expect(said.some((line) => line.startsWith(`${piece.name}が罠「落とし穴」にかかった`))).toBe(true);
    const { col, row } = cellColRow(grid, fighter.at);
    expect(marks().filter(({ location }) => location.x === col * 50 && location.y === row * 50)).toHaveLength(1);

    run.snares = JSON.stringify([]);
    run.paused = '1';
    await settled();
    expect(marks()).toHaveLength(before);
  });

  it('begins nothing while it is paused, nor for a piece somebody is still carrying', async () => {
    const run = await went();
    const [hero] = heroesIn(run);
    run.paused = '1';
    bring(hero, run, foesIn(run)[0][0]);
    await settled();
    expect(run.fight).toBe('');

    PeerCursor.myCursor.carrying = hero.sceneKey;
    run.paused = '';
    await settled();
    expect(run.fight).toBe('');

    PeerCursor.myCursor.carrying = '';
    await settled();
    expect(run.fight).not.toBe('');
  });

  it('looks nothing over and has no time go by as a piece is carried about, until it is put down', async () => {
    const run = await went();
    const [hero] = heroesIn(run);
    await settled();
    const { now } = readRunTime(run.storyTime);
    const read = vi.spyOn(TestBed.inject(AdventureBoardService), 'read');
    const from = hero.location.x;

    PeerCursor.myCursor.carrying = hero.sceneKey;
    await settled();
    read.mockClear();
    for (const cells of [1, 0, 1]) {
      hero.location = { ...hero.location, x: from + cells * 50 };
      await settled();
    }
    expect(read).not.toHaveBeenCalled();
    expect(readRunTime(run.storyTime).now).toBe(now);

    PeerCursor.myCursor.carrying = '';
    await settled();
    expect(read).toHaveBeenCalled();
    expect(readRunTime(run.storyTime).now).toBeGreaterThan(now);
  });

  it('holds a piece a hand in the room carries to where it was taken up for the sight, until it is put down', async () => {
    const run = await went();
    const [hero] = heroesIn(run);
    const held = TestBed.inject(HeldPlacesService);
    const from = { x: hero.location.x, y: hero.location.y };

    PeerCursor.myCursor.carrying = hero.sceneKey;
    await settled();
    hero.location = { ...hero.location, x: from.x + 200 };

    expect(held.asSeen(hero).location).toEqual(expect.objectContaining(from));

    PeerCursor.myCursor.carrying = '';
    await settled();

    expect(held.asSeen(hero)).toBe(hero);
  });

  it('has a band that came to harm under the eyes of another seat come at the party for it', async () => {
    const run = await went();
    run.bands = JSON.stringify(readRunBands(run.bands).map((band, at) => (at === 0 ? { ...band, stung: true } : band)));
    await settled();
    expect(run.fight).toBe('');
    await vi.advanceTimersByTimeAsync(HARM_SEEN_MS);
    expect(readRunFight(run.fight)).toMatchObject({ bands: expect.arrayContaining(['0']), ambush: true });
  });

  it('has the bands that keep a round walk on every so often, until the adventure is over', async () => {
    const round = vi.spyOn(TestBed.inject(AdventurePatrolService), 'round').mockResolvedValue();
    const run = await went();
    run.paused = '';
    await settled(ROUND_EVERY_MS * 3);
    expect(round.mock.calls.length).toBeGreaterThanOrEqual(3);
    expect(round.mock.calls.length).toBeLessThanOrEqual(4);
    expect(round).toHaveBeenLastCalledWith(run);

    round.mockClear();
    run.destroy();
    await settled(ROUND_EVERY_MS * 3);
    expect(round).not.toHaveBeenCalled();

    expect(vi.getTimerCount()).toBe(0);
  });

  it('has nothing more happen once the whole party fell, and goes on where they won', async () => {
    const run = await went();
    run.over = 'lost';
    bring(heroesIn(run)[0], run, foesIn(run)[0][0]);
    await settled();
    expect(run.fight).toBe('');
    run.over = 'won';
    await settled();
    expect(run.fight).not.toBe('');
  });

  it('keeps the time played, on the seat that runs the adventure', async () => {
    vi.spyOn(TestBed.inject(AdventurePatrolService), 'round').mockResolvedValue();
    const beat = vi.spyOn(TestBed.inject(AdventureTallyService), 'beat');
    const run = await went();
    await settled(ROUND_EVERY_MS);
    expect(beat).toHaveBeenCalledWith(run);
    beat.mockClear();
    vi.spyOn(seat, 'runs').mockReturnValue(false);
    await settled(ROUND_EVERY_MS * 2);
    expect(beat).not.toHaveBeenCalled();
  });

  it('has the time the party walks go by in the story, and tells of one of them who falls when they will come round', async () => {
    TestBed.inject(AdventureClockService).draw = () => 0.5;
    const run = await went();
    const { grid, battle, cast } = TestBed.inject(AdventureBoardService).read(run)!;
    const [hero, other] = heroesIn(run);
    const from = cast.find(({ piece }) => piece === hero)!.fighter.at;
    const { feet } = reachOf(battle.ground, { at: from, span: 1 }, 10);
    const taken = new Set(cast.map(({ fighter }) => fighter.at));
    const cell = feet.findIndex((one, at) => one === 10 && !taken.has(at));
    hero.location = { ...hero.location, x: (cell % grid.cols) * 50, y: Math.floor(cell / grid.cols) * 50 };
    await settled();
    expect(readRunTime(run.storyTime).now).toBe(RUN_DAWN_S + 2);

    rulesFieldOf(other, 'hp')!.currentValue = 0;
    other.downed = '1';
    await settled();
    expect(said).toContain(`${other.name}は気を失っています。3時間後に目を覚まします`);
    expect(readRunTime(run.storyTime).wakes).toEqual({ [other.sceneKey]: RUN_DAWN_S + 2 + 3 * HOUR_S });
  });

  it('does nothing on a seat that does not run it', async () => {
    const run = await went();
    run.claim = '';
    PeerCursor.myCursor.role = PeerRole.Guest;
    await settled();
    expect(seat.runs()).toBe(false);
    bring(heroesIn(run)[0], run, foesIn(run)[0][0]);
    await settled();
    expect(run.fight).toBe('');
  });

  it('has a game master who goes along see as the party does, and one who leads see everything', async () => {
    const vision = TestBed.inject(VisionService);
    const run = await went();
    expect(vision.viewer()).toMatchObject({ isGameMaster: false, partyIds: [heroesOf(run)] });

    run.options = JSON.stringify({ ...DEFAULT_RUN_OPTIONS, masterExplores: false });
    await settled();
    expect(vision.viewer().isGameMaster).toBe(true);

    run.options = JSON.stringify(DEFAULT_RUN_OPTIONS);
    await settled();
    begins.end(run);
    await settled();
    expect(vision.viewer().isGameMaster).toBe(true);
  });

  it('has a player who comes later see what the party sees', async () => {
    const run = await went();
    const late = new PeerCursor('late');
    late.role = PeerRole.Player;
    late.userId = 'late-user';
    late.initialize();
    vi.spyOn(PeerCursor, 'linkedCursors').mockReturnValue([PeerCursor.myCursor, late]);
    late.name = '遅れて来た人';
    await settled();
    expect((store.get(heroesOf(run)) as Party).players.split(' ')).toContain('late-user');
  });
});
