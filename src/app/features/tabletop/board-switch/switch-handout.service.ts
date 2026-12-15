import { inject, Injectable } from '@angular/core';
import { ModalService } from '@axe/application/ui/modal.service';

/** A note a switch shows whoever pressed it: its title, one of the room's pictures, and its words. */
export interface SwitchHandoutPage {
  title: string;
  /** The picture's identifier among the room's images, empty for none. */
  imageIdentifier: string;
  text: string;
}

/**
 * Shows a switch's note to whoever pressed it, in a box on their screen alone. The box is fetched the
 * first time a switch shows one.
 */
@Injectable({ providedIn: 'root' })
export class SwitchHandoutService {
  private readonly modal = inject(ModalService);

  /** Settles once the box is closed, or could not be opened. */
  async show(page: SwitchHandoutPage): Promise<void> {
    await this.modal.openLazy<null>(
      () =>
        import('@axe/features/tabletop/board-switch/switch-handout-dialog.component').then(
          (m) => m.SwitchHandoutDialogComponent
        ),
      page
    );
  }
}
