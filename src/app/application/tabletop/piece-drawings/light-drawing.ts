import type { DrawnPlace, PiecePictures } from '@axe/application/tabletop/piece-drawings/piece-drawing';
import type { LightModel } from '@axe/domain/media/light-skins';
import type { LightSource } from '@axe/domain/tabletop/light-source';
import { PIECE_MODEL_AS_MADE } from '@axe/domain/tabletop/piece-model';
import { LIGHT_SOURCE_KIND, lightSourceSprites } from '@axe/domain/tabletop/world/light-source-sprites';
import type { TableWorldModel } from '@axe/domain/tabletop/world/table-models';
import type { PagePicture, TableWorldSprite } from '@axe/domain/tabletop/world/table-sprites';

/**
 * A light source drawn at a place from its own picture where it has one and otherwise from the
 * picture the page takes of what marks it. The page shows a light's own picture as a background,
 * which a picture it takes of itself comes out without. For a light drawn as a 3D model its picture is
 * left undrawn, and still picked where it stands.
 */
export function drawLight(
  light: LightSource,
  place: DrawnPlace,
  gridSize: number,
  pictures: PiecePictures,
  modelled = false
): TableWorldSprite[] {
  const drawn = lightSourceSprites({
    id: light.identifier,
    ...place,
    altitudePx: light.altitude * gridSize,
    cellPx: gridSize,
    lit: light.lightEnabled,
    picture: ownPictureOf(light, gridSize, pictures) ?? pictures.pageOf(light.identifier),
  });
  return modelled ? drawn.map((sprite) => ({ ...sprite, hidden: true })) : drawn;
}

/** The way the front of a light's model looks as it is made, south, as a light's direction tells it. */
const MODEL_FRONT_DEG = 90;
/** How far the model of a light that shines all round is turned: a little aside, as its picture shows it. */
const RESTING_TURN_DEG = 30;

/**
 * A light burning with a fire drawn as the 3D model made after its picture, on the middle of its cell:
 * as large as it is made, its front the way a light that shines one way does, so that one on a wall has
 * its back to it, and without its flames while it is put out. It throws no shadow, as the light it
 * gives shines from within it.
 */
export function drawLightModel(
  light: LightSource,
  place: DrawnPlace,
  gridSize: number,
  { identifier, heightCells }: LightModel,
  url: string
): TableWorldModel {
  return {
    owner: light.identifier,
    kind: LIGHT_SOURCE_KIND,
    url,
    model: { identifier, scale: 1, turnDeg: 0, idle: '', walk: '', ...PIECE_MODEL_AS_MADE },
    foot: { x: place.x + gridSize / 2, y: place.y + gridSize / 2, z: place.z },
    footprintPx: gridSize,
    heightPx: heightCells * gridSize,
    rotateDeg: light.lightAngle < 360 ? light.rotate - MODEL_FRONT_DEG : RESTING_TURN_DEG,
    rollDeg: 0,
    pivotPx: 0,
    altitudePx: light.altitude * gridSize,
    walking: false,
    throwsNoShadow: true,
    ...(light.lightEnabled ? {} : { putOut: true }),
  };
}

/** A light's own picture, held inside a cell keeping its shape as the page shows it, or null where it has none. */
function ownPictureOf(light: LightSource, cellPx: number, pictures: PiecePictures): PagePicture | null {
  const own = pictures.sized(pictures.urlOf(light.imageFile));
  if (!own || !(own.width > 0) || !(own.height > 0)) return null;
  const scale = cellPx / Math.max(own.width, own.height);
  return { url: own.url, widthPx: own.width * scale, heightPx: own.height * scale };
}
