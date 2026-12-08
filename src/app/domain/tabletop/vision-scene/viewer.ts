import { partyIdsOwnedBy, type PartyMemberLike, type PartyPlayersLike } from '@axe/domain/party/party-membership';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { SceneViewer, SceneVisionSource, VisionScene } from '@axe/domain/tabletop/vision-scene/scene-model';
import { VisionType } from '@axe/domain/tabletop/vision-types';

/**
 * The seat of a user at the table as a player: they see through their own pieces and those of the
 * parties they are in, by a character of theirs in one or by being named one of its players.
 */
export function playerSeatOf(
  userId: string,
  members: readonly PartyMemberLike[],
  parties: readonly PartyPlayersLike[]
): SceneViewer {
  return { userId, isGameMaster: false, partyIds: partyIdsOwnedBy(members, userId, parties) };
}

/**
 * The seat of a guest at the table: every guest sees through the pieces of the players in the room,
 * and through no party, so a piece of the game master's or of nobody's is as closed to them as it is
 * to a player who does not share it.
 */
export function guestSeatOf(userId: string, playersInRoom: readonly string[]): SceneViewer {
  return { userId, isGameMaster: false, visionOwnerIds: playersInRoom };
}

/**
 * The users in the room as players, by the cursors that say who is in it as what: whose pieces a guest
 * looks through ({@link guestSeatOf}). A cursor that names no user is nobody's.
 */
export function playersAmong(cursors: Iterable<{ readonly role: string; readonly userId: string }>): string[] {
  const players: string[] = [];
  for (const cursor of cursors) {
    if (cursor.role === PeerRole.Player && cursor.userId.length > 0) players.push(cursor.userId);
  }
  return players;
}

/**
 * Whether a viewer sees through the pieces of this owner: one of the viewer's vision owners when
 * those are given, otherwise the viewer's own user.
 *
 * An empty owner belongs to nobody.
 */
export function viewerOwns(viewer: SceneViewer, ownerId: string): boolean {
  if (!ownerId) return false;
  return viewer.visionOwnerIds ? viewer.visionOwnerIds.includes(ownerId) : ownerId === viewer.userId;
}

/**
 * Whether a viewer sees through a piece: it is theirs, or it belongs to a party the viewer is in.
 */
export function viewerShares(viewer: SceneViewer, ownerId: string, partyId: string | undefined): boolean {
  if (viewerOwns(viewer, ownerId)) return true;
  if (!partyId || !viewer.partyIds) return false;
  return viewer.partyIds.includes(partyId);
}

/**
 * Whose eyes make up the party's map: the players at the table, so that what the game master keeps
 * aside stays theirs to know. With no player at the table at all every piece counts instead, which is
 * a room being set up or run by one person: there is nobody for the master to be keeping anything from.
 */
export function partyEyeOwners(players: readonly string[], sources: readonly SceneVisionSource[]): Set<string> {
  if (players.length > 0) return new Set(players);
  return new Set(sources.map((source) => source.owner).filter((owner) => owner.length > 0));
}

/**
 * Whether a pair of eyes on the table is one the party's map is made from: one a player owns, or one
 * nobody has claimed, since user ids change between connections and nothing on the piece says whose it
 * is. A piece marked as the game master's is theirs to keep aside, claimed or not: a monster set out
 * on the board is not one of the party's eyes.
 */
export function isPartyEye(source: SceneVisionSource, owners: ReadonlySet<string>): boolean {
  return (source.owner === '' && !source.isNpc) || owners.has(source.owner);
}

/**
 * Whether a reader looks through a pair of eyes of their own: one nobody has claimed, or one of theirs
 * or their party's. Blind eyes see nothing.
 */
export function isOwnEye(viewer: SceneViewer, source: SceneVisionSource): boolean {
  if (source.type === VisionType.BLIND) return false;
  return source.owner === '' || viewerShares(viewer, source.owner, source.partyId);
}

/** The eyes on the table this reader looks through: their own, their party's, or whoever they share with. */
export function ownedSources(scene: VisionScene, viewer: SceneViewer): SceneVisionSource[] {
  return scene.visionSources.filter(
    (source) => viewerShares(viewer, source.owner, source.partyId) && source.type !== VisionType.BLIND
  );
}
