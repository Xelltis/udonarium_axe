import { DestroyRef, effect, inject, Injectable } from '@angular/core';
import { MovePlannerService } from '@axe/application/tabletop/move-planner.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { isTypingTarget, takesTypedText } from '@axe/core/input/typing-target';
import { isElementNode } from '@axe/core/util/dom-node';

/** The layer of the page the table is drawn in. */
const TABLE_LAYER = '#app-table-layer';

/**
 * The hand and the keys, while a move is being worked out.
 *
 * The piece is left where it stands during a planned move, so nothing is holding the pointer
 * and the way has to be drawn from the table itself. The press that opens the move lets go
 * over the piece, and the click that follows it is that same press finishing rather than a
 * choice, so clicks are only listened to once the pointer has been let go of.
 */
@Injectable({ providedIn: 'root' })
export class MovePlanEventHandlerService {
  private readonly movePlan = inject(MovePlannerService);
  private readonly tablePick = inject(TablePickService);
  private readonly destroyRef = inject(DestroyRef);

  private listening = false;
  private armed = false;
  /** The move the press in hand belongs to, so a press cannot answer for the move after it. */
  private armedFor = 0;

  constructor() {
    effect(() => {
      const opening = this.movePlan.openings();
      if (this.movePlan.isPlanning()) this.listen(opening);
      else this.stop();
    });
    this.destroyRef.onDestroy(() => this.stop());
  }

  private listen(opening: number): void {
    // Every move opens on a press that has yet to finish, this one included: a move opened
    // while another is already open would be closed by the very press that opened it, since the
    // click that press ends with would be taken for a choice.
    if (this.armedFor !== opening) {
      this.armedFor = opening;
      this.armed = false;
    }
    if (this.listening) return;
    this.listening = true;
    this.armed = false;
    document.addEventListener('pointermove', this.onPointerMove, true);
    document.addEventListener('pointerdown', this.onPointerDown, true);
    document.addEventListener('click', this.onClick, true);
    document.addEventListener('contextmenu', this.onContextMenu, true);
    document.addEventListener('keydown', this.onKeyDown, true);
  }

  private stop(): void {
    if (!this.listening) return;
    this.listening = false;
    document.removeEventListener('pointermove', this.onPointerMove, true);
    document.removeEventListener('pointerdown', this.onPointerDown, true);
    document.removeEventListener('click', this.onClick, true);
    document.removeEventListener('contextmenu', this.onContextMenu, true);
    document.removeEventListener('keydown', this.onKeyDown, true);
  }

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (!this.onTable(event)) return;
    const at = this.tablePoint(event);
    this.movePlan.lookAt(at.x, at.y);
  };

  private readonly onPointerDown = (): void => {
    this.armed = true;
  };

  private readonly onClick = (event: MouseEvent): void => {
    if (!this.armed || !this.onTable(event)) return;
    event.preventDefault();
    event.stopPropagation();
    // A square the reach shows but the piece could not end on is no way, and no way out either.
    if (this.movePlan.pointsAtNowhere()) return;
    if (event.shiftKey) {
      this.movePlan.settle();
      return;
    }
    // A tap that would walk the piece nowhere is the way out of a move, since a hand with no
    // keys to hold has nothing else to say "leave it" with.
    if (!this.movePlan.hasWay()) {
      this.movePlan.cancel();
      return;
    }
    void this.movePlan.run();
  };

  /**
   * A press held down settles the leg drawn so far, as shift and a click does.
   *
   * A long press is the only second button a finger has, and it is already carrying the
   * context menu, so the menu is kept shut for as long as a move is being worked out.
   */
  private readonly onContextMenu = (event: MouseEvent): void => {
    if (!this.onTable(event)) return;
    event.preventDefault();
    event.stopPropagation();
    this.movePlan.settle();
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    // A setting just ticked keeps the focus and has no use of its own for these two keys, unlike for space.
    if (takesTypedText(event.target)) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      this.movePlan.cancel();
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      void this.movePlan.run();
      return;
    }
    // Space is the table's own key while a move is open: nothing on the page has the focus,
    // so it would otherwise scroll the room out from under the reader.
    if ((event.key === ' ' || event.code === 'Space') && !isTypingTarget(event.target)) {
      event.preventDefault();
      this.movePlan.toggleJump();
    }
  };

  /**
   * Whether the pointer is over the table: within the table's layer, where the line of sight through
   * it lands on a face of the table (the floor, a wall drawn with a picture or a white board) or on
   * a block standing on one, as the table is drawn. What the move puts on the screen is not the
   * table, however it is drawn over it: a press on the band at the foot of the screen is an answer
   * to the move, not a place to walk to.
   */
  private onTable(event: MouseEvent): boolean {
    const target = event.target;
    if (!isElementNode(target) || !target.closest(TABLE_LAYER)) return false;
    if (target.closest('[data-move-plan-control]')) return false;
    return this.tablePick.faceAt(event.clientX, event.clientY, { stopsAt: () => true }) !== null;
  }

  private tablePoint(event: MouseEvent): { x: number; y: number } {
    return this.tablePick.landingAt(event.clientX, event.clientY);
  }
}
