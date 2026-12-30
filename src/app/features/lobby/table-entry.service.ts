import { inject, Injectable } from '@angular/core';
import { HeldTableService } from '@axe/application/file/held-table.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { WithheldEntryService } from '@axe/features/lobby/withheld-entry';

/**
 * Asks what a seat needs asking before it joins a room somebody else opened: what of a table opened on
 * its page from a save goes along, as things got ready there may be meant for the room, and those of the
 * table everybody played on last time would stand there twice; and, where any of it goes along, whether
 * its withheld parts may (see {@link WithheldEntryService}). A table left on the page from another room is
 * left behind unasked, as leaving a room by its button leaves it.
 */
@Injectable({ providedIn: 'root' })
export class TableEntryService {
  private readonly modal = inject(ModalService);
  private readonly heldTable = inject(HeldTableService);
  private readonly withheld = inject(WithheldEntryService);

  /** Whether the seat goes on into the room of this id, and of this key on a room server, null for a room without one. */
  async mayJoin(roomId: string, roomKey: string | null): Promise<boolean> {
    const origin = this.heldTable.originFor(roomId);
    if (origin === 'room') return true;
    if (origin === 'file') {
      const along = await this.modal.openLazy<readonly string[]>(() =>
        import('@axe/features/lobby/table-entry-dialog/table-entry-dialog.component').then(
          (m) => m.TableEntryDialogComponent
        )
      );
      if (!along) return false;
      this.heldTable.takeAlong(roomId, along);
      if (along.length < 1) return true;
    }
    return this.withheld.mayEnter(roomKey);
  }
}
