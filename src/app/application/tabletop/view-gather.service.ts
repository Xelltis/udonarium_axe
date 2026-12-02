import { inject, Injectable } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { callGatherViews } from '@axe/core/event/domain-events';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerRole } from '@axe/domain/peer/peer-role';

/**
 * Whether a seat of this role may call every view to the piece: the game master alone, to a piece
 * standing on the table.
 */
export function mayGatherViewsTo(role: PeerRole, piece: Pick<GameCharacter, 'location'>): boolean {
  return role === PeerRole.GameMaster && piece.location.name === 'table';
}

/**
 * The game master's call that brings every screen's view to one piece at once and makes it flash, as
 * a cue for the room to look at it.
 *
 * It is sent to the whole room, this screen included, and kept nowhere: a room saved and loaded
 * again never calls it anew. Each screen goes as its reader has it, and only where it may.
 */
@Injectable({ providedIn: 'root' })
export class ViewGatherService {
  private readonly permission = inject(RolePermissionService);

  /** Whether this seat may call every view to the piece now. */
  mayGatherTo(piece: GameCharacter): boolean {
    return mayGatherViewsTo(this.permission.role(), piece);
  }

  /** Calls every screen's view, this one's included, to the piece. False, with nothing sent, where this seat may not. */
  gatherTo(piece: GameCharacter): boolean {
    if (!this.mayGatherTo(piece)) return false;
    callGatherViews(piece.identifier);
    return true;
  }
}
