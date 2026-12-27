import { afterNextRender, ChangeDetectionStrategy, Component, ElementRef, inject, viewChildren } from '@angular/core';
import { ModalContent, ModalService } from '@axe/application/ui/modal.service';
import { TWIN_WAYS, type TwinWay } from '@axe/features/shelf/shelf-hands.service';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The box that asks what becomes of a thing whose name something on the shelf goes by already: whether it
 * takes the place of that one, goes beside it, or stays off the shelf, as Escape and closing the box leave it.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'shelf-twin-dialog',
  templateUrl: './shelf-twin-dialog.component.html',
  imports: [TranslocoModule],
  host: { class: 'block text-ui-text', '(keydown.escape)': 'onEscape($event)' },
})
export class ShelfTwinDialogComponent implements ModalContent {
  private readonly modalService = inject(ModalService);
  private readonly buttons = viewChildren<ElementRef<HTMLButtonElement>>('way');
  private readonly option = this.modalService.option as { title?: string; message?: string } | undefined;

  protected readonly ways = TWIN_WAYS;
  protected readonly message = this.option?.message ?? '';
  readonly modalTitle = this.option?.title ?? '';
  readonly modalFitsContent = true;

  constructor() {
    afterNextRender(() => this.buttons()[0]?.nativeElement.focus());
  }

  protected choose(way: TwinWay): void {
    this.modalService.resolve(way);
  }

  /** Leaves the shelf alone from Escape, keeping the key from the table behind. */
  protected onEscape(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.modalService.resolve('leave');
  }
}
