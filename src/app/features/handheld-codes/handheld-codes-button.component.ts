import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { TranslocoModule } from '@jsverse/transloco';

/** The button that shows the codes phones are let in by, which says as well whether the reader holds one already. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'handheld-codes-button',
  templateUrl: './handheld-codes-button.component.html',
  imports: [TranslocoModule],
})
export class HandheldCodesButtonComponent {
  private readonly modal = inject(ModalService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly t = inject(TRANSLATE_FN);

  /** Whether the button is its mark alone, among others of one height. */
  readonly iconOnly = input(false);

  protected readonly isInHand = computed(() => {
    this.objectChange.trackMyCursor();
    return !!PeerCursor.myCursor?.handheld;
  });

  protected open(): void {
    void this.modal.openLazy(
      () => import('@axe/features/handheld-codes/handheld-codes.component').then((m) => m.HandheldCodesComponent),
      { title: this.t('feature.handheld.connect'), width: 420, height: 560 }
    );
  }
}
