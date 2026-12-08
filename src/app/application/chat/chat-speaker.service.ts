import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';

/**
 * Who the chat speaks as, and whom this reader may speak as at all.
 *
 * Every place a speaker is chosen, and every line sent, asks {@link maySpeakAs}, which asks the room's
 * limits through `RolePermissionService.canSpeakAs`, so that a choice the room no longer lets stand
 * gives way the same everywhere.
 */
@Injectable({ providedIn: 'root' })
export class ChatSpeakerService {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly held = signal('');

  /** Whoever the chat window last chose to speak as, as it chose them. */
  readonly identifier = this.held.asReadonly();

  /** The chat window reports every time it changes who is speaking. */
  set(identifier: string): void {
    this.held.set(identifier);
  }

  /**
   * Who is speaking, where that is a piece rather than the reader themselves, and one the reader may
   * still speak as: what goes by the chat's speaker, as a switch's presser or a hotbar slot naming
   * nobody does, acts as no piece the room has since kept from them.
   */
  current(): GameCharacter | null {
    const speaking = this.objectStore.get(this.held());
    return speaking instanceof GameCharacter && this.rolePermission.canSpeakAs(speaking) ? speaking : null;
  }

  /**
   * Whether this reader may speak as whoever the identifier names: themselves, or anything that is not
   * a piece, always, and a piece as `RolePermissionService.canSpeakAs` answers. Read in a computed or a
   * template, it follows the room's limits, the piece and the reader's seat.
   */
  maySpeakAs(identifier: string): boolean {
    const named = this.objectStore.get(identifier);
    return !(named instanceof GameCharacter) || this.rolePermission.canSpeakAs(named);
  }

  /**
   * Calls `recheck` each time whom this reader may speak as may have changed: a piece changed, as one
   * changing hands does, the room changed its settings, a seat changed, the reader's own role or user
   * among them, or the seat went into a room. A window that keeps a speaker chosen asks
   * {@link maySpeakAs} again there, and gives way where it is no longer so.
   */
  followWhoMaySpeak(recheck: () => void, destroyRef: DestroyRef): void {
    this.objectChange.onObjectChangedForAlias(
      [GameCharacter.aliasName, PeerCursor.aliasName, 'config'],
      () => recheck(),
      destroyRef
    );
    this.objectChange.networkOpen$.subscribe(() => recheck(), destroyRef);
  }
}
