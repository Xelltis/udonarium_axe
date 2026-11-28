import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TableToolDirective } from '@axe/ui/directives/table-tool.directive';

@Component({
  selector: 'test-tool',
  template: `<div appTableTool class="tool">
      <button class="inside">press</button>
      <span class="entry" tabindex="0" role="button">entry</span>
      <input class="words" type="text" />
      <input class="slider" type="range" />
      <textarea class="lines"></textarea>
      <select class="choice">
        <option>one</option>
      </select>
      <div class="written" contenteditable="true">words</div>
    </div>
    <button class="outside">elsewhere</button>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TableToolDirective],
})
class TestToolComponent {}

describe('TableToolDirective', () => {
  let fixture: ComponentFixture<TestToolComponent>;
  let root: HTMLElement;

  const part = (name: string) => root.querySelector<HTMLElement>(`.${name}`)!;
  const send = (to: Element | Document, type: string, init: object = {}) =>
    to.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), init));
  const press = (element: HTMLElement) => send(element, 'pointerdown');

  /** Presses a part of the page the way a mouse does: down, the focus moving to it, and up where said. */
  function pressAndLetGo(element: HTMLElement, letGoAt: Element | Document = element, type = 'pointerup'): void {
    press(element);
    element.focus();
    send(letGoAt, type);
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [TestToolComponent] });
    fixture = TestBed.createComponent(TestToolComponent);
    fixture.detectChanges();
    root = fixture.nativeElement as HTMLElement;
    document.body.appendChild(root);
  });

  afterEach(() => root.remove());

  it.each(['inside', 'entry', 'slider'])(
    'gives the focus back to the page once the pointer lets go of the tool’s %s',
    (name) => {
      pressAndLetGo(part(name));

      expect(document.activeElement).toBe(document.body);
    }
  );

  it('gives it back wherever the pointer lets go, off the tool as on it, and when the press is taken away', () => {
    pressAndLetGo(part('inside'), document);
    expect(document.activeElement).toBe(document.body);

    pressAndLetGo(part('inside'), part('outside'), 'pointercancel');
    expect(document.activeElement).toBe(document.body);
  });

  it.each(['words', 'lines', 'choice', 'written'])('leaves the focus on the tool’s %s, where text is typed', (name) => {
    pressAndLetGo(part(name));

    expect(document.activeElement).toBe(part(name));
  });

  it('gives the focus back at the click that closes a finger’s tap, which moves the focus only after it has let go', () => {
    const tapped = part('inside');
    press(tapped);
    send(tapped, 'pointerup');
    tapped.focus();
    expect(document.activeElement).toBe(tapped);

    send(tapped, 'click', { detail: 1 });

    expect(document.activeElement).toBe(document.body);
  });

  it('gives it back when the press asks for the browser’s own menu, which takes the letting go to itself', () => {
    const pressed = part('inside');
    press(pressed);
    pressed.focus();

    send(pressed, 'contextmenu');

    expect(document.activeElement).toBe(document.body);
  });

  it('leaves the focus where a key or an aid for reading the screen pressed, no pointer having gone down', () => {
    part('inside').focus();
    send(part('inside'), 'click', { detail: 1 });
    send(document, 'pointerup');

    expect(document.activeElement).toBe(part('inside'));
  });

  it('leaves alone a focus that is not in the tool, as one put elsewhere while the pointer was down', () => {
    press(part('inside'));
    part('outside').focus();
    send(document, 'pointerup');
    send(document, 'click');

    expect(document.activeElement).toBe(part('outside'));
  });

  it.each(['click', 'keydown', 'pointerdown'])(
    'takes a press as over at its %s, and gives back no focus that comes to the tool after',
    (end) => {
      pressAndLetGo(part('inside'));
      send(part('outside'), end);
      part('inside').focus();

      send(document, 'pointerup');
      send(part('inside'), 'click', { detail: 0 });

      expect(document.activeElement).toBe(part('inside'));
    }
  );

  it('follows no press once the tool is gone, neither one begun before nor one made after', () => {
    press(part('inside'));
    fixture.destroy();
    document.body.appendChild(root);
    part('inside').focus();
    send(document, 'pointerup');
    expect(document.activeElement).toBe(part('inside'));

    pressAndLetGo(part('inside'));
    send(part('inside'), 'click', { detail: 1 });
    expect(document.activeElement).toBe(part('inside'));
  });
});
