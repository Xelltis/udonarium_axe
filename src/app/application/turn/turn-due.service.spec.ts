import { TestBed } from '@angular/core/testing';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { TurnDueService } from '@axe/application/turn/turn-due.service';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { turnStartMark, TurnState } from '@axe/domain/tabletop/turn-state';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const HOUR = 60 * 60 * 1000;

describe('TurnDueService', () => {
  let due: TurnDueService;
  let piece: GameCharacter;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(1000 * HOUR);
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    PeerCursor.createMyCursor().role = PeerRole.GameMaster;
    due = TestBed.inject(TurnDueService);
    piece = GameCharacter.create('三島', 1, '');
  });
  afterEach(() => vi.useRealTimers());

  const begin = () => {
    const state = TurnState.instance;
    Object.assign(state, {
      phase: 'acting',
      round: 1,
      currentIdentifier: piece.identifier,
      turnStart: turnStartMark(piece.identifier, Date.now()),
    });
    TestBed.inject(ObjectChangeService).notifyChanged('TurnState');
    TestBed.tick();
  };

  it('says how much of the turn is left as time goes by, and that it is late once it is', () => {
    begin();
    expect(due.left()).toBeNull();
    due.give(3);
    TestBed.inject(ObjectChangeService).notifyChanged('TurnState');
    TestBed.tick();
    expect(due.left()).toEqual({ isOver: false, unit: 'hours', count: 3 });
    vi.advanceTimersByTime(HOUR + 60_000);
    expect(due.left()).toEqual({ isOver: false, unit: 'hours', count: 1 });
    expect(due.isLate()).toBe(false);
    vi.advanceTimersByTime(2 * HOUR);
    expect(due.isLate()).toBe(true);
    begin();
    expect(due.isLate()).toBe(false);
  });

  it('is given by whoever may take turns, and by nobody who watches', () => {
    PeerCursor.myCursor.role = PeerRole.Guest;
    due.give(24);
    expect(TurnState.instance.turnHours).toBe(0);
  });
});
