import { inject, Injectable } from '@angular/core';
import { ServerFeaturesService } from '@axe/application/lobby/server-features.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { getMyPeerId, getPeerContext } from '@axe/core/network/peer-context-source';
import { GameObject } from '@axe/core/sync/game-object';
import { isControllableByUser } from '@axe/domain/character/character-control';
import { GameCharacter } from '@axe/domain/character/game-character';
import { Config } from '@axe/domain/peer/config';
import { limitSubjectOf } from '@axe/domain/peer/limit-subject';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { canRoleEdit, canRoleEditShared, canRoleSeeHidden, PeerRole } from '@axe/domain/peer/peer-role';
import {
  type LimitSubject,
  type Making,
  MAKINGS,
  mayBringInRoom,
  mayClaimPiece,
  mayEditBoard,
  mayHandle,
  mayMake,
  mayReact,
  maySpeakAs,
  mayTakeUpPiece,
  type PlayLimits,
  type PlayReader,
  withoutPlayerLimits,
} from '@axe/domain/peer/play-limits';
import type { MenuSeat } from '@axe/domain/ui/menu-command';

/**
 * What this reader may do in the room, by the role their own cursor holds and the limits the room
 * puts on its players and guests.
 *
 * Every answer is read afresh from the cursor and the room's settings, so it is right straight after
 * either changes. Read inside a computed or a template, it also follows them, whose change the room
 * announces a moment later.
 */
@Injectable({ providedIn: 'root' })
export class RolePermissionService {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly serverFeatures = inject(ServerFeaturesService);

  /** The role this reader holds in the room. */
  role(): PeerRole {
    this.objectChange.trackMyCursor();
    return PeerCursor.myRole;
  }

  /** Whether this reader runs the game, and so is not held to the rules the table plays by. */
  isGameMaster(): boolean {
    return this.role() === PeerRole.GameMaster;
  }

  /**
   * Whether this reader's role may change things on the table, which every role but a guest's may.
   * What the room keeps from its players besides is asked of {@link canHandle}, {@link canEditBoard}
   * and {@link canMake}.
   */
  canEditTabletop(): boolean {
    return canRoleEdit(this.role());
  }

  /** Whether this reader sees what is kept back from the players, which only the game master does. */
  canSeeHidden(): boolean {
    return canRoleSeeHidden(this.role());
  }

  /** Whether this reader may change what the room and its tables answer for everyone. */
  canEditShared(): boolean {
    return canRoleEditShared(this.role());
  }

  /**
   * The limits the room puts on its players and guests, none before the room has its settings, and
   * none on its players on a room server that lets the seat in at a version that does not keep them
   * (`ServerFeaturesService.supports`), where the room settings offer none either. Read in a computed
   * or a template, it follows the game master changing them and that version.
   */
  limits(): PlayLimits {
    this.objectChange.versionOf('Config')();
    const limits = Config.playLimitsInRoom();
    return this.serverFeatures.supports('playLimits') ? limits : withoutPlayerLimits(limits);
  }

  /**
   * Whether this reader may move, turn, rewrite, copy or take away an object on the table, or what its
   * sheet holds, as `limitSubjectOf` reads it.
   *
   * A piece, a part of one and a light or range following one answer for the piece: any role but a
   * guest may, and a player the room keeps to their own pieces only their own and those nobody holds
   * that are not marked as the game master's. The board answers as {@link canEditBoard} does, and
   * anything else as the reader's role may change the table. Using the board as the game plays it, as
   * opening a door or pressing a switch, is not handling it, and is asked of {@link canEditTabletop}
   * as before.
   */
  canHandle(object: unknown): boolean {
    const subject = limitSubjectOf(object);
    this.follow(object, subject);
    return mayHandle(this.limits(), this.reader(), subject);
  }

  /**
   * Whether this reader may say lines as a piece: a player the room keeps to their own pieces only as
   * their own and those everyone may use, a part as its body, and every other reader as before.
   */
  canSpeakAs(piece: GameCharacter): boolean {
    const subject = limitSubjectOf(piece);
    this.follow(piece, subject);
    return subject.kind !== 'piece' || maySpeakAs(this.limits(), this.reader(), subject.piece);
  }

  /**
   * Whether this reader may take a piece up as one of theirs to work, as a hotbar slot acts as one and
   * the eye walks one in first person: their own and those nobody holds, out of the graveyard, and
   * where the room keeps a player to their own pieces only their own and those everyone may use, a
   * part as its body. Whoever asks which pieces a reader works asks this, not the piece alone.
   */
  canTakeUp(piece: GameCharacter): boolean {
    const subject = limitSubjectOf(piece);
    this.follow(piece, subject);
    const reader = this.reader();
    if (!isControllableByUser(piece, reader.userId)) return false;
    return subject.kind !== 'piece' || mayTakeUpPiece(this.limits(), reader, subject.piece);
  }

