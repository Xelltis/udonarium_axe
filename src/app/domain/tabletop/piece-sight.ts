import { cellIndexAt } from '@axe/domain/tabletop/fog/cell-grid';
import { isHiddenByStealth, type StealthyPiece } from '@axe/domain/tabletop/stealth-sight';
import {
  type OverlayVision,
  type SceneViewer,
  viewerShares,
  type VisionScene,
} from '@axe/domain/tabletop/vision-scene';

/**
 * What one reader's view of the table is read from, for whether a piece on it can be seen.
 *
 * What takes working out is asked for only where the answer turns on it, so a game master, who
 * sees everything, never has the scene, the fog or the found pieces worked out for them, and does
 * not follow the scene as it changes.
 */
export interface TokenSight {
  /**
   * The table's dark and fog as this reader's view stands now; null where there is no table, or
   * one that keeps nothing from sight.
   */
  readonly scene: () => VisionScene | null;
  readonly viewer: SceneViewer;
  /** The pieces the party has met, on a table that follows them. */
  readonly found: () => ReadonlySet<string>;
  /** The fog as this reader sees it; undefined where the table keeps none. */
  readonly fog: () => Pick<OverlayVision, 'grid' | 'visible' | 'explored' | 'rememberSeen'> | undefined;
  /** Whether a point is in the reader's sight, which the caller may remember. */
  readonly pointVisible: (x: number, y: number, z: number) => boolean;
}

/**
 * A piece as whether it can be seen is judged of it: a piece on the table, or a recording's copy of
 * one. Kept apart from the piece itself so that what draws a recording apart from the room may ask it
 * too.
 */
export interface SightedPiece extends StealthyPiece {
  readonly identifier: string;
  /** Whether it stands on the floor of the table, where the dark and the fog can keep it from sight. */
  readonly onFloor: boolean;
  /** Its middle on the table, in pixels, for a grid of this size. */
  centreOf(gridSize: number): { readonly x: number; readonly y: number };
  /** How high its eyes are over the floor, in pixels, for a grid of this size. */
  eyeHeightOf(gridSize: number): number;
}

/**
 * Whether a reader can see a piece through the dark and the fog.
 *
 * Always for the game master, for a piece of the reader's own or their party's, for a piece off
 * the floor, and for a piece the party has already found. A piece in stealth is seen only by the
 * game master, its owner and its party, whatever the light.
 *
 * Under fog a piece answers to the same cells the fog is drawn from, not to the sight lines: those
 * would answer for eyes the reader may not have, as somebody with no piece of their own has none,
 * and a table with the dark switched off has nothing to stop a look, so every piece on the board
 * would stand in plain view under the fog covering it. Ground the party has cleared keeps showing
 * what stands on it, so a monster once found stays found until it steps somewhere nobody has been;
 * on a table that follows what the party has met, one met is followed wherever it goes, as it is on
 * the map the party keeps. Without fog a piece answers to a line of sight to its eyes.
 */
export function pieceVisibleTo(sight: TokenSight, piece: SightedPiece): boolean {
  const viewer = sight.viewer;
  if (isHiddenByStealth(viewer, piece)) return false;
  if (viewer.isGameMaster) return true;
  if (viewerShares(viewer, piece.owner, piece.partyIdentifier)) return true;
  const scene = sight.scene();
  if (!scene || !(scene.darknessEnabled || scene.fogEnabled)) return true;
  if (!piece.onFloor) return true;
  const { x, y } = piece.centreOf(scene.gridSize);
  if (sight.found().has(piece.identifier)) return true;
  const fog = scene.fogEnabled ? sight.fog() : undefined;
  if (fog) {
    const cell = cellIndexAt(fog.grid, x, y);
    if (cell >= 0) return fog.visible.get(cell) || (fog.rememberSeen && fog.explored.get(cell));
  }
  return sight.pointVisible(x, y, piece.eyeHeightOf(scene.gridSize));
}
