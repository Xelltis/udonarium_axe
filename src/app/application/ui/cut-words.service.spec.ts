import { TestBed } from '@angular/core/testing';
import { CutWordsService, tellCutWords } from '@axe/application/ui/cut-words.service';
import { AttachedDocuments } from '@axe/domain/ui/attached-documents';

describe('words cut short', () => {
  let held: HTMLElement;

  /** Draws a page of its own, each element with `data-room` given that much room for what it says. */
  function draw(html: string): HTMLElement {
    held.innerHTML = html;
    for (const element of held.querySelectorAll<HTMLElement>('[data-room]')) {
      Object.defineProperty(element, 'clientWidth', { get: () => Number(element.dataset['room']), configurable: true });
      Object.defineProperty(element, 'scrollWidth', { get: () => 100, configurable: true });
    }
    return held.querySelector<HTMLElement>('.truncate')!;
  }

  beforeEach(() => {
    held = document.createElement('div');
    document.body.append(held);
  });

  afterEach(() => held.remove());

  it('are told whole as the pointer comes over them, the names of the icons among them left out', () => {
    const words = draw(
      '<p class="truncate" data-room="40"><i class="material-icons">lock</i> 蒼き月の <b>継承者</b></p>'
    );

    tellCutWords(words.querySelector('b'));

    expect(words.title).toBe('蒼き月の 継承者');
  });

  it('are told as they stand each time, and no more once they fit', () => {
    const words = draw('<p class="truncate" data-room="40">勇者</p>');
    tellCutWords(words);
    words.textContent = '魔王';
    tellCutWords(words);
    expect(words.title).toBe('魔王');

    words.dataset['room'] = '100';
    tellCutWords(words);
    expect(words.hasAttribute('title')).toBe(false);
  });

  it('are left alone where they fit, or are told of already', () => {
    const fitting = draw('<p class="truncate" data-room="100">勇者</p>');
    tellCutWords(fitting);
    expect(fitting.hasAttribute('title')).toBe(false);

    const held = draw('<button title="勇者を選ぶ"><span class="truncate" data-room="40">勇者</span></button>');
    tellCutWords(held);
    expect(held.hasAttribute('title')).toBe(false);

    const tooltip = draw('<p class="truncate" data-text-tooltip data-room="40">勇者</p>');
    tellCutWords(tooltip);
    expect(tooltip.hasAttribute('title')).toBe(false);
  });

  it('are listened for in every window the app draws into, and in none once it is put away', () => {
    AttachedDocuments.reset(document);
    TestBed.inject(CutWordsService);
    const words = draw('<p class="truncate" data-room="40">勇者</p>');
    words.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    expect(words.title).toBe('勇者');

    TestBed.resetTestingModule();
    const later = draw('<p class="truncate" data-room="40">魔王</p>');
    later.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    expect(later.hasAttribute('title')).toBe(false);
  });
});
