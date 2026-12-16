import { ObjectStore } from '@axe/core/sync/object-store';
import { BOARD_STASH_ALIAS } from '@axe/domain/tabletop/board-switch/concealed-place';
import { isCarriedAway } from '@axe/domain/tabletop/carried-away';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { LightSource } from '@axe/domain/tabletop/light-source';

/**
 * The lights standing on a table.
 *
 * A light belongs to its table the way terrain does, so that clearing the table clears the
 * lights with it. Rooms saved before that was true hold lights with no table over them at
 * all; those are shown on whichever table is being looked at, as they always were.
 * A light following a piece that is off the table is off it too, as is one the master put out of
 * sight into its table's stash.
 */
export function lightSourcesOn(table: GameTable | null): LightSource[] {
  const orphans = ObjectStore.instance.getObjects(LightSource).filter(standsOnNoTable);
  const mine = table ? table.lightSources : [];
  return [...mine, ...orphans].filter(
    (light) => light.isVisibleOnTable && !isCarriedAway(light.followingCharacterIdentifier)
  );
}

/**
 * Whether a light stands on no table: neither under one nor kept in its stash while the master has it
 * out of sight. Lights in rooms saved before they belonged to their tables stand so.
 */
export function standsOnNoTable(light: LightSource): boolean {
  const parent = light.parent;
  return !(parent instanceof GameTable) && parent?.aliasName !== BOARD_STASH_ALIAS;
}
