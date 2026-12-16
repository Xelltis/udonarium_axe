import { TestBed } from '@angular/core/testing';
import { GameClockService } from '@axe/application/game-clock/game-clock.service';
import { GameObjectInventoryService } from '@axe/application/inventory/game-object-inventory.service';
import { ConcealmentService } from '@axe/application/tabletop/concealment.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { newSwitchAction } from '@axe/domain/tabletop/board-switch/switch-definition';
import { SwitchClock, SwitchTurn } from '@axe/domain/tabletop/board-switch/switch-effect-action';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { SwitchRoomActionsService } from '@axe/features/tabletop/board-switch/switch-room-actions.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('SwitchRoomActionsService', () => {
  let actions: SwitchRoomActionsService;
  let clock: GameClockService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    actions = TestBed.inject(SwitchRoomActionsService);
    clock = TestBed.inject(GameClockService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  const clockAction = (fields: Partial<SwitchClock>): SwitchClock => ({ ...newSwitchAction('clock'), ...fields });

  it('moves the clock on or back so many steps for whoever pressed the switch', () => {
    const moveBy = vi.spyOn(clock, 'moveBy').mockImplementation(() => {});

    actions.setClock(clockAction({ move: 'advance', steps: -3, period: 2, minutes: 600 }));

    expect(moveBy).toHaveBeenCalledWith(-3, { trusted: true });
  });

  it('sets the clock to a part of the day, or to a time of it, for whoever pressed the switch', () => {
    const setPeriod = vi.spyOn(clock, 'setPeriod').mockImplementation(() => {});
    const setMinutes = vi.spyOn(clock, 'setMinutes').mockImplementation(() => {});
    const moveBy = vi.spyOn(clock, 'moveBy');

    actions.setClock(clockAction({ move: 'period', steps: 4, period: 2, minutes: 600 }));
    expect(setPeriod).toHaveBeenCalledWith(2, { trusted: true });
    expect(setMinutes).not.toHaveBeenCalled();

    actions.setClock(clockAction({ move: 'minutes', steps: 4, period: 2, minutes: 600 }));
    expect(setMinutes).toHaveBeenCalledWith(600, { trusted: true });
    expect(setPeriod).toHaveBeenCalledTimes(1);
    expect(moveBy).not.toHaveBeenCalled();
  });

  describe('the turn order', () => {
    let notified: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      const table = new GameTable();
      table.initialize();
      TableSelecter.instance.viewTableIdentifier = table.identifier;
      notified = vi.spyOn(TestBed.inject(GameObjectInventoryService), 'notifyInventoryUpdate');
    });

    const turning = (fields: Partial<SwitchTurn>): SwitchTurn => ({ ...newSwitchAction('turn'), ...fields });

    function pieceOn(name: string, place = 'table', noTurn = true): GameCharacter {
      const piece = GameCharacter.create(name, 1, '');
      piece.location = { name: place, x: 0, y: 0 } as never;
      piece.noTurn = noTurn;
      return piece;
    }

    it('puts the pieces the same press set down in the turn order, and tells the inventory once', async () => {
      const goblins = [pieceOn('ゴブリン_1'), pieceOn('ゴブリン_2'), pieceOn('ゴブリン_3')];
      const left = pieceOn('ゴブリン');

      await actions.turn(turning({ who: 'made' }), null, goblins);

      expect(goblins.map((piece) => piece.noTurn)).toEqual([false, false, false]);
      expect(left.noTurn).toBe(true);
      expect(notified).toHaveBeenCalledTimes(1);
    });

    it("puts the presser's piece, or one named on the table though one of its name is out of sight, in the turn order", async () => {
      const hero = pieceOn('勇者');
      const goblin = pieceOn('ゴブリン');
      TestBed.inject(ConcealmentService).conceal(pieceOn('ゴブリン'));

      await actions.turn(turning({ who: 'presser' }), hero, []);
      await actions.turn(turning({ who: 'target', target: { identifier: '', name: 'ゴブリン' } }), null, []);

      expect(hero.noTurn).toBe(false);
      expect(goblin.noTurn).toBe(false);
    });

    it('puts in no piece out of sight, off the table or already in, and tells the inventory nothing then', async () => {
      const hidden = pieceOn('伏せたゴブリン');
      TestBed.inject(ConcealmentService).conceal(hidden);
      const kept = pieceOn('控えのゴブリン', 'graveyard');
      const already = pieceOn('勇者', 'table', false);

      await actions.turn(turning({ who: 'target', target: { identifier: hidden.identifier, name: '' } }), null, []);
      await actions.turn(turning({ who: 'made' }), null, [kept, already]);
      await actions.turn(turning({ who: 'presser' }), null, []);

      expect(hidden.noTurn).toBe(true);
      expect(kept.noTurn).toBe(true);
      expect(notified).not.toHaveBeenCalled();
    });

    it('moves the round on, asking the presser nothing, or passes the turn on, for whoever pressed it', async () => {
      const turns = TestBed.inject(TurnOrderService);
      const advance = vi.spyOn(turns, 'advanceRound').mockResolvedValue();
      const next = vi.spyOn(turns, 'next').mockImplementation(() => {});

      await actions.turn(turning({ move: 'round' }), null, []);
      expect(advance).toHaveBeenCalledExactlyOnceWith({ ask: false, trusted: true });
      expect(next).not.toHaveBeenCalled();

      await actions.turn(turning({ move: 'next' }), null, []);
      expect(next).toHaveBeenCalledExactlyOnceWith({ trusted: true });
    });
  });
});
