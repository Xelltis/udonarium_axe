import { DungeonMaterial } from '@axe/application/tabletop/dungeon-build.service';
import { cellOriginOffset } from '@axe/domain/map-editor/grid-cells';
import {
  cellKey,
  CellLayer,
  createLayer,
  createScene,
  FillStyle,
  MapScene,
  newId,
  type ShapeItem,
  type ShapeLayer,
  type ShapeShadow,
} from '@axe/domain/map-editor/scene';
import { IMAGE_TEXTURE_PREFIX } from '@axe/domain/map-editor/textures';
import { GridType } from '@axe/domain/tabletop/game-table';
import {
  type GroundPatch,
  type MapBlocks,
  MapPaint,
  type MapPoint,
  MapSize,
  type MapTint,
} from '@axe/domain/tabletop/map-blocks';

/** What lies past the walls of a place whose walls say where it ends. */
const PAST_WALLS = '#000000';
const BLACK: FillStyle = { type: 'solid', color: PAST_WALLS };
/**
 * How far each of the two darks round the foot of a wall reaches out over the floor, in cells, and how
 * deep it is: one close in where the wall meets the floor, and one further out, which takes the corners
 * of a room out of the light.
 */
const FOOT_SHADES = [
  { name: 'feet', cells: 0.5, colour: 'rgba(0, 0, 0, 1)' },
  { name: 'corners', cells: 1.5, colour: 'rgba(0, 0, 0, 0.85)' },
];

export interface GroundMaterials {
  floor: DungeonMaterial;
  hazard: DungeonMaterial;
}

function fillFor(material: DungeonMaterial): FillStyle {
  const textureId = material.kind === 'texture' ? material.id : IMAGE_TEXTURE_PREFIX + material.identifier;
  return { type: 'texture', textureId, scale: 1, rotation: 0 };
}

/**
 * The ground of a dungeon as a map the editor could have painted.
 *
 * Everything a floor does, the picture on the table does for nothing: it is walked over,
 * seen past and lit through. Built out of terrain instead it would be a third of the pieces on
 * the table and every one of them synced.
 *
 * Under walls thinner than their cells the floor is darkened round where they stand, and everything past
 * the outer ones is black, so that the place ends at its walls. What is laid thinly over the ground, as
 * snow is, lies on the floor and under all of that, and under the floors laid into houses.
 */
export function buildGroundScene(
  size: MapSize,
  paint: readonly MapPaint[],
  materials: GroundMaterials,
  cellPx: number,
  gridType: GridType = GridType.SQUARE,
  wallGround?: MapBlocks['wallGround'],
  tints: readonly MapTint[] = [],
  inlays: MapBlocks['inlays'] = []
): MapScene {
  // The ground is painted on the same cells the blocks stand on. Painted as squares under a
  // hex board it would drift from them by an eighth of a cell across, since a hex column is
  // narrower than a hex is wide.
  const scene = createScene(size.width, size.height, cellPx, gridType);
  scene.gridVisible = false;

  const fills: Record<MapPaint['kind'], FillStyle> = {
    floor: fillFor(materials.floor),
    hazard: fillFor(materials.hazard),
  };

  const layer = createLayer('cell', 'floor') as CellLayer;
  for (const patch of paint) {
    for (let dy = 0; dy < patch.rect.h; dy++) {
      for (let dx = 0; dx < patch.rect.w; dx++) {
        layer.cells[cellKey(patch.rect.x + dx, patch.rect.y + dy)] = patch.material
          ? fillFor(patch.material)
          : fills[patch.kind];
      }
    }
  }
  scene.layers.push(layer, ...tintLayers(tints));
  const origin = cellOriginOffset(gridType, cellPx);
  for (const { patches, of } of inlays) {
    const fill: FillStyle = 'color' in of ? { type: 'solid', color: of.color } : fillFor(of.material);
    scene.layers.push(patchLayer('inlay', patches, fill, cellPx, origin));
  }

  if (wallGround) {
    scene.background = PAST_WALLS;
    for (const { name, cells, colour } of FOOT_SHADES) {
      const shade = { color: colour, blur: cells * cellPx, offsetX: 0, offsetY: 0 };
      scene.layers.push(patchLayer(name, wallGround.feet, BLACK, cellPx, origin, shade));
    }
    scene.layers.push(patchLayer('past', wallGround.past, BLACK, cellPx, origin));
  }

  return scene;
}

/** The tints as layers of cells over the floor, those of one colour that follow one another on one layer. */
function tintLayers(tints: readonly MapTint[]): CellLayer[] {
  const layers: CellLayer[] = [];
  let last: MapTint | null = null;
  for (const tint of tints) {
    if (tint.color !== last?.color || tint.opacity !== last.opacity) {
      layers.push({ ...(createLayer('cell', 'tint') as CellLayer), opacity: tint.opacity });
    }
    last = tint;
    const { x, y, w, h } = tint.rect;
    for (let row = y; row < y + h; row++) {
      for (let col = x; col < x + w; col++) {
        layers[layers.length - 1].cells[cellKey(col, row)] = { type: 'solid', color: tint.color };
      }
    }
  }
  return layers;
}

/** A layer of patches given in cells, laid on a picture whose first cell begins at an origin. */
function patchLayer(
  name: string,
  patches: readonly GroundPatch[],
  fill: FillStyle,
  cellPx: number,
  origin: MapPoint,
  shadow?: ShapeShadow
): ShapeLayer {
  const at = ({ x, y }: MapPoint) => [origin.x + x * cellPx, origin.y + y * cellPx];
  const layer = createLayer('shape', name) as ShapeLayer;
  layer.items = patches.map((patch): ShapeItem => ({
    id: newId(),
    ...('corners' in patch
      ? { shape: 'polygon', points: patch.corners.flatMap(at) }
      : { shape: 'rect', points: [...at(patch), patch.w * cellPx, patch.h * cellPx] }),
    fill,
    stroke: null,
    rotation: 0,
    ...(shadow ? { shadow } : {}),
  }));
  return layer;
}
