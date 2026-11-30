import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TableToolDirective } from '@axe/ui/directives/table-tool.directive';

@Component({
  selector: 'test-tool',
  template: `<div class="around" tabindex="0">
      <div appTableTool class="tool">
        <span class="heading">a tool</span>
        <button class="inside">press</button>
        <span class="entry" tabindex="0" role="button">entry</span>
        <input class="words" type="text" />
        <input class="slider" type="range" />
        <textarea class="lines"></textarea>
        <select class="choice">
          <option>one</option>
        </select>
        <div class="written" contenteditable="true">words</div>
        <label class="said"><span class="saying">tell everyone</span><input class="told" type="checkbox" /></label>
        <label class="named"><span class="naming">its name</span><input class="name" type="text" /></label>
      </div>
    </div>
    <button class="outside">elsewhere</button>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TableToolDirective],
})
class TestToolComponent {}

describe('TableToolDirective', () => {
  let fixture: ComponentFixture<TestToolComponent>;
  let root: HTMLElement;

  const MOUSE = 1;
  const part = (name: string) => root.querySelector<HTMLElement>(`.${name}`)!;
  const pointer = (to: Element | Document, type: string, init: PointerEventInit = {}) =>
    to.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: MOUSE, button: 0, ...init }));
  const click = (to: Element | Document, detail = 1) =>
    to.dispatchEvent(new MouseEvent('click', { bubbles: true, detail }));
  const key = (to: Element | Document = document) => to.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true }));

  /** Presses a part of the page the way a mouse does: down, the focus moving to it, up where said, and the click. */
  function mousePress(element: HTMLElement, letGoAt: Element | Document = element): void {
    pointer(element, 'pointerdown');
    element.focus();
    pointer(letGoAt, 'pointerup');
    click(letGoAt);
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [TestToolComponent] });
    fixture = TestBed.createComponent(TestToolComponent);
    fixture.detectChanges();
    root = fixture.nativeElement as HTMLElement;
    document.body.appendChild(root);
  });

  afterEach(() => root.remove());

  describe('a press with a mouse', () => {
    it.each(['inside', 'entry', 'slider'])('gives the focus back as the pointer lets go of the tool’s %s', (name) => {
      pointer(part(name), 'pointerdown');
      part(name).focus();

      pointer(part(name), 'pointerup');

      expect(document.activeElement).toBe(document.body);
    });

    it('gives it back wherever the pointer lets go, off the tool as on it', () => {
      pointer(part('inside'), 'pointerdown');
      part('inside').focus();

      pointer(document, 'pointerup');

      expect(document.activeElement).toBe(document.body);
    });

    it.each(['words', 'lines', 'choice', 'written'])(
      'leaves the focus on the tool’s %s, where text is typed',
      (name) => {
        mousePress(part(name));

        expect(document.activeElement).toBe(part(name));
      }
    );

    it('leaves alone a focus the press put on what holds the tool, which is not the tool’s to give back', () => {
      pointer(part('heading'), 'pointerdown');
      part('around').focus();
      pointer(part('heading'), 'pointerup');
      click(part('heading'));

      expect(document.activeElement).toBe(part('around'));
    });
  });

  describe('while the pointer is down', () => {
    it('is not ended by a key held with it, so the focus is still given back', () => {
      pointer(part('inside'), 'pointerdown');
      part('inside').focus();
      key();
      key();

      pointer(part('inside'), 'pointerup');

      expect(document.activeElement).toBe(document.body);
    });

    it('is not ended by a click that is not its own, another pointer’s or a key’s', () => {
      pointer(part('inside'), 'pointerdown');
      part('inside').focus();
      click(part('outside'));
      click(part('outside'), 0);
      expect(document.activeElement).toBe(part('inside'));

      pointer(part('inside'), 'pointerup');

      expect(document.activeElement).toBe(document.body);
    });

    it('leaves a focus the keyboard moved along the tool meanwhile, and the press the keyboard made there', () => {
      pointer(part('inside'), 'pointerdown');
      part('inside').focus();
      key();
      part('entry').focus();
      click(part('entry'), 0);
      expect(document.activeElement).toBe(part('entry'));

      pointer(part('inside'), 'pointerup');
      click(part('inside'));

      expect(document.activeElement).toBe(part('entry'));
    });

    it('is not ended by another finger coming down or letting go, on the tool or off it', () => {
      pointer(part('inside'), 'pointerdown');
      part('inside').focus();
      pointer(part('outside'), 'pointerdown', { pointerId: 7 });
      pointer(part('entry'), 'pointerdown', { pointerId: 8 });
      pointer(part('outside'), 'pointerup', { pointerId: 7 });
      expect(document.activeElement).toBe(part('inside'));

      pointer(part('inside'), 'pointerup');

      expect(document.activeElement).toBe(document.body);
    });
  });

  it('gives the focus back at the next press of a mouse whose letting go was never heard', () => {
    pointer(part('inside'), 'pointerdown');

    pointer(part('entry'), 'pointerdown');
    part('entry').focus();
    pointer(part('entry'), 'pointerup');

    expect(document.activeElement).toBe(document.body);
  });

  describe('a press that moves the focus late', () => {
    it('gives the focus back at the click of a finger’s tap, which moves it only after it has let go', () => {
      const tapped = part('inside');
      pointer(tapped, 'pointerdown');
      pointer(tapped, 'pointerup');
      tapped.focus();
      expect(document.activeElement).toBe(tapped);

      click(tapped);

      expect(document.activeElement).toBe(document.body);
    });

    /**
     * Presses the words of a label the way a page answers it: the label's control takes the focus
     * once the click on the words has been heard, and is then clicked in its turn.
     */
    function pressWordsOf(label: string, words: string, control: string): string[] {
      const clicks: string[] = [];
      part(control).addEventListener('click', () => clicks.push(control));
      part(label).addEventListener('click', (event) => {
        if (event.target === part(words)) part(control).focus();
      });
      pointer(part(words), 'pointerdown');
      pointer(part(words), 'pointerup');
      click(part(words));
      return clicks;
    }

    it('is not ended by a key held since before that repeats between a finger letting go and its click', () => {
      const tapped = part('inside');
      pointer(tapped, 'pointerdown');
      pointer(tapped, 'pointerup');
      document.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, repeat: true }));
      tapped.focus();

      click(tapped);

      expect(document.activeElement).toBe(document.body);
    });

    it('gives it back at the click a label passes on to a box that is ticked, pressed by its words', () => {
      expect(pressWordsOf('said', 'saying', 'told')).toEqual(['told']);

      expect(document.activeElement).toBe(document.body);
    });

    it('leaves the focus on a field that is typed in, pressed by the words of its label', () => {
      expect(pressWordsOf('named', 'naming', 'name')).toEqual(['name']);

      expect(document.activeElement).toBe(part('name'));
    });
  });

  describe('once a press is over', () => {
    /**
     * Nothing of the press is still followed: a focus that comes back by other means to the very
     * thing the press would take it from, and a click no pointer made there, as an aid for reading
     * the screen makes one, are left as they are, and so is the letting go of the pointer after.
     */
    function expectNoneOfItFollowed(focused = 'inside'): void {
      part(focused).focus();
      click(part(focused));
      pointer(document, 'pointerup');
      expect(document.activeElement).toBe(part(focused));
    }

    /** The tool is ready for the next press, of a finger as of a mouse, and gives the focus back after it. */
    function expectTheNextPressFollowed(): void {
      pointer(part('slider'), 'pointerdown', { pointerId: 9 });
      part('slider').focus();
      pointer(part('slider'), 'pointerup', { pointerId: 9 });
      expect(document.activeElement).toBe(document.body);
    }

    it('follows nothing after the click of the press', () => {
      mousePress(part('inside'));

      expectNoneOfItFollowed();
      expectTheNextPressFollowed();
    });

    it('follows nothing after the click a label passed on', () => {
      pointer(part('saying'), 'pointerdown');
      pointer(part('saying'), 'pointerup');
      click(part('saying'));

      expectNoneOfItFollowed('told');
      expectTheNextPressFollowed();
    });

    it('is over with no click to wait for when the press is taken away', () => {
      pointer(part('inside'), 'pointerdown');
      part('inside').focus();
      pointer(document, 'pointercancel');
      expect(document.activeElement).toBe(document.body);

      expectNoneOfItFollowed();
      expectTheNextPressFollowed();
    });

    it('is over when the press asks for the browser’s own menu, which takes the letting go to itself', () => {
      pointer(part('inside'), 'pointerdown', { button: 2 });
      part('inside').focus();
      part('inside').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }));
      expect(document.activeElement).toBe(document.body);

      expectNoneOfItFollowed();
      expectTheNextPressFollowed();
    });

    it('is over as a button other than the main one lets go, which makes no click', () => {
      pointer(part('inside'), 'pointerdown', { button: 2 });
      part('inside').focus();
      pointer(part('inside'), 'pointerup', { button: 2 });
      expect(document.activeElement).toBe(document.body);

      expectNoneOfItFollowed();
      expectTheNextPressFollowed();
    });

    it.each(['a key', 'the next press'])('is taken as over at %s where the click of a main press never came', (end) => {
      pointer(part('inside'), 'pointerdown');
      pointer(part('inside'), 'pointerup');
      if (end === 'a key') key();
      else pointer(part('outside'), 'pointerdown', { pointerId: 7 });

      expectNoneOfItFollowed();
      expectTheNextPressFollowed();
    });
  });

  it('leaves the focus where a key or an aid for reading the screen pressed, no pointer having gone down', () => {
    part('inside').focus();
    click(part('inside'));
    click(part('inside'), 0);

    expect(document.activeElement).toBe(part('inside'));
  });

  it('follows a press on the tool again after one is over', () => {
    mousePress(part('inside'));

    pointer(part('entry'), 'pointerdown');
    part('entry').focus();
    pointer(part('entry'), 'pointerup');

    expect(document.activeElement).toBe(document.body);
  });

  it('follows no press once the tool is gone, neither one begun before nor one made after', () => {
    pointer(part('inside'), 'pointerdown');
    fixture.destroy();
    document.body.appendChild(root);
    part('inside').focus();
    pointer(document, 'pointerup');
    expect(document.activeElement).toBe(part('inside'));

    mousePress(part('inside'));
    expect(document.activeElement).toBe(part('inside'));
  });
});
