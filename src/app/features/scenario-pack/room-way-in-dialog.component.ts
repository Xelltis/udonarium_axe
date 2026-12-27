import { afterNextRender, ChangeDetectionStrategy, Component, ElementRef, inject, viewChildren } from '@angular/core';
import { ModalContent, ModalService } from '@axe/application/ui/modal.service';
import type { RoomWayIn } from '@axe/domain/peer/reload-check';
import { ROOM_WAYS_IN } from '@axe/features/scenario-pack/room-way-in.service';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The box that asks what becomes of a saved room brought into the one in play. It opens on leaving it
 * alone, so that a key pressed in passing takes nothing away; Escape leaves it alone as well.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'room-way-in-dialog',
  templateUrl: './room-way-in-dialog.component.html',
  imports: [TranslocoModule],
  host: { class: 'block text-ui-text', '(keydown.escape)': 'onEscape($event)' },
})
export class RoomWayInDialogComponent implements ModalContent {
  private readonly modalService = inject(ModalService);
  private readonly buttons = viewChildren<ElementRef<HTMLButtonElement>>('way');

  protected readonly ways = ROOM_WAYS_IN;
  readonly modalTitle = (this.modalService.option as { title?: string } | undefined)?.title ?? '';
  readonly modalFitsContent = true;

  constructor() {
    afterNextRender(() => this.buttons()[this.ways.indexOf('leave')]?.nativeElement.focus());
  }

  protected choose(way: RoomWayIn): void {
    this.modalService.resolve(way);
  }

  /** Leaves the room alone from Escape, keeping the key from the table behind. */
  protected onEscape(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.modalService.resolve('leave');
  }
}
