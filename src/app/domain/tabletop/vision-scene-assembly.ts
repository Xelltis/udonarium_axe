import { GameCharacter } from '@axe/domain/character/game-character';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { FLAT_GROUND, groundHeightPxAt, GroundSurface } from '@axe/domain/tabletop/ground/ground-surface';
import { rectangleSegments } from '@axe/domain/tabletop/los/segments';
import { pieceCentreOffsetPx } from '@axe/domain/tabletop/move/piece-on-grid';
import { lightSourcesOn } from '@axe/domain/tabletop/table-lights';
import { benchIdOf, standsInPlay, surfaceOf, TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import {
  eyeHeightPx,
  type SceneLight,
  type SceneVisionSource,
  type ShadowCaster,
  type VisionScene,
} from '@axe/domain/tabletop/vision-scene';
import {
  collectBrightAreas,
  sceneLightFrom,
  type StandingSegments,
  tableSurfaceDims,
} from '@axe/domain/tabletop/vision-scene-standing';
import { visionLobesOf } from '@axe/domain/tabletop/vision-shape';
import { VisionType } from '@axe/domain/tabletop/vision-types';

export {
  collectBrightAreas,
  collectSegments,
  type StandingSegments,
  toSceneLight,
} from '@axe/domain/tabletop/vision-scene-standing';

/**
 * Where the picture a piece shows is read from, for the scene: what its shadow is cut from, and what
 * the scene is built again for as it changes.
 */
export type PictureUrlOf = (character: GameCharacter) => string;

/** The picture as the piece itself gives it, looked for through its sheet each time it is asked. */
const OWN_PICTURE: PictureUrlOf = (character) => character.imageFile?.url ?? '';

/** How high the raised ground stands under a point of a thing on the floor, in table pixels. */
function groundPxAt(
  ground: GroundSurface,
  gridSize: number,
  obj: TabletopObject,
  across: number,
  down: number
): number {
  return groundHeightPxAt(ground, gridSize, obj.location.x + across, obj.location.y + down);
}

/**
 * Every light shining on a table: its light sources, lit pieces on it, and terrain that gives off
 * light.
 *
 * A light source that follows a piece shines from that piece while the piece is on the table, and is
 * not among the table's lights while the piece is off it.
 */
export function collectLights(
  table: GameTable,
  characters: readonly GameCharacter[],
  gridSize: number,
  characterOf: (identifier: string) => GameCharacter | null,
  ground: GroundSurface = FLAT_GROUND
): SceneLight[] {
  const lights: SceneLight[] = [];
  const half = gridSize / 2;
  const dims = tableSurfaceDims(table, gridSize);

  for (const source of lightSourcesOn(table)) {
    if (!source.lightEnabled) continue;
    const followed = source.followingCharacterIdentifier ? characterOf(source.followingCharacterIdentifier) : null;
    const anchor = followed ?? source;
    const center = followed ? pieceCentreOffsetPx(followed, gridSize) : half;
    lights.push(sceneLightFrom(source.lightSpec, anchor, center, center, gridSize, dims, ground, source.identifier));
  }

  for (const character of characters) {
    if (!character.isVisibleOnTable || !character.lightEnabled || benchIdOf(character) !== '') continue;
    const center = pieceCentreOffsetPx(character, gridSize);
    lights.push(
      sceneLightFrom(character.lightSpec, character, center, center, gridSize, dims, ground, character.identifier)
    );
  }

  for (const terrain of table.terrains) {
    if (!terrain.lightEnabled) continue;
    const cx = (terrain.width * gridSize) / 2;
    const cy = (terrain.depth * gridSize) / 2;
    lights.push(sceneLightFrom(terrain.lightSpec, terrain, cx, cy, gridSize, dims, ground, terrain.identifier));
  }
  return lights;
}

/**
 * The pieces standing on the floor that throw a shadow, each as a square the size of the piece, with
 * the picture it shows read through `pictureUrlOf`. A piece of no size, drawn as a point, throws none.
 */
export function collectShadowCasters(
  characters: readonly GameCharacter[],
  gridSize: number,
  pictureUrlOf: PictureUrlOf = OWN_PICTURE
): ShadowCaster[] {
  const casters: ShadowCaster[] = [];
  for (const character of characters) {
    if (!character.isVisibleOnTable || !character.castsShadow) continue;
    if (!standsInPlay(character)) continue;
    const half = pieceCentreOffsetPx(character, gridSize);
    if (half <= 0) continue;
    const size = half * 2;
    casters.push({
      ownerId: character.identifier,
      x: character.location.x + half,
      y: character.location.y + half,
      radiusPx: half,
      segments: rectangleSegments(character.location.x, character.location.y, size, size, 0),
      imageUrl: pictureUrlOf(character),
    });
  }
  return casters;
}

/** The pieces standing on the floor that look, each with where its eyes are, how far it sees and whose it is. */
export function collectVisionSources(
  characters: readonly GameCharacter[],
  gridSize: number,
  ground: GroundSurface = FLAT_GROUND
): SceneVisionSource[] {
  const sources: SceneVisionSource[] = [];
  for (const character of characters) {
    if (!character.isVisibleOnTable) continue;
    if (!standsInPlay(character)) continue;
    const center = pieceCentreOffsetPx(character, gridSize);
    const spec = character.visionSpec;
    sources.push({
      x: character.location.x + center,
      y: character.location.y + center,
      z:
        eyeHeightPx(character.altitude, character.posZ, gridSize) +
        groundPxAt(ground, gridSize, character, center, center),
      type: character.visionType as VisionType,
      rangePx: character.visionRange * gridSize,
      owner: character.owner,
      isNpc: character.isNpc,
      partyId: character.partyIdentifier,
      sourceId: character.identifier,
      direction: spec.direction,
      lobes: visionLobesOf(spec),
    });
  }
  return sources;
}

/**
 * Everything about a piece that the scene is made from, as one string.
 *
 * Where it stands and how high, whether it shines, casts a shadow or looks, whose it is,
 * which party it is in and whether it is in stealth, which decides who sees it at all. A change to a piece that leaves this as it was, such as its name or a
 * note on it, leaves the lights, the shadows and the sight on the table as they were. The picture is
 * read through `pictureUrlOf`, as the scene reads it.
 */
export function characterSceneKey(character: GameCharacter, pictureUrlOf: PictureUrlOf = OWN_PICTURE): string {
  return JSON.stringify([
    character.isVisibleOnTable,
    surfaceOf(character),
    benchIdOf(character),
    character.location.x,
    character.location.y,
    character.posZ,
    character.altitude,
    character.size,
    character.lightEnabled,
    character.lightSpec,
    character.castsShadow,
    pictureUrlOf(character),
    character.visionType,
    character.visionRange,
    character.visionSpec,
    character.owner,
    character.isNpc,
    character.partyIdentifier,
    character.showVisionRange,
    character.stealth,
  ]);
}

/**
 * Puts together everything the vision solver needs for a table: its darkness and fog, the lights,
 * the eyes, and the edges that stop them. The pictures of the pieces are read through `pictureUrlOf`.
 */
export function assembleScene(
  table: GameTable,
  characters: readonly GameCharacter[],
  standing: StandingSegments,
  characterOf: (identifier: string) => GameCharacter | null,
  ground: GroundSurface = FLAT_GROUND,
  pictureUrlOf: PictureUrlOf = OWN_PICTURE
): VisionScene {
  const gridSize = table.gridSize;
  return {
    darknessEnabled: table.darknessEnabled,
    fogEnabled: table.fogEnabled,
    darknessLevel: table.darknessLevel,
    ambientColor: table.ambientColor,
    globalIllumination: table.globalIllumination,
    gridSize,
    gridType: table.gridType,
    snapLightToGrid: table.lightSnapToGrid,
    widthPx: table.width * gridSize,
    heightPx: table.height * gridSize,
    lights: collectLights(table, characters, gridSize, characterOf, ground),
    visionSources: collectVisionSources(characters, gridSize, ground),
    sightSegments: standing.sight,
    lightSegments: standing.light,
    shadowCasters: collectShadowCasters(characters, gridSize, pictureUrlOf),
    brightAreas: collectBrightAreas(table, gridSize),
  };
}
