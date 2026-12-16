import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  pressOnMessageTextScrollbar,
  VN_MESSAGE_TEXT_ATTRIBUTE,
  VnMessageTextDirective,
  wheelScrollsMessageText,
} from '@axe/features/visual-novel/visual-novel-overlay/vn-message-text.directive';

/** A line read in a text of its own, typed out while `typing` is on. */
@Component({
  selector: 'vn-spec-message-text',
  template: '<div><span [appVnMessageText]="typing()"><span>台詞</span></span></div>',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [VnMessageTextDirective],
})
class MessageTextHostComponent {
  readonly typing = signal(false);
}

/** The text of a line, with a word in it and a box around it that is no text. */
function lineText(): { readonly box: HTMLElement; readonly text: HTMLElement; readonly word: HTMLElement } {
  const box = document.createElement('div');
  const text = document.createElement('span');
  const word = document.createElement('span');
  text.setAttribute(VN_MESSAGE_TEXT_ATTRIBUTE, '');
  text.append(word);
  box.append(text);
  return { box, text, word };
}

/** Has the text run 300px past the 100px it shows, scrolled down this far. */
function overflow(text: HTMLElement, scrolled: number): void {
  Object.defineProperty(text, 'scrollHeight', { configurable: true, value: 400 });
  Object.defineProperty(text, 'clientHeight', { configurable: true, value: 100 });
  Object.defineProperty(text, 'scrollTop', { configurable: true, writable: true, value: scrolled });
}

/** Turns the wheel over an element, and hands back the event as the element saw it. */
function wheelOver(element: Element, deltaY: number): WheelEvent {
  const event = new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true });
  element.dispatchEvent(event);
  return event;
}

/** Presses on an element at a point of the screen, and hands back the event as the element saw it. */
function pressOn(element: Element, clientX: number, clientY: number): PointerEvent {
  const event = new PointerEvent('pointerdown', { bubbles: true, clientX, clientY });
  element.dispatchEvent(event);
  return event;
}

describe('the text of the line being read', () => {
  describe('under the wheel', () => {
    it('scrolls where there is more of it the way the wheel turns', () => {
      const { text, word } = lineText();
      overflow(text, 150);

      expect(wheelScrollsMessageText(wheelOver(word, 100))).toBe(true);
      expect(wheelScrollsMessageText(wheelOver(word, -100))).toBe(true);
    });

    it('reads on from either end of it', () => {
      const { text, word } = lineText();
      overflow(text, 0);
      expect(wheelScrollsMessageText(wheelOver(word, -100))).toBe(false);

      overflow(text, 300);
      expect(wheelScrollsMessageText(wheelOver(word, 100))).toBe(false);
    });

    it('reads on over what is no text, and from a wheel turned only sideways', () => {
      const { box, text, word } = lineText();
      overflow(text, 150);

      expect(wheelScrollsMessageText(wheelOver(box, 100))).toBe(false);
      expect(wheelScrollsMessageText(wheelOver(word, 0))).toBe(false);
    });
  });

  describe('pressed', () => {
    /** Draws the text at 100,100, 300px by 200px, its content in the part `content` gives. */
    function drawn(text: HTMLElement, content: { left: number; top: number; width: number; height: number }): void {
      vi.spyOn(text, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 100, 300, 200));
      Object.defineProperty(text, 'clientLeft', { configurable: true, value: content.left });
      Object.defineProperty(text, 'clientTop', { configurable: true, value: content.top });
      Object.defineProperty(text, 'clientWidth', { configurable: true, value: content.width });
      Object.defineProperty(text, 'clientHeight', { configurable: true, value: content.height });
    }

    it('works its scrollbar beside its content, on whichever side it stands', () => {
      const { text, word } = lineText();
      drawn(text, { left: 0, top: 0, width: 290, height: 200 });
      expect(pressOnMessageTextScrollbar(pressOn(text, 395, 150))).toBe(true);
      expect(pressOnMessageTextScrollbar(pressOn(word, 250, 150))).toBe(false);

      drawn(text, { left: 10, top: 0, width: 290, height: 200 });
      expect(pressOnMessageTextScrollbar(pressOn(text, 105, 150))).toBe(true);
      expect(pressOnMessageTextScrollbar(pressOn(text, 395, 150))).toBe(false);
    });

    it('works its scrollbar under its content', () => {
      const { text } = lineText();
      drawn(text, { left: 0, top: 0, width: 300, height: 190 });

      expect(pressOnMessageTextScrollbar(pressOn(text, 250, 295))).toBe(true);
      expect(pressOnMessageTextScrollbar(pressOn(text, 250, 285))).toBe(false);
    });

    it('works nothing where it is no text', () => {
      const { box, text } = lineText();
      drawn(text, { left: 0, top: 0, width: 290, height: 200 });

      expect(pressOnMessageTextScrollbar(pressOn(box, 395, 150))).toBe(false);
    });
  });

  describe('drawn', () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('is marked as the text of the line, and scrolls in its box', () => {
      const fixture = TestBed.createComponent(MessageTextHostComponent);
      fixture.detectChanges();
      const text = fixture.nativeElement.querySelector(`[${VN_MESSAGE_TEXT_ATTRIBUTE}]`) as HTMLElement;

      expect(text).not.toBeNull();
      expect(text.classList).toContain('overflow-y-auto');
      expect(text.classList).toContain('min-h-0');
      fixture.destroy();
    });

    it('keeps its end in sight while it is typed out, and is left where the reader scrolls it once it is', () => {
      const fixture = TestBed.createComponent(MessageTextHostComponent);
      fixture.detectChanges();
      const text = fixture.nativeElement.querySelector(`[${VN_MESSAGE_TEXT_ATTRIBUTE}]`) as HTMLElement;
      overflow(text, 0);

      fixture.componentInstance.typing.set(true);
      fixture.detectChanges();
      expect(text.scrollTop).toBe(400);

      fixture.componentInstance.typing.set(false);
      fixture.detectChanges();
      text.scrollTop = 0;
      fixture.detectChanges();
      expect(text.scrollTop).toBe(0);
      fixture.destroy();
    });

    it('keeps in sight where typing stands, where the rest of the line stands unseen after it', () => {
      const fixture = TestBed.createComponent(MessageTextHostComponent);
      fixture.detectChanges();
      const text = fixture.nativeElement.querySelector(`[${VN_MESSAGE_TEXT_ATTRIBUTE}]`) as HTMLElement;
      const end = document.createElement('span');
      end.setAttribute('data-vn-typed-end', '');
      text.append(end);
      overflow(text, 30);
      vi.spyOn(text, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 200, 300, 100));
      vi.spyOn(end, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 310, 0, 20));

      fixture.componentInstance.typing.set(true);
      fixture.detectChanges();
      expect(text.scrollTop).toBe(60);
      fixture.destroy();
    });
  });
});
