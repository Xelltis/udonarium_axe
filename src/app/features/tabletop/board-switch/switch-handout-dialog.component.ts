import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ModalContent, ModalService } from '@axe/application/ui/modal.service';
import { ImageStorage } from '@axe/core/storage/image-storage';
import type { SwitchHandoutPage } from '@axe/features/tabletop/board-switch/switch-handout.service';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The box a switch's note stands in on the presser's screen: its picture, which a press on it
 * enlarges and a second press brings back, and its words. A picture still on its way shows once it
 * arrives. Closing the box, or Escape, ends it.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'switch-handout-dialog',
  templateUrl: './switch-handout-dialog.component.html',
  imports: [TranslocoModule],
  host: { class: 'block text-ui-text', '(keydown.escape)': 'onEscape($event)' },
})
export class SwitchHandoutDialogComponent implements ModalContent {
  private readonly modalService = inject(ModalService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly images = inject(ImageStorage);
  private readonly sheet = viewChild.required<ElementRef<HTMLElement>>('sheet');

  protected readonly page: SwitchHandoutPage;
  readonly modalTitle: string;
  readonly modalFitsContent = true;

  /** Whether the picture is shown as large as the screen allows. */
  protected readonly enlarged = signal(false);

  /** Where the picture is read from, empty while the room has none of it. */
  protected readonly imageUrl = computed(() => {
    this.objectChange.fileVersion();
    return this.page.imageIdentifier.length > 0 ? (this.images.get(this.page.imageIdentifier)?.url ?? '') : '';
  });

  constructor() {
    const raw = this.modalService.option as Partial<SwitchHandoutPage> | undefined;
    this.page = { title: raw?.title ?? '', imageIdentifier: raw?.imageIdentifier ?? '', text: raw?.text ?? '' };
    this.modalTitle = this.page.title;
    afterNextRender(() => this.sheet().nativeElement.focus());
  }

  protected toggleSize(): void {
    this.enlarged.update((enlarged) => !enlarged);
  }

  /** Closes from Escape, keeping the key from the table behind. */
  protected onEscape(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.modalService.resolve(null);
  }
}
