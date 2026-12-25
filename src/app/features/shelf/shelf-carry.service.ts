import { DestroyRef, inject, Injectable } from '@angular/core';
import { ShelfService } from '@axe/application/shelf/shelf.service';
import { HeldPieceService } from '@axe/application/tabletop/held-piece.service';
import { TableHistoryService } from '@axe/application/tabletop/history/table-history.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { SYNC_WRITE_DELAY_MS } from '@axe/core/util/sync-write-delay';
import { GameCharacter } from '@axe/domain/character/game-character';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { ShelfHandsService } from '@axe/features/shelf/shelf-hands.service';
import { clampToTable, isTabletopDropTarget } from '@axe/ui/tabletop/table-drop-target';

/** What a card of the shelf is dragged as, holding the id of the thing on it. */
export const SHELF_DRAG_TYPE = 'application/x-axe-shelf';

/**
 * What the part of the panel that takes a thing let go of over it is marked with. It takes the pointer all the
 * while something is being dragged, when the rest of a panel lets it through to the table.
 */
const CATCH_SELECTOR = '[data-shelf-catch]';

/** How long after a thing is let go of all its drag put off has been written, and it can be put back. */
const DROP_SETTLE_MS = SYNC_WRITE_DELAY_MS * 3;

/**
 * Carrying things between the shelf and the table while the shelf is open: a card dragged onto the table is
 * laid where it is let go of, a sheet dragged onto a character is added to its own, and what is carried off
 * the table and let go of over the shelf goes on it, back on the table where it stood.
 */
@Injectable()
export class ShelfCarryService {
  private readonly shelf = inject(ShelfService);
  private readonly hands = inject(ShelfHandsService);
  private readonly heldPiece = inject(HeldPieceService);
  private readonly selection = inject(SelectionSignalService);
  private readonly history = inject(TableHistoryService);
  private readonly tablePick = inject(TablePickService);
  private readonly objectStore = inject(ObjectStore);

  constructor() {
    document.addEventListener('dragover', this.onDragOver);
    document.addEventListener('drop', this.onDrop);
    window.addEventListener('pointerup', this.onRelease, true);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('dragover', this.onDragOver);
      document.removeEventListener('drop', this.onDrop);
      window.removeEventListener('pointerup', this.onRelease, true);
    });
  }

  private readonly onDragOver = (event: DragEvent): void => {
    if (event.dataTransfer?.types?.includes(SHELF_DRAG_TYPE)) event.preventDefault();
  };

  private readonly onDrop = (event: DragEvent): void => {
    const id = event.dataTransfer?.getData(SHELF_DRAG_TYPE);
    const { clientX, clientY } = event;
    if (!id || !isTabletopDropTarget(document.elementFromPoint(clientX, clientY))) return;
    event.preventDefault();
    const entry = this.shelf.entries().find((one) => one.id === id);
    if (!entry) return;
    if (entry.kind === 'room') {
      void this.hands.openRoom(entry);
      return;
    }
    const hit = entry.kind === 'sheet' ? this.tablePick.pressedAt(clientX, clientY) : null;
    const under = hit ? this.objectStore.get(hit.target.id) : null;
    if (under instanceof GameCharacter) {
      void this.hands.fillIn(entry, [under]);
      return;
    }
    const at = clampToTable(this.tablePick.landingAt(clientX, clientY), TableSelecter.instance.viewTable);
    void this.hands.bringOut(entry, at);
  };

  /**
   * Heard before the table hears that the thing is let go of, while what the hand is doing can still be
   * named to be taken back.
   */
  private readonly onRelease = (event: PointerEvent): void => {
    const held = this.heldPiece.held();
    if (!held || !document.elementFromPoint(event.clientX, event.clientY)?.closest(CATCH_SELECTOR)) return;
    const carried = this.selection.isSelected(held.identifier)
      ? [...this.selection.selectedObjects()]
      : [held.identifier];
    const putBack = this.history.takingBack();
    setTimeout(() => {
      putBack?.();
      const things = carried.map((identifier) => this.objectStore.get(identifier));
      void this.hands.keep(things.filter((thing) => thing instanceof TabletopObject));
    }, DROP_SETTLE_MS);
  };
}
