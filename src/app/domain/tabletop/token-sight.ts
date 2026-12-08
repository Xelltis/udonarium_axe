import { GameCharacter } from '@axe/domain/character/game-character';
import { CONCEALED_LOCATION } from '@axe/domain/tabletop/board-switch/concealed-place';
import { CellBits } from '@axe/domain/tabletop/fog/cell-bits';
import { CellGrid, cellIndexAt } from '@axe/domain/tabletop/fog/cell-grid';
import { pieceCentreOf } from '@axe/domain/tabletop/move/piece-on-grid';
import { pieceVisibleTo, type TokenSight } from '@axe/domain/tabletop/piece-sight';
import { isInStealth } from '@axe/domain/tabletop/stealth-sight';
import { surfaceOf } from '@axe/domain/tabletop/tabletop-object';
import { eyeHeightPx, VisionScene } from '@axe/domain/tabletop/vision-scene';

export type { TokenSight } from '@axe/domain/tabletop/piece-sight';

/**
 * Whether a reader can see a character through the dark and the fog, by the rule a recording's copy
 * of one is judged by too (`pieceVisibleTo`).
 */
export function tokenVisibleTo(sight: TokenSight, character: GameCharacter): boolean {
  return pieceVisibleTo(sight, {
    identifier: character.identifier,
    stealth: character.stealth,
    owner: character.owner,
    partyIdentifier: character.partyIdentifier,
    onFloor: surfaceOf(character) === 'floor',
    centreOf: (gridSize) => pieceCentreOf(character, gridSize),
    eyeHeightOf: (gridSize) => eyeHeightPx(character.altitude, character.posZ, gridSize),
  });
}

/** What the players' shared view of the table is read from, whoever is asking. */
export interface PartySight {
  readonly scene: VisionScene | null;
  /** The pieces the party has met, on a table that follows them. */
  readonly found: () => ReadonlySet<string>;
  /** The cells the party's eyes reach between them; null where none are worked out. */
  readonly cells: () => { readonly grid: CellGrid; readonly shared: CellBits } | null;
  /** The ground the party has cleared, on a table that keeps it; null on one that does not. */
  readonly explored: () => CellBits | null;
  /** Whether a player owns a piece or it stands in a player's party, which is who sees it in stealth. */
  readonly playersSide: (character: GameCharacter) => boolean;
}

/**
 * Whether the players, between them, can see a character, whoever is asking.
 *
 * The party sees what its eyes reach now, the ground it has cleared on a table that keeps it, and
 * the pieces it has met on one that follows them. A piece in stealth is seen only where a player
 * owns it or it stands in a player's party; the game master's own is not. One the game master has put
 * out of sight is seen by none of them, whoever owns it.
 */
export function seenByParty(sight: PartySight, character: GameCharacter): boolean {
  if (character.location.name === CONCEALED_LOCATION) return false;
  if (isInStealth(character) && character.location.name === 'table' && !sight.playersSide(character)) return false;
  const scene = sight.scene;
  if (!scene || !(scene.darknessEnabled || scene.fogEnabled)) return true;
  if (character.location.name !== 'table' || surfaceOf(character) !== 'floor') return true;
  if (sight.found().has(character.identifier)) return true;
  const cells = sight.cells();
  if (!cells) return true;
  const centre = pieceCentreOf(character, scene.gridSize);
  const cell = cellIndexAt(cells.grid, centre.x, centre.y);
  if (cell < 0 || cells.shared.get(cell)) return true;
  return sight.explored()?.get(cell) ?? false;
}
