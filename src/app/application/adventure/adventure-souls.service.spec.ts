import { TestBed } from '@angular/core/testing';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureCalledService } from '@axe/application/adventure/adventure-called.service';
import { AdventureClockService } from '@axe/application/adventure/adventure-clock.service';
import { AdventureDescentService } from '@axe/application/adventure/adventure-descent.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureFloorService } from '@axe/application/adventure/adventure-floor.service';
import { AdventureGearService } from '@axe/application/adventure/adventure-gear.service';
import { AdventurePartyService } from '@axe/application/adventure/adventure-party.service';
import { AdventureRestService } from '@axe/application/adventure/adventure-rest.service';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { AdventureSeatService } from '@axe/application/adventure/adventure-seat.service';
import { AdventureSnareService } from '@axe/application/adventure/adventure-snare.service';
import { AdventureSoulsService, JAR_PICTURE } from '@axe/application/adventure/adventure-souls.service';
import { AdventureSpellService } from '@axe/application/adventure/adventure-spell.service';
import { AdventureTurnService, HAND_END } from '@axe/application/adventure/adventure-turn.service';
import { HandTurnService } from '@axe/application/adventure/hand-turn.service';
import { SensedService } from '@axe/application/adventure/sensed.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { VisionService } from '@axe/application/tabletop/vision.service';
import type { PartyDoing } from '@axe/core/event/domain-events';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectSerializer } from '@axe/core/sync/object-serializer';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import { readRunPouch, writeRunPouch } from '@axe/domain/adventure/run-pouch';
import {
  changeRunOptions,
  readFightersKept,
  readMarks,
  readRunBands,
  readRunFight,
  readRunStanding,
  readShaped,
} from '@axe/domain/adventure/run-records';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { markProtocols } from '@axe/domain/peer/protocol-marks';
import type { EffectOn } from '@axe/domain/rules5e/battle';
import { asideUsesOf } from '@axe/domain/rules5e/casting-aside';
import type { HandOrder } from '@axe/domain/rules5e/hand';
import { GO_BACK, GO_HOME, POSSESS } from '@axe/domain/rules5e/jar-bodies';
import { isInJar, isSoulInJar, leftBodyOf } from '@axe/domain/rules5e/magic-jar';
import type { BoonGiven } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { VisionType } from '@axe/domain/tabletop/vision-types';
import { adventureFloor } from '@axe/testing/adventure-floors';
import { ADVENTURE_PROVIDERS, fightOn, type LittleFloor, littleFloor, piecesOf } from '@axe/testing/adventure-room';
import { seedKnowing } from '@axe/testing/wall-casters';

/** The attributes of a piece written out that this DOM cannot read, such as those of its place, set anew anyway. */
const DOTTED = / \w+(?:\.\w+)+="[^"]*"/g;

const LOW: Draw = () => 0.01;
const HIGH: Draw = () => 0.99;
const BANDIT_XP = 25;
/** What the party carries: enough for more than one container. */
const GOLD = 5000;
/** Vessels for a wizard to put its soul in, more than one of which no test has it use. */
const goods = { 'material/ornate-vessel/500': 4 };

/** A wizard of the older rules who knows how to do it. */
const OLDER = seedKnowing('magic-jar', 'wizard', 11, '5.1');

