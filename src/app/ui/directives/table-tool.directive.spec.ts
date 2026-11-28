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
  const press = (element: HTMLElement) => element.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  const letGoOn = (element: Element | Document, type = 'pointerup') =>
    element.dispatchEvent(new Event(type, { bubbles: true }));

  /** Presses a part of the page the way a pointer does: down, the focus moving to it, and up where said. */
  function pressAndLetGo(element: HTMLElement, letGoAt: Element | Document = element, type = 'pointerup'): void {
    press(element);
    element.focus();
    letGoOn(letGoAt, type);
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

  it('leaves the focus where a key or an aid for reading the screen pressed, no pointer having gone down', () => {
    part('inside').focus();
    part('inside').dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true }));
    letGoOn(document);

    expect(document.activeElement).toBe(part('inside'));
  });

  it('leaves alone a focus that is not in the tool, and one put elsewhere while the pointer was down', () => {
    press(part('inside'));
    part('outside').focus();
    letGoOn(document);

    expect(document.activeElement).toBe(part('outside'));
  });

  it('answers each press once, and none after the tool is gone', () => {
    pressAndLetGo(part('inside'));
    part('inside').focus();
    letGoOn(document);
    expect(document.activeElement).toBe(part('inside'));

    press(part('inside'));
    fixture.destroy();
    document.body.appendChild(root);
    part('inside').focus();
    letGoOn(document);
    expect(document.activeElement).toBe(part('inside'));
  });
});
