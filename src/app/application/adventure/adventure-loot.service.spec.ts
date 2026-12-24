import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventurePartyService } from '@axe/application/adventure/adventure-party.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { BundledModelIntakeService } from '@axe/application/tabletop/bundled-model-intake.service';
import type { PieceWordEvent } from '@axe/core/event/domain-events';
import { Network } from '@axe/core/network/network';
import { ObjectStore } from '@axe/core/sync/object-store';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import { readRunPouch } from '@axe/domain/adventure/run-pouch';
import { changeRunOptions, readRunBands, readRunFight } from '@axe/domain/adventure/run-records';
import { readRunSnares } from '@axe/domain/adventure/run-snares';
import { type Surprise, surpriseIn } from '@axe/domain/adventure/run-surprise';
import { type OpenedKind, readRunThings } from '@axe/domain/adventure/run-things';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { storesOf } from '@axe/domain/rules5e/magic-items';
import { terrainBlocksMovement } from '@axe/domain/tabletop/move/blocked-cells';
import { Terrain, TerrainViewState } from '@axe/domain/tabletop/terrain';
import {
  ADVENTURE_PROVIDERS,
  floorInFight,
  type LittleFloor,
  littleFloor,
  piecesOf,
} from '@axe/testing/adventure-room';
import { rolls } from '@axe/testing/rules5e-fights';

