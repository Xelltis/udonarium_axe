import { TestBed } from '@angular/core/testing';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { partyOrder$ } from '@axe/core/event/domain-events';
import { Network } from '@axe/core/network/network';
import { ObjectStore } from '@axe/core/sync/object-store';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { readRunOptions, writeRunClaim } from '@axe/domain/adventure/run-records';
import { seatIdOf } from '@axe/domain/adventure/run-seat';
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

  it('is led by whichever seat asks on the same terms as this one', () => {
    sitAs(PeerRole.Player, PeerRole.GameMaster);
    const [me, master] = PeerCursor.linkedCursors();
    expect([me, master].map((seat) => adventure.mayLead(seat))).toEqual([false, true]);
    sitAs(PeerRole.Player);
    expect(adventure.mayLead()).toBe(true);
    actAs(PeerRole.Guest);
    expect(adventure.mayLead()).toBe(false);
  });

  it('asks whatever the party is to do of the seat that runs the adventure', () => {
    const send = vi.spyOn(Network.instance, 'send').mockImplementation(() => undefined);
    const asked: unknown[] = [];
    const unsub = partyOrder$.subscribe(({ from: _from, ...order }) => asked.push(order));
    adventure.ask('shortRest');
    const run = begun();
    run.claim = writeRunClaim({ seat: seatIdOf(PeerCursor.myCursor), count: 1 });
    adventure.ask('shortRest');
    adventure.ask('sneak', 'hero');
    adventure.ask('drink', 'hero', 'potion-of-healing');
    expect(asked).toEqual([
      { run: run.identifier, doing: 'shortRest' },
      { run: run.identifier, doing: 'sneak', who: 'hero' },
      { run: run.identifier, doing: 'drink', who: 'hero', what: 'potion-of-healing' },
    ]);
    run.claim = writeRunClaim({ seat: 'peer-b', count: 2 });
    send.mockClear();
    adventure.ask('longRest');
    unsub();
    expect(asked).toHaveLength(3);
    expect(send.mock.calls).toEqual([[expect.objectContaining({ eventName: 'PARTY_ORDER' }), 'peer-b']]);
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

  it('goes about a floor for as long as there is an adventure and no fight', () => {
    expect(adventure.isExploring()).toBe(false);
    const run = begun();
    expect(adventure.isExploring()).toBe(true);
    run.fight = '{"order":[]}';
    TestBed.inject(ObjectChangeService).notifyChanged(run.identifier);
    expect(adventure.isExploring()).toBe(false);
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

    it('says whether one of the party goes quietly, to whoever may say so of them and out of a fight alone', () => {
      sitAs(PeerRole.Player, PeerRole.GameMaster);
      expect([adventure.sneaks(hero), adventure.sneaks(foe)]).toEqual([false, null]);
      run.fighters = JSON.stringify({ hero: { hidden: 0 }, foe: { hidden: 9 } });
      expect([adventure.sneaks(hero), adventure.sneaks(foe)]).toEqual([true, null]);
      expect(adventure.sneaks(GameCharacter.create('guest', 1, ''))).toBeNull();
      hero.owner = 'other-user';
      PeerCursor.linkedCursors()[1].userId = 'other-user';
      expect(adventure.sneaks(hero)).toBeNull();
      hero.owner = '';
      run.fight = JSON.stringify({ bands: ['0'], order: ['hero', 'foe'] });
      TestBed.inject(ObjectChangeService).notifyChanged(run.identifier);
      expect(adventure.sneaks(hero)).toBeNull();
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

    it('is that of whoever has total control of it, whoever that one is', () => {
      sitAs(PeerRole.Player, PeerRole.GameMaster);
      expect([adventure.mayPlay(foe), adventure.handOn(foe)]).toEqual([false, null]);
      const gripped = [{ name: 'dominate-monster', from: 'hero', boon: { gripped: true } }];
      run.fighters = JSON.stringify({ foe: { effects: gripped } });
      expect([adventure.mayPlay(foe), adventure.goesByItself(foe)]).toEqual([true, false]);
      hero.autoPlay = '1';
      expect(adventure.goesByItself(foe)).toBe(true);
      adventure.setActsByItself(foe, false);
      expect([foe.autoPlay, hero.autoPlay]).toEqual(['', '1']);
    });

    it('is a hand for one that does what it was told in words, played by whoever would play it', () => {
      sitAs(PeerRole.GameMaster);
      run.fighters = JSON.stringify({
        foe: { effects: [{ name: 'suggestion', from: 'hero', boon: { worded: true } }] },
      });
      expect([adventure.mayPlay(foe), adventure.goesByItself(foe)]).toEqual([true, false]);
      vi.restoreAllMocks();
      sitAs(PeerRole.Player, PeerRole.GameMaster);
      expect(adventure.mayPlay(foe)).toBe(false);
    });

    it('may be given inspiration by whoever leads, being of the party, and not while somebody is asked', () => {
      sitAs(PeerRole.GameMaster);
      [hero, foe].forEach((piece) => (piece.rulesKey = '5.2.1/@fighter/1'));
      expect([hero, foe].map((piece) => adventure.mayInspire(piece))).toEqual([true, false]);
      hero.rulesKey = '5.2.1/wolf';
      expect(adventure.mayInspire(hero)).toBe(false);
      hero.rulesKey = '5.1/@fighter/1';
      expect(adventure.mayInspire(hero)).toBe(true);
      run.asks = '{}';
      TestBed.inject(ObjectChangeService).notifyChanged(run.identifier);
      expect(adventure.mayInspire(hero)).toBe(false);
      run.asks = '';
      TestBed.inject(ObjectChangeService).notifyChanged(run.identifier);
      sitAs(PeerRole.Player, PeerRole.GameMaster);
      expect(adventure.mayInspire(hero)).toBe(false);
    });

    it('may hand its inspiration on by the older rules to those of the party who have none', () => {
      sitAs(PeerRole.GameMaster);
      const other = GameCharacter.create('other', 1, '');
      other.sceneKey = 'other';
      run.heroes = '["hero","other"]';
      const has = { effects: [{ name: 'Inspiration', from: 'hero', boon: { inspires: true } }] };
      const keep = (kept: object): void => {
        run.fighters = JSON.stringify(kept);
        TestBed.inject(ObjectChangeService).notifyChanged(run.identifier);
      };
      const to = () => adventure.mayHandOnTo(hero).map(({ sceneKey }) => sceneKey);
      [hero, other, foe].forEach((piece) => (piece.rulesKey = '5.1/@fighter/1'));
      keep({});
      expect(to()).toEqual([]);
      keep({ hero: has });
      expect(to()).toEqual(['other']);
      keep({ hero: has, other: has });
      expect(to()).toEqual([]);
      keep({ hero: has });
      hero.rulesKey = '5.2.1/@fighter/1';
      expect(to()).toEqual([]);
      hero.rulesKey = '5.1/@fighter/1';
      vi.spyOn(adventure, 'mayPlay').mockReturnValue(false);
      expect(to()).toEqual([]);
    });

    it('is told what is to end the spell that imprisons it, to whoever leads and out of a fight alone', () => {
      sitAs(PeerRole.GameMaster);
      const shut = (words?: string) => [
        { name: 'imprisonment', from: 'hero', bound: { spell: 'imprisonment', words } },
      ];
      run.fighters = JSON.stringify({
        hero: { effects: shut() },
        foe: { gone: true, effects: shut('The moon falls') },
      });
      expect([hero, foe].map((piece) => adventure.imprisonedTill(piece))).toEqual(['', 'The moon falls']);
      expect(adventure.isAway(hero)).toBe(false);
      expect(adventure.imprisonedTill(GameCharacter.create('guest', 1, ''))).toBeNull();
      run.fight = JSON.stringify({ bands: ['0'], order: ['hero', 'foe'] });
      TestBed.inject(ObjectChangeService).notifyChanged(run.identifier);
      expect(adventure.imprisonedTill(foe)).toBeNull();
      run.fight = '';
      TestBed.inject(ObjectChangeService).notifyChanged(run.identifier);
      vi.restoreAllMocks();
      sitAs(PeerRole.Player, PeerRole.GameMaster);
      expect(adventure.imprisonedTill(foe)).toBeNull();
    });
  });
});
