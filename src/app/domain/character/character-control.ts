import type { GameCharacter } from '@axe/domain/character/game-character';

export const GRAVEYARD_LOCATION = 'graveyard';

/**
 * Whose piece you may take up and work, as the piece itself says: your own, and the ones nobody has
 * claimed, out of the graveyard.
 *
 * An unclaimed piece is anyone's to move, so it is anyone's to point a hotbar at as well, unless the
 * room keeps a player from it. What the room keeps back is said beside this by
 * `RolePermissionService.canTakeUp`, which is what a hotbar or first person asks, not this alone.
 */
export function isControllableByUser(character: GameCharacter, userId: string): boolean {
  if (character.location.name === GRAVEYARD_LOCATION) return false;
  if (character.owner.length < 1) return true;
  return userId.length > 0 && character.owner === userId;
}
