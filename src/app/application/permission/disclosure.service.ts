import { inject, Injectable } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { Network } from '@axe/core/network/network';
import { Card } from '@axe/domain/card/card';
import { CardStack } from '@axe/domain/card/card-stack';
import { GameCharacter } from '@axe/domain/character/game-character';
import {
  canClaimOwnership,
  canEditDisclosure,
  canViewDisclosable,
  Disclosable,
  DisclosureViewer,
} from '@axe/domain/disclosure/disclosure';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { canRoleEdit } from '@axe/domain/peer/peer-role';
import { keepsItsOwner } from '@axe/domain/tabletop/ownership';
import { TextNote } from '@axe/domain/tabletop/text-note';

@Injectable({ providedIn: 'root' })
export class DisclosureService {
  private readonly permissions = inject(RolePermissionService);

  /**
   * Whether this reader may see what an object keeps back: the game master and its owner always
   * may, others as its disclosure says.
   */
  canView(object: Disclosable & { owner?: string }): boolean {
    return canViewDisclosable(object, this.viewer(object.owner));
  }

  /** Whether this reader may change who an object is disclosed to, which is the game master's or its owner's to do. */
  canEdit(object: { owner?: string }): boolean {
    return canRoleEdit(PeerCursor.myRole) && canEditDisclosure(this.viewer(object.owner));
  }

  /**
   * Whether this reader may change who owns an object.
   *
   * The game master and the owner always may. An object nobody owns may be claimed by any connected
   * reader whose role lets them edit the table, and, in a room server's room, who may see what it
   * keeps back. There, a card in a deck gets an owner from the game master alone, as its owner sees
   * the face the deck keeps from everyone. Nobody may change who owns an object that is its owner's
   * own to change, as a sealed die, whose face only its keeper's browser has. A piece the room keeps a
   * player from (`RolePermissionService.canClaim`), the game master's or another seat's, they may not
   * take; who they may hand one on to is {@link canSetOwnerTo}'s to say.
   */
  canSetOwner(object: Disclosable & { owner?: string }): boolean {
    const viewer = this.viewer(object.owner);
    if (!canRoleEdit(PeerCursor.myRole) || keepsItsOwner(object)) return false;
    if (object instanceof GameCharacter && !this.permissions.canClaim(object)) return false;
    if (canEditDisclosure(viewer)) return true;
    if (Network.authorityPeerId !== null && object instanceof Card && object.parent?.parent instanceof CardStack)
      return false;
    return (
      viewer.userId.length > 0 &&
      canClaimOwnership(object, viewer, Network.authorityPeerId !== null && object instanceof TextNote) &&
      canRoleEdit(PeerCursor.myRole)
    );
  }

  /**
   * Whether this reader may make `userId`, or nobody for an empty id, the one who owns an object: where
   * they may change who owns it at all ({@link canSetOwner}), and for a piece where the room lets them
   * hand it so (`RolePermissionService.canClaim`): a player the room keeps to their own pieces gives up
   * or hands on their own, and takes one everyone may use for themselves alone.
   */
  canSetOwnerTo(object: Disclosable & { owner?: string }, userId: string): boolean {
    if (!this.canSetOwner(object)) return false;
    return !(object instanceof GameCharacter) || this.permissions.canClaim(object, userId);
  }

  private viewer(ownerUserId?: string): DisclosureViewer {
    return {
      userId: PeerCursor.myCursor?.userId ?? '',
      isGameMaster: PeerCursor.isMyselfGameMaster,
      ownerUserId,
    };
  }
}
