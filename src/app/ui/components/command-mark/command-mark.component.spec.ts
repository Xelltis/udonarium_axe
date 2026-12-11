import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { MenuMark } from '@axe/domain/ui/menu-command';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { CommandMarkComponent } from '@axe/ui/components/command-mark/command-mark.component';

describe('CommandMarkComponent', () => {
  let fixture: ComponentFixture<CommandMarkComponent>;

  function drawn(mark: MenuMark, on: boolean): string[] {
    fixture.componentRef.setInput('mark', mark);
    fixture.componentRef.setInput('on', on);
    fixture.detectChanges();
    return [...(fixture.nativeElement as HTMLElement).querySelectorAll('[data-command-mark]')].map(
      (shape) => `${shape.getAttribute('data-command-mark')}:${shape.textContent!.trim()}`
    );
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [CommandMarkComponent], providers: [...TEST_PROVIDERS] });
    fixture = TestBed.createComponent(CommandMarkComponent);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('draws a bar under the mark of a panel only while the panel stands', () => {
    expect(drawn('panel', true)).toEqual(['open:']);
    expect(drawn('panel', false)).toEqual([]);
  });

  it('tags a switch with the state it stands at, on or off alike', () => {
    expect(drawn('switch', true)).toEqual(['on:ON']);
    expect(drawn('switch', false)).toEqual(['off:OFF']);
  });

  it('frames a tool only while it is in hand', () => {
    expect(drawn('tool', true)).toEqual(['held:']);
    expect(drawn('tool', false)).toEqual([]);
  });

  it('dots the corner of any mark while something waits behind the button', () => {
    fixture.componentRef.setInput('notice', true);

    expect(drawn('panel', false)).toEqual(['notice:']);
    expect(drawn('panel', true)).toEqual(['open:', 'notice:']);
    expect(drawn('none', false)).toEqual(['notice:']);
    fixture.componentRef.setInput('notice', false);
    expect(drawn('none', false)).toEqual([]);
  });

  it('draws nothing over what does something once or moves on to its next choice', () => {
    expect(drawn('none', true)).toEqual([]);
    expect(drawn('none', false)).toEqual([]);
  });

  it('keeps what it draws out of what the button is read as, and out of the way of a press', () => {
    drawn('switch', true);
    const tag = (fixture.nativeElement as HTMLElement).querySelector('[data-command-mark]')!;

    expect(tag.getAttribute('aria-hidden')).toBe('true');
    expect(tag.classList).toContain('pointer-events-none');
  });
});
