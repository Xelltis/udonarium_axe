import { DestroyRef, inject, Injectable } from '@angular/core';
import { isHtmlElement } from '@axe/core/util/dom-node';
import { AttachedDocuments } from '@axe/domain/ui/attached-documents';

/** What cuts words short: one line that ends in dots, or a few. */
const CUT = '.truncate, [class*="line-clamp-"]';

/** What says the words another way as the pointer comes over them, a tooltip of its own among them. */
const TOLD = '[title], [data-text-tooltip]';

/** The words an element shows, the names its icons are drawn by left out. */
function wordsOf(element: HTMLElement): string {
  return Array.from(element.childNodes)
    .map((node) => {
      if (!isHtmlElement(node)) return node.nodeType === Node.TEXT_NODE ? (node.textContent ?? '') : '';
      return node.classList.contains('material-icons') ? '' : wordsOf(node);
    })
    .join('');
}

/**
 * Gives words cut short for want of room a tooltip that says them whole, and takes it back once they
 * fit. Words told of another way already, by a tooltip on them or on what holds them, are left alone.
 */
export function tellCutWords(target: EventTarget | null): void {
  const words = isHtmlElement(target) ? target.closest<HTMLElement>(CUT) : null;
  if (!words) return;
  const toldHere = words.dataset['cutWords'] !== undefined;
  if (!toldHere && words.closest(TOLD)) return;
  if (words.scrollWidth > words.clientWidth || words.scrollHeight > words.clientHeight + 1) {
    words.title = wordsOf(words).replace(/\s+/g, ' ').trim();
    words.dataset['cutWords'] = '';
  } else if (toldHere) {
    words.removeAttribute('title');
    delete words.dataset['cutWords'];
  }
}

/**
 * Says the whole of any words cut short as the pointer comes over them, in every window the app draws
 * into. Done here once for all of them, so that a list which cuts the names of its pieces needs to do
 * nothing for them to be read.
 */
@Injectable({ providedIn: 'root' })
export class CutWordsService {
  private heardIn: readonly Document[] = [];

  constructor() {
    const stopFollowing = AttachedDocuments.onChange((documents) => this.hear(documents));
    inject(DestroyRef).onDestroy(() => {
      stopFollowing();
      this.hear([]);
    });
  }

  private hear(documents: readonly Document[]): void {
    for (const held of this.heardIn) held.removeEventListener('mouseover', this.onMouseOver);
    this.heardIn = documents;
    for (const held of documents) held.addEventListener('mouseover', this.onMouseOver, { passive: true });
  }

  private readonly onMouseOver = (event: Event): void => tellCutWords(event.target);
}
