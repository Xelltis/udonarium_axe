import { DestroyRef, inject, Injectable } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { TableFocusService } from '@axe/application/tabletop/table-focus.service';
import { ViewCarryService } from '@axe/application/tabletop/view-carry.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { TurnFocusPreferenceService } from '@axe/application/ui/turn-focus-preference.service';
import { gatherViews$ } from '@axe/core/event/domain-events';

/**
 * Brings this screen's view to the piece the game master calls every view to, and makes the piece
 * flash, each time it is called, unless the reader has said their view stays where it is.
 *
 * Only as called by the game master's seat: called by any other seat, or by a peer nobody knows,
 * nothing moves. Only where the view may be carried off unasked, as {@link ViewCarryService} has it,
 * as for a turn beginning: a piece this reader cannot see is neither gone to nor made to flash, so
 * that the call tells nobody where it stands.
 */
@Injectable({ providedIn: 'root' })
export class ViewGatherEventHandlerService {
  private readonly permission = inject(RolePermissionService);
  private readonly preference = inject(TurnFocusPreferenceService);
  private readonly viewCarry = inject(ViewCarryService);
  private readonly tableFocus = inject(TableFocusService);
  private readonly selection = inject(SelectionSignalService);

  constructor() {
    gatherViews$.subscribe((event) => {
      if (!this.permission.canPeerSeeHidden(event.from)) return;
      if (!this.preference.followsGathering()) return;
      const piece = this.viewCarry.pieceToCarryTo(event.identifier);
      if (!piece) return;
      this.tableFocus.focusOn(piece);
      this.selection.highlightObject(piece.identifier);
    }, inject(DestroyRef));
  }
}
