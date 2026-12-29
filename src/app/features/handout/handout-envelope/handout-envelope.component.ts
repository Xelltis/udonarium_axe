import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ModalContent, ModalService } from '@axe/application/ui/modal.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { HandoutRole } from '@axe/domain/handout/handout-role';
import { HandoutSheetComponent } from '@axe/features/handout/handout-sheet/handout-sheet.component';
import { TranslocoModule } from '@jsverse/transloco';

/** How long the envelope takes to open, after which its sheet stands in its place, in milliseconds. */
const OPENING_MS = 900;

/** Which role an envelope holds, and what is told once its seal was broken. */
export interface HandoutEnvelopeOption {
  readonly role: string;
  readonly onOpened: () => void;
}

/** A role as it arrives at its player: an envelope under seal, on this screen alone, and once opened what is in it. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'handout-envelope',
  templateUrl: './handout-envelope.component.html',
  imports: [HandoutSheetComponent, TranslocoModule],
  host: { class: 'block text-ui-text' },
})
export class HandoutEnvelopeComponent implements ModalContent {
  private readonly modals = inject(ModalService);
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly option = this.modals.option as HandoutEnvelopeOption;
  private readonly seal = viewChild<ElementRef<HTMLElement>>('seal');

  readonly modalTitle = inject(TRANSLATE_FN)('feature.handout.arrived');
  readonly modalFitsContent = true;

  protected readonly state = signal<'sealed' | 'opening' | 'open'>('sealed');
  protected readonly role = computed(() => {
    this.objectChange.versionOf(this.option.role)();
    const role = this.objectStore.get(this.option.role);
    return role instanceof HandoutRole ? role : null;
  });
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    afterNextRender(() => this.seal()?.nativeElement.focus());
    inject(DestroyRef).onDestroy(() => {
      if (this.timer !== null) clearTimeout(this.timer);
    });
  }

  protected open(): void {
    if (this.state() !== 'sealed') return;
    this.option.onOpened();
    this.state.set('opening');
    this.timer = setTimeout(() => this.state.set('open'), OPENING_MS);
  }

  protected close(): void {
    this.modals.resolve(null);
  }
}
