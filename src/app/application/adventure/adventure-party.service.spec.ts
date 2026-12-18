import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureDescentService } from '@axe/application/adventure/adventure-descent.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventurePartyService } from '@axe/application/adventure/adventure-party.service';
import { AdventureRollsService } from '@axe/application/adventure/adventure-rolls.service';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { EffectCastService } from '@axe/application/effect/effect-cast.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import type { PartyDoing } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { readFightersKept, readRunFight } from '@axe/domain/adventure/run-records';
import { readRunSnares } from '@axe/domain/adventure/run-snares';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { createDefaultEffectPresets } from '@axe/domain/effect/builtin-effect-presets';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { ADVENTURE_PROVIDERS, floorInFight, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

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
    return floor;
  }

  const rest = ({ run }: LittleFloor, doing: PartyDoing) => party.obey(run, { doing }, PeerCursor.myCursor);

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
      expect(keptOf(floor, 'c')).toEqual({ crept: 10 });
      expect(said.at(-1)).toBe('cは隠れるのをやめました');
      expect(piece('c').buffs.find('隠れている')).toBeFalsy();
      go(floor, 'sneak', piece('c').sceneKey);
      expect(keptOf(floor, 'c')).toMatchObject({ hidden: 10 });
      expect(shown.mock.calls.filter(([, rolled]) => rolled.length > 0)).toHaveLength(1);

      TestBed.inject(AdventureFightService).draw = () => 0.95;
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
