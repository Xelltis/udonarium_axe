import { DestroyRef, inject, Injectable } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { TableFocusService } from '@axe/application/tabletop/table-focus.service';
import { ViewCarryService } from '@axe/application/tabletop/view-carry.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { TurnFocusPreferenceService } from '@axe/application/ui/turn-focus-preference.service';
import { focusViews$, gatherViews$ } from '@axe/core/event/domain-events';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';

/**
 * Brings this screen's view to the piece the game master calls every view to, and makes the piece
 * flash, each time it is called, unless the reader has said their view stays where it is; and to where
 * a switch brings every view, a piece or a point on the table in view, as the same word allows.
 *
 * The master's call only as called by the game master's seat: called by any other seat, or by a peer
 * nobody knows, nothing moves. A switch's from whatever seat pressed it, as the master set the switch
 * up. Only where the view may be carried off unasked, as {@link ViewCarryService} has it, as for a turn
 * beginning: a piece this reader cannot see is neither gone to nor made to flash, so that the call
 * tells nobody where it stands, and a point on another table than the one in view is not gone to.
 */
@Injectable({ providedIn: 'root' })
export class ViewGatherEventHandlerService {
  private readonly permission = inject(RolePermissionService);
  private readonly preference = inject(TurnFocusPreferenceService);
  private readonly viewCarry = inject(ViewCarryService);
  private readonly tableFocus = inject(TableFocusService);
  private readonly selection = inject(SelectionSignalService);

  constructor() {
    const destroyRef = inject(DestroyRef);
    gatherViews$.subscribe((event) => {
      if (!this.permission.canPeerSeeHidden(event.from)) return;
      if (this.preference.followsGathering()) this.goToPiece(event.identifier);
    }, destroyRef);
    focusViews$.subscribe((event) => {
      if (!this.preference.followsGathering()) return;
      if ('piece' in event) {
        this.goToPiece(event.piece);
        return;
      }
      if (event.table !== TableSelecter.instance.viewTableIdentifier || !this.viewCarry.mayCarryOff()) return;
      this.selection.focusToCoordinate(event.x, event.y, event.z);
    }, destroyRef);
  }

  /** Brings the view to a piece and makes it flash, where the view may be carried off to it. */
  private goToPiece(identifier: string): void {
    const piece = this.viewCarry.pieceToCarryTo(identifier);
    if (!piece) return;
    this.tableFocus.focusOn(piece);
    this.selection.highlightObject(piece.identifier);
  }
}
