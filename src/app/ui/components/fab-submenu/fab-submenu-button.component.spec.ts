import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { UiFabSubmenuButtonComponent } from '@axe/ui/components/fab-submenu/fab-submenu-button.component';

describe('UiFabSubmenuButtonComponent', () => {
  let fixture: ComponentFixture<UiFabSubmenuButtonComponent>;

  function button(): HTMLButtonElement {
    return fixture.nativeElement.querySelector('button');
  }

  function set(name: string, value: unknown): void {
    fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [UiFabSubmenuButtonComponent], providers: [...TEST_PROVIDERS] });
    fixture = TestBed.createComponent(UiFabSubmenuButtonComponent);
    set('label', 'Clock');
    set('icon', 'schedule');
  });

  it('names itself in the bubble beside it and to the reader, not with the browser tooltip', () => {
    expect(button().querySelector('i')!.textContent!.trim()).toBe('schedule');
    expect(button().getAttribute('data-label')).toBe('Clock');
    expect(button().getAttribute('aria-label')).toBe('Clock');
    expect(button().hasAttribute('title')).toBe(false);
  });

  it('writes a few letters in place of the icon when given them', () => {
    set('text', 'JA');

    expect(button().textContent!.trim()).toBe('JA');
    expect(button().querySelector('i')).toBeNull();
  });

  it('says whether what it shows is out only when told', () => {
    expect(button().hasAttribute('aria-pressed')).toBe(false);

    set('lit', true);
    expect(button().getAttribute('aria-pressed')).toBe('true');

    set('lit', false);
    expect(button().getAttribute('aria-pressed')).toBe('false');
  });

  it('shows what pressing it leaves standing by its mark rather than by lighting up', () => {
    set('lit', true);
    set('mark', 'switch');
    set('markOn', true);

    expect(button().querySelector('[data-command-mark]')?.getAttribute('data-command-mark')).toBe('on');
    expect(button().classList.contains('text-ui-accent')).toBe(false);
    expect(button().classList.contains('bg-ui-accent-bg')).toBe(false);

    set('mark', 'panel');
    expect(button().querySelector('[data-command-mark]')?.getAttribute('data-command-mark')).toBe('open');
  });

  it('writes its name beside its mark while every name is written out, in place of the bubble', () => {
    const written = () => button().querySelector('[data-testid="button-guide-label"]');
    expect(written()).toBeNull();

    set('named', true);

    expect(written()!.textContent!.trim()).toBe('Clock');
    expect(written()!.getAttribute('aria-hidden')).toBe('true');
    expect(button().getAttribute('aria-label')).toBe('Clock');
    expect(button().classList).toContain('after:hidden');
  });

  it('says it was pressed, unless it is disabled', () => {
    const presses: MouseEvent[] = [];
    fixture.componentInstance.press.subscribe((event) => presses.push(event));

    button().click();
    set('disabled', true);
    button().click();

    expect(presses).toHaveLength(1);
  });
});
