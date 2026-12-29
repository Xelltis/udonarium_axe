import { computed, DestroyRef, DOCUMENT, inject, Injectable, signal } from '@angular/core';

/** What a browser hands a page that may be put among the apps of the device, to ask its reader whether to. */
interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
}

/** The page keeps what it was handed before the app was there to take it, as `index.html` writes it down. */
type InstallWindow = Window & { axeInstallPrompt?: InstallPrompt | null };

/**
 * How the app is put among the apps of the device: by a question of the browser's own (`asks`), by steps the reader
 * takes, as on an iPhone or iPad (`steps`), or not at all: it is there already, or this browser has no way.
 */
export type InstallWay = 'asks' | 'steps' | null;

@Injectable({ providedIn: 'root' })
export class InstallAppService {
  private readonly window = inject(DOCUMENT).defaultView as InstallWindow | null;
  private readonly prompt = signal<InstallPrompt | null>(this.window?.axeInstallPrompt ?? null);
  private readonly isInstalled = signal(this.standsAlone());

  readonly way = computed<InstallWay>(() => {
    if (this.isInstalled()) return null;
    if (this.prompt()) return 'asks';
    return this.isOnAppleTouch() ? 'steps' : null;
  });

  constructor() {
    const page = this.window;
    if (!page) return;
    const offered = (event: Event) => {
      event.preventDefault();
      this.prompt.set(event as InstallPrompt);
    };
    const installed = () => this.isInstalled.set(true);
    page.addEventListener('beforeinstallprompt', offered);
    page.addEventListener('appinstalled', installed);
    inject(DestroyRef).onDestroy(() => {
      page.removeEventListener('beforeinstallprompt', offered);
      page.removeEventListener('appinstalled', installed);
    });
  }

  /** Has the browser ask its question, which it does once for each time it offers to. */
  async ask(): Promise<void> {
    const prompt = this.prompt();
    if (!prompt) return;
    this.prompt.set(null);
    if (this.window) this.window.axeInstallPrompt = null;
    await prompt.prompt();
  }

  private standsAlone(): boolean {
    const page = this.window;
    if (!page) return false;
    const isStandalone = (page.navigator as Navigator & { standalone?: boolean }).standalone === true;
    return isStandalone || page.matchMedia('(display-mode: standalone)').matches;
  }

  /** Whether this is an iPhone or an iPad, the latter of which says it is a Mac, though no Mac is touched. */
  private isOnAppleTouch(): boolean {
    const { userAgent, maxTouchPoints } = this.window?.navigator ?? { userAgent: '', maxTouchPoints: 0 };
    return /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
  }
}
