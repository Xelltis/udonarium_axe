/**
 * Which of the room's NPCs the game master's NPC bar lists: all of them, those standing on the
 * table, or those kept anywhere else, as in an inventory before they are brought out.
 */
export const NPC_BAR_SCOPES = ['all', 'table', 'away'] as const;

export type NpcBarScope = (typeof NPC_BAR_SCOPES)[number];

/** A scope as it was kept; anything else reads as all of them. */
export function readNpcBarScope(value: unknown): NpcBarScope {
  return (NPC_BAR_SCOPES as readonly unknown[]).includes(value) ? (value as NpcBarScope) : 'all';
}

/** Whether a piece kept at a place, by the name of its location, is listed under a scope. */
export function inNpcBarScope(scope: NpcBarScope, locationName: string): boolean {
  if (scope === 'all') return true;
  return (locationName === 'table') === (scope === 'table');
}
