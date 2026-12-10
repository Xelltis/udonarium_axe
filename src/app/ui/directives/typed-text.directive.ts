import { Directive, output } from '@angular/core';

/**
 * Whether the keyboard of a browser with this user agent composes every word it types, as
 * Android's do, so that holding back the words being composed would hold back all typing.
 */
export function composesEveryWord(userAgent: string): boolean {
  return /android \d+/i.test(userAgent);
}

const PASSES_COMPOSED_TEXT = typeof navigator !== 'undefined' && composesEveryWord(navigator.userAgent);

/**
 * Hands on the text of a field as it is typed in, holding back a word an input method is still
 * making until it is made, so that whatever the text is written to, and drawn back into the field
 * from, cannot break the word off. On keyboards that make every word that way, as Android's, the
 * text is handed on as it is typed.
 */
@Directive({
  selector: 'input[appTypedText],textarea[appTypedText]',
  host: {
    '(input)': 'onInput($event)',
    '(compositionstart)': 'onCompositionStart()',
    '(compositionend)': 'onCompositionEnd($event)',
  },
})
export class TypedTextDirective {
  /** The field's text, each time it changes outside a word being made. */
  readonly typed = output<string>({ alias: 'appTypedText' });

  private composing = false;

  protected onInput(event: Event): void {
    if (this.composing && !PASSES_COMPOSED_TEXT) return;
    this.typed.emit(textOf(event));
  }

  protected onCompositionStart(): void {
    this.composing = true;
  }

  protected onCompositionEnd(event: Event): void {
    this.composing = false;
    if (!PASSES_COMPOSED_TEXT) this.typed.emit(textOf(event));
  }
}

function textOf(event: Event): string {
  return (event.target as HTMLInputElement | HTMLTextAreaElement).value;
}