describe('AdventureSoulsService', () => {
  let store: ObjectStore;
  let floor: LittleFloor;
  let spells: AdventureSpellService;
  let souls: AdventureSoulsService;
  let said: string[];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    markProtocols(PeerCursor.myCursor);
    store = TestBed.inject(ObjectStore);
    spells = TestBed.inject(AdventureSpellService);
    souls = TestBed.inject(AdventureSoulsService);
    said = [];
    const serializer = ObjectSerializer.instance;
    const parse = serializer.parseXml.bind(serializer);
    vi.spyOn(serializer, 'parseXml').mockImplementation((xml) =>
      parse(typeof xml === 'string' ? xml.replace(DOTTED, '') : xml)
    );
    vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockImplementation((_, text) => {
      said.push(decodeI18nMessage(text, TestBed.inject(TRANSLATE_FN)));
      return null;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    GameObject.watcher = null;
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  const read = (): AdventureBoard => TestBed.inject(AdventureBoardService).read(floor.run)!;
  const castOf = (letter: string) => read().cast.find(({ piece }) => piece === floor.piece(letter))!;
  const pictureOf = (piece: GameCharacter): string =>
    `${piece.imageDataElement!.getFirstElementByName('imageIdentifier')!.value}`;
  const hpOf = (piece: GameCharacter) => {
    const hp = rulesFieldOf(piece, 'hp')!;
    return [Number(hp.currentValue), Number(hp.value)];
  };
  const leftBy = (letter: string): GameCharacter =>
    piecesOf([readFightersKept(floor.run.fighters)[floor.piece(letter).sceneKey].outside!.left])[0];

  /** Has somebody do something with no fight on, by the name of it, the dice coming up as they are drawn. */
  function does(letter: string, name: string, order: Partial<HandOrder> = {}, draw: Draw = LOW): boolean {
    TestBed.inject(AdventureFightService).draw = draw;
    const board = read();
    const one = board.cast.find(({ piece }) => piece === floor.piece(letter))!;
    const use = asideUsesOf(board.battle, one.fighter).find((each) => each.name === name && each.isReady);
    return use !== undefined && spells.cast(board, one, { key: use.key, ...order });
  }

  /** A floor on which `a` is a wizard whose picture and light are its own, among bandits. */
  async function laid(...rows: string[]): Promise<void> {
    floor = littleFloor(rows, 'bandit');
    floor.run.options = changeRunOptions('', { pace: 'instant' });
    const wizard = floor.piece('a');
    const picks = { people: 'dwarf', 'book@11.1': 'magic-jar', 'prepared@11.1': 'magic-jar' };
    wizard.rulesKey = writeRulesKey({ edition: '5.2.1', role: 'wizard', level: 11, seed: 'jar', picks });
    for (const letter of ['a', 'G'].filter((one) => floor.piece(one))) {
      floor.piece(letter).imageDataElement!.getFirstElementByName('imageIdentifier')!.value = `looks-${letter}`;
    }
    [rulesFieldOf(wizard, 'hp')!.value, rulesFieldOf(wizard, 'hp')!.currentValue] = [50, 44];
    wizard.lightEnabled = true;
    floor.run.pouch = writeRunPouch({ gold: GOLD, goods, items: {}, worn: {}, attuned: {} });
    TestBed.inject(AdventureSeatService).claim(floor.run);
    TestBed.tick();
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
  }

  const possess = (draw: Draw = LOW): boolean => does('a', POSSESS, { targets: [floor.piece('G').sceneKey] }, draw);

  it('has the body one leaves stand there as a piece of the party, and its own as the container', async () => {
    await laid('a...G', '.b...');
    expect(does('a', 'magic-jar')).toBe(true);
    const [soul, left] = [floor.piece('a'), leftBy('a')];
    expect(readMarks(floor.run.allies)).toEqual([left.sceneKey]);
    expect([pictureOf(left), pictureOf(soul)]).toEqual(['looks-a', JAR_PICTURE]);
    expect([floor.standing(left), floor.standing(soul), hpOf(left)]).toEqual([
      [0, 0],
      [0, 0],
      [44, 50],
    ]);
    expect([left.lightEnabled, soul.lightEnabled, left.visionType]).toEqual([true, false, VisionType.BLIND]);
    expect(left.name).toContain('a');
    expect(TestBed.inject(AdventureRunService).goesByItself(left)).toBe(true);
    expect(said.join('\n')).toContain('a');

    const [one, body] = [castOf('a').fighter, read().cast.find(({ piece }) => piece === left)!];
    expect([isSoulInJar(one), one.gone, one.creature.speed]).toEqual([true, true, { walk: 0 }]);
    expect(body).toMatchObject({ ally: true, band: null });
    expect([body.fighter.hp, body.fighter.leftBy, body.fighter.creature.id]).toEqual([44, soul.sceneKey, 'wizard']);
    expect(readRunStanding(floor.run.standing)).toMatchObject([{ spell: 'magic-jar', jar: { hp: 5 } }]);
  });

  it('has one in the body of another stand where that did and look like it, with its hit points', async () => {
    await laid('a...G', '.b...');
    does('a', 'magic-jar');
    expect(possess()).toBe(true);
    const [soul, foe] = [floor.piece('a'), floor.piece('G')];
    expect([floor.standing(soul), floor.standing(foe)]).toEqual([
      [4, 0],
      [0, 0],
    ]);
    expect([pictureOf(soul), pictureOf(foe), pictureOf(leftBy('a'))]).toEqual(['looks-G', JAR_PICTURE, 'looks-a']);
    expect(hpOf(soul)).toEqual([11, 11]);
    const { fighter } = castOf('a');
    expect([fighter.gone, fighter.outside?.host, fighter.hp]).toEqual([undefined, foe.sceneKey, 11]);
    expect(fighter.creature.actions?.map(({ name }) => name)).toEqual(expect.arrayContaining(['Scimitar', GO_BACK]));
    expect([isInJar(castOf('G').fighter), castOf('G').band?.id]).toEqual([true, 'G']);
  });

  it('is in the container still, and nobody is changed, where the save against that is made', async () => {
    await laid('a...G');
    does('a', 'magic-jar');
    expect(possess(HIGH)).toBe(true);
    expect([isSoulInJar(castOf('a').fighter), pictureOf(floor.piece('G'))]).toEqual([true, 'looks-G']);
    expect(does('a', POSSESS, { targets: [floor.piece('G').sceneKey] })).toBe(false);
  });

  it('has everybody look like themselves and stand where they are once the soul has gone home', async () => {
    await laid('a...G', '.b...');
    does('a', 'magic-jar');
    possess();
    const [soul, foe, left] = [floor.piece('a'), floor.piece('G'), leftBy('a')];
    rulesFieldOf(soul, 'hp')!.currentValue = 6;
    expect(does('a', GO_BACK)).toBe(true);
    expect([pictureOf(soul), pictureOf(foe), floor.standing(foe), hpOf(foe)]).toEqual([
      JAR_PICTURE,
      'looks-G',
      [4, 0],
      [6, 11],
    ]);
    left.location = { name: 'table', x: 100, y: 50 };
    rulesFieldOf(left, 'hp')!.currentValue = 30;
    expect(does('a', GO_HOME)).toBe(true);
    expect([pictureOf(soul), floor.standing(soul), hpOf(soul), soul.lightEnabled]).toEqual([
      'looks-a',
      [2, 1],
      [30, 50],
      true,
    ]);
    expect(store.get(left.identifier)).toBeNull();
    expect([readMarks(floor.run.allies), readShaped(floor.run.shaped), floor.run.standing]).toEqual([[], {}, '']);
    expect(leftBodyOf(read().battle, castOf('a').fighter)).toBeUndefined();
  });

  it('puts on and takes off what is on the body it is in, and nothing at all in the container', async () => {
    await laid('a...G', '.b...');
    const [soul, friend] = [floor.piece('a'), floor.piece('b')];
    friend.rulesKey = writeRulesKey({ edition: '5.2.1', role: 'fighter', level: 5, seed: 'body' });
    friend.autoPlay = '1';
    const [WAND, CLOAK] = ['wand-of-magic-missiles', 'cloak-of-protection'];
    const worn = { [soul.sceneKey]: [CLOAK], [friend.sceneKey]: ['weapon-1/Greatsword'] };
    const [items, attuned] = [{ [WAND]: 1 }, { [soul.sceneKey]: [CLOAK] }];
    floor.run.pouch = writeRunPouch({ gold: GOLD, goods, items, worn, attuned });
    const party = TestBed.inject(AdventurePartyService);
    const asks = (doing: PartyDoing, what: string) =>
      party.obey(floor.run, { doing, who: soul.sceneKey, what }, PeerCursor.myCursor);
    const has = () => readRunPouch(floor.run.pouch).worn;
    does('a', 'magic-jar');
    for (const doing of ['putOn', 'takeOff'] as const) asks(doing, doing === 'putOn' ? WAND : CLOAK);
    expect(has()).toEqual(worn);
    expect(TestBed.inject(AdventureGearService).focusOf(read(), castOf('a')).open).toEqual([]);

    expect(does('a', POSSESS, { targets: [friend.sceneKey] })).toBe(true);
    asks('putOn', WAND);
    expect(has()).toEqual({ ...worn, [friend.sceneKey]: ['weapon-1/Greatsword', WAND] });
    expect(castOf('a').fighter.creature.gear).toContain(WAND);
    asks('takeOff', CLOAK);
    asks('takeOff', 'weapon-1/Greatsword');
    expect(has()).toEqual({ ...worn, [friend.sceneKey]: [WAND] });
    expect(does('a', GO_BACK)).toBe(true);
    expect(castOf('b').fighter.creature.gear).toEqual([WAND]);
  });

  it('is attuned to what is on the body it is in by its own calling, whatever that body is', async () => {
    await laid('a...G');
    floor.run.edition = '5.1';
    const [soul, host] = [floor.piece('a'), floor.piece('G')];
    soul.rulesKey = writeRulesKey({ edition: '5.1', role: 'wizard', level: 11, seed: OLDER });
    host.rulesKey = writeRulesKey({ edition: '5.1', monster: 'bandit' });
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    const STAFF = 'staff-of-fire';
    const attuned = { [soul.sceneKey]: [STAFF] };
    floor.run.pouch = writeRunPouch({ gold: GOLD, goods, items: {}, worn: { [host.sceneKey]: [STAFF] }, attuned });
    does('a', 'magic-jar');
    expect(possess()).toBe(true);
    TestBed.inject(AdventureGearService).settle(read());
    expect(readRunPouch(floor.run.pouch).attuned).toEqual(attuned);
    expect(castOf('a').fighter.creature.gear).toEqual([STAFF]);
  });

  it('is attuned to what those alone may be who cast spells while it is in the container, and casts none', async () => {
    await laid('a...G');
    const { sceneKey } = floor.piece('a');
    const WAND = 'wand-of-paralysis';
    const lists = { worn: { [sceneKey]: [WAND] }, attuned: { [sceneKey]: [WAND] } };
    floor.run.pouch = writeRunPouch({ gold: GOLD, goods, items: {}, ...lists });
    does('a', 'magic-jar');
    TestBed.inject(AdventureGearService).settle(read());
    expect(readRunPouch(floor.run.pouch).attuned).toEqual({ [sceneKey]: [WAND] });
  });

  it('is attuned to what a dwarf alone may be for as long as it is in the body of one, by the older rules', async () => {
    await laid('a...G');
    floor.run.edition = '5.1';
    const [{ sceneKey }, host] = [floor.piece('a'), floor.piece('G')];
    floor.piece('a').rulesKey = writeRulesKey({ edition: '5.1', role: 'wizard', level: 11, seed: OLDER });
    host.rulesKey = writeRulesKey({ edition: '5.1', monster: 'duergar' });
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    const HAMMER = 'dwarven-thrower/Warhammer';
    const lists = { worn: { [host.sceneKey]: [HAMMER] }, attuned: { [sceneKey]: [HAMMER] } };
    does('a', 'magic-jar');
    expect(possess()).toBe(true);
    floor.run.pouch = writeRunPouch({ gold: GOLD, goods, items: {}, ...lists });
    const attuned = () => {
      TestBed.inject(AdventureGearService).settle(read());
      return readRunPouch(floor.run.pouch).attuned;
    };
    expect(attuned()).toEqual({ [sceneKey]: [HAMMER] });
    does('a', GO_BACK);
    expect(attuned()).toEqual({});
  });

  it('is attuned no longer to what is on the body it left once it has been far from that for a day', async () => {
    await laid(`a...G${'.'.repeat(20)}`);
    const { sceneKey } = floor.piece('a');
    const RING = 'ring-of-protection';
    const lists = { worn: { [sceneKey]: [RING] }, attuned: { [sceneKey]: [RING] } };
    floor.run.pouch = writeRunPouch({ gold: GOLD, goods, items: {}, ...lists });
    does('a', 'magic-jar');
    possess();
    const gears = TestBed.inject(AdventureGearService);
    const day = { from: 0, to: 86400 };
    gears.passed(read(), day, LOW).keep();
    expect(readRunPouch(floor.run.pouch).attuned).toEqual({ [sceneKey]: [RING] });
    floor.piece('a').location = { name: 'table', x: 21 * 50, y: 0 };
    gears.passed(read(), day, LOW).keep();
    expect(readRunPouch(floor.run.pouch).attuned).toEqual({});
  });

  it('has a foe come at the party once its body is its own again, and not before', async () => {
    await laid('a...G', '.b...');
    does('a', 'magic-jar');
    possess();
    expect(readRunBands(floor.run.bands)).not.toMatchObject([{ stung: true }]);
    does('a', GO_BACK);
    expect(readRunBands(floor.run.bands)).toMatchObject([{ id: 'G', stung: true }]);
  });

  it('has the body and the looks of its own back as the adventure ends, wherever it was', async () => {
    await laid('a...G', '.b...');
    does('a', 'magic-jar');
    possess();
    TestBed.inject(AdventureCalledService).unshapeAll(floor.run);
    const [soul, foe] = [floor.piece('a'), floor.piece('G')];
    expect([pictureOf(soul), hpOf(soul), soul.lightEnabled, pictureOf(foe)]).toEqual([
      'looks-a',
      [44, 50],
      true,
      'looks-G',
    ]);
  });

  it('has the body it left grow along with it, whose hit points those are', async () => {
    await laid('a...G');
    does('a', 'magic-jar');
    const grown: GameCharacter[] = [];
    const answer = souls.growing(floor.run, floor.piece('a'), (piece) => {
      grown.push(piece);
      rulesFieldOf(piece, 'hp')!.value = 70;
      return piece.name;
    });
    expect(grown).toEqual([floor.piece('a'), leftBy('a')]);
    expect([hpOf(leftBy('a'))[1], hpOf(floor.piece('a'))[1], answer]).toEqual([70, 50, leftBy('a').name]);
  });

  it('takes the foe in the container along to another floor by itself, in a band of its own', async () => {
    await laid('a...G', '....H');
    does('a', 'magic-jar');
    possess();
    const [foe, soul] = [floor.piece('G'), floor.piece('a')];
    const along = souls.takenAlong(floor.run);
    expect(along).toMatchObject([{ id: `jar/${foe.sceneKey}`, pieces: [foe.sceneKey], fled: true }]);
    soul.location = { name: 'table', x: 150, y: 50 };
    floor.run.bands = '';
    souls.settle(floor.run, along);
    expect(readRunBands(floor.run.bands)).toEqual(along);
    expect(floor.standing(foe)).toEqual([3, 1]);
  });

  it('goes down to another floor with all of that: the container, the body left and the foe whose body it is in', async () => {
    await laid('a..G', '.b.H');
    floor.run.things = JSON.stringify([{ id: 'stairs', kind: 'stairs', x: 2, y: 0, w: 1, h: 1, done: false }]);
    does('a', 'magic-jar');
    possess();
    const { layout } = adventureFloor(5);
    const table = new GameTable();
    Object.assign(table, { width: layout.width, height: layout.height, gridSize: 50 });
    table.initialize();
    const built = { map: { table, floorImage: '', summary: '' }, layout };
    vi.spyOn(TestBed.inject(AdventureFloorService), 'build').mockResolvedValue(built);
    const foe = floor.piece('G');

    expect(await TestBed.inject(AdventureDescentService).descend(floor.run)).toBe(true);
    await TestBed.inject(AdventureBoardService).prepare(floor.run);

    expect(read().cast.map(({ piece }) => piece)).toEqual(
      expect.arrayContaining([floor.piece('a'), floor.piece('b'), leftBy('a'), foe])
    );
    expect([isInJar(castOf('G').fighter), castOf('a').fighter.outside?.host]).toEqual([true, foe.sceneKey]);
    expect(floor.standing(foe)).toEqual(floor.standing(floor.piece('a')));
    expect(readRunBands(floor.run.bands).filter(({ fled }) => fled)).toMatchObject([{ pieces: [foe.sceneKey] }]);
    expect(readRunStanding(floor.run.standing)).toMatchObject([{ spell: 'magic-jar', jar: { hp: 5 } }]);
  });

  it('is in a fight begun while it is out of its body, wherever it is, and whoever’s body it is in too', async () => {
    await laid('a...G', '.b..H');
    does('a', 'magic-jar');
    const fights = TestBed.inject(AdventureFightService);
    const [foe, other] = [floor.piece('G'), floor.piece('H')];
    possess();
    fights.begin(floor.run, ['H']);
    const { order } = readRunFight(floor.run.fight)!;
    expect(order).toEqual(expect.arrayContaining([floor.piece('a').sceneKey, foe.sceneKey, other.sceneKey]));
    const fighting = read().battle.fighters;
    expect(fighting.find(({ id }) => id === leftBy('a').sceneKey)?.leftBy).toBe(floor.piece('a').sceneKey);
  });

  it('has its turn in the container in a fight, and does there by hand what it does', async () => {
    await laid('a...G', '.b...');
    does('a', 'magic-jar');
    await fightOn(floor, ['G'], 'a');
    const hand = TestBed.inject(HandTurnService);
    const [soul, foe] = [floor.piece('a'), floor.piece('G')];
    const uses = hand.turn()!.uses.filter(({ isReady }) => isReady);
    expect([hand.turn()!.current.mark, uses.map(({ name }) => name)]).toEqual([soul.sceneKey, [POSSESS, GO_HOME]]);
    TestBed.inject(AdventureFightService).draw = LOW;
    const { nth } = readRunFight(floor.run.fight)!;
    const order = { who: soul.sceneKey, nth, key: `action/deed/${POSSESS}`, targets: [foe.sceneKey] };
    await TestBed.inject(AdventureTurnService).obey(floor.run, order, PeerCursor.myCursor);
    expect(readFightersKept(floor.run.fighters)[soul.sceneKey].outside?.host).toBe(foe.sceneKey);
    expect([pictureOf(soul), floor.standing(soul)]).toEqual(['looks-G', [4, 0]]);
  });

  it('waits for no hand on the turns of the body it left, which go by for what is on that all the same', async () => {
    await laid('a...G', '.b...');
    does('a', 'magic-jar');
    floor.piece('b').autoPlay = '1';
    await fightOn(floor, ['G'], 'a');
    const [soul, left] = [floor.piece('a'), leftBy('a')];
    const kept = readFightersKept(floor.run.fighters);
    const dazed: EffectOn = { name: 'Daze', condition: 'deafened', from: left.sceneKey, turns: 1 };
    floor.run.fighters = JSON.stringify({
      ...kept,
      [left.sceneKey]: { ...kept[left.sceneKey], effects: [...(kept[left.sceneKey].effects ?? []), dazed] },
    });
    const deafOf = () => read().battle.fighters.find(({ id }) => id === left.sceneKey)!.effects.length;
    const had = deafOf();
    const { nth } = readRunFight(floor.run.fight)!;
    await TestBed.inject(AdventureTurnService).obey(
      floor.run,
      { who: soul.sceneKey, nth, key: HAND_END },
      PeerCursor.myCursor
    );
    const hand = TestBed.inject(HandTurnService).turn()!;
    expect([hand.current.mark, readRunFight(floor.run.fight)!.round]).toEqual([soul.sceneKey, 2]);
    expect(deafOf()).toBe(had - 1);
  });

  it('may be called for in the container with no fight on, and does nothing from the body it left', async () => {
    await laid('a....', '.b...');
    does('a', 'magic-jar');
    const hand = TestBed.inject(HandTurnService);
    const board = read();
    const left = board.cast.find(({ piece }) => piece === leftBy('a'))!;
    expect([hand.mayCast(board, castOf('a')), hand.mayCast(board, left)]).toEqual([true, false]);
  });

  it('has not lost the adventure while it is in the container with a body to go to, though all the rest are down', async () => {
    await laid('a....', '.b...');
    does('a', 'magic-jar');
    rulesFieldOf(floor.piece('b'), 'hp')!.currentValue = 1;
    floor.run.snares = JSON.stringify([{ id: 'pit', tier: 0, kind: 'pit', cells: [6] }]);
    TestBed.inject(AdventureFightService).draw = HIGH;
    vi.useFakeTimers();
    TestBed.inject(AdventureSnareService).look(read());
    expect([hpOf(floor.piece('b'))[0], floor.run.isLost]).toEqual([0, false]);
  });

  it('perceives out of the container what it did before', async () => {
    await laid('a...G', '.....');
    does('a', 'magic-jar');
    vi.spyOn(TestBed.inject(VisionService), 'isTokenVisible').mockReturnValue(false);
    const [soul, foe] = [floor.piece('a'), floor.piece('G')];
    const kept = readFightersKept(floor.run.fighters);
    const boon: BoonGiven = { senses: { blindsight: 60 } };
    const sense: EffectOn = { name: 'Sense', from: soul.sceneKey, turns: 100, boon };
    const effects = [...(kept[soul.sceneKey].effects ?? []), sense];
    floor.run.fighters = JSON.stringify({ ...kept, [soul.sceneKey]: { ...kept[soul.sceneKey], effects } });
    const service = TestBed.inject(SensedService);
    await vi.waitFor(() => {
      TestBed.tick();
      expect(service.sensed().map(({ piece }) => piece)).toContain(foe);
    });
  });

  it('is no foe beaten while its soul is in the container, once the fight is over, but one apart', async () => {
    await laid('a...G', '.b..H');
    does('a', 'magic-jar');
    possess();
    const fights = TestBed.inject(AdventureFightService);
    fights.begin(floor.run, ['H', 'G']);
    expect(readRunFight(floor.run.fight)!.bands).toHaveLength(2);
    rulesFieldOf(floor.piece('H'), 'hp')!.currentValue = 0;
    fights.finish(floor.run, 'party');
    const fled = readRunBands(floor.run.bands).filter((band) => band.fled);
    expect(fled).toMatchObject([{ pieces: [floor.piece('G').sceneKey] }]);
    expect(floor.run.experience).toBe(Math.floor(BANDIT_XP / 2));
    expect(isInJar(castOf('G').fighter)).toBe(true);
    expect(castOf('a').fighter.outside?.host).toBe(floor.piece('G').sceneKey);
  });

  it('has time go by in the container as anywhere, and is rested there with the rest of the party', async () => {
    await laid('a....', '.b...');
    does('a', 'magic-jar');
    const clock = TestBed.inject(AdventureClockService);
    expect(clock.isAwayAwhile(read())).toBe(true);
    clock.pass(read(), 48 * 3600);
    expect(isSoulInJar(castOf('a').fighter)).toBe(true);
    rulesFieldOf(leftBy('a'), 'hp')!.currentValue = 9;
    const spent = () => castOf('a').fighter.used['slot:6'];
    expect(spent()).toBe(1);
    TestBed.inject(AdventureRestService).rest(read(), 'longRest');
    expect([hpOf(leftBy('a')), isSoulInJar(castOf('a').fighter), spent()]).toEqual([[50, 50], true, undefined]);
  });

  it('has nobody wait for the rest of the party to come round while it has a body to go to', async () => {
    await laid('a....', '.b...');
    does('a', 'magic-jar');
    rulesFieldOf(floor.piece('b'), 'hp')!.currentValue = 0;
    const waits = () => TestBed.inject(AdventureClockService).awaitAble(read());
    expect(waits()).toEqual([]);

    const left = leftBy('a');
    const kept = readFightersKept(floor.run.fighters);
    const rot: EffectOn = { name: 'Rot', from: left.sceneKey, boon: { unhealed: true } };
    const effects = [...(kept[left.sceneKey].effects ?? []), rot];
    floor.run.fighters = JSON.stringify({ ...kept, [left.sceneKey]: { ...kept[left.sceneKey], effects } });
    expect(waits()).toEqual([]);
    rulesFieldOf(left, 'hp')!.currentValue = 0;
    expect(waits()).toBeNull();
  });
});
