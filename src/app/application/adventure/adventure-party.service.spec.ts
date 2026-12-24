import { TestBed } from '@angular/core/testing';
import { AdventureAfreshService } from '@axe/application/adventure/adventure-afresh.service';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureDeedsService } from '@axe/application/adventure/adventure-deeds.service';
import { AdventureDescentService } from '@axe/application/adventure/adventure-descent.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventurePartyService } from '@axe/application/adventure/adventure-party.service';
import { AdventureRollsService } from '@axe/application/adventure/adventure-rolls.service';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { AdventureShopService } from '@axe/application/adventure/adventure-shop.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { EffectCastService } from '@axe/application/effect/effect-cast.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import type { PartyDoing } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { readRulesKey, writeRulesKey } from '@axe/domain/adventure/rules-key';
import { readRunAsk } from '@axe/domain/adventure/run-asks';
import { readFightersKept, readRunFight } from '@axe/domain/adventure/run-records';
import { readRunSnares } from '@axe/domain/adventure/run-snares';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { createDefaultEffectPresets } from '@axe/domain/effect/builtin-effect-presets';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import type { EffectOn } from '@axe/domain/rules5e/battle';
import { isInspired } from '@axe/domain/rules5e/inspiration';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import {
  ADVENTURE_PROVIDERS,
  floorInFight,
  type LittleFloor,
  littleFloor,
  spendAllInspiration,
} from '@axe/testing/adventure-room';

