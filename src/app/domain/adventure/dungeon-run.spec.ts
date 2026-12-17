import { ObjectSerializer } from '@axe/core/sync/object-serializer';
import { ObjectStore } from '@axe/core/sync/object-store';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { readMarks, readRunBands, readRunFight } from '@axe/domain/adventure/run-records';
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
    run.parseAttributes(savedAttributes({ identifier: 'run-2', zone: '', floor: '', xp: '', bands: '' }));
    run.initialize();
    expect(run.identifier).toBe('run-2');
    expect([run.isPaused, run.heroes, run.experience, run.table, run.home]).toEqual([false, '', 0, null, null]);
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
    ]).toEqual([false, 0, [], null, null]);
  });
});
