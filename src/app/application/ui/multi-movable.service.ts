import { inject, Injectable } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { CastPlaceService } from '@axe/application/tabletop/cast-place/cast-place.service';
import { PieceLinksService } from '@axe/application/tabletop/piece-links.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { GameCharacter } from '@axe/domain/character/game-character';
import { castPlaceOf } from '@axe/domain/tabletop/cast-place/cast-place';
import { isLockedInPlace } from '@axe/domain/tabletop/lockable';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';

export interface MovableLike {
  readonly identifier: string;
  readonly tabletopObject: TabletopObject | undefined;
  posX: number;
  posY: number;
  /** Writes where it stands to its object now, rather than when it next would; none for one that writes at once. */
  commitPosition?(): void;
}

interface FollowerSnapshot {
  ref: MovableLike;
  startX: number;
  startY: number;
}

@Injectable({ providedIn: 'root' })
export class MultiMovableService {
  private readonly selectionSignalService = inject(SelectionSignalService);
  private readonly links = inject(PieceLinksService);
  private readonly castPlaces = inject(CastPlaceService);
  private readonly permissions = inject(RolePermissionService);

  private readonly registry = new Map<string, MovableLike>();

  private leaderId: string | null = null;
  private leaderStartX = 0;
  private leaderStartY = 0;
  private followers: FollowerSnapshot[] = [];
  /** Whether the pieces following the current leader have already brought along what goes with them. */
  private followersCarried = false;

  /**
   * Makes a movable piece reachable by identifier, so it can follow along when a selection it
   * belongs to is dragged.
   */
  register(ref: MovableLike): void {
    if (!ref.identifier) return;
    this.registry.set(ref.identifier, ref);
  }

  /**
   * Forgets a movable piece that is going away, ending the group drag if the piece was leading it.
   */
  unregister(ref: MovableLike): void {
    if (!ref.identifier) return;
    if (this.registry.get(ref.identifier) === ref) {
      this.registry.delete(ref.identifier);
    }
    if (this.leaderId === ref.identifier) {
      this.clear();
    } else {
      this.followers = this.followers.filter((f) => f.ref.identifier !== ref.identifier);
    }
  }

  /**
   * Starts a group drag led by one piece, and says whether anything will follow it.
   *
   * Only a selected piece leads. The other selected pieces that are registered and stay put neither
   * for being locked nor for being one this reader may not handle become followers, with their starting
   * positions noted. A leader outside the selection clears any earlier group and answers false.
   *
   * A place for characters, led or leading, is followed by every piece on it this reader may handle,
   * selected or not and locked or not, as what it marks out goes with it.
   */
  beginDrag(leader: MovableLike): boolean {
    const selected = this.selectionSignalService.selectedObjects();
    this.clear();
    if (!leader.identifier) return false;
    const leads = selected.has(leader.identifier);
    const going = new Set<MovableLike>();
    for (const id of leads ? selected : []) {
      const ref = this.registry.get(id);
      if (ref && id !== leader.identifier && !this.isLocked(ref)) going.add(ref);
    }
    for (const ref of this.standingOnPlaces([leader, ...going]))
      if (ref.identifier !== leader.identifier) going.add(ref);
    if (!leads && going.size < 1) return false;
    this.leaderId = leader.identifier;
    this.leaderStartX = leader.posX;
    this.leaderStartY = leader.posY;
    this.followers = [...going].map((ref) => ({ ref, startX: ref.posX, startY: ref.posY }));
    return this.followers.length > 0;
  }

  /** The pieces on the places for characters among some things about to be moved that this reader may handle. */
  private standingOnPlaces(moving: readonly MovableLike[]): MovableLike[] {
    return moving.flatMap(({ tabletopObject: board }) => {
      if (!(board instanceof WhiteBoard) || castPlaceOf(board) === null) return [];
      return this.castPlaces
        .standingOn(board)
        .filter((piece) => this.permissions.canHandle(piece))
        .flatMap((piece) => this.registry.get(piece.identifier) ?? []);
    });
  }

  /**
   * Moves every follower by however far the leader has come since the drag began. Ignored for
   * anything but the current leader.
   */
  applyLeaderDelta(leader: MovableLike): void {
    if (this.leaderId !== leader.identifier) return;
    const dx = leader.posX - this.leaderStartX;
    const dy = leader.posY - this.leaderStartY;
    for (const f of this.followers) {
      f.ref.posX = f.startX + dx;
      f.ref.posY = f.startY + dy;
    }
  }

  /**
   * Ends the group drag, if this piece is the one leading it. A piece leading it has its followers
   * bring along what goes with them as it is let go of, through {@link carriedFollowersFor}; where
   * they have not, as where a card, a die or a board led, and the leader moved, each piece that
   * followed is written where it stands and brings along its parts, those riding it and those it
   * holds, and is settled on a bench it came to or off one it left, here.
   */
  endDrag(leader: MovableLike): void {
    if (this.leaderId !== leader.identifier) return;
    if (!this.followersCarried && (leader.posX !== this.leaderStartX || leader.posY !== this.leaderStartY)) {
      if (leader.tabletopObject instanceof WhiteBoard) leader.commitPosition?.();
      const followers = this.carriedFollowersFor(leader.identifier);
      this.links.carryBoundAll(followers);
      this.castPlaces.settle(followers);
    }
    this.clear();
  }

  /**
   * The pieces following a leader in the current group drag, each written where it now stands, for
   * what goes with them to be brought along, once a drag: none for any other leader, or once they
   * have been taken. A piece leading the drag takes them as it is let go of, to bring them along
   * with its own before what it was put down on is settled, and the end of the drag then leaves them.
   */
  carriedFollowersFor(leaderIdentifier: string): readonly GameCharacter[] {
    if (!leaderIdentifier || this.leaderId !== leaderIdentifier || this.followersCarried) return [];
    this.followersCarried = true;
    return this.settledFollowersFor(leaderIdentifier).filter(
      (object): object is GameCharacter => object instanceof GameCharacter
    );
  }

  /**
   * The objects following a leader in the current group drag, as {@link followerTabletopObjectsFor}
   * lists them, each written where it now stands first, so what reads them as the drag is let go of
   * reads where they were let go.
   */
  settledFollowersFor(leaderIdentifier: string): readonly TabletopObject[] {
    if (!leaderIdentifier || this.leaderId !== leaderIdentifier) return [];
    for (const f of this.followers) f.ref.commitPosition?.();
    return this.followerTabletopObjectsFor(leaderIdentifier);
  }

  /**
   * The objects following a leader in the current group drag, or nothing when that piece is not
   * leading one.
   */
  followerTabletopObjectsFor(leaderIdentifier: string): readonly TabletopObject[] {
    if (!leaderIdentifier || this.leaderId !== leaderIdentifier) return [];
    const result: TabletopObject[] = [];
    for (const f of this.followers) {
      const obj = f.ref.tabletopObject;
      if (obj) result.push(obj);
    }
    return result;
  }

  private clear(): void {
    this.leaderId = null;
    this.followers = [];
    this.followersCarried = false;
  }

  /**
   * Whether a selected piece stays where it is while the rest are dragged: one locked in place, and one
   * this reader may not handle (`RolePermissionService.canHandle`), which a drag of its own would not
   * take up either.
   */
  private isLocked(ref: MovableLike): boolean {
    const obj = ref.tabletopObject;
    if (!obj) return false;
    return isLockedInPlace(obj) || !this.permissions.canHandle(obj);
  }
}
