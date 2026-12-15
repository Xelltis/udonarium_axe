import { ComponentFixture, TestBed } from '@angular/core/testing';
import { newSwitchAction } from '@axe/domain/tabletop/board-switch/switch-definition';
import { MAX_SWITCH_DEAL, SwitchDeal } from '@axe/domain/tabletop/board-switch/switch-effect-action';
import { SwitchDealFieldsComponent } from '@axe/features/tabletop/board-switch/switch-deal-fields.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('SwitchDealFieldsComponent', () => {
  let fixture: ComponentFixture<SwitchDealFieldsComponent>;
  let seen: SwitchDeal[];
  const deal: SwitchDeal = newSwitchAction('deal');

  function write(testId: string, value: string): void {
    const input = fixture.nativeElement.querySelector(`[data-testid="${testId}"]`) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('change'));
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [SwitchDealFieldsComponent], providers: [...TEST_PROVIDERS] });
    fixture = TestBed.createComponent(SwitchDealFieldsComponent);
    fixture.componentRef.setInput('action', deal);
    fixture.componentRef.setInput('decks', [{ value: 'deck-1', name: '宝の山（山札）' }]);
    fixture.detectChanges();
    seen = [];
    fixture.componentInstance.actionChange.subscribe((changed) => seen.push(changed));
  });

  it('writes the deck by what it is called too, how many cards within what one press deals, and whose hand', () => {
    write('switch-action-deck', 'deck-1');
    write('switch-action-deal-count', '3');
    write('switch-action-deal-count', '50');
    write('switch-action-deal-count', '0');
    write('switch-action-deal-to', 'seat');

    expect(seen).toEqual([
      { ...deal, deck: { identifier: 'deck-1', name: '宝の山（山札）' } },
      { ...deal, count: 3 },
      { ...deal, count: MAX_SWITCH_DEAL },
      { ...deal, count: 1 },
      { ...deal, to: 'seat' },
    ]);
  });
});
