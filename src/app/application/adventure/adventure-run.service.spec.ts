import { TestBed } from '@angular/core/testing';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { readRunOptions } from '@axe/domain/adventure/run-records';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TurnState } from '@axe/domain/tabletop/turn-state';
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

  it('is leading a fight only while one goes on, on a seat that leads', () => {
    sitAs(PeerRole.GameMaster);
    const run = begun();
    expect(adventure.leadsFight()).toBe(false);
    run.fight = '{"order":[]}';
    TestBed.inject(ObjectChangeService).notifyChanged(run.identifier);
    expect([adventure.isFighting(), adventure.leadsFight()]).toEqual([true, true]);
    vi.restoreAllMocks();
    sitAs(PeerRole.Player, PeerRole.GameMaster);
    TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);
    expect([adventure.isFighting(), adventure.leadsFight()]).toEqual([true, false]);
  });

  it('tells whose turn it is while a fight goes on, and of nobody’s otherwise', () => {
    const run = begun();
    const turns = TurnState.instance;
    turns.currentIdentifier = 'somebody';
    expect(adventure.inTurn()).toBeNull();

    run.fight = '{"order":[]}';
    TestBed.inject(ObjectChangeService).notifyChanged(run.identifier);
    expect(adventure.inTurn()).toBe('somebody');

    turns.currentIdentifier = '';
    TestBed.inject(ObjectChangeService).notifyChanged(turns.identifier);
    expect(adventure.inTurn()).toBe('');
  });

  describe('who plays the turns of a piece', () => {
    let run: DungeonRun;
    let hero: GameCharacter;
    let foe: GameCharacter;

    beforeEach(() => {
      run = begun();
      [hero, foe] = ['hero', 'foe'].map((name) => {
        const piece = GameCharacter.create(name, 1, '');
        piece.sceneKey = name;
        return piece;
      });
      run.heroes = '["hero"]';
      run.bands = JSON.stringify([{ id: '0', room: 0, mood: 'guard', pieces: ['foe'] }]);
    });

    it('is set the one way or the other, a foe seeing to itself from the first and one of the party not', () => {
      sitAs(PeerRole.GameMaster);
      expect([adventure.handOn(hero), adventure.handOn(foe)]).toEqual([
        { isFoe: false, actsByItself: false },
        { isFoe: true, actsByItself: true },
      ]);
      adventure.setActsByItself(hero, true);
      adventure.setActsByItself(foe, false);
      expect([hero.autoPlay, foe.autoPlay]).toEqual(['1', '0']);
      adventure.setActsByItself(hero, false);
      adventure.setActsByItself(foe, true);
      expect([hero.autoPlay, foe.autoPlay]).toEqual(['', '']);
    });

    it('is not for a player to say of a foe while a game master is here, nor of a piece of no adventure', () => {
      sitAs(PeerRole.Player, PeerRole.GameMaster);
      expect(adventure.handOn(hero)).not.toBeNull();
      expect(adventure.handOn(foe)).toBeNull();
      adventure.setActsByItself(foe, false);
      expect(foe.autoPlay).toBe('');
      expect(adventure.handOn(GameCharacter.create('guest', 1, ''))).toBeNull();
      run.destroy();
      expect(adventure.handOn(hero)).toBeNull();
    });

    it('is nobody where they go by themselves, which any seat may know', () => {
      sitAs(PeerRole.Player, PeerRole.GameMaster);
      expect([hero, foe].map((piece) => adventure.goesByItself(piece))).toEqual([false, true]);
      [hero.autoPlay, foe.autoPlay] = ['1', '0'];
      expect([hero, foe].map((piece) => adventure.goesByItself(piece))).toEqual([true, false]);
      expect(adventure.goesByItself(GameCharacter.create('guest', 1, ''))).toBe(false);
    });

    it('is for a game master, and for a player only of the party where there is one', () => {
      sitAs(PeerRole.GameMaster);
      expect([adventure.mayPlay(hero), adventure.mayPlay(foe)]).toEqual([true, true]);
      expect(adventure.mayPlay(GameCharacter.create('guest', 1, ''))).toBe(false);
      vi.restoreAllMocks();
      sitAs(PeerRole.Player, PeerRole.GameMaster);
      expect([adventure.mayPlay(hero), adventure.mayPlay(foe)]).toEqual([true, false]);
      vi.restoreAllMocks();
      sitAs(PeerRole.Player, PeerRole.Player);
      expect([adventure.mayPlay(hero), adventure.mayPlay(foe)]).toEqual([true, true]);
      vi.restoreAllMocks();
      sitAs(PeerRole.Guest, PeerRole.Player);
      expect(adventure.mayPlay(foe)).toBe(false);
    });

    it('is for whoever holds the piece while they are here, and for anybody once they are not', () => {
      sitAs(PeerRole.Player, PeerRole.Player);
      const [me, other] = PeerCursor.linkedCursors();
      [me.userId, other.userId] = ['me', 'other'];
      hero.owner = 'other';
      expect([adventure.mayPlay(hero), adventure.mayPlay(hero, other)]).toEqual([false, true]);
      other.role = PeerRole.GameMaster;
      hero.owner = 'me';
      expect([adventure.mayPlay(hero), adventure.mayPlay(hero, other)]).toEqual([true, true]);
      hero.owner = 'gone';
      expect(adventure.mayPlay(hero)).toBe(true);
    });
  });
});
