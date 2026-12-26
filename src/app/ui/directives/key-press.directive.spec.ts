import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { KeyPressDirective } from '@axe/ui/directives/key-press.directive';

@Component({
  imports: [KeyPressDirective],
  template: `
    <div id="row" appKeyPress (click)="pressed('row')"><input id="field" /></div>
    <div id="swatch" [appKeyPress]="offered()" (click)="pressed('swatch')"></div>
  `,
})
class HostComponent {
  readonly offered = signal(true);
  readonly pressed = vi.fn();
}

describe('KeyPressDirective', () => {
  let fixture: ComponentFixture<HostComponent>;
  let pressed: ReturnType<typeof vi.fn>;

  const at = (id: string) => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`#${id}`)!;
  const key = (id: string, key: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    at(id).dispatchEvent(event);
    return event;
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    pressed = fixture.componentInstance.pressed as ReturnType<typeof vi.fn>;
    fixture.detectChanges();
  });

  it('is stopped at by Tab, and pressed by Enter and by Space, which does not scroll the list', () => {
    expect(at('row').tabIndex).toBe(0);

    expect(key('row', 'Enter').defaultPrevented).toBe(true);
    expect(key('row', ' ').defaultPrevented).toBe(true);

    expect(pressed.mock.calls).toEqual([['row'], ['row']]);
  });

  it('leaves the keys pressed in a field inside it to the field, and shortcuts to the page', () => {
    expect(key('field', 'Enter').defaultPrevented).toBe(false);
    key('row', 'Enter', { ctrlKey: true });

    expect(pressed).not.toHaveBeenCalled();
  });

  it('is passed over while it cannot be pressed', () => {
    fixture.componentInstance.offered.set(false);
    fixture.detectChanges();

    expect(at('swatch').hasAttribute('tabindex')).toBe(false);
    key('swatch', 'Enter');
    expect(pressed).not.toHaveBeenCalled();
  });
});
