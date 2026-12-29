import { DOCUMENT, inject, Injectable, signal } from '@angular/core';
import { asksForYoki, parseYokiDoor, type YokiDoor } from '@axe/domain/yoki/yoki-door';

/** What the page was opened for: a session some page of Yoki hands over, or one it cannot take. */
export type YokiAsked = YokiDoor | 'newer' | 'unusable';

/**
 * Whether the page was opened by Yoki, to lay a room out for a session settled there. What takes the session in is
 * fetched with its door, so that a page opened for anything else fetches nothing.
 */
@Injectable({ providedIn: 'root' })
export class YokiAskService {
  private readonly window = inject(DOCUMENT).defaultView;

  readonly asked: YokiAsked | null = this.askedByAddress();
  /** Whether the door stands on the screen. */
  readonly standing = signal(this.asked !== null);

  /** Takes what was asked off the page's address, which would ask it again on a reload with nobody left to answer. */
  clearAddress(): void {
    const page = this.window;
    if (page && asksForYoki(page.location.hash)) {
      page.history.replaceState(null, '', page.location.pathname + page.location.search);
    }
  }

  private askedByAddress(): YokiAsked | null {
    const hash = this.window?.location.hash ?? '';
    return asksForYoki(hash) ? (parseYokiDoor(hash) ?? 'unusable') : null;
  }
}
