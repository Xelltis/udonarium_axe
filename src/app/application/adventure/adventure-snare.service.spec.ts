import { existsSync, readdirSync } from 'node:fs';

import { TestBed } from '@angular/core/testing';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureSnareService, STRUGGLE_MS } from '@axe/application/adventure/adventure-snare.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectStore } from '@axe/core/sync/object-store';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { readFightersKept } from '@axe/domain/adventure/run-records';
import { readRunSnares } from '@axe/domain/adventure/run-snares';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { SNARE_KINDS } from '@axe/domain/rules5e/snares';
import { holdOn } from '@axe/domain/rules5e/uses';
import { FloorPicture } from '@axe/domain/tabletop/floor-picture';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';
import { rolls } from '@axe/testing/rules5e-fights';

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
    await laid(['a..', '...'], { kind: 'statue', cells: [1] });
    service.look(board());
    expect([kept()[0].known, said, marks()]).toEqual([undefined, [], []]);
    floor.run.snares = JSON.stringify([{ id: 't0', kind: 'roof', cells: [1, 2, 4, 5], tier: 0 }]);
    service.look(board());
    expect([kept()[0].known, said]).toEqual([true, ['aが罠「崩れる天井」に気づいた']]);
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
        await laid(['a...', '....'], { kind, cells: [2], known: true, sprung });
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
    come(short, short, short, long);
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
    const reaches = (letter: string, nth: number) => service.reaches(board(), board().battle.snares![nth], one(letter));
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
    expect([effects, saved, failed]).toEqual([[], undefined, undefined]);
    floor.piece('b').location = { ...floor.piece('b').location, x: 100 };
    come([6, 6]);
    service.look(board());
    expect([hpOf('b'), floor.run.isLost]).toEqual([0, true]);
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
