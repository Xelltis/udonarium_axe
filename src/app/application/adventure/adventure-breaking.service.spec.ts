import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureBreakingService } from '@axe/application/adventure/adventure-breaking.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventurePartyService } from '@axe/application/adventure/adventure-party.service';
import { AdventureWallsService } from '@axe/application/adventure/adventure-walls.service';
import { breakingAtHand } from '@axe/application/adventure/breaking-at-hand';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectStore } from '@axe/core/sync/object-store';
import { keepStanding } from '@axe/domain/adventure/run-board';
import { readRunStanding, readRunWorn } from '@axe/domain/adventure/run-records';
import { readRunSnares } from '@axe/domain/adventure/run-snares';
import { readRunThings } from '@axe/domain/adventure/run-things';
import { readRunTime, ROUND_S } from '@axe/domain/adventure/run-time';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GROUND, groundIs } from '@axe/domain/rules5e/battle-ground';
import { fixtureIdOf } from '@axe/domain/rules5e/fixture-ids';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor, spendInspiration } from '@axe/testing/adventure-room';
import { rolls, rulesNames } from '@axe/testing/rules5e-fights';

describe('AdventureBreakingService', () => {
  let store: ObjectStore;
  let floor: LittleFloor;
  let said: string[];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    store = TestBed.inject(ObjectStore);
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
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

  async function laid(...rows: string[]): Promise<void> {
    floor = littleFloor(rows);
    spendInspiration(floor);
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
  }
  const board = () => TestBed.inject(AdventureBoardService).read(floor.run)!;
  const obey = (doing: 'burst' | 'batter', what: string, ...faces: (readonly [number, number])[]) => {
    TestBed.inject(AdventureFightService).draw = rolls(...faces);
    const who = floor.piece('a').sceneKey;
    TestBed.inject(AdventurePartyService).obey(floor.run, { doing, who, what }, PeerCursor.myCursor);
  };
  const stands = () => floor.doors.map((door) => store.get(door.identifier) === door);
  const things = () => readRunThings(floor.run.things).map(({ done }) => done);

  it('bursts a locked door off its hinges by strength, and lets it stand where that fails', async () => {
    await laid('a=.', '###');
    const [offered] = breakingAtHand(board().battle, [board().cast[0]]).filter(({ how }) => how === 'burst');
    expect(offered).toMatchObject({ what: 'door', id: fixtureIdOf('door', 1) });

    obey('burst', offered.id, [1, 20], [1, 20], [1, 20]);
    expect(stands()).toEqual([true]);
    obey('burst', offered.id, [20, 20]);
    expect(stands()).toEqual([false]);
    expect(readRunWorn(floor.run.worn)).toEqual({});
    expect(board().battle.locks ?? []).toEqual([]);
    expect(said).toHaveLength(2);
  });

  it('strikes a door to pieces in as long as that takes, with the wear of it kept in between', async () => {
    await laid('a=.', '###');
    const before = readRunTime(floor.run.storyTime)?.now ?? 0;
    obey('batter', fixtureIdOf('door', 1));

    expect(stands()).toEqual([false]);
    expect((readRunTime(floor.run.storyTime)?.now ?? 0) - before).toBeGreaterThan(ROUND_S);
  });

  it('leaves a pit open for good whose lid is struck to pieces', async () => {
    await laid('a..', '...');
    floor.run.snares = JSON.stringify([{ id: 't0', kind: 'pit', tier: 0, cells: [1], known: true }]);
    obey('batter', fixtureIdOf('lid', 't0'), ...Array.from({ length: 8 }, () => [20, 20] as const));

    expect([readRunSnares(floor.run.snares)[0].sprung, readRunWorn(floor.run.worn)]).toEqual([1, {}]);
  });

  it('has what is in a chest be had once it is struck to pieces, and a fight over', async () => {
    await laid('a$.');
    const id = breakingAtHand(board().battle, [board().cast[0]]).find(({ how }) => how === 'batter')!.id;
    const [chest] = board().battle.floor!.things();
    expect(id).toBe(fixtureIdOf('thing', `${chest.kind}:${chest.id}`));
    floor.run.worn = JSON.stringify({ [id]: 1_000 });
    const who = floor.piece('a').sceneKey;
    floor.run.fight = JSON.stringify({ round: 1, turn: who, order: [who] });
    TestBed.inject(AdventureBreakingService).settle(floor.run);
    expect(things()).toEqual([false]);

    floor.run.fight = '';
    TestBed.inject(AdventureBreakingService).settle(floor.run);
    expect([things(), readRunWorn(floor.run.worn)]).toEqual([[true], {}]);
  });

  it('has a section of a wall of stone left for good be struck to pieces, and its block with it', async () => {
    await laid('a...', '....', '....');
    const cells = [1, 5, 9];
    const sections = [
      { cells: [1, 5], hp: 12 },
      { cells: [9], hp: 180 },
    ];
    const wall = { key: 4, cells, form: 'panels', high: 10, sections };
    const stone = { spell: 'wall-of-stone', from: 'x', level: 5, dc: 15, bonus: 7, plus: 4, turns: 9, cells, wall };
    const offers = () => breakingAtHand(board().battle, [board().cast[0]]).filter(({ what }) => what === 'wall');
    floor.run.standing = JSON.stringify([stone]);
    expect(offers()).toEqual([]);
    floor.run.standing = JSON.stringify([{ ...stone, forGood: true }]);
    const now = board();
    TestBed.inject(AdventureWallsService).settle(now);
    keepStanding(floor.run, now.battle.standing);
    expect(floor.table.terrains).toHaveLength(2);

    const [offered, ...others] = offers();
    expect([offered, others]).toMatchObject([{ id: 'wall:wall-of-stone:4:0', how: 'batter' }, []]);
    obey('batter', offered.id);
    expect(floor.table.terrains).toHaveLength(1);
    expect(readRunStanding(floor.run.standing)[0].wall).toMatchObject({
      built: [1],
      sections: [{ hp: 0 }, { hp: 180 }],
    });
    expect(groundIs(board().battle.ground, 1, GROUND.solid)).toBe(false);
    expect(offers()).toEqual([]);
    expect(said.join()).toContain(rulesNames().spells['wall-of-stone']);
  });

  it('has nothing broken on a floor an older seat kept nothing of the wear of', async () => {
    await laid('a=.', '###');
    floor.run.worn = '';
    TestBed.inject(AdventureBreakingService).settle(floor.run);
    expect([stands(), readRunWorn(undefined), readRunWorn('{')]).toEqual([[true], {}, {}]);
  });
});
