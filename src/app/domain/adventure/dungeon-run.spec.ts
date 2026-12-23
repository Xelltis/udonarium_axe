import { ObjectSerializer } from '@axe/core/sync/object-serializer';
import { ObjectStore } from '@axe/core/sync/object-store';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { readRunBegan } from '@axe/domain/adventure/run-began';
import { readMarks, readRunBands, readRunFight } from '@axe/domain/adventure/run-records';
import { readRunSnares } from '@axe/domain/adventure/run-snares';
import { readRunTally } from '@axe/domain/adventure/run-tally';
import { readRunThings, stairsOf } from '@axe/domain/adventure/run-things';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ReloadCheck } from '@axe/domain/peer/reload-check';
import { Room } from '@axe/domain/peer/room';
import { piecesByKey } from '@axe/domain/scene/scene-cast';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { savedAttributes } from '@axe/testing/saved-attributes';
import { afterEach, describe, expect, it } from 'vitest';

describe('DungeonRun', () => {
  const store = ObjectStore.instance;

  afterEach(() => {
    for (const kind of [DungeonRun, GameTable, GameCharacter]) {
      for (const one of store.getObjects<DungeonRun | GameTable | GameCharacter>(kind)) one.destroy();
    }
    store.clearDeleteHistory();
  });

  function table(name: string): GameTable {
    const made = new GameTable();
    made.name = name;
    made.initialize();
    return made;
  }

  function begun(identifier: string, startedAt = 100): DungeonRun {
    const run = new DungeonRun(identifier);
    run.startedAt = startedAt;
    run.initialize();
    return run;
  }

  function loadRoom(inner: string): void {
    const reloadCheck = new ReloadCheck('ReloadCheck');
    reloadCheck.initialize();
    reloadCheck.reloadCheckStart(false);
    ObjectSerializer.instance.parseXml(`<room>${inner}</room>`);
  }

  it('is none where the room is on no adventure, and the first begun where it has two', () => {
    expect(DungeonRun.current()).toBeNull();
    const later = begun('a', 200);
    expect(DungeonRun.current()).toBe(later);
    const first = begun('b', 100);
    expect(DungeonRun.current()).toBe(first);
    const twin = begun('aa', 100);
    expect(DungeonRun.current()).toBe(twin);
  });

  it('comes back with the room under its own name, and finds its tables again by theirs', () => {
    const floor = table('大聖堂');
    const home = table('酒場');
    const run = begun('run-1');
    run.tableIdentifier = floor.identifier;
    run.homeIdentifier = home.identifier;
    run.zone = 'cathedral';
    run.floor = 3;
    run.seed = 4041;
    run.xp = 340;
    run.claim = '3:somebody';
    run.paused = '1';

    loadRoom(new Room().innerXml());

    const back = DungeonRun.current()!;
    expect(back === run).toBe(false);
    expect([back.identifier, back.zone, back.floor, back.seed, back.isPaused, back.experience]).toEqual([
      'run-1',
      'cathedral',
      3,
      4041,
      true,
      340,
    ]);
    expect(back.claim).toBe('');
    expect([back.table?.name, back.home?.name]).toEqual(['大聖堂', '酒場']);
    expect(back.table === floor).toBe(false);
  });

  it('comes back with what the party has done, how it ended, and where it was begun', () => {
    const run = begun('run-1');
    const tally = { foes: 7, bosses: 1, floors: 1, ms: 120_000 };
    const things = [{ id: 'stairs', kind: 'stairs', x: 4, y: 9, w: 1, h: 1, done: false }];
    const began = { zone: 'cathedral', floor: 1, heroes: [{ role: 'rogue', level: 2, name: '"影" & 風' }], own: ['x'] };
    run.tally = JSON.stringify(tally);
    run.things = JSON.stringify(things);
    run.began = JSON.stringify(began);
    const snares = [
      {
        id: 't0',
        kind: 'net',
        cells: [12, 13],
        tier: 1,
        look: [3, 18],
        known: true,
        sprung: 1,
        last: 'afoot',
        pored: [9, 2],
      },
    ];
    run.snares = JSON.stringify(snares);
    run.clock = 1_700_000_000_000;
    run.over = 'won';

    loadRoom(new Room().innerXml());

    const back = DungeonRun.current()!;
    expect([back.end, back.isLost, Number(back.clock)]).toEqual(['won', false, 1_700_000_000_000]);
    expect([readRunTally(back.tally), readRunThings(back.things), readRunBegan(back.began)]).toEqual([
      tally,
      things,
      began,
    ]);
    expect(readRunSnares(back.snares)).toEqual(snares);
  });

  it('still points at its pieces once the room is read back', () => {
    const run = begun('run-1');
    run.heroes = '["hero-1"]';
    const written = run.toXml();
    run.destroy();

    loadRoom(`<character sceneKey="hero-1"></character>${written}`);

    const [hero] = readMarks(DungeonRun.current()!.heroes);
    expect(piecesByKey(store.getObjects<GameCharacter>(GameCharacter)).get(hero)).toBeDefined();
  });

  it('leaves the room that is loaded over it, and is none in a room saved before there were any', () => {
    begun('run-1');
    loadRoom('<game-table name="村"></game-table>');
    expect(DungeonRun.current()).toBeNull();
  });

  it('finds no table by a name that two of them go by, or by no name', () => {
    table('床');
    table('床');
    const run = begun('run-1');
    expect(run.table).toBeNull();
    run.tableName = '床';
    expect(run.table).toBeNull();
  });

  it('reads fields that are missing or empty as saying nothing', () => {
    const run = new DungeonRun();
    run.parseAttributes(
      savedAttributes({
        identifier: 'run-2',
        zone: '',
        floor: '',
        xp: '',
        bands: '',
        things: '',
        snares: '',
        tally: '',
        clock: '',
        over: '',
        began: '',
      })
    );
    run.initialize();
    expect(run.identifier).toBe('run-2');
    expect([run.isPaused, run.heroes, run.experience, run.table, run.home]).toEqual([false, '', 0, null, null]);
    expect([run.end, run.isLost, stairsOf(run.things), readRunTally(run.tally).ms]).toEqual([null, false, null, 0]);
    expect(readRunBegan(run.began).floor).toBe(1);
    expect(readRunSnares(run.snares)).toEqual([]);
    expect(DungeonRun.current()).toBe(run);
  });

  it('keeps what a later version wrote of it, for an older one to write back', () => {
    loadRoom('<dungeon-run identifier="run-3" laterField="kept"></dungeon-run>');
    expect(new Room().innerXml()).toMatch(/<dungeon-run [^>]*laterField="kept"/);
  });

  it('reads what an older seat sends without some of its fields as saying nothing', () => {
    const run = begun('run-4');
    run.paused = '1';
    const {
      paused: _paused,
      bands: _bands,
      fight: _fight,
      xp: _xp,
      over: _over,
      tally: _tally,
      things: _things,
      snares: _snares,
      began: _began,
      clock: _clock,
      ...older
    } = run.toContext().syncData as Record<string, unknown>;
    const other = new DungeonRun('run-5');
    other.apply({ ...other.toContext(), majorVersion: 2, syncData: older });
    expect([
      other.isPaused,
      other.experience,
      readRunBands(other.bands),
      readRunFight(other.fight),
      other.table,
      other.end,
      readRunThings(other.things),
      readRunSnares(other.snares),
    ]).toEqual([false, 0, [], null, null, null, [], []]);
  });
});
