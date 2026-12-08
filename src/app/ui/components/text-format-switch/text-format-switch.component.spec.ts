import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { TextFormatSwitchComponent } from '@axe/ui/components/text-format-switch/text-format-switch.component';

describe('TextFormatSwitchComponent', () => {
  let fixture: ComponentFixture<TextFormatSwitchComponent>;
  let chosen: boolean[];

  function button(choice: 'plain' | 'formatted'): HTMLButtonElement {
    return (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="text-format-${choice}"]`)!;
  }

  function show(inputs: { formatted: boolean; disabled?: boolean; hint?: boolean }): void {
    fixture.componentRef.setInput('formatted', inputs.formatted);
    fixture.componentRef.setInput('disabled', inputs.disabled ?? false);
    fixture.componentRef.setInput('hint', inputs.hint ?? true);
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [TextFormatSwitchComponent], providers: [...TEST_PROVIDERS] });
    fixture = TestBed.createComponent(TextFormatSwitchComponent);
    chosen = [];
    fixture.componentInstance.formattedChange.subscribe((formatted) => chosen.push(formatted));
  });

  it('marks the choice made, and passes on only a different one', () => {
    show({ formatted: false });
    expect([button('plain').getAttribute('aria-checked'), button('formatted').getAttribute('aria-checked')]).toEqual([
      'true',
      'false',
    ]);

    button('plain').click();
    button('formatted').click();

    expect(chosen).toEqual([true]);
  });

  it('passes on nothing while it may not be changed', () => {
    show({ formatted: true, disabled: true });

    button('plain').click();

    expect(button('plain').disabled).toBe(true);
    expect(chosen).toEqual([]);
  });

  it('says how to write the marks only while the words are formatted, and not where told not to', () => {
    const hint = () => (fixture.nativeElement as HTMLElement).querySelector('p');

    show({ formatted: false });
    expect(hint()).toBeNull();
    show({ formatted: true });
    expect(hint()).not.toBeNull();
    show({ formatted: true, hint: false });
    expect(hint()).toBeNull();
  });
});