  /**
   * Whether this reader may make `nextOwner`, themselves where none is named, the one who holds a piece:
   * any role but a guest, and a player the room keeps to their own pieces only for their own piece,
   * which they may give up or hand on, or one everyone may use, which they may take for themselves.
   * Who holds a part is the part's own, as the room server reads it. What else decides who may change
   * an owner (`DisclosureService.canSetOwner`) is asked besides.
   */
  canClaim(piece: GameCharacter, nextOwner?: string): boolean {
    this.objectChange.versionOf(piece.identifier)();
    return mayClaimPiece(this.limits(), this.reader(), piece, nextOwner);
  }

  /** Whether this reader may change the board: any role but a guest, and not a player where only the game master may. */
  canEditBoard(): boolean {
    return mayEditBoard(this.limits(), this.reader());
  }

  /**
   * This reader as the menus read them (`isAudienceOffered`): their role, what the room lets them do
   * past it, as the questions above answer it, and whether the room carries the voice call. Read in a
   * computed or a template, it follows them all.
   */
  menuSeat(): MenuSeat {
    return {
      role: this.role(),
      editsBoard: this.canEditBoard(),
      makes: this.canMakeAnything(),
      calls: this.serverFeatures.carriesVoice(),
    };
  }

  /**
   * Whether this reader may make something: any role but a guest, and a player the room offers nothing
   * to make still a character of their own brought in, and a range. Every way a person makes or copies
   * a thing on the table asks this, from a menu, the dock, a sheet, a drop, a file or the AI; what the
   * game master set up makes, as a switch putting a piece out, is not asked of it.
   */
  canMake(making: Making): boolean {
    return mayMake(this.limits(), this.reader(), making);
  }

  /**
   * Whether this reader may make anything at all ({@link canMake}), a range where the room keeps a
   * player from making other things included, as the dock of things to place and the create menus
   * are offered to a reader who may make something of what they hold.
   */
  canMakeAnything(): boolean {
    return MAKINGS.some((making) => this.canMake(making));
  }

  /**
   * Whether this reader may bring a room in from a file, or what is kept as the room's own beside it,
   * as its settings and its lists: any role but a guest, and a player the room holds to none of its
   * limits. Every way room data goes in asks this, through the guard that asks before a room is
   * overwritten (`ReloadCheck`): a file chosen or dropped, a snapshot put back and the AI's load.
   */
  canBringInRoom(): boolean {
    return mayBringInRoom(this.limits(), this.reader());
  }

  /**
   * Whether this reader may put stamps on the lines they are shown: any role but a guest, and a guest
   * where the room lets guests react and what holds the room keeps what a guest puts on
   * ({@link canTakeBackReactions}).
   */
  canReact(): boolean {
    return mayReact(this.limits(), this.reader()) && this.canTakeBackReactions();
  }

  /**
   * Whether this reader may take back the stamps they put on lines, which a guest may even once the
   * room no longer lets guests put any on. Every role but a guest may; a guest may among peers, and on
   * a room server once it lets the seat in at a version that keeps a guest's own stamps.
   */
  canTakeBackReactions(): boolean {
    return this.role() !== PeerRole.Guest || this.serverFeatures.supports('guestReactions');
  }

  /**
   * Whether the seat a peer sits in may change things on the table, as what it asks of every screen
   * is checked against on arrival; none for a peer with no seat here.
   */
  canPeerEditTabletop(peerId: string): boolean {
    const role = roleOfPeer(peerId);
    return role !== null && canRoleEdit(role);
  }

  /**
   * Whether the seat a peer sits in sees what is kept back from the players, the game master's, as
   * what only it may ask of every screen is checked against on arrival; none for a peer with no seat here.
   */
  canPeerSeeHidden(peerId: string): boolean {
    const role = roleOfPeer(peerId);
    return role !== null && canRoleSeeHidden(role);
  }

  /** This reader as the limits read them: their role, the user id they go by, and whether they are in a room. */
  private reader(): PlayReader {
    this.objectChange.networkVersion();
    return { role: this.role(), userId: PeerCursor.myUserId, inRoom: getPeerContext()?.isRoom ?? false };
  }

  /** Reads the versions an answer about an object turns on, so that a computed asking it follows them. */
  private follow(object: unknown, subject: LimitSubject): void {
    if (object instanceof GameObject) this.objectChange.versionOf(object.identifier)();
    if (subject.kind === 'piece') this.objectChange.versionOf(subject.piece.identifier)();
  }
}

/**
 * The role of the seat a peer sits in: this seat's own for what this device sent itself, which its
 * cursor may not be found by yet, as before the connection opens or while playing alone; none for a
 * peer with no seat here.
 */
function roleOfPeer(peerId: string): PeerRole | null {
  if (peerId === getMyPeerId()) return PeerCursor.myRole;
  return PeerCursor.findByPeerId(peerId)?.role ?? null;
}
