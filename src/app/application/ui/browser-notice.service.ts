import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { Logger } from '@axe/core/logging/logger';

/** A notice the browser shows over whatever the reader is looking at. */
export interface BrowserNotice {
  readonly title: string;
  readonly body: string;
  /** What it is about: a notice takes the place of an earlier one about the same, from any page of the app. */
  readonly about: string;
  /** What pressing it does, once the app is brought to the front. */
  readonly press?: () => void;
}

/**
 * How notices stand in this browser: `unsupported` where it has none, or shows none from a page, as on a
 * phone; else what the reader answered it, `default` for not asked yet.
 */
export type BrowserNoticeState = NotificationPermission | 'unsupported';

/** The picture a notice carries. */
const NOTICE_ICON = 'assets/icons/icon-180.png';

/** Asks the browser for leave to show notices, and shows them. */
@Injectable({ providedIn: 'root' })
export class BrowserNoticeService {
  private readonly viewport = inject(ViewportService);
  private readonly permission = signal(BrowserNoticeService.asked());

  /** How notices stand now, followed as the reader answers here or changes their mind in the browser. */
  readonly state = computed<BrowserNoticeState>(() => {
    const permission = this.permission();
    return permission === null || this.viewport.touchOnly() ? 'unsupported' : permission;
  });

  constructor() {
    this.followSettings();
  }

  /** Asks the reader for leave, where they have not answered yet. Whether notices may be shown then. */
  async request(): Promise<boolean> {
    if (this.state() === 'default') {
      await Notification.requestPermission();
      this.permission.set(BrowserNoticeService.asked());
    }
    return this.state() === 'granted';
  }

  /** Shows a notice; nothing where the browser may not. */
  show(notice: BrowserNotice): void {
    if (this.state() !== 'granted') return;
    try {
      const shown = new Notification(notice.title, { body: notice.body, tag: notice.about, icon: NOTICE_ICON });
      shown.onclick = () => {
        window.focus();
        shown.close();
        notice.press?.();
      };
    } catch (reason) {
      // A browser may have notices and still show none from a page, wanting a service worker for them.
      Logger.warn('[BrowserNotice] 通知を出せませんでした', reason);
      this.permission.set(null);
    }
  }

  /** What the reader answered so far; null for a browser with no notices. */
  private static asked(): NotificationPermission | null {
    return typeof Notification === 'undefined' ? null : Notification.permission;
  }

  private followSettings(): void {
    const destroyRef = inject(DestroyRef);
    if (typeof navigator === 'undefined' || typeof navigator.permissions?.query !== 'function') return;
    navigator.permissions
      .query({ name: 'notifications' })
      .then((status) => {
        const follow = () => this.permission.set(BrowserNoticeService.asked());
        status.addEventListener('change', follow);
        destroyRef.onDestroy(() => status.removeEventListener('change', follow));
      })
      .catch(() => undefined);
  }
}
