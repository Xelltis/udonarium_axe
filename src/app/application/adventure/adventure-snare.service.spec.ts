import { existsSync, readdirSync } from 'node:fs';

import { TestBed } from '@angular/core/testing';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureFightService, HARM_SEEN_MS } from '@axe/application/adventure/adventure-fight.service';
import { AdventureSnareService, STRUGGLE_MS } from '@axe/application/adventure/adventure-snare.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectStore } from '@axe/core/sync/object-store';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import { readFightersKept, readRunFight } from '@axe/domain/adventure/run-records';
import { readRunSnares } from '@axe/domain/adventure/run-snares';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { SNARE_KINDS } from '@axe/domain/rules5e/snares';
import { holdOn } from '@axe/domain/rules5e/uses';
import { FloorPicture } from '@axe/domain/tabletop/floor-picture';
import { TerrainViewState } from '@axe/domain/tabletop/terrain';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';
import { rolls } from '@axe/testing/rules5e-fights';
import { seedKnowing } from '@axe/testing/wall-casters';

describe('AdventureSnareService', () => {
  let service: AdventureSnareService;
  let store: ObjectStore;
  let floor: LittleFloor;
  let said: string[];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    store = TestBed.inject(ObjectStore);
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    service = TestBed.inject(AdventureSnareService);
    said = [];
    vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockImplementation((_, text) => {
      said.push(decodeI18nMessage(text, TestBed.inject(TRANSLATE_FN)));
      return null;
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  async function laid(rows: string[], ...snares: object[]): Promise<void> {
    floor = littleFloor(rows);
    floor.run.snares = JSON.stringify(snares.map((one, nth) => ({ id: `t${nth}`, tier: 0, ...one })));
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    vi.useFakeTimers();
  }
  const board = (): AdventureBoard => TestBed.inject(AdventureBoardService).read(floor.run)!;
  const come = (...faces: (readonly [number, number])[]) => {
    TestBed.inject(AdventureFightService).draw = rolls(...faces);
  };
  const kept = () => readRunSnares(floor.run.snares);
  const hpOf = (letter: string) => Number(rulesFieldOf(floor.piece(letter), 'hp')!.currentValue);
  const one = (letter: string) => board().cast.find(({ piece }) => piece === floor.piece(letter))!;
  const marks = () =>
    floor.table.children.flatMap((child) =>
      child instanceof FloorPicture
        ? [[child.imageIdentifier.replace(/^.*\/|\.webp$/g, ''), child.location.x / 50, child.location.y / 50]]
        : []
    );

  it('has one go off under whoever came to stand on it, once, and the room told of it', async () => {
    await laid(['a..'], { kind: 'pit', cells: [0] });
    const before = hpOf('a');
    come([4, 6]);
    service.look(board());
    expect(before - hpOf('a')).toBe(4);
    expect(said).toEqual(['aが罠「落とし穴」にかかった、aに4ダメージ（打撃4）']);
    expect(kept()).toMatchObject([{ known: true, sprung: 1 }]);
    service.look(board());
    expect([before - hpOf('a'), said.length]).toEqual([4, 1]);
  });

  it('has a friend who sees it catch who falls into one by a spell, from a slot of theirs', async () => {
    floor = littleFloor(['ab.']);
    const seed = seedKnowing('feather-fall', 'wizard', 3);
    floor.piece('b').rulesKey = writeRulesKey({ edition: '5.2.1', role: 'wizard', level: 3, seed });
    floor.run.snares = JSON.stringify([{ id: 't0', kind: 'pit', tier: 0, cells: [0] }]);
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    vi.useFakeTimers();
    rulesFieldOf(floor.piece('a'), 'hp')!.currentValue = 2;
    service.look(board());
    expect([hpOf('a'), said]).toEqual([2, ['aが罠「落とし穴」にかかった\nbの羽の落下 → a']]);
    const { 'Heroic Inspiration': _, ...used } = readFightersKept(floor.run.fighters)[floor.piece('b').sceneKey].used!;
    expect(Object.values(used)).toEqual([1]);
  });

  it('has one that goes off again do so only for who comes onto it anew', async () => {
    await laid(['a..'], { kind: 'darts', cells: [0] });
    come([1, 3]);
    service.look(board());
    service.look(board());
    expect(kept()[0].sprung).toBe(1);
    floor.piece('a').location = { ...floor.piece('a').location, x: 100 };
    service.look(board());
    expect(kept()[0].last).toBeUndefined();
    floor.piece('a').location = { ...floor.piece('a').location, x: 0 };
    service.look(board());
    expect(kept()[0].sprung).toBe(2);
  });

  it('leaves alone one under a foe, one under somebody still carried, and one seen to', async () => {
    await laid(['aG.'], { kind: 'pit', cells: [1] }, { kind: 'pit', cells: [0] });
    PeerCursor.myCursor.carrying = floor.piece('a').sceneKey;
    service.look(board());
    PeerCursor.myCursor.carrying = '';
    floor.run.snares = floor.run.snares.replace('"id":"t1"', '"id":"t1","off":true');
    service.look(board());
    expect(said).toEqual([]);
  });

  it('has the party know of one in sight of somebody with an eye for it, and marks it on the floor', async () => {
    await laid(['a..', '...'], { kind: 'darts', cells: [1] });
    service.look(board());
    expect([kept()[0].known, said, marks()]).toEqual([undefined, [], []]);
    floor.run.snares = JSON.stringify([{ id: 't0', kind: 'statue', cells: [3], from: 1, tier: 0 }]);
    service.look(board());
    expect([kept()[0].known, said.splice(0), marks()]).toEqual([
      undefined,
      ['aが罠「火を吐く像」に気づいた（像に刻まれた小さな印）'],
      [],
    ]);
    floor.run.snares = JSON.stringify([{ id: 't0', kind: 'roof', cells: [1, 2, 4, 5], tier: 0 }]);
    service.look(board());
    expect([kept()[0].known, said]).toEqual([true, ['aが罠「崩れる天井」に気づいた（足もとの線）']]);
    expect(marks()).toEqual([['wire', 1, 0]]);
  });

  it('keeps the marks as the traps stand: the lid, the hole under it, and nothing once it was seen to', async () => {
    await laid(['a....'], { kind: 'spikes', cells: [2] }, { kind: 'darts', cells: [4] });
    const shown = (...how: object[]) => {
      floor.run.snares = JSON.stringify(kept().map((snare, nth) => ({ ...snare, ...how[nth] })));
      service.mark(board());
      return marks().sort();
    };
    expect(shown({}, {})).toEqual([]);
    expect(shown({ known: true }, { known: true })).toEqual([
      ['lid', 2, 0],
      ['plate', 4, 0],
    ]);
    const [lid] = floor.table.children.filter((child) => child instanceof FloorPicture);
    expect([(lid as FloorPicture).isLock, (lid as FloorPicture).name]).toEqual([true, '槍の落とし穴']);
    expect(shown({ sprung: 1 }, { sprung: 1 })).toEqual([
      ['plate', 4, 0],
      ['spikes', 2, 0],
    ]);
    expect(shown({}, { off: true })).toEqual([['spikes', 2, 0]]);
    expect(shown({}, { off: undefined, sprung: 3 })).toEqual([['spikes', 2, 0]]);
  });

  it('has a picture for every trap there is, as it lies and as it has gone off', async () => {
    const used = new Set<string>();
    for (const kind of SNARE_KINDS.filter((one) => one !== 'needle'))
      for (const sprung of [0, 1]) {
        const rolling = kind === 'stone' && sprung ? { at: 1, step: [1, 0], feet: 0, initiative: 9 } : undefined;
        await laid(['a...', '....'], { kind, cells: kind === 'keg' ? [] : [2], from: 2, known: true, sprung, rolling });
        service.mark(board());
        const pictures = floor.table.children.filter((child): child is FloorPicture => child instanceof FloorPicture);
        for (const { imageIdentifier } of pictures) used.add(imageIdentifier.replace('./assets/', 'src/assets/'));
        for (const object of store.getObjects(DungeonRun)) object.destroy();
      }
    expect([...used].filter((path) => !existsSync(path))).toEqual([]);
    expect([...used].map((path) => path.replace(/^.*\//, '')).sort()).toEqual(
      readdirSync('src/assets/images/snares').sort()
    );
  });

  it('holds one under a net until they get loose, which they try again and again', async () => {
    await laid(['a..'], { kind: 'net', cells: [0] });
    const [short, long] = [
      [2, 20],
      [19, 20],
    ] as const;
    come(short, short, long);
    service.look(board());
    expect(holdOn(one('a').fighter)).toBeTruthy();
    await vi.advanceTimersByTimeAsync(STRUGGLE_MS);
    expect(holdOn(one('a').fighter)).toBeTruthy();
    await vi.advanceTimersByTimeAsync(STRUGGLE_MS);
    expect(holdOn(one('a').fighter)).toBeFalsy();
    const { length } = said;
    await vi.advanceTimersByTimeAsync(STRUGGLE_MS * 3);
    expect(said).toHaveLength(length);
  });

  it('sees to one by whoever stands by it, and to none from farther off, unknown or under a net', async () => {
    await laid(['a..b'], { kind: 'pit', cells: [1], known: true }, { kind: 'pit', cells: [2] });
    const reaches = (letter: string, nth: number) =>
      service.waysTo(board(), board().battle.snares![nth], one(letter)).length > 0;
    expect([reaches('a', 0), reaches('b', 0), reaches('b', 1)]).toEqual([true, false, false]);
    service.seeTo(board(), one('b'), 't0');
    expect(said).toEqual([]);
    service.seeTo(board(), one('a'), 't0');
    expect([kept()[0].off, said]).toEqual([true, ['aが罠「落とし穴」を外した']]);
    expect(reaches('a', 0)).toBe(false);
  });

  it('has those it fells get up again by their friends, and the adventure lost with the last of them', async () => {
    await laid(['a.b'], { kind: 'pit', cells: [0] }, { kind: 'pit', cells: [2] });
    for (const letter of ['a', 'b']) rulesFieldOf(floor.piece(letter), 'hp')!.currentValue = 1;
    floor.piece('b').location = { ...floor.piece('b').location, x: 50 };
    come([6, 6]);
    service.look(board());
    expect([hpOf('a'), floor.run.isLost]).toEqual([0, false]);
    const { effects = [], saved, failed } = readFightersKept(floor.run.fighters)[floor.piece('a').sceneKey];
    expect([effects, saved ?? 0, failed ?? 0]).toEqual([[], 0, 0]);
    floor.piece('b').location = { ...floor.piece('b').location, x: 100 };
    come([6, 6]);
    service.look(board());
    expect([hpOf('b'), floor.run.isLost]).toEqual([0, true]);
  });

  describe('a keg of powder', () => {
    const low = () => (TestBed.inject(AdventureFightService).draw = () => 0.3);
    async function about(...rows: string[]): Promise<void> {
      floor = littleFloor(rows);
      await TestBed.inject(AdventureBoardService).prepare(floor.run);
      vi.useFakeTimers();
      low();
    }
    const light = (letter: string, id = 'k0') => service.light(board(), one(letter), id);
    const keg = () => floor.table.terrains.at(-1)!;

    it('goes up over the foes by it, lies there scorched and in pieces, and brings on a fight they did not see coming', async () => {
      await about('a.....G*..', '..........');
      const before = hpOf('G');
      light('a');
      expect([before - hpOf('G'), kept()[0].sprung]).toEqual([6, 1]);
      expect(said).toEqual([
        'aが火薬の樽に火をつけた\n火薬の樽が爆発した、Gは敏捷力セーヴ9で失敗（難易度12）、Gに6ダメージ（火6）',
      ]);
      await vi.advanceTimersByTimeAsync(0);
      expect([keg().modelIdentifier, keg().mode, marks()]).toEqual([
        'held aged_powderKeg_open',
        TerrainViewState.FLOOR,
        [['scorch', 6, -1]],
      ]);
      expect(floor.run.fight).toBe('');
      await vi.advanceTimersByTimeAsync(HARM_SEEN_MS);
      expect(readRunFight(floor.run.fight)).toMatchObject({ bands: ['G'], ambush: true });
    });

    it('is worth what they are where nobody is left of them, with no fight', async () => {
      await about('a.....G*');
      rulesFieldOf(floor.piece('G'), 'hp')!.currentValue = 5;
      light('a');
      await vi.advanceTimersByTimeAsync(HARM_SEEN_MS);
      expect([floor.run.fight, floor.run.xp]).toEqual(['', 50]);
      expect(said.at(-1)).toMatch(/^戦わずに敵の一団を倒しました\n経験点：1人50点/);
    });

    it('is lit only with a foe in sight by it, by somebody who can, and from where it is seen', async () => {
      await about('a.*....*G..#*H', '...........#..');
      light('a');
      light('a', 'k2');
      rulesFieldOf(floor.piece('a'), 'hp')!.currentValue = 0;
      light('a', 'k1');
      expect([said, kept().map(({ sprung }) => sprung)]).toEqual([[], [undefined, undefined, undefined]]);
      rulesFieldOf(floor.piece('a'), 'hp')!.currentValue = 10;
      light('a', 'k1');
      expect(kept().map(({ sprung }) => sprung)).toEqual([undefined, 1, undefined]);
    });

    it('is lit by nobody without hands', async () => {
      await about('a.....G*..', '..........');
      floor.piece('a').rulesKey = writeRulesKey({ edition: '5.2.1', monster: 'wolf' });
      await TestBed.inject(AdventureBoardService).prepare(floor.run);
      light('a');
      expect([said, kept().map(({ sprung }) => sprung)]).toEqual([[], [undefined]]);
    });

    it('ends the adventure where none of the party is left, and no fight follows', async () => {
      await about('a*G');
      rulesFieldOf(floor.piece('a'), 'hp')!.currentValue = 2;
      light('a');
      await vi.advanceTimersByTimeAsync(HARM_SEEN_MS);
      expect([floor.run.end, floor.run.fight]).toEqual(['lost', '']);
    });

    it('stands as it did until a fight has shown it go up', async () => {
      await about('a.....G*');
      TestBed.inject(AdventureFightService).begin(floor.run, ['G']);
      const fight = readRunFight(floor.run.fight)!;
      floor.run.snares = JSON.stringify([{ ...kept()[0], sprung: 1 }]);
      floor.run.fight = JSON.stringify({ ...fight, busy: true });
      service.mark(board());
      await vi.advanceTimersByTimeAsync(0);
      expect([keg().mode === TerrainViewState.FLOOR, marks()]).toEqual([false, []]);
      floor.run.fight = JSON.stringify({ ...fight, busy: false });
      service.mark(board());
      await vi.advanceTimersByTimeAsync(0);
      expect([keg().mode === TerrainViewState.FLOOR, marks().length]).toEqual([true, 1]);
    });
  });

  it('has foes it comes down on come at the party for it', async () => {
    await laid(['aG..'], { kind: 'roof', cells: [0, 1] });
    TestBed.inject(AdventureFightService).draw = () => 0.3;
    service.look(board());
    await vi.advanceTimersByTimeAsync(HARM_SEEN_MS);
    expect(readRunFight(floor.run.fight)).toMatchObject({ bands: ['G'], ambush: true });
  });

  it('has foes it comes down on held by it still as they do', async () => {
    await laid(['aG..'], { kind: 'net', cells: [0, 1] });
    floor.run.edition = '5.1';
    floor.piece('G').rulesKey = floor.piece('G').rulesKey.replace('goblin-warrior', 'goblin').replace('5.2.1', '5.1');
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    TestBed.inject(AdventureFightService).draw = () => 0.1;
    service.look(board());
    expect(readFightersKept(floor.run.fighters)[floor.piece('G').sceneKey].effects).toMatchObject([
      { condition: 'prone' },
      { condition: 'restrained' },
    ]);
  });

  it('has filth be waded into once for as long as somebody stands in it, and no fight for that', async () => {
    await laid(['ab..'], { kind: 'filth', cells: [0], known: true });
    const wading = floor.piece('a').sceneKey;
    come([20, 20], [20, 20]);
    service.look(board());
    expect([kept()[0].trod, said.length, floor.run.fight]).toEqual([[wading], 1, '']);
    service.look(board());
    expect(said).toHaveLength(1);
    floor.piece('a').location = { ...floor.piece('a').location, x: 100 };
    service.look(board());
    expect([kept()[0].trod, said.length]).toEqual([undefined, 1]);
    floor.piece('a').location = { ...floor.piece('a').location, x: 0 };
    service.look(board());
    expect([kept()[0].trod, said.length]).toEqual([[wading], 2]);
  });

  it('has everybody act by turns while a stone rolls or a face of stone draws one of them', async () => {
    const wide = ['..........', 'a.........', '..........'];
    await laid(wide, { kind: 'stone', cells: [10], from: 5 });
    come([1, 20]);
    service.look(board());
    expect(kept()[0].rolling).toBeDefined();
    expect(readRunFight(floor.run.fight)).toMatchObject({ bands: [] });
    floor.run.destroy();

    await laid(wide, { kind: 'maw', cells: [9], from: 9, draws: true });
    floor.run.edition = '5.1';
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    come([20, 20]);
    service.look(board());
    expect(floor.run.fight).toBe('');
    floor.run.fighters = '';
    come([1, 20]);
    service.look(board());
    expect(readFightersKept(floor.run.fighters)[floor.piece('a').sceneKey].effects).toMatchObject([{ pulled: 't0' }]);
    expect(readRunFight(floor.run.fight)).toMatchObject({ bands: [] });
  });

  it('tells of nobody the party does not see, of those a keg would catch', async () => {
    await laid(['a.G*H'], { kind: 'keg', cells: [], from: 3, known: true });
    const caught = (seen: readonly string[]) => {
      const about = { ...board(), seen: new Set(seen.map((letter) => floor.piece(letter).sceneKey)) };
      const [keg] = about.battle.snares!;
      return service.caughtBy(about, keg)?.foes.map(({ piece }) => piece.name);
    };
    expect([caught(['a', 'G']), caught(['a'])]).toEqual([['G'], undefined]);
  });

  it('leaves no clock running behind it', async () => {
    await laid(['a..'], { kind: 'net', cells: [0] });
    const before = vi.getTimerCount();
    come([2, 20], [2, 20]);
    service.look(board());
    expect(vi.getTimerCount()).toBeGreaterThan(before);
    TestBed.resetTestingModule();
    expect(vi.getTimerCount()).toBe(before);
  });
});
