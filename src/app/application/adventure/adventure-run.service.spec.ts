import { TestBed } from '@angular/core/testing';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { readRunOptions } from '@axe/domain/adventure/run-records';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('AdventureRunService', () => {
  let adventure: AdventureRunService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    PeerCursor.createMyCursor();
    const table = new GameTable();
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    adventure = TestBed.inject(AdventureRunService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  function begun(): DungeonRun {
    const run = new DungeonRun();
    run.initialize();
    return run;
  }

  function sitAs(role: PeerRole, ...others: PeerRole[]): void {
    actAs(role);
    const seated = others.map((other, index) => {
      const cursor = new PeerCursor(`other-${index}`);
      cursor.role = other;
      cursor.initialize();
      return cursor;
    });
    vi.spyOn(PeerCursor, 'linkedCursors').mockReturnValue([PeerCursor.myCursor, ...seated]);
  }

  function actAs(role: PeerRole): void {
    PeerCursor.myCursor.role = role;
    TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);
  }

  it('tells of the adventure as it begins, changes and ends', () => {
    expect(adventure.run()).toBeNull();
    const run = begun();
    expect(adventure.run()).toBe(run);

    run.paused = '1';
    expect(adventure.run()?.isPaused).toBe(true);

    run.destroy();
    expect(adventure.run()).toBeNull();
  });

  it('is led by the game master, and by a player only where none is here', () => {
    sitAs(PeerRole.GameMaster);
    expect(adventure.barred()).toBeNull();
  });

  it('bars a player with a game master about', () => {
    sitAs(PeerRole.Player, PeerRole.GameMaster);
    expect(adventure.barred()).toBe('master');
  });

  it('lets a player lead in a room without one, and bars whoever only watches', () => {
    sitAs(PeerRole.Player, PeerRole.Player);
    expect(adventure.barred()).toBeNull();
    actAs(PeerRole.Guest);
    expect(adventure.barred()).toBe('board');
  });

  it('changes what was chosen and stops what moves by itself, for the one who leads alone', () => {
    const run = begun();
    sitAs(PeerRole.Guest);
    adventure.change(run, { pace: 'instant' });
    adventure.pause(run, true);
    expect([readRunOptions(run.options).pace, run.isPaused]).toEqual(['plain', false]);

    actAs(PeerRole.GameMaster);
    adventure.change(run, { pace: 'instant' });
    adventure.pause(run, true);
    expect([readRunOptions(run.options).pace, run.isPaused]).toEqual(['instant', true]);

    adventure.pause(run, false);
    expect(run.isPaused).toBe(false);
  });
});
