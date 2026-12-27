import { DestroyRef, inject, Injectable } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ModalService } from '@axe/application/ui/modal.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { filesLoading$ } from '@axe/core/event/domain-events';

/** How long files are read before the reader is told so: most are done within it. */
export const QUIET_MS = 800;

/** Longer than any load goes on, as the notice is taken away once the load is done. */
const UNTIL_DONE_MS = 60 * 60_000;

/**
 * Tells the reader that files are still being read, as a large room is for several seconds, with
 * nothing else on the screen to show for it. Nothing is said over a question the load has asked, and
 * another notice shown meanwhile is left as it is.
 */
@Injectable({ providedIn: 'root' })
export class FilesLoadingEventHandlerService {
  private readonly snackbar = inject(SnackbarService);
  private readonly modal = inject(ModalService);
  private readonly t = inject(TRANSLATE_FN);

  constructor() {
    filesLoading$.subscribe(({ done }) => this.follow(done), inject(DestroyRef));
  }

  private follow(done: Promise<unknown>): void {
    let said: number | null = null;
    const waiting = setInterval(() => {
      if (this.modal.isShow) return;
      clearInterval(waiting);
      this.snackbar.show(this.t('feature.file.loading'), { ms: UNTIL_DONE_MS });
      said = this.snackbar.current()?.id ?? null;
    }, QUIET_MS);
    const finish = () => {
      clearInterval(waiting);
      if (said !== null && this.snackbar.current()?.id === said) this.snackbar.dismiss();
    };
    void done.then(finish, finish);
  }
}
