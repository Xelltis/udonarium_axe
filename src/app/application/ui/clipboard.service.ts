import { DOCUMENT, inject, Injectable } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { SnackbarService } from '@axe/application/ui/snackbar.service';

/**
 * Copies by way of the page's own copying, which a browser still allows where it keeps the clipboard back:
 * a room opened over plain http has no clipboard to write to. What was held by the keyboard is given it back.
 */
function copyThroughPage(page: Document, text: string): boolean {
  const held = page.activeElement;
  const field = page.createElement('textarea');
  field.value = text;
  field.readOnly = true;
  field.style.position = 'fixed';
  field.style.opacity = '0';
  page.body.append(field);
  field.select();
  try {
    return page.execCommand('copy');
  } catch {
    return false;
  } finally {
    field.remove();
    if (held && 'focus' in held && typeof held.focus === 'function') held.focus({ preventScroll: true });
  }
}

/** Puts words on the clipboard, one way or the other, and says so where neither could. */
@Injectable({ providedIn: 'root' })
export class ClipboardService {
  private readonly document = inject(DOCUMENT);
  private readonly snackbar = inject(SnackbarService);
  private readonly t = inject(TRANSLATE_FN);

  /** Copies the words, resolving whether they got there; the reader is told where they did not. */
  async copy(text: string): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      if (copyThroughPage(this.document, text)) return true;
      this.snackbar.show(this.t('common.copyFailed'));
      return false;
    }
  }
}