describe('AdventurePartyService', () => {
  let party: AdventurePartyService;
  let store: ObjectStore;
  let said: string[];
  const fire = vi.fn<EffectCastService['fire']>();

  beforeEach(() => {
    fire.mockReset().mockReturnValue(null);
    TestBed.configureTestingModule({
      providers: [...ADVENTURE_PROVIDERS, { provide: EffectCastService, useValue: { fire, fireAt: vi.fn() } }],
    });
    createDefaultEffectPresets();
    PeerCursor.createMyCursor();
    store = TestBed.inject(ObjectStore);
    party = TestBed.inject(AdventurePartyService);
    TestBed.inject(AdventureFightService).draw = () => 0.5;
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

  const hpOf = (piece: GameCharacter) => Number(rulesFieldOf(piece, 'hp')!.currentValue);

  async function worn(): Promise<LittleFloor> {
    const floor = littleFloor(['abc..#G']);
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    const [hurt, down] = ['a', 'b'].map(floor.piece);
    rulesFieldOf(hurt, 'hp')!.currentValue = 5;
    rulesFieldOf(down, 'hp')!.currentValue = 0;
    down.downed = '1';
    floor.run.fighters = JSON.stringify({ [hurt.sceneKey]: { used: { 'Second Wind': 2 } } });
    spendAllInspiration(floor.run);
    return floor;
  }

  const rest = ({ run }: LittleFloor, doing: PartyDoing) => party.obey(run, { doing }, PeerCursor.myCursor);

  describe('the lair of a foe', () => {
    const lairOn = ({ run, piece }: LittleFloor, letter = 'G') =>
      readFightersKept(run.fighters)[piece(letter).sceneKey];
    const home = (floor: LittleFloor, what: string, letter = 'G') =>
      party.obey(floor.run, { doing: 'lair', who: floor.piece(letter).sceneKey, what }, PeerCursor.myCursor);

    async function met(): Promise<LittleFloor> {
      const floor = littleFloor(['abc..#G.H'], { G: 'vampire', H: 'ogre' });
      await TestBed.inject(AdventureBoardService).prepare(floor.run);
      floor.run.fighters = JSON.stringify({ [floor.piece('G').sceneKey]: { lair: [] } });
      return floor;
    }

    it('is all of the floor or none of it, as whoever leads the adventure has it', async () => {
      const floor = await met();
      const adventure = TestBed.inject(AdventureRunService);
      const told = () => ['G', 'H', 'a'].map((one) => adventure.hasLair(floor.piece(one)));
      expect(told()).toEqual([false, null, null]);
      home(floor, 'here');
      expect(lairOn(floor).lair).toBe(true);
      expect(told()).toEqual([true, null, null]);
      home(floor, 'elsewhere');
      expect(lairOn(floor).lair).toEqual([]);
      expect(told()).toEqual([false, null, null]);
      floor.run.fighters = JSON.stringify({ [floor.piece('G').sceneKey]: { lair: [[3, 4, 2]] } });
      expect(told()).toEqual([true, null, null]);
    });

    it('is asked of the seat that runs it', async () => {
      const floor = await met();
      const adventure = TestBed.inject(AdventureRunService);
      const ask = vi.spyOn(adventure, 'ask').mockReturnValue(undefined);
      const { sceneKey } = floor.piece('G');
      for (const isHere of [true, false]) adventure.setLair(floor.piece('G'), isHere);
      expect(ask.mock.calls).toEqual([
        ['lair', sceneKey, 'here'],
        ['lair', sceneKey, 'elsewhere'],
      ]);
    });

    it('is nothing to a foe whose book tells of none, nor for anybody else to say', async () => {
      const floor = await met();
      home(floor, 'here', 'H');
      expect(lairOn(floor, 'H')?.lair).toBeUndefined();
      const adventure = TestBed.inject(AdventureRunService);
      vi.spyOn(adventure, 'mayLead').mockReturnValue(false);
      home(floor, 'here');
      expect(lairOn(floor).lair).toEqual([]);
    });
  });

  describe('what its book leaves open of a foe', () => {
    const keyOf = ({ piece }: LittleFloor, letter = 'G') => readRulesKey(piece(letter).rulesKey);
    const settle = (floor: LittleFloor, what: string, letter = 'G') =>
      party.obey(floor.run, { doing: 'settle', who: floor.piece(letter).sceneKey, what }, PeerCursor.myCursor);

    async function met(): Promise<LittleFloor> {
      const floor = littleFloor(['abc..#G.H'], { G: 'commoner', H: 'ogre' });
      const piece = floor.piece('G');
      piece.rulesKey = writeRulesKey({ edition: '5.2.1', monster: 'commoner', variant: 'medium+arcana' });
      await TestBed.inject(AdventureBoardService).prepare(floor.run);
      return floor;
    }

    it('is for whoever leads the adventure to settle, with no fight on, and written on its sheet', async () => {
      const floor = await met();
      const adventure = TestBed.inject(AdventureRunService);
      floor.piece('a').rulesKey = floor.piece('G').rulesKey;
      expect(['G', 'H', 'a'].map((one) => adventure.maySettle(floor.piece(one)))).toEqual([true, false, false]);
      const textOf = () => floor.piece('G').detailDataElement!.toXml();
      const was = textOf();
      settle(floor, 'small+stealth');
      expect(keyOf(floor)).toMatchObject({ monster: 'commoner', variant: 'small+stealth' });
      expect(textOf()).not.toBe(was);
      expect(textOf()).toContain('隠密');
      const [foe] = TestBed.inject(AdventureBoardService)
        .read(floor.run)!
        .cast.filter(({ band }) => band);
      expect(foe.fighter.creature).toMatchObject({ size: 'small', skills: { stealth: 2 } });
      const partsOf = () => floor.piece('G').detailDataElement!.children.map(({ identifier }) => identifier);
      const written = partsOf();
      settle(floor, 'small+stealth');
      expect(partsOf()).toEqual(written);
    });

    it('is nobody else’s to settle, nor while a fight is on, nor for one that has nothing open', async () => {
      const floor = await met();
      const adventure = TestBed.inject(AdventureRunService);
      settle(floor, 'small+stealth', 'H');
      expect(keyOf(floor, 'H')).not.toHaveProperty('variant');
      vi.spyOn(adventure, 'mayLead').mockReturnValue(false);
      settle(floor, 'small+stealth');
      expect(keyOf(floor)).toMatchObject({ variant: 'medium+arcana' });
      floor.run.fight = JSON.stringify({ id: 'x', order: [], round: 1 });
      expect(adventure.maySettle(floor.piece('G'))).toBe(false);
    });

    it('may be settled again once nothing is picked of it', async () => {
      const floor = littleFloor(['abc..#G'], { G: 'zombie' });
      floor.piece('G').rulesKey = writeRulesKey({ edition: '5.2.1', monster: 'zombie', variant: 'orc' });
      await TestBed.inject(AdventureBoardService).prepare(floor.run);
      settle(floor, 'none');
      expect(keyOf(floor)).toMatchObject({ monster: 'zombie', variant: 'none' });
      expect(TestBed.inject(AdventureRunService).maySettle(floor.piece('G'))).toBe(true);
      settle(floor, 'elvish');
      expect(keyOf(floor)).toMatchObject({ variant: 'elvish' });
    });

    it('is asked of the seat that runs it', async () => {
      const floor = await met();
      const adventure = TestBed.inject(AdventureRunService);
      const ask = vi.spyOn(adventure, 'ask').mockReturnValue(undefined);
      adventure.settle(floor.piece('G'), 'small+stealth');
      expect(ask.mock.calls).toEqual([['settle', floor.piece('G').sceneKey, 'small+stealth']]);
    });
  });

  describe('inspiration given at the table', () => {
    /** A floor of three by a book, each of whom has used up the inspiration they set out with. */
    async function by(edition: RulesEdition): Promise<LittleFloor> {
      const floor = littleFloor(['abc..#G']);
      floor.run.edition = edition;
      floor.piece('G').rulesKey = writeRulesKey({ edition, monster: 'ogre' });
      for (const letter of 'abc') floor.piece(letter).rulesKey = writeRulesKey({ edition, role: 'fighter', level: 1 });
      await TestBed.inject(AdventureBoardService).prepare(floor.run);
      spendAllInspiration(floor.run);
      return floor;
    }
    const inspired = ({ run, piece }: LittleFloor): string[] => {
      const battle = TestBed.inject(AdventureBoardService).read(run)!;
      const has = battle.cast.filter(({ fighter }) => isInspired(battle.battle, fighter)).map(({ mark }) => mark);
      return [...'abc'].filter((letter) => has.includes(piece(letter).sceneKey));
    };
    const give = (floor: LittleFloor, letter: string) =>
      party.obey(floor.run, { doing: 'inspire', who: floor.piece(letter).sceneKey }, PeerCursor.myCursor);
    const hand = (floor: LittleFloor, from: string, to: string) => {
      const [who, what] = [from, to].map((one) => floor.piece(one).sceneKey);
      party.obey(floor.run, { doing: 'handOn', who, what }, PeerCursor.myCursor);
    };

    it.each([
      ['5.1', 'ひらめき'],
      ['5.2.1', '英雄的ひらめき'],
    ] as const)(
      'is the game master’s to give to one of the party, and kept till it is spent, by %s',
      async (book, name) => {
        const floor = await by(book);
        expect(inspired(floor)).toEqual([]);
        give(floor, 'b');
        expect([inspired(floor), said]).toEqual([['b'], [`bは${name}を得ました`]]);
        give(floor, 'G');
        expect([inspired(floor), said.length]).toEqual([['b'], 1]);
        vi.spyOn(TestBed.inject(AdventureRunService), 'mayLead').mockReturnValue(false);
        give(floor, 'a');
        expect(inspired(floor)).toEqual(['b']);
      }
    );

    it('is had once: another who lacks it is handed it by the newer rules, and nobody by the older', async () => {
      const newer = await by('5.2.1');
      give(newer, 'b');
      give(newer, 'b');
      expect([inspired(newer), readRunAsk(newer.run.asks)?.answers]).toEqual([['b'], []]);
      newer.run.asks = '';
      newer.piece('b').autoPlay = '1';
      give(newer, 'b');
      expect(inspired(newer)).toEqual(['a', 'b']);
      expect(said.at(-1)).toBe('bは英雄的ひらめきをaに回しました');
      const older = await by('5.1');
      give(older, 'b');
      give(older, 'b');
      expect([inspired(older), said.at(-1)]).toEqual([['b'], 'bはもうひらめきを持っています']);
    });

    it('is handed on to another by whoever plays the one who has it, by the older rules alone', async () => {
      const floor = await by('5.1');
      hand(floor, 'a', 'b');
      expect([inspired(floor), said]).toEqual([[], []]);
      give(floor, 'a');
      hand(floor, 'a', 'b');
      expect([inspired(floor), said.at(-1)]).toEqual([['b'], 'aはひらめきをbに回しました']);
      hand(floor, 'b', 'b');
      expect(inspired(floor)).toEqual(['b']);
      vi.spyOn(TestBed.inject(AdventureRunService), 'mayPlay').mockReturnValue(false);
      hand(floor, 'b', 'a');
      expect(inspired(floor)).toEqual(['b']);

      vi.restoreAllMocks();
      const newer = await by('5.2.1');
      give(newer, 'a');
      hand(newer, 'a', 'b');
      expect(inspired(newer)).toEqual(['a']);
    });

    it('is given to nobody while somebody is being asked', async () => {
      const floor = await by('5.2.1');
      vi.spyOn(TestBed.inject(AdventureDeedsService), 'isAsked').mockReturnValue(true);
      give(floor, 'a');
      expect(inspired(floor)).toEqual([]);
    });
  });

  it('leaves what is bought and sold to the shop, for one of the party a seat plays, and none for anybody else', async () => {
    const floor = await worn();
    const trade = vi.spyOn(TestBed.inject(AdventureShopService), 'trade').mockImplementation(() => undefined);
    const deal = (who: string) =>
      party.obey(floor.run, { doing: 'trade', who, what: 'buy/rope/1' }, PeerCursor.myCursor);
    deal('nobody');
    deal(floor.piece('G').sceneKey);
    party.obey(floor.run, { doing: 'inspire', who: 'nobody' }, PeerCursor.myCursor);
    expect(trade).not.toHaveBeenCalled();
    deal(floor.piece('a').sceneKey);
    expect(trade.mock.calls.map(([, { piece }, what]) => [piece.name, what])).toEqual([['a', 'buy/rope/1']]);
  });

  describe('one sent off to another plane', () => {
    async function sent(more: Partial<EffectOn> = {}): Promise<LittleFloor> {
      const floor = littleFloor(['abc..#G']);
      await TestBed.inject(AdventureBoardService).prepare(floor.run);
      const gone = { gone: true, effects: [{ name: 'gone', from: 'G', ...more }] };
      floor.run.fighters = JSON.stringify({ [floor.piece('a').sceneKey]: gone });
      return floor;
    }
    const keptOf = ({ run, piece }: LittleFloor) => readFightersKept(run.fighters)[piece('a').sceneKey];
    const recall = (floor: LittleFloor, who = 'a') =>
      party.obey(floor.run, { doing: 'recall', who: floor.piece(who).sceneKey }, PeerCursor.myCursor);

    it('is called back by whoever leads the adventure, and shown to be', async () => {
      const floor = await sent();
      const adventure = TestBed.inject(AdventureRunService);
      expect(['a', 'b'].map((one) => adventure.isAway(floor.piece(one)))).toEqual([true, false]);
      recall(floor, 'b');
      expect(keptOf(floor).gone).toBe(true);
      recall(floor);
      expect([keptOf(floor)?.gone, keptOf(floor)?.effects ?? []]).toEqual([undefined, []]);
      expect(adventure.isAway(floor.piece('a'))).toBe(false);
      expect(said.join('')).toContain('戻');
    });

    it('is called back by nobody else', async () => {
      const floor = await sent();
      const adventure = TestBed.inject(AdventureRunService);
      vi.spyOn(adventure, 'mayLead').mockReturnValue(false);
      recall(floor);
      expect(keptOf(floor).gone).toBe(true);
    });

    it.each([
      ['rests there as the others do here', {}, true],
      ['rests nowhere where a spell imprisons it', { bound: { spell: 'imprisonment' } }, false],
    ])('%s', async (_told, more, isRested) => {
      const floor = await sent(more);
      const [away, other] = ['a', 'b'].map(floor.piece);
      for (const one of [away, other]) rulesFieldOf(one, 'hp')!.currentValue = 5;
      rest(floor, 'longRest');
      expect(hpOf(other)).toBeGreaterThan(5);
      expect(hpOf(away) > 5).toBe(isRested);
    });
  });

  it('has one see to a trap they stand by, and not while the foes are held', async () => {
    const floor = littleFloor(['a..']);
    floor.run.snares = JSON.stringify([{ id: 't0', kind: 'pit', tier: 0, cells: [1], known: true }]);
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    const see = () =>
      party.obey(floor.run, { doing: 'disarm', who: floor.piece('a').sceneKey, what: 't0' }, PeerCursor.myCursor);
    floor.run.paused = '1';
    see();
    expect(readRunSnares(floor.run.snares)[0].off).toBeUndefined();
    floor.run.paused = '';
    see();
    expect([readRunSnares(floor.run.snares)[0].off, said]).toEqual([true, ['aが罠「落とし穴」を外した']]);
  });

  it('has one cast what they know at the word of a seat that plays them, and not while the foes are held', async () => {
    const floor = littleFloor(['ab.']);
    floor.piece('a').rulesKey = writeRulesKey({ edition: '5.2.1', role: 'cleric', level: 5 });
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    rulesFieldOf(floor.piece('b'), 'hp')!.currentValue = 1;
    const order = { key: 'action/spell/cure-wounds/1', targets: [floor.piece('b').sceneKey] };
    const cast = (over = {}) =>
      party.obey(floor.run, { doing: 'cast', who: floor.piece('a').sceneKey, order, ...over }, PeerCursor.myCursor);
    floor.run.paused = '1';
    cast();
    floor.run.paused = '';
    cast({ order: undefined });
    cast({ order: { ...order, key: 'action/spell/cure-wounds/9' } });
    vi.spyOn(TestBed.inject(AdventureRunService), 'mayPlay').mockReturnValueOnce(false);
    cast();
    expect(hpOf(floor.piece('b'))).toBe(1);
    cast();
    expect(hpOf(floor.piece('b'))).toBeGreaterThan(1);
  });

  it('has one choose afresh at the word of a seat that plays them, and not while the foes are held', async () => {
    const floor = littleFloor(['ab.']);
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    const chosen = vi.spyOn(TestBed.inject(AdventureAfreshService), 'choose').mockImplementation(() => {});
    const who = floor.piece('a').sceneKey;
    const choose = () => party.obey(floor.run, { doing: 'choose', who, what: 'name/b' }, PeerCursor.myCursor);
    floor.run.paused = '1';
    choose();
    floor.run.paused = '';
    vi.spyOn(TestBed.inject(AdventureRunService), 'mayPlay').mockReturnValueOnce(false);
    choose();
    expect(chosen).not.toHaveBeenCalled();
    choose();
    expect(chosen.mock.calls.map(([, one, what]) => [one.fighter.id, what])).toEqual([[who, 'name/b']]);
  });

  it('has one light a keg some foe stands by, and not while the foes are held', async () => {
    const floor = littleFloor(['a....G*']);
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    const light = () =>
      party.obey(floor.run, { doing: 'light', who: floor.piece('a').sceneKey, what: 'k0' }, PeerCursor.myCursor);
    floor.run.paused = '1';
    light();
    expect(readRunSnares(floor.run.snares)[0].sprung).toBeUndefined();
    floor.run.paused = '';
    light();
    expect(readRunSnares(floor.run.snares)[0].sprung).toBe(1);
  });

  it('has one that is to rise be buried, or kept from it, at the word of a seat that may lead', async () => {
    const floor = littleFloor(['ab..']);
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    const who = floor.piece('a').sceneKey;
    const waking = { as: 'vampire-spawn', by: 'v', name: 'Bite', after: 0, isUnburied: true };
    const kept = () => readFightersKept(floor.run.fighters)[who];
    const lies = (): void => void (floor.run.fighters = JSON.stringify({ [who]: { dead: true, waking } }));
    const order = (doing: PartyDoing) => party.obey(floor.run, { doing, who }, PeerCursor.myCursor);
    lies();
    const mayLead = vi.spyOn(TestBed.inject(AdventureRunService), 'mayLead').mockReturnValue(false);
    for (const doing of ['bury', 'quell'] as const) order(doing);
    expect(kept()?.waking).toEqual(waking);
    mayLead.mockRestore();
    expect(TestBed.inject(AdventureRunService).risesAs(floor.piece('a'))).toBe('unburied');
    order('bury');
    const { isUnburied: _, ...buried } = waking;
    expect(kept()).toEqual({ dead: true, waking: { ...buried, after: 10 * 3600 } });
    expect(TestBed.inject(AdventureRunService).risesAs(floor.piece('a'))).toBe('due');
    floor.run.storyTime = JSON.stringify({ now: 12 * 3600 });
    order('bury');
    expect(kept()?.waking?.after).toBe(10 * 3600);
    order('quell');
    expect(kept()).toEqual({ dead: true });
    expect(TestBed.inject(AdventureRunService).risesAs(floor.piece('a'))).toBeNull();
  });

  it('does not rest in a fight, or for a seat that may not lead', async () => {
    const floor = await worn();
    const mayLead = vi.spyOn(TestBed.inject(AdventureRunService), 'mayLead').mockReturnValue(false);
    rest(floor, 'longRest');
    expect(hpOf(floor.piece('a'))).toBe(5);
    mayLead.mockRestore();

    const fighting = await floorInFight(['a.G']);
    rulesFieldOf(fighting.piece('a'), 'hp')!.currentValue = 5;
    rest(fighting, 'longRest');
    expect(hpOf(fighting.piece('a'))).toBe(5);
  });

  it('goes down the stairs for a seat that may say so, with no fight on and not after they all fell', async () => {
    const descent = TestBed.inject(AdventureDescentService);
    const descend = vi.spyOn(descent, 'descend').mockResolvedValue(true);
    const mayAsk = vi.spyOn(descent, 'mayAsk').mockReturnValue(false);
    const floor = await worn();
    rest(floor, 'descend');
    expect(descend).not.toHaveBeenCalled();
    mayAsk.mockReturnValue(true);
    floor.run.over = 'lost';
    rest(floor, 'descend');
    rest(floor, 'longRest');
    expect([descend.mock.calls.length, hpOf(floor.piece('a'))]).toEqual([0, 5]);
    floor.run.over = 'won';
    rest(floor, 'descend');
    expect(descend.mock.calls).toEqual([[floor.run]]);

    descend.mockClear();
    rest(await floorInFight(['a.G']), 'descend');
    expect(descend).not.toHaveBeenCalled();
  });

  describe('going quietly', () => {
    const go = ({ run }: LittleFloor, doing: PartyDoing, who = 'a', floor = run) =>
      party.obey(floor, { doing, who }, PeerCursor.myCursor);
    const keptOf = ({ run, piece }: LittleFloor, letter = 'a') =>
      readFightersKept(run.fighters)[piece(letter).sceneKey];

    it('rolls once for it, for the worse in armour that clanks, and goes by that until a rest', async () => {
      const faces = [0.9, 0.4, 0.95, 0.95];
      TestBed.inject(AdventureFightService).draw = () => faces.shift()!;
      const shown = vi.spyOn(TestBed.inject(AdventureRollsService), 'test').mockReturnValue(1);
      const floor = await worn();
      const { piece } = floor;
      go(floor, 'sneak', piece('c').sceneKey);
      expect(keptOf(floor, 'c')).toMatchObject({ hidden: 10, crept: 10 });
      expect(said).toEqual(['cは隠れて進みます（隠密 10）']);
      expect(shown.mock.calls.map(([, rolled]) => rolled.map(({ to, total }) => [to, total]))).toEqual([
        [['hide', 10]],
      ]);
      expect(piece('c').buffs.find('隠れている')?.currentValue).toBe('隠密 10');

      go(floor, 'sneak', piece('c').sceneKey);
      expect(said).toHaveLength(1);
      go(floor, 'walkOpenly', piece('c').sceneKey);
      expect(keptOf(floor, 'c')).toMatchObject({ crept: 10 });
      expect(keptOf(floor, 'c').hidden).toBeUndefined();
      expect(said.at(-1)).toBe('cは隠れるのをやめました');
      expect(piece('c').buffs.find('隠れている')).toBeFalsy();
      go(floor, 'sneak', piece('c').sceneKey);
      expect(keptOf(floor, 'c')).toMatchObject({ hidden: 10 });
      expect(shown.mock.calls.filter(([, rolled]) => rolled.length > 0)).toHaveLength(1);

      TestBed.inject(AdventureFightService).draw = () => 0.95;
      vi.spyOn(TestBed.inject(AdventureDeedsService), 'isAskable').mockReturnValue(false);
      rest(floor, 'shortRest');
      go(floor, 'sneak', piece('c').sceneKey);
      expect(keptOf(floor, 'c')).toMatchObject({ hidden: 21 });
    });

    it('is for those who are up, for those of the party alone, and for who may play them', async () => {
      const floor = await worn();
      go(floor, 'sneak', floor.piece('b').sceneKey);
      go(floor, 'sneak', floor.piece('G').sceneKey);
      go(floor, 'sneak', 'nobody');
      const mayPlay = vi.spyOn(TestBed.inject(AdventureRunService), 'mayPlay').mockReturnValue(false);
      go(floor, 'sneak', floor.piece('a').sceneKey);
      expect(said).toEqual([]);
      mayPlay.mockRestore();
      vi.spyOn(TestBed.inject(AdventureRunService), 'mayLead').mockReturnValue(false);
      go(floor, 'sneak', floor.piece('a').sceneKey);
      expect(said).toHaveLength(1);
    });
  });

  describe('striking first', () => {
    async function spied(): Promise<LittleFloor> {
      const floor = littleFloor(['a.........G#H']);
      await TestBed.inject(AdventureBoardService).prepare(floor.run);
      return floor;
    }
    const strike = ({ run }: LittleFloor, who?: string) =>
      party.obey(run, { doing: 'strikeFirst', ...(who ? { who } : {}) }, PeerCursor.myCursor);

    it('begins a fight with a band in sight that has not noticed the party, out of nowhere', async () => {
      const floor = await spied();
      strike(floor, 'G');
      expect(readRunFight(floor.run.fight)).toMatchObject({ bands: ['G'], ambush: true });
    });

    it('falls on nobody out of sight or roused, nor while the foes are held', async () => {
      const floor = await spied();
      strike(floor, 'H');
      strike(floor);
      floor.run.paused = '1';
      strike(floor, 'G');
      floor.run.paused = '';
      floor.run.bands = floor.run.bands.replace('"id":"G"', '"roused":true,"id":"G"');
      strike(floor, 'G');
      expect(floor.run.fight).toBe('');
    });

    it('is for a seat that may play one of the party who is up', async () => {
      const floor = littleFloor(['ab........G']);
      await TestBed.inject(AdventureBoardService).prepare(floor.run);
      vi.spyOn(TestBed.inject(AdventureRunService), 'mayPlay').mockImplementation((piece) => piece.name === 'a');
      const hp = rulesFieldOf(floor.piece('a'), 'hp')!;
      hp.currentValue = 0;
      strike(floor, 'G');
      expect(floor.run.fight).toBe('');
      hp.currentValue = 5;
      strike(floor, 'G');
      expect(floor.run.fight).not.toBe('');
    });
  });
});
