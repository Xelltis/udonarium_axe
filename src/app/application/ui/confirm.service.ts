import { inject, Injectable, Injector } from '@angular/core';
import { ConfirmDialogOption } from '@axe/application/ui/confirm-option';
import { ModalService } from '@axe/application/ui/modal.service';
import { whileInSight } from '@axe/application/ui/out-of-sight-windows';
import { CONFIRM_DIALOG_LOADER } from '@axe/application/ui/overlay-components';

@Injectable({ providedIn: 'root' })
export class ConfirmService {
  private readonly modalService = inject(ModalService);
  private readonly loadDialog = inject(CONFIRM_DIALOG_LOADER);
  private readonly injector = inject(Injector);

  /**
   * Asks the reader a yes-or-no question, resolving true only on an explicit yes.
   *
   * The question opens in the confirm dialog through the modal service, which fetches the dialog the
   * first time one is asked, and a dismissed dialog, or one that could not be fetched, answers false.
   * Until a dialog has been handed in it falls back to the browser's own `window.confirm`. Given a signal, the dialog is taken away unanswered, answering false, once the
   * signal is aborted, as a question a person did not answer in time is; a question about a thing
   * goes the same way once this seat may no longer know of it (see `ConfirmDialogOption.about`).
   */
  ask(option: ConfirmDialogOption | string, signal?: AbortSignal): Promise<boolean> {
    const { about, ...asked } = typeof option === 'string' ? { message: option } : option;
    if (!this.loadDialog) return Promise.resolve(window.confirm(asked.message));
    const kept = about ? whileInSight(this.injector, about, signal) : null;
    if (about && !kept) return Promise.resolve(false);
    return this.modalService
      .openLazy<unknown>(this.loadDialog, asked, undefined, kept?.signal ?? signal)
      .then((answer) => answer === true)
      .catch(() => false)
      .finally(() => kept?.stop());
  }
}
