import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FindKeysDirective, isFindShortcut } from '@axe/ui/directives/find-keys.directive';

@Component({
  imports: [FindKeysDirective],
  template: `<div appFindKeys tabindex="-1" (find)="finds = finds + 1"><input /></div>`,
})
class HostComponent {
  finds = 0;
}

describe('isFindShortcut', () => {
  const press = (init: KeyboardEventInit) => isFindShortcut(new KeyboardEvent('keydown', init));

  it('is Ctrl+F, or ⌘F on a Mac', () => {
    expect(press({ key: 'f', code: 'KeyF', ctrlKey: true })).toBe(true);
    expect(press({ key: 'F', code: 'KeyF', ctrlKey: true })).toBe(true);
    expect(press({ key: 'f', code: 'KeyF', metaKey: true })).toBe(true);
  });

  it('is the F key where it sits on a keyboard that types another letter there', () => {
    expect(press({ key: 'ㄹ', code: 'KeyF', ctrlKey: true })).toBe(true);
  });

  it('is not F alone, nor F with Shift or Alt', () => {
    expect(press({ key: 'f', code: 'KeyF' })).toBe(false);
    expect(press({ key: 'F', code: 'KeyF', ctrlKey: true, shiftKey: true })).toBe(false);
    expect(press({ key: 'f', code: 'KeyF', ctrlKey: true, altKey: true })).toBe(false);
    expect(press({ key: 'g', code: 'KeyG', ctrlKey: true })).toBe(false);
  });
});

describe('FindKeysDirective', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HTMLElement;

  function controlF(target: EventTarget): KeyboardEvent {
    const event = new KeyboardEvent('keydown', {
      key: 'f',
      code: 'KeyF',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    target.dispatchEvent(event);
    return event;
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [HostComponent] }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    host = (fixture.nativeElement as HTMLElement).querySelector('[appFindKeys]')!;
  });

  afterEach(() => {
    host.dispatchEvent(new Event('pointerleave'));
    (fixture.nativeElement as HTMLElement).remove();
  });

  it('takes Ctrl+F from the browser when the keyboard is inside the element', () => {
    const event = controlF(host.querySelector('input')!);

    expect(event.defaultPrevented).toBe(true);
    expect(fixture.componentInstance.finds).toBe(1);
  });

  it('leaves other keys to the page', () => {
    const event = new KeyboardEvent('keydown', {
      key: 'g',
      code: 'KeyG',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    host.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
    expect(fixture.componentInstance.finds).toBe(0);
  });

  it('takes Ctrl+F from elsewhere while the pointer is over the element, and not once it has left', () => {
    host.dispatchEvent(new Event('pointerenter'));
    const over = controlF(document.body);
    expect(over.defaultPrevented).toBe(true);
    expect(fixture.componentInstance.finds).toBe(1);

    host.dispatchEvent(new Event('pointerleave'));
    const away = controlF(document.body);
    expect(away.defaultPrevented).toBe(false);
    expect(fixture.componentInstance.finds).toBe(1);
  });

  it('answers once when the keyboard is inside and the pointer over it too', () => {
    host.dispatchEvent(new Event('pointerenter'));
    controlF(host.querySelector('input')!);

    expect(fixture.componentInstance.finds).toBe(1);
  });

  it('stops hearing the page once the element is gone', () => {
    host.dispatchEvent(new Event('pointerenter'));
    fixture.destroy();
    const away = controlF(document.body);

    expect(away.defaultPrevented).toBe(false);
  });
});
