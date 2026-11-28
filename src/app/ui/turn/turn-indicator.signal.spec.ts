import { TestBed } from '@angular/core/testing';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { turnIndicatorSignal } from '@axe/ui/turn/turn-indicator.signal';

describe('turnIndicatorSignal', () => {
  let turnOrder: TurnOrderService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    turnOrder = TestBed.inject(TurnOrderService);
    vi.spyOn(turnOrder, 'phase', 'get').mockReturnValue('roundStart');
    vi.spyOn(turnOrder, 'round', 'get').mockReturnValue(1);
  });

  afterEach(() => vi.restoreAllMocks());

  const shown = () => TestBed.runInInjectionContext(() => turnIndicatorSignal())();

  it('says the round is taken side by side by how the room takes it, in a phase that names no side too', () => {
    vi.spyOn(turnOrder, 'turnOrderMode', 'get').mockReturnValue('faction');

    expect(shown()).toMatchObject({ sideName: '', bySide: true });
  });

  it('says it is not where the room takes the round one piece at a time', () => {
    vi.spyOn(turnOrder, 'turnOrderMode', 'get').mockReturnValue('initiative');

    expect(shown()).toMatchObject({ sideName: '', bySide: false });
  });
});
