import { DOCUMENT } from '@angular/common';
import { computed, DestroyRef, effect, inject, Injectable, signal } from '@angular/core';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { AttachedDocuments } from '@axe/domain/ui/attached-documents';

/** The mark on the root of every document the app draws into while the dense layout is drawn, which `dense:` reads. */
export const DENSE_LAYOUT_ATTRIBUTE = 'data-dense';

/**
 * Whether this browser draws the wide screen's layout packed closer, so that less of the table is
 * covered: smaller buttons down the menu and along the toolbars, and smaller faces in the chat log.
 *
 * It is this browser's choice, off until it is made, and holds only on a screen wide enough for the
 * desktop layout. A narrow screen lays panels and menus out by rules of its own, and draws as it
 * always has whatever is chosen here.
 *
 * Drawn, it marks the root of every document the app draws into, a window a panel was taken out
 * into among them, and the `dense:` variant of the styles reads that mark: what a part draws in the
 * dense layout is written beside the classes it changes.
 */
@Injectable({ providedIn: 'root' })
export class DenseLayoutService {
  private readonly document = inject(DOCUMENT);
  private readonly viewport = inject(ViewportService);

  /** Whether this browser asked for the dense layout. */
  readonly chosen = signal(readLocal(STORAGE_KEYS.denseLayout) === '1');

  /** Whether the dense layout is drawn now: asked for, on a screen wide enough for the desktop layout. */
  readonly active = computed(() => this.chosen() && !this.viewport.isCompact());

  constructor() {
    const stopWatching = AttachedDocuments.onChange((documents) => this.mark(documents));
    inject(DestroyRef).onDestroy(stopWatching);
    effect(() => this.mark(AttachedDocuments.all()));
  }

  /** Turns the dense layout on or off, and keeps the choice in this browser. */
  set(chosen: boolean): void {
    this.chosen.set(chosen);
    writeLocal(STORAGE_KEYS.denseLayout, chosen ? '1' : null);
  }

  /** Turns the dense layout the other way, and keeps the choice in this browser. */
  toggle(): void {
    this.set(!this.chosen());
  }

  /** Writes whether the dense layout is drawn onto the app's own document and every window it draws into. */
  private mark(documents: readonly Document[]): void {
    const active = this.active();
    for (const document of new Set([this.document, ...documents])) {
      document.documentElement.toggleAttribute(DENSE_LAYOUT_ATTRIBUTE, active);
    }
  }
}
