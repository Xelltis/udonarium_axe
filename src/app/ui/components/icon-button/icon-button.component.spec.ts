import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { BUTTON_NAME_MARK, UiIconButtonComponent } from '@axe/ui/components/icon-button/icon-button.component';

describe('UiIconButtonComponent', () => {
  let fixture: ComponentFixture<UiIconButtonComponent>;

  function button(): HTMLButtonElement {
    return fixture.nativeElement.querySelector('button');
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [UiIconButtonComponent], providers: [...TEST_PROVIDERS] });
    fixture = TestBed.createComponent(UiIconButtonComponent);
    fixture.componentRef.setInput('icon', 'schedule');
    fixture.componentRef.setInput('label', 'Clock');
    fixture.detectChanges();
  });

  it('shows the icon and names itself for the pointer and the reader', () => {
    expect(button().querySelector('i')!.textContent?.trim()).toBe('schedule');
    expect(button().title).toBe('Clock');
    expect(button().getAttribute('data-testid')).toBeNull();
  });

  it('is its mark alone until it is given words, which it then writes beside the mark', () => {
    expect(button().querySelector('[data-testid="icon-button-text"]')).toBeNull();
    expect(button().classList).toContain('w-8');

    fixture.componentRef.setInput('text', 'Clock');
    fixture.detectChanges();

    expect(button().querySelector('[data-testid="icon-button-text"]')?.textContent).toBe('Clock');
    expect(button().querySelector(`[${BUTTON_NAME_MARK}]`)?.textContent).toBe('Clock');
    expect(button().classList).not.toContain('w-8');
    expect(button().querySelector('i')!.textContent?.trim()).toBe('schedule');
  });

  it('stands lower in the dense layout, and narrower only while it is its mark alone', () => {
    expect(button().classList).toContain('dense:h-7');
    expect(button().classList).toContain('dense:w-7');

    fixture.componentRef.setInput('text', 'Clock');
    fixture.detectChanges();

    expect(button().classList).toContain('dense:h-7');
    expect(button().classList).not.toContain('dense:w-7');
  });

  it('says it was pressed', () => {
    const pressed: MouseEvent[] = [];
    fixture.componentInstance.press.subscribe((event) => pressed.push(event));
    button().click();
    expect(pressed).toHaveLength(1);
  });

  it('draws the mark of what pressing it leaves standing within itself, and none without one', () => {
    expect(button().querySelector('[data-command-mark]')).toBeNull();

    fixture.componentRef.setInput('mark', 'switch');
    fixture.componentRef.setInput('markOn', true);
    fixture.detectChanges();

    expect(button().querySelector('[data-command-mark]')?.getAttribute('data-command-mark')).toBe('on');
    expect(button().classList).toContain('relative');
    expect(button().classList).toContain('isolate');
    expect(button().classList.contains('bg-ui-accent-bg!')).toBe(false);
  });

  it('says a tool in hand is in use within the name it writes, so that a bar short of room hides both', () => {
    fixture.componentRef.setInput('text', '物差し');
    fixture.componentRef.setInput('mark', 'tool');
    fixture.detectChanges();
    expect(button().querySelector('[data-testid="icon-button-in-use"]')).toBeNull();

    fixture.componentRef.setInput('markOn', true);
    fixture.detectChanges();

    const name = button().querySelector(`[${BUTTON_NAME_MARK}]`)!;
    expect(name.querySelector('[data-testid="icon-button-text"]')?.textContent).toBe('物差し');
    expect(name.querySelector('[data-testid="icon-button-in-use"]')?.textContent?.trim()).toBe('使用中');
    expect(button().querySelector('[data-command-mark="held"]')).not.toBeNull();
  });

  it('lights up while active, and can be dimmed or faded', () => {
    expect(button().classList.contains('text-ui-accent!')).toBe(false);
    fixture.componentRef.setInput('active', true);
    fixture.componentRef.setInput('dim', true);
    fixture.componentRef.setInput('faded', true);
    fixture.componentRef.setInput('testId', 'probe');
    fixture.detectChanges();
    expect(button().classList.contains('text-ui-accent!')).toBe(true);
    expect(button().classList.contains('bg-ui-accent-bg!')).toBe(true);
    expect(button().classList.contains('text-ui-dim!')).toBe(true);
    expect(button().classList.contains('opacity-45')).toBe(true);
    expect(button().getAttribute('data-testid')).toBe('probe');
  });

  describe('as a cell of a toolbar', () => {
    beforeEach(() => {
      fixture.componentRef.setInput('row', true);
      fixture.detectChanges();
    });

    it('says what it does beside the pointer at once, and to the reader, rather than by the browser’s slow way', () => {
      expect(button().hasAttribute('title')).toBe(false);
      expect(button().getAttribute('aria-label')).toBe('Clock');

      button().dispatchEvent(new MouseEvent('mouseenter', { clientX: 10, clientY: 10 }));
      expect(document.querySelector('.app-text-tooltip')?.textContent).toBe('Clock');
      button().dispatchEvent(new MouseEvent('mouseleave'));
      expect(document.querySelector('.app-text-tooltip')).toBeNull();
    });

    it('is lit while what it switches is on, with no words over its mark, and says so to the reader', () => {
      const lit = () => button().querySelector('[data-switched]')?.getAttribute('data-switched');
      fixture.componentRef.setInput('mark', 'switch');
      fixture.detectChanges();
      expect([lit(), button().getAttribute('aria-pressed')]).toEqual(['off', 'false']);

      fixture.componentRef.setInput('markOn', true);
      fixture.detectChanges();
      expect([lit(), button().getAttribute('aria-pressed')]).toEqual(['on', 'true']);
      expect(button().querySelector('[data-command-mark]')).toBeNull();
    });

    it('keeps the marks of a panel that stands open and of a tool in hand', () => {
      const mark = () => button().querySelector('[data-command-mark]')?.getAttribute('data-command-mark');
      fixture.componentRef.setInput('markOn', true);
      fixture.componentRef.setInput('mark', 'panel');
      fixture.detectChanges();
      expect(mark()).toBe('open');

      fixture.componentRef.setInput('mark', 'tool');
      fixture.detectChanges();
      expect(mark()).toBe('held');
    });

    it('writes its name under its mark', () => {
      fixture.componentRef.setInput('text', 'Clock');
      fixture.detectChanges();

      expect(button().classList).toContain('flex-col');
      expect(button().querySelector(`[${BUTTON_NAME_MARK}]`)?.textContent).toBe('Clock');
    });
  });
});