describe('AdventureLootService', () => {
  let party: AdventurePartyService;
  let store: ObjectStore;
  let said: string[];
  let words: string[];
  let lengths: number[];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    store = TestBed.inject(ObjectStore);
    party = TestBed.inject(AdventurePartyService);
    [said, words, lengths] = [[], [], []];
    const read = (text: string): string => decodeI18nMessage(text, TestBed.inject(TRANSLATE_FN));
    vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockImplementation((_, text) => {
      said.push(read(text));
      return null;
    });
    vi.spyOn(Network.instance, 'send').mockImplementation((message) => {
      const { eventName, data } = message as { eventName: string; data: PieceWordEvent };
      if (eventName !== 'PIECE_WORD') return;
      words.push(read(data.word));
      lengths.push(data.word.length);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  async function laid(...rows: string[]): Promise<LittleFloor> {
    const floor = littleFloor(rows);
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    return floor;
  }

  const open = ({ run, piece }: LittleFloor, letter: string, what: string, seat = PeerCursor.myCursor) =>
    party.obey(run, { doing: 'open', who: piece(letter).sceneKey, what }, seat);
  const opened = ({ run }: LittleFloor) => readRunThings(run.things).map(({ done }) => done);

  it('has one beside a chest open it, the party have what is in it, and the room told of it', async () => {
    const floor = await laid('a$.');
    open(floor, 'a', 't0');

    const { gold, items } = readRunPouch(floor.run.pouch);
    expect(opened(floor)).toEqual([true]);
    expect(gold).toBeGreaterThan(0);
    expect(said).toHaveLength(1);
    expect(said[0].startsWith(`aが宝箱を開けました。見つけた物：金貨${gold}枚`)).toBe(true);
    expect(said[0].split('、').length).toBe(1 + Object.keys(items).length);
    expect(words).toEqual([said[0].split('枚、')[1]]);
  });

  it('says so of one with nothing in it', async () => {
    const floor = await laid('a%.');
    floor.run.seed = 1;
    open(floor, 'a', 't0');
    expect(readRunPouch(floor.run.pouch)).toMatchObject({ gold: 0, items: {}, worn: {} });
    expect([said, words]).toEqual([['aが樽を壊しました。中には何もありませんでした'], ['空っぽ']]);
  });

  it('leaves nobody knowing what is magic in it, but a scroll somebody of the party up on their feet could read', async () => {
    const floor = await laid('a$b');
    floor.run.options = changeRunOptions('', { treasure: 'much', traps: 0 });
    /** What some chests hold, but for the gold. */
    const heldIn = (): string[] =>
      Array.from({ length: 20 }, (_, seed) => {
        floor.run.seed = seed + 1;
        floor.run.pouch = '';
        floor.run.things = floor.run.things.replace('"done":true', '"done":false');
        open(floor, 'a', 't0');
        return Object.keys(readRunPouch(floor.run.pouch).items);
      }).flat();
    const known = (ids: readonly string[]): string[] => ids.filter((id) => !id.startsWith('?'));
    expect(known(heldIn())).toEqual([]);

    floor.piece('b').rulesKey = writeRulesKey({ edition: '5.2.1', role: 'wizard', level: 1 });
    const read = known(heldIn());
    expect(read.length).toBeGreaterThan(0);
    expect(read.filter((id) => !id.startsWith('spell-scroll/'))).toEqual([]);
    rulesFieldOf(floor.piece('b'), 'hp')!.currentValue = 0;
    expect(known(heldIn())).toEqual([]);
  });

  it('has what is found with only some of its charges have those, and everything else be as good as new', async () => {
    const floor = await laid('a$');
    floor.run.options = changeRunOptions('', { treasure: 'much', traps: 0 });
    floor.piece('a').rulesKey = writeRulesKey({ edition: '5.2.1', role: 'fighter', level: 20 });
    floor.run.floor = 14;
    const kept: string[] = [];
    for (let seed = 150; seed <= 550 && kept.length < 1; seed++) {
      floor.run.seed = seed;
      floor.run.pouch = '';
      floor.run.things = floor.run.things.replace('"done":true', '"done":false');
      open(floor, 'a', 't0');
      kept.push(...Object.keys(readRunPouch(floor.run.pouch).kept ?? {}));
    }
    const draws = (id: string): boolean =>
      [...storesOf(id, '5.2.1').values()].some((store) => store.found !== undefined);
    expect(kept.length).toBeGreaterThan(0);
    expect(kept.filter((id) => !draws(id))).toEqual([]);
  });

  it('tells of what is in the fullest of chests in no more words than may be shown over a piece', async () => {
    const floor = await laid('a$b');
    floor.piece('b').rulesKey = writeRulesKey({ edition: '5.2.1', role: 'wizard', level: 1 });
    floor.run.options = changeRunOptions('', { treasure: 'much', traps: 0 });
    for (let seed = 1; seed <= 60; seed++) {
      floor.run.seed = seed;
      floor.run.pouch = '';
      floor.run.things = floor.run.things.replace('"done":true', '"done":false');
      open(floor, 'a', 't0');
    }
    expect(words.filter((word) => word.split('、').length > 2)).not.toEqual([]);
    expect(Math.max(...lengths)).toBeLessThanOrEqual(400);
  });

  describe('as what it is opened from looks', () => {
    /** The block of the first thing of a floor, standing as a model as the furniture of a place does. */
    function modelled({ table }: LittleFloor): Terrain {
      const [block] = table.terrains as Terrain[];
      block.modelIdentifier = 'shut';
      return block;
    }

    it('leaves a chest standing open, in the way as it was', async () => {
      const floor = await laid('a$.');
      const block = modelled(floor);
      open(floor, 'a', 't0');
      await vi.waitFor(() => expect(block.modelIdentifier).toBe('held aged_treasureChest_open'));
      expect([block.height, block.mode]).toEqual([0.65, TerrainViewState.ALL]);
    });

    it('leaves a barrel broken on the floor, to be walked over', async () => {
      const floor = await laid('a%.');
      const block = modelled(floor);
      open(floor, 'a', 't0');
      await vi.waitFor(() => expect(block.modelIdentifier).toBe('held aged_barrel_open'));
      expect([block.height, terrainBlocksMovement(block)]).toEqual([0.29, false]);
    });

    it('leaves it as it was where its look cannot be read', async () => {
      const asked = vi.spyOn(TestBed.inject(BundledModelIntakeService), 'identifierOf').mockResolvedValue('');
      const floor = await laid('a%.');
      const block = modelled(floor);
      open(floor, 'a', 't0');
      await turn();
      expect(asked).toHaveBeenCalledTimes(1);
      expect([block.modelIdentifier, block.mode]).toEqual(['shut', TerrainViewState.ALL]);
    });

    it('leaves one that stands as no model as it was', async () => {
      const floor = await laid('a%.');
      open(floor, 'a', 't0');
      await turn();
      const [block] = floor.table.terrains as Terrain[];
      expect([opened(floor), block.modelIdentifier, block.mode]).toEqual([[true], '', TerrainViewState.ALL]);
    });

    it('changes nothing of one that is gone by the time its look is read', async () => {
      const floor = await laid('a%.');
      const block = modelled(floor);
      open(floor, 'a', 't0');
      block.destroy();
      await turn();
      expect([opened(floor), block.modelIdentifier]).toEqual([[true], 'shut']);
    });

    const turn = (): Promise<void> => new Promise((resolve) => setTimeout(resolve));
  });

  it('opens nothing twice, nor what nobody named is near enough to, up for or there to', async () => {
    const floor = await laid('a$.b.%', '......');
    open(floor, 'a', 't1');
    open(floor, 'b', 't0');
    open(floor, 'a', 'what');
    rulesFieldOf(floor.piece('a'), 'hp')!.currentValue = 0;
    open(floor, 'a', 't0');
    expect([opened(floor), said]).toEqual([[false, false], []]);

    rulesFieldOf(floor.piece('a'), 'hp')!.currentValue = 9;
    open(floor, 'a', 't0');
    const { pouch } = floor.run;
    open(floor, 'a', 't0');
    expect([opened(floor), floor.run.pouch === pouch, said.length]).toEqual([[true, false], true, 1]);
  });

  it('opens a chest and pulls a lever by nobody without hands, who may drink of a spring all the same', async () => {
    const floor = await laid('a$.b~.c!', '........');
    for (const letter of ['a', 'b', 'c'])
      floor.piece(letter).rulesKey = writeRulesKey({ edition: '5.2.1', monster: 'wolf' });
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    rulesFieldOf(floor.piece('b'), 'hp')!.currentValue = 2;
    open(floor, 'a', 't0');
    open(floor, 'b', 't1');
    open(floor, 'c', 't2');
    expect(opened(floor)).toEqual([false, true, false]);
  });

  it('opens nothing through a wall, and nothing whose block is gone', async () => {
    const floor = await laid('a#.', '#$.', '...');
    for (const block of floor.table.terrains) if (block instanceof Terrain) block.blocksSight = block.name === '壁';
    open(floor, 'a', 't0');
    expect(opened(floor)).toEqual([false]);
    for (const block of floor.table.terrains) if (block.name === '壁') block.destroy();
    open(floor, 'a', 't0');
    expect(opened(floor)).toEqual([true]);

    floor.run.destroy();
    const other = await laid('a$.');
    other.table.terrains[0].destroy();
    open(other, 'a', 't0');
    expect(opened(other)).toEqual([false]);
  });

  describe('with something waiting in it', () => {
    /** Lays a floor whose one thing to open is of a kind, with a seed that has something wait in it. */
    async function waiting(kind: OpenedKind, what: Surprise, level: number, ...rows: string[]): Promise<LittleFloor> {
      const floor = await laid(...rows);
      floor.run.things = floor.run.things.replace('treasureChest', kind);
      const party = [...rows.join('')].filter((letter) => /[a-z]/.test(letter));
      for (const letter of party)
        floor.piece(letter).rulesKey = writeRulesKey({ edition: '5.2.1', role: 'rogue', level });
      const asked = {
        thing: { id: 't0', kind },
        floor: 1,
        traps: 2,
        edition: '5.2.1' as const,
        levels: party.map(() => level),
      };
      floor.run.seed = Array.from({ length: 999 }, (_, at) => at).find(
        (seed) => surpriseIn({ ...asked, seed }) === what
      )!;
      TestBed.inject(AdventureFightService).draw = () => 0.5;
      return floor;
    }
    const lurking = (run: DungeonRun) => {
      const band = readRunBands(run.bands).find(({ id }) => id === 'in-t0');
      return band?.pieces.length ? piecesOf(band.pieces) : [];
    };

    it('has a needle seen to by one who notices it, and what is in it is theirs all the same', async () => {
      const floor = await waiting('treasureChest', 'needle', 1, 'a$.');
      TestBed.inject(AdventureFightService).draw = rolls([12, 20], [1, 20], [1, 20], [1, 20], [10, 20], [10, 20]);
      open(floor, 'a', 't0');
      expect(said[0]).toBe('aが罠「毒針」に気づいた\naが罠「毒針」を17で外した（難易度15）');
      expect(said[1].startsWith('aが宝箱を開けました。見つけた物：')).toBe(true);
      expect(readRunPouch(floor.run.pouch).gold).toBeGreaterThan(0);
      expect(readRunSnares(floor.run.snares)).toEqual([]);
    });

    it('sticks it in one who does not, who has what is in it too', async () => {
      const floor = await waiting('treasureChest', 'needle', 1, 'a$.');
      floor.piece('a').rulesKey = writeRulesKey({ edition: '5.2.1', role: 'wizard', level: 1 });
      const hp = () => Number(rulesFieldOf(floor.piece('a'), 'hp')!.currentValue);
      const before = hp();
      open(floor, 'a', 't0');
      expect(hp()).toBeLessThan(before);
      expect(said[0].startsWith('aが罠「毒針」にかかった')).toBe(true);
      expect(readRunPouch(floor.run.pouch).gold).toBeGreaterThan(0);
    });

    it('has the dead of a coffin rise beside it, numbered on from those of their kind, and the fight begin', async () => {
      const floor = await waiting('sarcophagus', 'ambush', 1, 'a$b.#S', 'c.d.#T', '....#U');
      const before = ['S', 'T', 'U'].map(floor.piece);
      ['skeleton', 'zombie', 'shadow'].forEach((monster, nth) => {
        before[nth].rulesKey = writeRulesKey({ edition: '5.2.1', monster });
      });
      open(floor, 'a', 't0');
      const risen = lurking(floor.run);
      expect([risen.length > 0, risen.filter(({ name }) => !/ [23]$/.test(name))]).toEqual([true, []]);
      expect(readRunFight(floor.run.fight)).toMatchObject({ bands: ['in-t0'], ambush: false, sprung: true });
      const spots = [...risen, ...['a', 'b', 'c', 'd'].map(floor.piece)].map((piece) => floor.standing(piece).join());
      expect(new Set(spots).size).toBe(risen.length + 4);
      expect(spots).not.toContain('1,0');
      expect(risen.every(({ isNpc, sceneKey }) => isNpc && sceneKey !== '')).toBe(true);
      expect(said.some((line) => line.startsWith('石棺から'))).toBe(true);
      expect(opened(floor)).toEqual([true]);
      expect(readRunPouch(floor.run.pouch).gold).toBeGreaterThan(0);
    });

    it('has a chest that was none of it bite, with nothing to be had but the fight', async () => {
      const floor = await waiting('treasureChest', 'ambush', 4, 'a$..');
      floor.run.heroes = JSON.stringify([floor.piece('a').sceneKey]);
      open(floor, 'a', 't0');
      expect(lurking(floor.run).map((piece) => [piece.name, ...floor.standing(piece)])).toEqual([['ミミック', 1, 0]]);
      expect(floor.table.terrains).toEqual([]);
      expect(readRunFight(floor.run.fight)?.bands).toEqual(['in-t0']);
      expect(said.filter((line) => line.startsWith('宝箱の正体'))).toEqual(['宝箱の正体はミミックでした']);
      expect(readRunPouch(floor.run.pouch)).toMatchObject({ gold: 0, items: {}, worn: {} });
      expect(opened(floor)).toEqual([true]);
    });

    it('has nothing wait in anything on a floor asked to have no traps', async () => {
      const floor = await waiting('sarcophagus', 'ambush', 1, 'a$...', '.....');
      floor.run.options = changeRunOptions('', { traps: 0 });
      open(floor, 'a', 't0');
      expect([lurking(floor.run), floor.run.fight]).toEqual([[], '']);
    });
  });

  it('opens nothing for a seat that may not play who is to, while the foes are held, and in a fight', async () => {
    const floor = await laid('a$.');
    const guest = new PeerCursor();
    guest.role = PeerRole.Guest;
    open(floor, 'a', 't0', guest);
    floor.run.paused = '1';
    open(floor, 'a', 't0');
    expect(opened(floor)).toEqual([false]);

    floor.run.destroy();
    const fight = await floorInFight(['a$G']);
    open(fight, 'a', 't0');
    expect(opened(fight)).toEqual([false]);
  });
});
