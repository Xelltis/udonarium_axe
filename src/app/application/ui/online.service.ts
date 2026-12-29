import { DestroyRef, DOCUMENT, inject, Injectable, signal } from '@angular/core';

/** Whether the device has any connection at all, as the browser tells it. */
@Injectable({ providedIn: 'root' })
export class OnlineService {
  private readonly window = inject(DOCUMENT).defaultView;
  private readonly held = signal(this.window?.navigator.onLine !== false);
  readonly isOnline = this.held.asReadonly();

  constructor() {
    const page = this.window;
    if (!page) return;
    const changed = () => this.held.set(page.navigator.onLine);
    page.addEventListener('online', changed);
    page.addEventListener('offline', changed);
    inject(DestroyRef).onDestroy(() => {
      page.removeEventListener('online', changed);
      page.removeEventListener('offline', changed);
    });
  }
}
