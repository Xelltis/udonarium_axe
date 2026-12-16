import { DestroyRef, Directive, ElementRef, inject, output } from '@angular/core';

/**
 * Whether a key press asks to find words: Ctrl+F, or ⌘F on a Mac. A keyboard whose F key types
 * another letter still counts by where the key sits.
 */
export function isFindShortcut(event: KeyboardEvent): boolean {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return false;
  const key = event.key ?? '';
  return key.toLowerCase() === 'f' || (event.code === 'KeyF' && !/^[a-z]$/i.test(key));
}

/**
 * Takes Ctrl+F (⌘F on a Mac) from the browser for a window with a search of its own, as one that
 * draws only part of a long list, where the browser's find cannot see what is not drawn.
 *
 * The key is taken while the keyboard is inside the element, and also while the pointer is over it
 * with the keyboard elsewhere, as it is after a click on the table. The element tells it with
 * `find`, and the key goes no further.
 */
@Directive({
  selector: '[appFindKeys]',
  host: {
    '(keydown)': 'onKeydown($event)',
    '(pointerenter)': 'listenWhileHovered()',
    '(pointerleave)': 'stopListening()',
  },
})
export class FindKeysDirective {
  /** Ctrl+F was pressed for the element. */
  readonly find = output<void>();

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private hoveredDocument: Document | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stopListening());
  }

  /** Answers Ctrl+F pressed with the keyboard inside the element. */
  onKeydown(event: KeyboardEvent): void {
    if (!isFindShortcut(event)) return;
    event.preventDefault();
    this.find.emit();
  }

  /** Hears Ctrl+F from the whole page while the pointer is over the element. */
  listenWhileHovered(): void {
    const document = this.element.ownerDocument;
    if (this.hoveredDocument === document) return;
    this.stopListening();
    document.addEventListener('keydown', this.onHoveredKeydown);
    this.hoveredDocument = document;
  }

  /** Leaves Ctrl+F to the browser again once the pointer has left the element. */
  stopListening(): void {
    this.hoveredDocument?.removeEventListener('keydown', this.onHoveredKeydown);
    this.hoveredDocument = null;
  }

  private readonly onHoveredKeydown = (event: KeyboardEvent): void => {
    if (!event.defaultPrevented) this.onKeydown(event);
  };
}
