import { inject, Injectable, Injector, untracked } from '@angular/core';
import { CoordinateService } from '@axe/application/input/coordinate.service';
import { PointerCoordinate, PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { ImageService } from '@axe/application/storage/image.service';
import { PictureSizeService } from '@axe/application/storage/picture-size.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { FaintConcealedService } from '@axe/application/tabletop/faint-concealed.service';
import { FloorPictureService } from '@axe/application/tabletop/floor-picture.service';
import { JoinedWallsService } from '@axe/application/tabletop/joined-walls.service';
import { MoveWardenService } from '@axe/application/tabletop/move-warden.service';
import { PlacedRulerService } from '@axe/application/tabletop/placed-ruler.service';
import { PlacingService } from '@axe/application/tabletop/placing.service';
import { SolidRangeService } from '@axe/application/tabletop/solid-range.service';
import { StandingGroundService } from '@axe/application/tabletop/standing-ground.service';
import { TableAmbienceService } from '@axe/application/tabletop/table-ambience.service';
import { TableCameraService } from '@axe/application/tabletop/table-camera.service';
import { TablePiecesService } from '@axe/application/tabletop/table-pieces.service';
import { TableSurfaceService } from '@axe/application/tabletop/table-surface.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import {
  pageOfTablePoint,
  tableEyeMatrix,
  TablePoint,
  TableRay,
  tableRayOfPage,
} from '@axe/domain/tabletop/camera/table-camera';
import { castPlaceOf } from '@axe/domain/tabletop/cast-place/cast-place';
import { FloorPicture, FloorPictureBox, floorPictureBoxOf } from '@axe/domain/tabletop/floor-picture';
import { groundLiftOfBlock, GroundSurface } from '@axe/domain/tabletop/ground/ground-surface';
import { ambiencePickTarget } from '@axe/domain/tabletop/pick/ambience-pick';
import { doorwayPickTarget } from '@axe/domain/tabletop/pick/doorway-pick';
import { faceTarget } from '@axe/domain/tabletop/pick/face-pick';
import { MAP_PICK_LAYERS, pressedAmongFaint } from '@axe/domain/tabletop/pick/faint-pick';
import {
  floorPictureCorners,
  FloorPictureGround,
  floorPicturePickOrder,
  floorPicturePickTarget,
} from '@axe/domain/tabletop/pick/floor-picture-pick';
import { loweredPickTarget } from '@axe/domain/tabletop/pick/lowered-pick';
import {
  crossingLevel,
  PickCylinder,
  PickDraped,
  PickShape,
  withinOutline,
} from '@axe/domain/tabletop/pick/pick-geometry';
import { pickAll, pickFirst, PickHit, PickTarget } from '@axe/domain/tabletop/pick/pick-index';
import { reachOfTargets } from '@axe/domain/tabletop/pick/pick-reach';
import { beamPickTarget, TERRAIN_PICK_LAYER, terrainPickTarget } from '@axe/domain/tabletop/pick/terrain-pick';
import { tableWallSettings } from '@axe/domain/tabletop/table-walls';
import { boardSurfaceOf, surfaceOf } from '@axe/domain/tabletop/tabletop-object';
import { DoorStyle, Terrain } from '@axe/domain/tabletop/terrain';
import { floorPicturesBackToFront } from '@axe/domain/tabletop/world/floor-pictures';
import { lyingPlaceOfOwners } from '@axe/domain/tabletop/world/lying-order';
import { COIN_KIND, TableWorldCoin } from '@axe/domain/tabletop/world/table-coins';
import { eyeAxesOf, spriteBoxCorners, spriteCorners, TableWorldSprite } from '@axe/domain/tabletop/world/table-sprites';
import { AlphaMask, seesThroughAt } from '@axe/domain/ui/see-through';

/** How much nearer the eye than a point a picture must stand to hide it, in table pixels. */
const HIDDEN_SLACK_PX = 1;

/**
 * How a piece's picture standing up before the eye lies on the page: whether it hides a point of a
 * face behind it, where it is solid, and where its corners lie on the page.
 */
export interface PictureSight {
  /** Whether the picture stands between the eye and a point of a face, lifted some way off it. */
  hides(surface: string, x: number, y: number, height?: number): boolean;
  /** Where a corner of the picture lies on the page, round from its top left as the picture is read. */
  cornerOnPage(corner: 0 | 1 | 2 | 3): { x: number; y: number };
}

/**
 * How far past the edge of one of a sprite's areas a press still lands on it, in table pixels: the
 * line a range's shape is drawn round with is two pixels wide on its edge, and the edge of its picture
 * is softened by a pixel more.
 */
const AREA_REACH_PX = 3;

/** Whether a quad is solid at a point across and down it, each from 0 to 1. */
type SolidAt = (u: number, v: number) => boolean;

/**
 * Says what a point of the page lands on among the things on the table, by running the line of
 * sight through it against the shapes those things make, rather than by asking the page what is
 * drawn there.
 *
 * Terrain on the floor and on the white boards and the beams put on the walls are picked, and so
 * are the faces things are put on and the pieces, by the shapes the canvas draws them with, and the
 * looks laid over the ground, by the part of the floor each covers.
 */
