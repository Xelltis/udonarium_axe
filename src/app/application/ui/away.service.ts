import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { AttachedDocuments } from '@axe/domain/ui/attached-documents';

/** Whether somebody is looking at a document: it is on the screen, and the keys go to it. */
function isLookedAt(document: Document): boolean {
  return !document.hidden && (typeof document.hasFocus !== 'function' || document.hasFocus());
}

/**
 * Whether the reader is looking at something else: another tab, another window or another
 * application, with none of the app's own windows, those a panel was taken out into among them, in
 * front.
 */
@Injectable({ providedIn: 'root' })
export class AwayService {
  private readonly held = signal(false);
  private documents: readonly Document[] = [];

  /** Whether the reader is away from the app now. */
  readonly away = this.held.asReadonly();

  constructor() {
    const stop = AttachedDocuments.onChange((documents) => this.watch(documents));
    inject(DestroyRef).onDestroy(() => {
      stop();
      this.watch([]);
    });
  }

  private watch(documents: readonly Document[]): void {
    for (const document of this.documents) this.listen(document, false);
    this.documents = documents;
    for (const document of documents) this.listen(document, true);
    this.look();
  }

  private listen(document: Document, on: boolean): void {
    const change = on ? 'addEventListener' : 'removeEventListener';
    document[change]('visibilitychange', this.look);
    document.defaultView?.[change]('focus', this.look);
    document.defaultView?.[change]('blur', this.look);
  }

  private readonly look = (): void => {
    this.held.set(this.documents.length > 0 && !this.documents.some(isLookedAt));
  };
}
