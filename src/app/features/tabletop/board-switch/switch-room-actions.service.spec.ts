import { TestBed } from '@angular/core/testing';
import { GameClockService } from '@axe/application/game-clock/game-clock.service';
import { newSwitchAction } from '@axe/domain/tabletop/board-switch/switch-definition';
import { SwitchClock } from '@axe/domain/tabletop/board-switch/switch-effect-action';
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

  afterEach(() => vi.restoreAllMocks());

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
});