@Injectable({
  providedIn: 'root',
})
export class TablePickService {
  private readonly ground = inject(StandingGroundService);
  private readonly tabletop = inject(TabletopService);
  private readonly vision = inject(VisionService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly camera = inject(TableCameraService);
  private readonly surfaces = inject(TableSurfaceService);
  private readonly images = inject(ImageService);
  private readonly coordinates = inject(CoordinateService);
  private readonly pointerDevice = inject(PointerDeviceService);
  private readonly pieces = inject(TablePiecesService);
  private readonly solidRanges = inject(SolidRangeService);
  private readonly placedRulers = inject(PlacedRulerService);
  private readonly pictures = inject(PictureSizeService);
  private readonly looks = inject(TableAmbienceService);
  private readonly objectStore = inject(ObjectStore);
  private readonly floorPictureRules = inject(FloorPictureService);
  private readonly faint = inject(FaintConcealedService);
  private readonly injector = inject(Injector);
  private readonly wardens = inject(MoveWardenService);

  /**
   * Each block's target, kept until the block or the table's grid changes, or the ground it stands on
   * lifts it otherwise: with the ground it was last measured on, null for a block no ground lifts,
   * and how far that ground lifts it.
   */
  private readonly made = new Map<
    string,
    { key: string; ground: GroundSurface | null; lift: number; target: PickTarget }
  >();
  /** Each picture laid on the floor's target, kept until it, its place, the grid, the ground or its picture's mask changes. */
  private readonly floorPicturesMade = new Map<string, { key: string; ground: GroundSurface; target: PickTarget }>();
  /** The characters' targets solid throughout, kept with the pieces' targets they were made from. */
  private wholesMade: { of: readonly PickTarget[]; whole: readonly PickTarget[] } | null = null;
  /** The pieces' targets, kept until the pieces, the camera or the ground change. */
  private pieceTargetsMade: {
    sprites: readonly TableWorldSprite[];
    coins: readonly TableWorldCoin[];
    camera: number;
    ground: GroundSurface;
    gone: ReadonlySet<string>;
    targets: readonly PickTarget[];
  } | null = null;

  /** The line of sight through a point of the page, or null before the table has a camera. */
  rayAt(pageX: number, pageY: number): TableRay | null {
    const inverse = this.camera.inverseSceneMatrix();
    return inverse ? tableRayOfPage(inverse, pageX, pageY, this.camera.eyeDepth() !== null) : null;
  }

  /**
   * Where the line of sight through a point of the page crosses the level of a height over the table,
   * as a handle held at that height is moved over it; null before the table has a camera, or for a
   * line running level, which crosses no level of its own.
   */
  levelAt(pageX: number, pageY: number, height: number): { x: number; y: number } | null {
    const ray = this.rayAt(pageX, pageY);
    if (!ray) return null;
    const t = crossingLevel(ray, height);
    if (t === null) return null;
    return { x: ray.origin.x + ray.direction.x * t, y: ray.origin.y + ray.direction.y * t };
  }

  /**
   * What a point of the page lands on first, a block, a piece or a look laid over the ground, or null
   * where it lands on nothing.
   */
  pickAt(pageX: number, pageY: number, accepts?: (target: PickTarget) => boolean): PickHit | null {
    const ray = this.rayAt(pageX, pageY);
    return ray ? pickFirst(this.everyTarget(), ray, accepts) : null;
  }

  /**
   * What a press at a point of the page is for: what it lands on first, but past the blocks locked in
   * place to a piece standing behind them on the same line of sight, as the page let a press on a
   * locked block pass through to what lay under it. A piece standing in a wood is pressed, not the
   * tree in front of it; a locked block with no piece behind it is pressed itself, for its menu. A
   * door and a switch are pressed themselves whatever stands behind them, as they are there to be.
   * A range standing up off the table, and a ruler left lying on it, lets a press through to a
   * character or a die within it or behind it, as it is seen through it, so a piece wrapped in a
   * range is still taken.
   */
  pressedAt(pageX: number, pageY: number): PickHit | null {
    const hits = passingSolids(this.shownAt(pageX, pageY));
    const pressed = this.pressedAmong(hits);
    return this.wardens.current ? this.pressedOnAdventure(pressed, hits, pageX, pageY) : pressed;
  }

  private pressedAmong(hits: readonly PickHit[]): PickHit | null {
    const first = hits[0];
    if (!first || !this.lockedBlock(first.target)) return first ?? null;
    for (const hit of hits) {
      if (this.lockedBlock(hit.target)) continue;
      return MAP_PICK_LAYERS.includes(hit.target.layer) ? first : hit;
    }
    return first;
  }

  /**
   * What a press is for on a table whose pieces get about by an adventure's rules, besides what
   * {@link pressedAt} says of any table: a door standing just behind the wall a press lands on (see
   * {@link doorJustBehind}) is pressed rather than the wall, as a wall is drawn thinner than it is
   * picked; and a press that lands on no piece and on nothing pressed for itself, but on the picture of
   * a character standing in front of what it lands on, where the picture is clear, is for that
   * character, the nearest the eye of them, so that one of a party crowded together is taken by the
   * whole of its picture. Where another piece is seen through the clear part of a picture, the one seen
   * is pressed.
   */
  private pressedOnAdventure(
    pressed: PickHit | null,
    hits: readonly PickHit[],
    pageX: number,
    pageY: number
  ): PickHit | null {
    const block = pressed && this.lockedBlock(pressed.target) ? pressed : null;
    const door = block && this.doorJustBehind(block, hits);
    if (door) return door;
    if (pressed && !block && !MAP_PICK_LAYERS.includes(pressed.target.layer)) return pressed;
    if (pressed?.target.layer === TERRAIN_PICK_LAYER && !block) return pressed;
    const ray = this.rayAt(pageX, pageY);
    const whole = ray && pickFirst(this.wholeCharacters(), ray);
    return whole && (!pressed || whole.t < pressed.t) ? whole : pressed;
  }

  /**
   * The door a line of sight meets next past a locked block, no farther across the table from where it
   * meets the block than a cell reaches corner to corner; null where it meets something else next, or a
   * door farther off.
   */
  private doorJustBehind(block: PickHit, hits: readonly PickHit[]): PickHit | null {
    const next = hits.find((hit) => hit !== block);
    const thing = next && this.objectStore.get(next.target.id);
    if (!next || !(thing instanceof Terrain) || !thing.isDoor) return null;
    const reach = Math.max(this.tabletop.currentTable.gridSize, 1) * Math.SQRT2;
    return Math.hypot(next.point.x - block.point.x, next.point.y - block.point.y) <= reach ? next : null;
  }

  /** The characters' targets solid over the whole of their pictures, clear parts and all, kept as long as theirs are. */
  private wholeCharacters(): readonly PickTarget[] {
    const targets = this.pieceTargets();
    if (this.wholesMade?.of !== targets) {
      const whole = targets.filter(({ layer }) => layer === CHARACTER_PICK_LAYER).map(solidThroughout);
      this.wholesMade = { of: targets, whole };
    }
    return this.wholesMade.whole;
  }

  /**
   * What a press at a point of the page is for, among the things on the table and the things put out
   * of sight drawn faint where they stood (`FaintConcealedService`): what {@link pressedAt} says, or
   * the faint thing the press lands on first, where nothing on the table takes the press or the faint
   * thing stands in front of the part of the map that does (`pressedAmongFaint`). Only the table's own
   * presses ask it, as a click and a right click on what is drawn faint are taken alone.
   */
  pressedOrFaintAt(pageX: number, pageY: number): PickHit | null {
    return pressedAmongFaint(this.pressedAt(pageX, pageY), this.faintAt(pageX, pageY));
  }

  /**
   * The first of the things put out of sight drawn faint that a point of the page lands on, by the
   * shapes they are drawn with, or null where it lands on none of them.
   */
  faintAt(pageX: number, pageY: number, accepts?: (target: PickTarget) => boolean): PickHit | null {
    const ray = this.rayAt(pageX, pageY);
    return ray ? this.faintAlong(ray, accepts) : null;
  }

  /**
   * The first of the things put out of sight drawn faint that a line of sight meets, cast from any eye,
   * the table's or one a piece looks out of; null where it meets none of them.
   */
  faintAlong(ray: TableRay, accepts?: (target: PickTarget) => boolean): PickHit | null {
    if (untracked(() => this.faint.things()).length === 0) return null;
    return pickFirst(this.faintTargets(), ray, accepts);
  }

  /** Whether a target is a block locked in place a press passes through: not a door, nor a switch. */
  private lockedBlock(target: PickTarget): boolean {
    if (target.layer !== TERRAIN_PICK_LAYER) return false;
    const block = this.objectStore.get(target.id);
    if (!(block instanceof Terrain) || !block.isLocked || block.doorStyle !== DoorStyle.NONE) return false;
    return !block.isPressable;
  }

  /**
   * How a character's picture stands before the eye as it is drawn now: whether it hides a point of a
   * face behind it, and where its corners lie. A picture not shown, standing in for the model a piece
   * is drawn as, hides what the model fitted to it hides, as a press is taken by it there.
   */
  pictureSightOf(sprite: TableWorldSprite): PictureSight | null {
    const view = this.camera.view;
    const layout = this.camera.layout;
    const scene = this.camera.sceneMatrix();
    if (!view || !layout || !scene) return null;
    const eye = eyeAxesOf(tableEyeMatrix(view, layout));
    const corners = spritePickCorners(sprite, eye);
    const mask = this.spritePickMask(sprite);
    const target: PickTarget = {
      id: sprite.owner,
      layer: sprite.kind,
      order: 0,
      shapes: [{ kind: 'quad', corners }],
      ...(mask ? { opaqueAt: (_shape, u, v) => !seesThroughAt(mask, { u, v }) } : {}),
    };
    return {
      hides: (surface, x, y, height = 0) => this.hiddenBehind([target], surface, x, y, height),
      cornerOnPage: (corner) => {
        const page = pageOfTablePoint(scene, corners[corner].x, corners[corner].y, corners[corner].z);
        return { x: page.x, y: page.y };
      },
    };
  }

  /**
   * Whether a thing on the table, by the shapes it is picked by, stands before a point of a face, as
   * the eye sees it now: for what is drawn round the thing's foot, as the frame that turns it, to leave
   * out where the thing itself hides it. Null for a thing not picked at all.
   */
  sightOf(owner: string): ((surface: string, x: number, y: number, height?: number) => boolean) | null {
    const targets = this.everyTarget().filter((target) => target.id === owner);
    if (targets.length === 0) return null;
    return (surface, x, y, height = 0) => this.hiddenBehind(targets, surface, x, y, height);
  }

  /** Whether any of the targets given meets the line of sight to a point of a face before the point. */
  private hiddenBehind(targets: readonly PickTarget[], surface: string, x: number, y: number, height: number): boolean {
    const point = this.surfaces.boardPointOf(surface, x, y, height);
    const page = this.surfaces.pageOf(surface, x, y, height);
    const ray = page ? this.rayAt(page.x, page.y) : null;
    const hit = ray ? pickFirst(targets, ray) : null;
    if (!point || !ray || !hit) return false;
    const along =
      (point.x - ray.origin.x) * ray.direction.x +
      (point.y - ray.origin.y) * ray.direction.y +
      (point.z - ray.origin.z) * ray.direction.z;
    return hit.t < along - HIDDEN_SLACK_PX;
  }

  /**
   * Of points of the board's space, whether a block this seat is shown stands wholly between each and the
   * eye as it sees now: one in front of the point, and not one the point is in, as a lamp's light is in the
   * lamp. Told again as walls are drawn low or stood up again; what asks follows the camera and the blocks
   * itself. None is hidden before the table has a camera.
   */
  hiddenByBlocks(points: readonly TablePoint[]): boolean[] {
    const scene = this.camera.sceneMatrix();
    this.injector.get(JoinedWallsService).lowered();
    if (!scene || points.length < 1) return points.map(() => false);
    const blocks = reachOfTargets(this.targets().filter((target) => this.isShownTarget(target)));
    return points.map((point) => {
      const page = pageOfTablePoint(scene, point.x, point.y, point.z);
      const sight = this.rayAt(page.x, page.y);
      if (!sight) return false;
      const { x, y, z } = sight.direction;
      const outward = { origin: point, direction: { x: -x, y: -y, z: -z }, from: HIDDEN_SLACK_PX };
      const hit = pickFirst(blocks.along(outward), outward);
      if (!hit || sight.from === undefined) return hit !== null;
      const { origin } = sight;
      const along = (point.x - origin.x) * x + (point.y - origin.y) * y + (point.z - origin.z) * z;
      return hit.t < along - sight.from;
    });
  }

  /**
   * Everything a point of the page lands on, blocks, pieces and looks laid over the ground, nearest the
   * eye first, whether or not this seat is shown it: what a piece moved over the point comes to rest on.
   */
  allAt(pageX: number, pageY: number, accepts?: (target: PickTarget) => boolean): PickHit[] {
    const ray = this.rayAt(pageX, pageY);
    return ray ? pickAll(this.everyTarget(), ray, accepts) : [];
  }

  /**
   * Everything a point of the page lands on that this seat is shown, nearest the eye first: what a press
   * there may take, and what is listed as lying under it. A block this seat is not shown, as glass, is
   * passed through (see `TablePiecesService.isBlockShown`), though it stops what is moved and put down.
   */
  shownAt(pageX: number, pageY: number): PickHit[] {
    return this.allAt(pageX, pageY).filter((hit) => this.isShownTarget(hit.target));
  }

  /** Whether this seat is shown what a target stands for: every target but that of a block not shown to it. */
  private isShownTarget(target: PickTarget): boolean {
    if (target.layer !== TERRAIN_PICK_LAYER) return true;
    const block = this.objectStore.get(target.id);
    return !(block instanceof Terrain) || this.pieces.isBlockShown(block);
  }

  private everyTarget(): PickTarget[] {
    return [
      ...this.targets(),
      ...this.pieceTargets(),
      ...this.solidTargets(),
      ...this.ambienceTargets(),
      ...this.floorPictureTargets(),
    ];
  }

  /**
   * The targets of the pictures laid on the floor of the table in view that a press may take hold of:
   * those this seat may move (see `FloorPictureService.canTake`) that the fog does not lie over whole.
   * None while a thing is held ready to be placed, which a press on the table puts down wherever it
   * lands. A picture left out is pressed as the bare table is, and lies under no point at all, as
   * nothing a piece is put on or stopped by is ever a picture laid on the floor.
   */
  floorPictureTargets(): PickTarget[] {
    return untracked(() => {
      if (this.injector.get(PlacingService).armed()) return [];
      return this.floorPictureTargetsWhere((picture) => this.floorPictureRules.canTake(picture));
    });
  }

  /**
   * The pictures laid on the floor at a point of the page that this seat may change but that are locked
   * in place, nearest the eye first: what a press passes through to the table, and what the table's
   * menu offers to unlock or open there.
   */
  lockedFloorPicturesAt(pageX: number, pageY: number): FloorPicture[] {
    const ray = this.rayAt(pageX, pageY);
    if (!ray || !this.floorPictureRules.canEdit()) return [];
    const targets = untracked(() => this.floorPictureTargetsWhere((picture) => picture.isLock));
    return pickAll(targets, ray).flatMap((hit) => {
      const picture = this.objectStore.get(hit.target.id);
      return picture instanceof FloorPicture ? [picture] : [];
    });
  }

  /**
   * The targets of the pictures laid on the floor of the table in view that a test lets through and the
   * fog does not lie over whole, each kept until it, the grid, the ground or what is known of its
   * picture changes.
   */
  private floorPictureTargetsWhere(includes: (picture: FloorPicture) => boolean): PickTarget[] {
    const gridSize = this.tabletop.currentTable.gridSize > 0 ? this.tabletop.currentTable.gridSize : 50;
    const ground = this.ground.surface();
    const targets: PickTarget[] = [];
    const live = new Set<string>();
    floorPicturesBackToFront(this.tabletop.floorPictures).forEach((picture, place) => {
      live.add(picture.identifier);
      if (!includes(picture) || !this.pieces.isShown(picture)) return;
      const url = this.images.getEmptyOr(picture.imageIdentifier).url;
      this.pictures.sizeOf(url);
      const mask = this.pictures.maskOf(url);
      const key = `${gridSize}|${place}|${mask ? 'mask' : ''}|${this.objectChange.versionOf(picture.identifier)()}`;
      const kept = this.floorPicturesMade.get(picture.identifier);
      if (kept && kept.key === key && kept.ground === ground) {
        targets.push(kept.target);
        return;
      }
      const box = floorPictureBoxOf(picture, gridSize);
      const rotateDeg = Number(picture.rotate) || 0;
      const target = floorPicturePickTarget(picture.identifier, box, rotateDeg, floorPicturePickOrder(place), {
        ground: ground.isFlat ? null : this.groundUnder(ground, gridSize, box, rotateDeg),
        solidAt: mask ? (u, v) => !seesThroughAt(mask, { u, v }) : null,
      });
      this.floorPicturesMade.set(picture.identifier, { key, ground, target });
      targets.push(target);
    });
    for (const identifier of this.floorPicturesMade.keys()) {
      if (!live.has(identifier)) this.floorPicturesMade.delete(identifier);
    }
    return targets;
  }

  /** The raised ground under a picture laid on the floor, between the lowest and the highest of it under the picture. */
  private groundUnder(
    ground: GroundSurface,
    gridSize: number,
    box: FloorPictureBox,
    rotateDeg: number
  ): FloorPictureGround {
    const corners = floorPictureCorners(box, rotateDeg);
    const sample = gridSize / 2;
    const xs = corners.map((corner) => corner.x);
    const ys = corners.map((corner) => corner.y);
    let lowest = Infinity;
    let highest = -Infinity;
    for (let i = Math.floor(Math.min(...xs) / sample); i <= Math.ceil(Math.max(...xs) / sample); i++) {
      for (let j = Math.floor(Math.min(...ys) / sample); j <= Math.ceil(Math.max(...ys) / sample); j++) {
        const height = ground.sampleAt(i, j) * gridSize;
        lowest = Math.min(lowest, height);
        highest = Math.max(highest, height);
      }
    }
    return {
      heightAt: (x, y) => ground.heightAt(x / gridSize, y / gridSize) * gridSize,
      low: lowest - 1,
      high: highest + 1,
    };
  }

  /** The targets of the ranges standing up off the table in view, and of the rulers left lying on it. */
  private solidTargets(): PickTarget[] {
    return untracked(() => [...this.solidRanges.pickTargets(), ...this.placedRulers.pickTargets()]);
  }

  /**
   * Where a point of the page lands on the table, in the board's space and never below the floor:
   * on the first thing the line of sight meets that a piece can be put on (a block, a wall drawn
   * with a picture, a white board or the floor), or on the floor's plane where it meets none of
   * them. Before the table has a camera, the point of the page is taken as the point of the floor.
   */
  landingAt(pageX: number, pageY: number): PointerCoordinate {
    const ray = this.rayAt(pageX, pageY);
    if (!ray) return { ...this.coordinates.floorPointOf(pageX, pageY), z: 0 };
    const hit = this.landingAlong(ray);
    if (hit) return { x: hit.point.x, y: hit.point.y, z: Math.max(0, hit.point.z) };
    const along = ray.direction.z !== 0 ? -ray.origin.z / ray.direction.z : 0;
    return { x: ray.origin.x + ray.direction.x * along, y: ray.origin.y + ray.direction.y * along, z: 0 };
  }

  /**
   * The first thing a line of sight meets that a piece can be put on: a block, a wall drawn with a
   * picture, a white board or the floor; null where it meets none of them. The line may be cast from
   * any eye, the table's or one a piece looks out of.
   */
  landingAlong(ray: TableRay): PickHit | null {
    return pickFirst([...this.faceTargets(), ...this.targets()], ray);
  }

  /** Where the pointer lands on the table, as {@link landingAt} says. */
  landingAtPointer(): PointerCoordinate {
    const pointer = this.pointerDevice.pointers[0];
    return this.landingAt(pointer.x, pointer.y);
  }

  /**
   * The targets of the blocks standing on the table in view that the fog does not lie over whole for
   * this seat, which are what a piece may be put on and what stops the line of sight a piece is moved
   * along: glass among them, which stops what it stops whoever is shown it.
   */
  targets(): PickTarget[] {
    return untracked(() => {
      const make = this.blockTargetMaker();
      const live = new Set<string>();
      const targets: PickTarget[] = [];
      for (const terrain of this.tabletop.terrains) {
        const target = make(terrain);
        if (!target) continue;
        live.add(terrain.identifier);
        targets.push(target);
      }
      for (const identifier of this.made.keys()) if (!live.has(identifier)) this.made.delete(identifier);
      return targets;
    });
  }

  /**
   * The targets of those of the blocks named that {@link targets} has, without making the rest: for
   * what goes with a few blocks, on a table of a great many.
   */
  targetsOf(identifiers: ReadonlySet<string>): PickTarget[] {
    return untracked(() => {
      const make = this.blockTargetMaker();
      const targets: PickTarget[] = [];
      for (const terrain of this.tabletop.terrains) {
        if (!identifiers.has(terrain.identifier)) continue;
        const target = make(terrain);
        if (target) targets.push(target);
      }
      for (const solid of this.solidTargets()) if (identifiers.has(solid.id)) targets.push(solid);
      for (const picture of this.floorPictureTargets()) if (identifiers.has(picture.id)) targets.push(picture);
      return targets;
    });
  }

  /**
   * Makes the target of a block as the table stands now, or null for one the fog lies over whole for this seat:
   * made anew as the block changes, and as the table's grid, its size and its walls do, which say
   * where a block put on a wall stands. A wall drawn low, for what stands behind it to be seen, is
   * pressed as low as it is drawn, and a door drawn as a doorway on all that is drawn of it.
   */
  private blockTargetMaker(): (terrain: Terrain) => PickTarget | null {
    const table = this.tabletop.currentTable;
    const ground = this.ground.surface();
    const grid = `${table.gridSize}|${table.gridType}`;
    const dims = {
      widthPx: table.width * table.gridSize,
      depthPx: table.height * table.gridSize,
      wallHeightPx: table.wallHeight * table.gridSize,
    };
    const joined = this.injector.get(JoinedWallsService);
    const walls = joined.lowered();
    const doorways = joined.doorways();
    return (terrain) => {
      if (this.vision.isTerrainHiddenByFog(terrain)) return null;
      const onFloor = surfaceOf(terrain) === 'floor';
      const board = boardSurfaceOf(terrain);
      const boardFrame = board ? this.surfaces.frameOf(board) : null;
      if (board && !boardFrame) return null;
      const boardVersion = board ? this.objectChange.versionOf(board)() : '';
      const size = `${table.width}|${table.height}|${table.wallHeight}`;
      const lowered = walls.get(terrain.identifier);
      const doorway = doorways.get(terrain.identifier);
      return this.keep(
        terrain.identifier,
        `${grid}|${size}|${boardVersion}|${lowered ? [...lowered.low].join() : ''}${doorway ? 'doorway' : ''}`,
        onFloor && !board ? ground : null,
        () => groundLiftOfBlock(ground, table.gridSize, terrain),
        (lift) => {
          if (!onFloor) return beamPickTarget(terrain, table.gridSize, dims);
          const whole = terrainPickTarget(terrain, table.gridSize, table.gridType, boardFrame ?? undefined, lift);
          if (doorway) {
            const foot = terrain.altitude * table.gridSize + terrain.posZ + lift;
            return doorwayPickTarget(whole, foot, foot + terrain.height * table.gridSize, doorway);
          }
          return lowered ? loweredPickTarget(whole, lowered) : whole;
        }
      );
    };
  }

  /**
   * The targets of the pieces drawn on the table in view, as the canvas lays them out for this
   * seat: a piece drawn from sprites is made of a flat shape for each, a sprite turned to the eye
   * picked where it is turned to now, a sprite following the raised ground over the ground, and a coin
   * is a disc on the face it lies on. A light that went with the wall it hangs on is not there to be
   * pressed. Of two pieces lying flat the same distance off, as cards one on
   * another, the one the canvas draws over the other is in front.
   */
  pieceTargets(): readonly PickTarget[] {
    return untracked(() => {
      const sprites = this.pieces.sprites();
      const coins = this.pieces.coins();
      const camera = this.camera.version();
      const ground = this.ground.surface();
      const gone = this.injector.get(JoinedWallsService).goneLights();
      const made = this.pieceTargetsMade;
      if (
        made &&
        made.sprites === sprites &&
        made.coins === coins &&
        made.camera === camera &&
        made.ground === ground &&
        made.gone === gone
      ) {
        return made.targets;
      }
      const drawn = gone.size > 0 ? sprites.filter(({ owner }) => !gone.has(owner)) : sprites;
      const targets = this.partTargets(drawn, coins, ground);
      if (!targets) return [];
      this.pieceTargetsMade = { sprites, coins, camera, ground, gone, targets };
      return targets;
    });
  }

  /**
   * The targets of the things put out of sight that this seat draws faint where they stood
   * (`FaintConcealedService`), by the shapes they are drawn with, as the pieces and the blocks on the
   * table are picked: the pieces, the blocks and the pictures laid on the floor.
   */
  private faintTargets(): PickTarget[] {
    return untracked(() => {
      const ground = this.ground.surface();
      const pieces = this.partTargets(this.pieces.faintSprites(), this.pieces.faintCoins(), ground) ?? [];
      const make = this.blockTargetMaker();
      const blocks = this.faint.terrains().flatMap((terrain) => {
        const target = this.pieces.isBlockShown(terrain) ? make(terrain) : null;
        return target ? [target] : [];
      });
      const gridSize = this.tabletop.currentTable.gridSize > 0 ? this.tabletop.currentTable.gridSize : 50;
      const pictures = floorPicturesBackToFront(this.faint.floorPictures()).flatMap((picture, place) => {
        if (!this.pieces.isShown(picture)) return [];
        const url = this.images.getEmptyOr(picture.imageIdentifier).url;
        const mask = this.pictures.maskOf(url);
        const box = floorPictureBoxOf(picture, gridSize);
        const rotateDeg = Number(picture.rotate) || 0;
        return [
          floorPicturePickTarget(picture.identifier, box, rotateDeg, floorPicturePickOrder(place), {
            ground: ground.isFlat ? null : this.groundUnder(ground, gridSize, box, rotateDeg),
            solidAt: mask ? (u, v) => !seesThroughAt(mask, { u, v }) : null,
          }),
        ];
      });
      return [...pieces, ...blocks, ...pictures];
    });
  }

  /**
   * The targets of the parts pieces are drawn with, as the canvas lays them out for this seat now, or
   * null before the table has a camera; see {@link pieceTargets}.
   */
  private partTargets(
    sprites: readonly TableWorldSprite[],
    coins: readonly TableWorldCoin[],
    ground: GroundSurface
  ): PickTarget[] | null {
    const view = this.camera.view;
    const layout = this.camera.layout;
    if (!view || !layout) return null;
    const eye = eyeAxesOf(tableEyeMatrix(view, layout));
    const byOwner = new Map<string, { kind: string; shapes: PickShape[]; solids: (SolidAt | null)[] }>();
    for (const sprite of sprites) {
      const owner = byOwner.get(sprite.owner) ?? { kind: sprite.kind, shapes: [], solids: [] };
      owner.shapes.push(this.draped(sprite, ground) ?? { kind: 'quad', corners: spritePickCorners(sprite, eye) });
      owner.solids.push(this.spriteSolidAt(sprite));
      byOwner.set(sprite.owner, owner);
    }
    for (const coin of coins) {
      const disc: PickCylinder = {
        kind: 'cylinder',
        centerX: coin.x,
        centerY: coin.y,
        radius: coin.radiusPx,
        base: coin.base,
        top: coin.base + coin.thicknessPx,
      };
      byOwner.set(coin.id, {
        kind: COIN_KIND,
        shapes: [{ kind: 'on-face', frame: coin.face, shape: disc }],
        solids: [null],
      });
    }
    const places = lyingPlaceOfOwners(sprites);
    return [...byOwner].map(([id, owner]): PickTarget => {
      const solids = owner.solids;
      return {
        id,
        layer: owner.kind,
        order: (places.get(id) ?? -1) + 1,
        shapes: owner.shapes,
        ...(solids.some((solid) => solid !== null) ? { opaqueAt: (shape, u, v) => solids[shape]?.(u, v) ?? true } : {}),
      };
    });
  }

  /**
   * The sheet a sprite that follows the raised ground lies on, over the ground as far as it lies off
   * it, between the lowest and the highest of the ground under its box; null for any other sprite, or
   * where the ground is flat.
   */
  private draped(sprite: TableWorldSprite, ground: GroundSurface): PickDraped | null {
    const lift = sprite.drapes?.liftPx;
    if (lift === undefined || ground.isFlat) return null;
    const gridSize = this.tabletop.currentTable.gridSize > 0 ? this.tabletop.currentTable.gridSize : 50;
    const box = {
      x: sprite.centre.x - sprite.widthPx / 2,
      y: sprite.centre.y - sprite.heightPx / 2,
      width: sprite.widthPx,
      height: sprite.heightPx,
    };
    const sample = gridSize / 2;
    let lowest = Infinity;
    let highest = -Infinity;
    for (let i = Math.floor(box.x / sample); i <= Math.ceil((box.x + box.width) / sample); i++) {
      for (let j = Math.floor(box.y / sample); j <= Math.ceil((box.y + box.height) / sample); j++) {
        const height = ground.sampleAt(i, j) * gridSize;
        lowest = Math.min(lowest, height);
        highest = Math.max(highest, height);
      }
    }
    return {
      kind: 'draped',
      box,
      heightAt: (x, y) => ground.heightAt(x / gridSize, y / gridSize) * gridSize + lift,
      low: lowest + lift - 1,
      high: highest + lift + 1,
    };
  }

  /**
   * Where a sprite is solid, across and down it from 0 to 1: inside its areas where it has them, as a
   * range's picture is what of the range is painted alone, and where its picture is not clear where
   * it is see-through; null where every part of it is solid.
   */
  private spriteSolidAt(sprite: TableWorldSprite): SolidAt | null {
    const areas = sprite.pickAreas;
    if (areas) {
      return (u, v) => {
        const x = u * sprite.widthPx;
        const y = v * sprite.heightPx;
        return areas.some((area) => withinOutline(area, x, y, AREA_REACH_PX));
      };
    }
    const mask = this.spritePickMask(sprite);
    return mask ? (u, v) => !seesThroughAt(mask, { u, v }) : null;
  }

  /** The mask a sprite is picked through where it is see-through, or null where every part of it is solid. */
  private spritePickMask(sprite: TableWorldSprite): AlphaMask | null {
    return sprite.seeThrough && sprite.look.kind === 'picture' ? this.pictures.maskOf(sprite.look.url) : null;
  }

  /** The looks laid over the ground this seat is shown, each by the part of the floor it covers. */
  ambienceTargets(): PickTarget[] {
    return untracked(() => {
      const gridSize = this.tabletop.currentTable.gridSize;
      return this.looks
        .shown()
        .map((look) =>
          ambiencePickTarget(
            look.identifier,
            look.location.x,
            look.location.y,
            Math.max(look.width, 1) * gridSize,
            Math.max(look.height, 1) * gridSize
          )
        );
    });
  }

  /**
   * A block's target as kept, or made anew: the ground under it is measured only once the block has
   * changed or the ground is another, and a target the ground lifts as far as before is kept.
   */
  private keep(
    identifier: string,
    grid: string,
    ground: GroundSurface | null,
    liftOf: () => number,
    make: (lift: number) => PickTarget
  ): PickTarget {
    const key = `${grid}|${this.objectChange.versionOf(identifier)()}`;
    const kept = this.made.get(identifier);
    if (kept?.key === key && kept.ground === ground) return kept.target;
    const lift = ground ? liftOf() : 0;
    if (kept?.key === key && kept.lift === lift) {
      kept.ground = ground;
      return kept.target;
    }
    const target = make(lift);
    this.made.set(identifier, { key, ground, lift, target });
    return target;
  }

  /**
   * The face a point of the page lands on, the floor, a wall drawn with a picture or a white board,
   * or null where it lands on none. `stopsAt` says which other targets the line of sight stops at
   * before it, and one it stops at gives the face that target stands on. What is named in
   * `excluding`, and whatever stands on a face named there, is passed through.
   */
  faceAt(
    pageX: number,
    pageY: number,
    options: { readonly excluding?: ReadonlySet<string>; readonly stopsAt?: (target: PickTarget) => boolean } = {}
  ): string | null {
    const ray = this.rayAt(pageX, pageY);
    if (!ray) return null;
    const excluding = options.excluding ?? new Set<string>();
    const stopsAt = options.stopsAt ?? (() => false);
    const candidates = [...this.faceTargets(), ...this.targets().filter(stopsAt)].filter(
      (target) => !excluding.has(target.id) && !(target.surface !== undefined && excluding.has(target.surface))
    );
    return pickFirst(candidates, ray)?.target.surface ?? null;
  }

  /**
   * The faces things are put on: the floor, the walls drawn with a picture, and every white board. A
   * board laid flat lies over the floor, and of two laid in one place the later is drawn on top. What is
   * put on a place for characters stands on the floor under it, which reaches as far as the place does.
   */
  faceTargets(): PickTarget[] {
    return untracked(() => {
      const table = this.tabletop.currentTable;
      const faces: PickTarget[] = [];
      const face = (id: string, order = 0, surface = id) => {
        const frame = this.surfaces.frameOf(id);
        const size = this.surfaces.sizeOf(id);
        if (frame && size) faces.push({ ...faceTarget(id, frame, size.width, size.height, order), surface });
      };
      face('floor');
      for (const wall of tableWallSettings(table)) {
        if (wall.shown && this.images.getEmptyOr(wall.imageIdentifier).url) face(wall.surface);
      }
      this.tabletop.whiteBoards.forEach((board, index) =>
        face(board.identifier, index + 1, castPlaceOf(board) ? 'floor' : board.identifier)
      );
      return faces;
    });
  }
}

/** The corners a sprite is picked by: its own shape where it is see-through, the box round it otherwise. */
function spritePickCorners(sprite: TableWorldSprite, eye: ReturnType<typeof eyeAxesOf>) {
  return sprite.seeThrough ? spriteCorners(sprite, eye) : spriteBoxCorners(sprite, eye);
}

/** The layer the characters' pictures are picked on. */
const CHARACTER_PICK_LAYER = 'character';

/** A target as solid over every part of its pictures, the clear parts too. */
function solidThroughout({ opaqueAt: _clear, ...solid }: PickTarget): PickTarget {
  return solid;
}

/** Whether a target is a range standing up off the table. */
function isSolidTarget(target: PickTarget): boolean {
  return target.shapes.some((shape) => shape.kind === 'solid');
}

/** The layers of the pieces standing on the table that a solid lets a press through to: characters and dice. */
const SEEN_THROUGH_SOLIDS: readonly string[] = ['character', 'dice-symbol'];

/**
 * The hits along a line of sight past the ranges standing up in front of a piece standing on the
 * table: each such range is passed over where a character or a die stands behind it, and kept where
 * only blocks, the ground or what lies flat on it lies behind, so a solid over a map mask or a card
 * is still pressed itself.
 */
function passingSolids(hits: readonly PickHit[]): PickHit[] {
  const isStanding = (hit: PickHit) => SEEN_THROUGH_SOLIDS.includes(hit.target.layer);
  let from = 0;
  while (from < hits.length && isSolidTarget(hits[from].target) && hits.slice(from + 1).some(isStanding)) from++;
  return hits.slice(from);
}
