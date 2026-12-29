import { DOCUMENT, inject, Injectable, isDevMode, signal } from '@angular/core';
import { LoggerService } from '@axe/application/logging/logger.service';
import { forgetKeptApp } from '@axe/core/storage/kept-app';

/** How long after the start the files are held, so that nothing of the start waits for it, in milliseconds. */
const AFTER_START_MS = 5000;
/** How many of the files the page fetched the browser remembers the names of, for all of the start to be among them. */
const REMEMBERED_FILES = 1000;
const FIRST_SCRIPT = /(main-[\w-]+\.js)$/;

/**
 * Has the files of the app held in this browser (see `src/sw.js`), so that it opens again without a connection. Whoever
 * runs the site may have it off, by `app.offline` in `config.json`, and what was held is let go then.
 */
@Injectable({ providedIn: 'root' })
export class OfflineAppService {
  private readonly document = inject(DOCUMENT);
  private readonly window = this.document.defaultView;
  private readonly logger = inject(LoggerService);
  private readonly workers = this.window?.navigator.serviceWorker;
  private readonly barred = signal(false);
  /** Whether the site has the app held nowhere, and so has no worker of its own that could hear of a notice. */
  readonly isBarred = this.barred.asReadonly();

  constructor() {
    if (this.workers) this.window?.performance.setResourceTimingBufferSize?.(REMEMBERED_FILES);
  }

  /**
   * Goes by what the site says: true holds the files, false lets them go, and null, where the site was not asked, leaves
   * it as it was. Nothing is held while developing, where the files are other ones each time.
   */
  async follow(isOffered: boolean | null): Promise<void> {
    const { workers } = this;
    this.barred.set(isOffered === false);
    if (!workers || (isDevMode() && isOffered !== false)) return;
    try {
      if (isOffered === false) return await forgetKeptApp();
      if (isOffered === null && !(await workers.getRegistration(this.document.baseURI))) return;
      await new Promise((resolve) => setTimeout(resolve, AFTER_START_MS));
      await workers.register(new URL('sw.js', this.document.baseURI), { updateViaCache: 'none' });
      const { active } = await workers.ready;
      const build = this.build();
      if (build) active?.postMessage({ type: 'axe:opened', build, files: this.filesOpened() });
    } catch (reason) {
      this.logger.warn('アプリのファイルを手元に置けませんでした', reason);
    }
  }

  /** The build this page is of, by the name of its first script; empty where it has none of its own. */
  private build(): string {
    const scripts = [...this.document.querySelectorAll<HTMLScriptElement>('script[src]')];
    return scripts.map(({ src }) => FIRST_SCRIPT.exec(src)?.[1]).find(Boolean) ?? '';
  }

  /** What the page has fetched of its own site so far. */
  private filesOpened(): string[] {
    const fetched = this.window?.performance.getEntriesByType('resource') ?? [];
    return [...new Set(fetched.map(({ name }) => name))].filter((name) => name.startsWith(this.document.baseURI));
  }
}
