import { computed, inject, Injectable, type Signal, untracked } from '@angular/core';
import { PictureLookService } from '@axe/application/character/picture-look.service';
import { ShownPictureService } from '@axe/application/character/shown-picture.service';
import { EffectReactionService } from '@axe/application/effect/effect-reaction.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ImageService } from '@axe/application/storage/image.service';
import { PictureSizeService } from '@axe/application/storage/picture-size.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { FaintConcealedService } from '@axe/application/tabletop/faint-concealed.service';
import { ModelActsService } from '@axe/application/tabletop/model-acts.service';
import { ModelFitService } from '@axe/application/tabletop/model-fit.service';
import { ModelMotionFilesService } from '@axe/application/tabletop/model-motion-files.service';
import {
  type CardLook,
  drawCard,
  drawCardStack,
  stackSizeOf,
} from '@axe/application/tabletop/piece-drawings/card-drawings';
import { type CharacterLook, drawCharacter } from '@axe/application/tabletop/piece-drawings/character-drawing';
import { type CoinLook, coinSizeOf, drawCoin } from '@axe/application/tabletop/piece-drawings/coin-drawing';
import { type DiceLook, drawDie } from '@axe/application/tabletop/piece-drawings/dice-drawing';
import { drawMask, drawRange } from '@axe/application/tabletop/piece-drawings/flat-piece-drawings';
import { drawLight, drawLightModel } from '@axe/application/tabletop/piece-drawings/light-drawing';
import {
  drawModel,
  type ModelDrawLook,
  type ModelSources,
} from '@axe/application/tabletop/piece-drawings/model-drawing';
import {
  type DrawnPlace,
  type GridLook,
  type PieceDrawing,
  type PiecePictures,
} from '@axe/application/tabletop/piece-drawings/piece-drawing';
import { drawTextNote } from '@axe/application/tabletop/piece-drawings/text-note-drawing';
import { PieceGlideService } from '@axe/application/tabletop/piece-glide.service';
import { PieceLinksService } from '@axe/application/tabletop/piece-links.service';
import { PieceMotionsService, type PlayingPose } from '@axe/application/tabletop/piece-motions.service';
import { PiecePartPicturesService } from '@axe/application/tabletop/piece-part-pictures.service';
import { PiecePicturesService } from '@axe/application/tabletop/piece-pictures.service';
import { pointedLookOf, PointedPieceService } from '@axe/application/tabletop/pointed-piece.service';
import { RoomRulesService } from '@axe/application/tabletop/room-rules.service';
import { StandingGroundService } from '@axe/application/tabletop/standing-ground.service';
import { StoreyViewService } from '@axe/application/tabletop/storey-view.service';
import { TableEyeService } from '@axe/application/tabletop/table-eye.service';
import { TableSurfaceService } from '@axe/application/tabletop/table-surface.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { TopDownLookService } from '@axe/application/tabletop/top-down-look.service';
import {
  type TransientPlacement,
  TransientPlacementService,
} from '@axe/application/tabletop/transient-placement.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { ThemeService } from '@axe/application/ui/theme.service';
import { ModelStorage } from '@axe/core/storage/model-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { sameFields } from '@axe/core/util/same-fields';
import { sameList } from '@axe/core/util/same-list';
import { sameSet } from '@axe/core/util/same-set';
import { Card } from '@axe/domain/card/card';
import { CardStack } from '@axe/domain/card/card-stack';
import { GameCharacter } from '@axe/domain/character/game-character';
import { Coin } from '@axe/domain/coin/coin';
import { DiceSymbol } from '@axe/domain/dice/dice-symbol';
import type { EffectJolt } from '@axe/domain/effect/effect-reaction';
import { type LightModel, lightModelOf } from '@axe/domain/media/light-skins';
import type { ModelMotionFile } from '@axe/domain/media/model-motion-files';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { castPlaceOf } from '@axe/domain/tabletop/cast-place/cast-place';
import { FloorPicture, floorPictureBoxOf } from '@axe/domain/tabletop/floor-picture';
import { cellCenterOf, cellGridOf, cellIndexAt, type CellPoint } from '@axe/domain/tabletop/fog/cell-grid';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { GameTableMask } from '@axe/domain/tabletop/game-table-mask';
import { pieceGroundLiftAt, standingTopPxAt } from '@axe/domain/tabletop/ground/piece-ground-lift';
import { LightSource } from '@axe/domain/tabletop/light-source';
import { landingLeanAt } from '@axe/domain/tabletop/move/landing-height';
import { pieceCentreOffsetPx } from '@axe/domain/tabletop/move/piece-on-grid';
import { pieceModelOf } from '@axe/domain/tabletop/piece-model';
import { RangeArea } from '@axe/domain/tabletop/range';
import { asTableFacingMark } from '@axe/domain/tabletop/table-facing-mark';
import { tableWallSettings } from '@axe/domain/tabletop/table-walls';
import { boardSurfaceOf, surfaceOf, TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { type TerrainBox, terrainBoxOf, terrainCovers } from '@axe/domain/tabletop/terrain-box';
import { SurfaceLean } from '@axe/domain/tabletop/terrain-slope-surface';
import { TextNote } from '@axe/domain/tabletop/text-note';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';
import { whiteBoardFrame } from '@axe/domain/tabletop/white-board-frame';
import { CHARACTER_KIND, characterRollPivot } from '@axe/domain/tabletop/world/character-sprites';
import { DICE_FRAME_COLOUR } from '@axe/domain/tabletop/world/dice-symbol-sprites';
import {
  FAINT_PLATE_COLOURS,
  faintCoin,
  faintModel,
  faintPlate,
  faintRangePlate,
  faintSprite,
} from '@axe/domain/tabletop/world/faint-parts';
import { MotionPivot, movedSprite } from '@axe/domain/tabletop/world/piece-motions';
import { TableWorldCoin } from '@axe/domain/tabletop/world/table-coins';
import { type TableWorldModel } from '@axe/domain/tabletop/world/table-models';
import { PagePicture, TableWorldSprite } from '@axe/domain/tabletop/world/table-sprites';
import { wallBehindPx, type WallThere } from '@axe/domain/tabletop/world/wall-hung';
import { boardTagPictureOf, whiteBoardSprites } from '@axe/domain/tabletop/world/white-board-sprites';

/** The theme's colour a frame takes for a piece that is somebody's, as the page names it. */
const OWNED_FRAME_COLOUR_PROPERTY = '--ui-panel-border';
/** The theme's colour of the plate a stack of cards shows its top card on, as the page names it. */
const STACK_PLATE_COLOUR_PROPERTY = '--ui-elevated';
/** The plate's colour where the theme cannot be read. */
const STACK_PLATE_COLOUR = '#21262d';

/**
 * How the pieces of a kind are drawn where each stands (see `TablePiecesService.drawingOf`), with how
 * to make another drawing of the same kind that keeps the pieces it draws apart from this one's, and
 * draws each in its own way where given one.
 */
interface KindDrawing<P extends TabletopObject, T, L> {
  (pieces: readonly P[]): StandingParts<T>;
  apart(draw?: PieceDrawing<P, T, L>['draw']): KindDrawing<P, T, L>;
}

/** No sprites, the same list every time, as a table holding nothing out of sight draws faint. */
const NO_SPRITES: readonly TableWorldSprite[] = [];

/** A piece drawn where it stands, on the face it stands on, with how to draw it again elsewhere. */
interface StandingPiece<T> {
  /** The face it is drawn on, as a location names it. */
  readonly surface: string;
  readonly parts: readonly T[];
  /**
   * Draws the piece again where this seat moves it, or, given null, where it stands on a board this
   * seat moves, which takes it along. One a hand moves is drawn walking; one shown on its way from cell to cell is
   * not, going as its object does.
   */
  readonly again: (moving: TransientPlacement | null, isInHand: boolean) => readonly T[];
}

/**
 * The pieces of a kind drawn where each stands, in the order they are drawn in, with which of them
 * stand on each face other than the floor.
 */
interface StandingParts<T> {
  readonly owners: readonly string[];
  readonly pieces: ReadonlyMap<string, StandingPiece<T>>;
  /** The pieces standing on each face other than the floor, by the face's name. */
  readonly riders: ReadonlyMap<string, readonly string[]>;
  /** Every part, in order, as the pieces stand. */
  readonly all: readonly T[];
}

/**
 * The shape of the table in view, which says where the faces pieces stand on are: how big a cell is,
 * how the cells are laid, and how far the floor and the walls run, in cells.
 */
interface TableShape {
  readonly gridSize: number;
  readonly gridType: GameTable['gridType'];
  readonly width: number;
  readonly height: number;
  readonly wallHeight: number;
}

/**
 * What every character's model is drawn with alike: the size of a cell, the character the camera
 * looks through, and whether it throws no shadow.
 */
interface ModelLook extends ModelDrawLook {
  readonly bare: boolean;
}

/** A block on the table in view with the box its footprint fills, as the floor's axes have it. */
interface PlacedBlock {
  readonly terrain: Terrain;
  readonly box: TerrainBox;
}

/** How far past the box of a block's footprint a point may lie and still be asked of the block itself. */
const BOX_SLACK_PX = 1;

/**
 * How many cells of the floor a block's box may reach and still be laid out cell by cell; a block
 * reaching over more is asked of by every point, so one vast block never fills the layout.
 */
const MOST_CELLS_LAID_OUT = 256;

/**
 * How the pieces on the table in view are drawn, worked out for this seat: the sprites most are
 * drawn with, and the coins. What the seat may not see is left out; a piece the seat is moving is
 * drawn where it is being moved to, and a piece playing a move where the move has it.
 *
 * Both the canvas that draws the table and the picking that says what a press lands on read them,
 * so a piece is pressed where it is drawn.
 */
@Injectable({ providedIn: 'root' })
export class TablePiecesService {
  private readonly tabletop = inject(TabletopService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly shownPicture = inject(ShownPictureService);
  private readonly images = inject(ImageService);
  private readonly pictureSizes = inject(PictureSizeService);
  private readonly surfaces = inject(TableSurfaceService);
  private readonly vision = inject(VisionService);
  private readonly storeys = inject(StoreyViewService);
  private readonly links = inject(PieceLinksService);
  private readonly partPictures = inject(PiecePartPicturesService);
  private readonly pictureLooks = inject(PictureLookService);
  private readonly pointedPieces = inject(PointedPieceService);
  private readonly eyes = inject(TableEyeService);
  private readonly topDownLook = inject(TopDownLookService);
  private readonly ground = inject(StandingGroundService);
  private readonly transient = inject(TransientPlacementService);
  private readonly glides = inject(PieceGlideService);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly theme = inject(ThemeService);
  private readonly objectStore = inject(ObjectStore);
  private readonly pagePictures = inject(PiecePicturesService);
  private readonly roomRules = inject(RoomRulesService);
  private readonly motions = inject(PieceMotionsService);
  private readonly reactions = inject(EffectReactionService);
  private readonly modelActs = inject(ModelActsService);
  private readonly motionFiles = inject(ModelMotionFilesService);
  private readonly modelStorage = inject(ModelStorage);
  private readonly modelFits = inject(ModelFitService);
  private readonly faint = inject(FaintConcealedService);

  /**
   * The characters this seat may see that are drawn as 3D models, held here in full, standing on the
   * floor: each stood at the middle of its footprint, walking while the seat moves it, thrown as the
   * effects being played throw it, and acting what they ask its model to act.
   */
  readonly models = computed<readonly TableWorldModel[]>(() => {
    const drawn = [...this.drawnNow(this.standingModels()), ...this.drawnNow(this.standingLightModels())];
    const jolts = this.reactions.jolts();
    const acts = this.modelActs.acts();
    if (!jolts.size && !acts.size) return drawn;
    return drawn.map((model) => {
      const jolt = jolts.get(model.owner);
      const act = acts.get(model.owner);
      if (!jolt && !act) return model;
      return { ...model, ...(jolt ? { foot: jolted(model.foot, jolt) } : {}), ...(act ? { act } : {}) };
    });
  });

  private readonly standingModels = computed<StandingParts<TableWorldModel>>(() => {
    this.tableInView();
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    return this.modelDrawing(this.tabletop.characters);
  });

  private readonly modelDrawing = this.drawingOf<GameCharacter, TableWorldModel, ModelLook>({
    look: () => this.modelLook(),
    shown: (character) => {
      const model = pieceModelOf(character);
      if (!model) return false;
      return this.modelUrlOf(model.identifier) !== '' && this.characterShown(character);
    },
    draw: (character, place, moving, look) => {
      const drawn = drawModel(character, place, moving, look, this.modelSources);
      return look.bare ? drawn.map((model) => ({ ...model, throwsNoShadow: true })) : drawn;
    },
  });

  /**
   * How big a cell is, the character the camera looks through, which is drawn as faint as its picture
   * would be, and whether the characters' models are drawn throwing no shadow, as the characters are.
   */
  private readonly modelLook = computed<ModelLook>(
    () => {
      const followed = this.eyes.followed();
      return {
        gridSize: this.gridLook().gridSize,
        lookedThrough: followed?.near ? followed.owner : '',
        followed: followed?.owner ?? '',
        bare: this.topDownLook.bare(),
      };
    },
    { equal: sameFields }
  );

  /** What this seat holds of the models the characters are drawn as. */
  private readonly modelSources: ModelSources = {
    modelUrlOf: (identifier) => this.modelUrlOf(identifier),
    motionsOf: (identifier) => this.motionFiles.givenTo(identifier),
    partFacesOf: (character) => {
      const faces = this.partPictures.modelFacesOf(character);
      if (!faces.painted) return {};
      return faces.cut ? { ownCopy: true, cutFaces: faces.cut } : { ownCopy: true };
    },
    pictureLookOf: (character) => this.pictureLookShown(character),
    pointedOut: (character) => this.pointedPieces.isPointed(character),
    seenAs: (character) => this.links.seenAs(character),
  };

  /** The pictures the pieces are drawn from, as this seat holds them. */
  private readonly pictures: PiecePictures = {
    pageOf: (identifier) => this.pagePictures.pictureOf(identifier),
    sized: (url) => {
      const size = url ? this.pictureSizes.sizeOf(url) : null;
      return size ? { url, ...size } : null;
    },
    urlOf: (image) => this.images.getEmptyOr(image).url,
    urlOrSkeletonOf: (image) => this.images.getSkeletonOr(image).url,
  };

  /**
   * The pictures a thing put out of sight is drawn from: as on the table, but for a kind drawn from a
   * picture the page takes of it, which has no part on the page to take one of while it is out of
   * sight, a plate of one colour as big as it (`FAINT_PLATE_COLOURS`) in place of the picture.
   */
  private readonly faintPictures: PiecePictures = {
    ...this.pictures,
    pageOf: (identifier) => this.pagePictures.pictureOf(identifier) ?? this.plateOf(identifier),
  };

  private plateOf(identifier: string): PagePicture | null {
    const thing = this.objectStore.get(identifier);
    const { gridSize, gridType } = this.tableShape();
    if (thing instanceof TextNote)
      return faintPlate(thing.width * gridSize, thing.height * gridSize, FAINT_PLATE_COLOURS.note);
    if (thing instanceof GameTableMask) {
      return faintPlate(thing.width * gridSize, thing.height * gridSize, FAINT_PLATE_COLOURS.mask);
    }
    if (thing instanceof WhiteBoard) {
      return faintPlate(thing.width * gridSize, thing.height * gridSize, FAINT_PLATE_COLOURS.board);
    }
    if (thing instanceof LightSource) return faintPlate(gridSize, gridSize, FAINT_PLATE_COLOURS.light);
    if (thing instanceof GameCharacter) {
      const sizePx = Math.max(0, thing.size) * gridSize;
      return faintPlate(sizePx, sizePx, FAINT_PLATE_COLOURS.pedestal);
    }
    if (!(thing instanceof RangeArea)) return null;
    return faintRangePlate({
      type: thing.type,
      length: thing.length,
      width: thing.width,
      rotate: thing.rotate,
      origin: { x: thing.location.x, y: thing.location.y },
      cellPattern: thing.cellPattern,
      gridType,
      squarePx: this.tabletop.squarePx(),
    });
  }

  /** How big a cell of the table in view is, which most kinds of piece are drawn with alike. */
  private readonly gridLook = computed<GridLook>(() => ({ gridSize: this.tableShape().gridSize }), {
    equal: sameFields,
  });

  /**
   * The shape of the table in view, which every piece is drawn by, kept as it was while the table
   * changes otherwise, as when a block, a board or a light on it moves.
   */
  private readonly tableShape = computed<TableShape>(
    () => {
      const table = this.tabletop.currentTableFields();
      return {
        gridSize: table.gridSize,
        gridType: table.gridType,
        width: table.width,
        height: table.height,
        wallHeight: table.wallHeight,
      };
    },
    { equal: sameFields }
  );

  /** Which table is in view, by its identifier, for the pieces of each kind to be listed afresh on another. */
  private readonly tableInView = this.tabletop.tableInView;

  /**
   * The blocks on the table in view, each with the box its footprint fills, kept as they were while
   * no block comes, goes or moves its footprint: a door opening changes none of it. What stands on a
   * block follows that block itself for the rest.
   */
  private readonly blocks = computed<readonly PlacedBlock[]>(
    () => {
      this.tableInView();
      this.objectChange.collectionOf(Terrain.aliasName)();
      const gridSize = this.tableShape().gridSize;
      return this.tabletop.terrains.map((terrain) => {
        this.objectChange.versionOf(terrain.identifier)();
        return { terrain, box: terrainBoxOf(terrain, gridSize) };
      });
    },
    {
      equal: (a, b) =>
        a.length === b.length &&
        a.every((placed, at) => placed.terrain === b[at].terrain && sameFields(placed.box, b[at].box)),
    }
  );

  /**
   * The blocks by the cells of the floor their footprint's box reaches, a pixel's slack each way
   * included, so that a point is asked of the few blocks about it rather than of every block, and
   * the blocks too vast to lay out so, which every point is asked of. It is laid out afresh only as
   * the blocks come, go or move their footprints.
   */
  private readonly blockCells = computed(() => {
    const cellPx = Math.max(1, this.tableShape().gridSize);
    const cells = new Map<number, PlacedBlock[]>();
    const vast: PlacedBlock[] = [];
    for (const placed of this.blocks()) {
      const { box } = placed;
      const [left, right] = [cellOf(box.minX - BOX_SLACK_PX, cellPx), cellOf(box.maxX + BOX_SLACK_PX, cellPx)];
      const [top, bottom] = [cellOf(box.minY - BOX_SLACK_PX, cellPx), cellOf(box.maxY + BOX_SLACK_PX, cellPx)];
      if (!(left <= right && top <= bottom)) continue;
      if (!((right - left + 1) * (bottom - top + 1) <= MOST_CELLS_LAID_OUT)) {
        vast.push(placed);
        continue;
      }
      for (let across = left; across <= right; across++) {
        for (let down = top; down <= bottom; down++) {
          const key = cellKey(across, down);
          const held = cells.get(key);
          if (held) held.push(placed);
          else cells.set(key, [placed]);
        }
      }
    }
    return { cellPx, cells, vast };
  });

  /**
   * The blocks whose footprint's box holds a point of the floor, a pixel's slack each way for the
   * edges of a turned footprint, each followed from then on. A block whose box is no box, as one of
   * no size that can be told, holds no point.
   */
  private blocksOver(x: number, y: number): Terrain[] {
    const over: Terrain[] = [];
    const { cellPx, cells, vast } = this.blockCells();
    const near = cells.get(cellKey(cellOf(x, cellPx), cellOf(y, cellPx))) ?? [];
    for (const placed of [near, vast]) {
      for (const { terrain, box } of placed) {
        if (box.minX - BOX_SLACK_PX > x || x > box.maxX + BOX_SLACK_PX) continue;
        if (box.minY - BOX_SLACK_PX > y || y > box.maxY + BOX_SLACK_PX) continue;
        this.objectChange.versionOf(terrain.identifier)();
        over.push(terrain);
      }
    }
    return over;
  }

  /** Who this seat is, by its user's identifier, which the pieces it owns or holds are told by. */
  private readonly myUserId = computed(() => {
    this.objectChange.trackMyCursor();
    return PeerCursor.myUserId;
  });

  /** The models the characters and the lights on the table in view are drawn as that are not held here in full yet. */
  readonly missingModels = computed<readonly string[]>(
    () => {
      this.objectChange.collectionOf(GameCharacter.aliasName)();
      this.objectChange.collectionOf(LightSource.aliasName)();
      this.objectChange.fileVersion();
      const missing = new Set<string>();
      for (const character of this.tabletop.characters) {
        this.objectChange.versionOf(character.identifier)();
        const model = pieceModelOf(character);
        if (model && !this.modelUrlOf(model.identifier)) missing.add(model.identifier);
      }
      for (const light of this.lightsModelled() ? this.tabletop.lightSources : []) {
        this.objectChange.versionOf(light.identifier)();
        const model = lightModelOf(light.imageFile.identifier);
        if (model && !this.modelUrlOf(model.identifier)) missing.add(model.identifier);
      }
      return [...missing];
    },
    { equal: sameList }
  );

  /**
   * Whether this seat is shown a thing on the table in view, as the canvas draws it for this seat: what
   * a box drawn over the table may take in. A block is shown as {@link isBlockShown} says, a character
   * where this seat can see it and it is drawn as itself rather than as part of a body, a thing lying on
   * the floor where the fog does not keep the ground under it from this seat, a picture laid on the floor
   * where the fog does not lie over the whole of it, and a mask or a range wherever it lies. Nothing of
   * any other kind is.
   */
  isShown(object: TabletopObject): boolean {
    if (object instanceof Terrain) return this.isBlockShown(object);
    if (object instanceof FloorPicture) return this.floorPictureShown(object);
    if (object instanceof GameCharacter) return this.characterShown(object);
    if (object instanceof DiceSymbol) return this.dieShown(object);
    if (object instanceof Card) return this.cardShown(object);
    if (object instanceof CardStack) return this.stackShown(object);
    if (object instanceof TextNote) return this.noteShown(object);
    if (object instanceof Coin) return this.coinShown(object);
    if (object instanceof LightSource) return this.lightShown(object);
    return object instanceof GameTableMask || object instanceof RangeArea;
  }

  /**
   * Whether this seat is shown a block, as the canvas draws it for this seat: not over the storey of its building it is
   * shown, nor where the fog lies over the whole of it, and then drawn as its model where that is held here, or by its
   * faces where any of them was given a picture or the seat sees what is kept back. A block given neither is glass,
   * which stops what it stops while showing nothing, for the game master to wall a room in unseen: a seat it is not
   * shown to does not press it, take it in, list it or open it, though a piece that seat moves is stopped by it and put
   * on it all the same.
   */
  isBlockShown(terrain: Terrain): boolean {
    const shows = !this.isGlass(terrain) || this.rolePermission.canSeeHidden();
    return shows && this.storeys.isBlockShown(terrain) && !this.vision.isTerrainHiddenByFog(terrain);
  }

  /**
   * Whether a block is glass, drawn with nothing: none of its faces given a picture and no model of it
   * held here to draw it as (see {@link isBlockShown}).
   */
  isGlass(terrain: Terrain): boolean {
    return !terrain.hasFaceImage && !this.drawnAsModel(terrain);
  }

  /** Whether a block is drawn as its model, which takes the model being held here; followed as models arrive. */
  private drawnAsModel(terrain: Terrain): boolean {
    const model = pieceModelOf(terrain);
    if (!model) return false;
    return this.modelUrlOf(model.identifier) !== '';
  }

  /** Whether this seat is shown a picture laid on the floor: anywhere but wholly where the fog keeps the ground from it. */
  private floorPictureShown(picture: FloorPicture): boolean {
    const box = floorPictureBoxOf(picture, this.tableShape().gridSize);
    return !this.vision.isFloorBoxHiddenByFog(box, Number(picture.rotate) || 0);
  }

  /** Whether a thing stands on a storey of its building this seat is shown (see `StoreyViewService`). */
  private isOnStoreyShown(thing: TabletopObject): boolean {
    return this.storeys.isPieceShown(thing);
  }

  /** Whether this seat is shown a character: one it can see, drawn as itself rather than as part of a body. */
  private characterShown(character: GameCharacter): boolean {
    return this.isOnStoreyShown(character) && this.vision.isTokenVisible(character) && this.drawnAsItself(character);
  }

  /** Whether this seat is shown a die, which is not on ground the fog keeps from it. */
  private dieShown(die: DiceSymbol): boolean {
    return this.isOnStoreyShown(die) && !this.vision.isPieceHiddenByFog(die, Math.max(0, die.size));
  }

  /** Whether this seat is shown a card, which is not on ground the fog keeps from it. */
  private cardShown(card: Card): boolean {
    return this.isOnStoreyShown(card) && !this.vision.isPieceHiddenByFog(card, Math.max(0, card.size));
  }

  /** Whether this seat is shown a stack of cards, which is not on ground the fog keeps from it. */
  private stackShown(stack: CardStack): boolean {
    return this.isOnStoreyShown(stack) && !this.vision.isPieceHiddenByFog(stack, stackSizeOf(stack));
  }

  /** Whether this seat is shown a note, which is not on ground the fog keeps from it. */
  private noteShown(note: TextNote): boolean {
    return this.isOnStoreyShown(note) && !this.vision.isPieceHiddenByFog(note, 1);
  }

  /** Whether this seat is shown a coin, which is not on ground the fog keeps from it. */
  private coinShown(coin: Coin): boolean {
    return this.isOnStoreyShown(coin) && !this.vision.isPieceHiddenByFog(coin, coinSizeOf(coin));
  }

  /** Whether this seat is shown a light standing on the table, which is not on ground the fog keeps from it. */
  private lightShown(light: LightSource): boolean {
    return this.isOnStoreyShown(light) && !this.vision.isPieceHiddenByFog(light, 1);
  }

  /**
   * The motions for VRM models a model is given, which are part of how it is read: asked in a signal's
   * reckoning, as whatever lists the models to draw asks, for pieces and blocks alike, it follows them
   * as they change.
   */
  motionsOf(identifier: string): readonly ModelMotionFile[] {
    return this.motionFiles.givenTo(identifier);
  }

  private readonly followedModels = new Map<string, Signal<string>>();

  /**
   * Where the bytes of a model held here in full are read from, or nothing for one not held. Read in a
   * signal's reckoning, it follows that model alone: what is drawn from it is drawn again as the model
   * comes, and not as each of the other files of a room being loaded comes.
   */
  modelUrlOf(identifier: string): string {
    let url = this.followedModels.get(identifier);
    if (!url) {
      url = computed(() => {
        this.objectChange.fileVersion();
        return this.heldModelUrlOf(identifier);
      });
      this.followedModels.set(identifier, url);
    }
    url();
    return this.heldModelUrlOf(identifier);
  }

  private heldModelUrlOf(identifier: string): string {
    const model = this.modelStorage.get(identifier);
    return model?.isReady ? model.url : '';
  }

  /** Every sprite of every piece drawn on the table in view, where it stands. */
  private readonly standing = computed<readonly TableWorldSprite[]>(() => [
    ...this.boardSprites(),
    ...this.lightSprites(),
    ...this.maskSprites(),
    ...this.rangeSprites(),
    ...this.noteSprites(),
    ...this.cardSprites(),
    ...this.diceSprites(),
    ...this.characterSprites(),
  ]);

  /**
   * Every sprite of every piece drawn on the table in view, a piece playing a move where the move
   * has it now, and a piece an effect strikes thrown off where it stands for a moment.
   */
  readonly sprites = computed<readonly TableWorldSprite[]>(() => {
    const posed = this.posedSprites();
    const jolts = this.reactions.jolts();
    if (!jolts.size) return posed;
    return posed.map((sprite) => {
      const jolt = jolts.get(sprite.owner);
      return jolt ? { ...sprite, centre: jolted(sprite.centre, jolt) } : sprite;
    });
  });

  /**
   * Every sprite of every piece drawn on the table in view, a piece playing a move where the move
   * has it now. A piece moves about the middle of the first sprite of it lying on its face, as the
   * page moves it about the middle of where it stands.
   */
  private readonly posedSprites = computed<readonly TableWorldSprite[]>(() => {
    const standing = this.standing();
    const poses = this.motions.posesNow();
    if (!poses.size) return standing;
    const pivots = new Map<string, MotionPivot>();
    for (const sprite of standing) {
      if (sprite.order === undefined || sprite.facing === 'eye' || pivots.has(sprite.owner)) continue;
      pivots.set(sprite.owner, { point: sprite.centre, across: sprite.facing.across, down: sprite.facing.down });
    }
    return standing.map((sprite) => {
      const playing = poses.get(sprite.owner);
      const pivot = pivots.get(sprite.owner);
      if (!playing || !pivot) return sprite;
      if (playing.parts && !playing.parts.includes(sprite.id.slice(sprite.id.lastIndexOf('#') + 1))) return sprite;
      return movedSprite(sprite, playing.pose, pivot);
    });
  });

  /** Every coin on the table in view, a coin flipping where its flip has it now. */
  readonly coins = computed<readonly TableWorldCoin[]>(() => this.drawnNow(this.standingCoins()));

  private readonly standingCoins = computed<StandingParts<TableWorldCoin>>(() => {
    this.tableInView();
    this.objectChange.collectionOf(Coin.aliasName)();
    return this.coinDrawing(this.tabletop.coins);
  });

  /**
   * How big a cell is, and how the coins playing a move lie now: only the coins', so that what another
   * piece plays draws no coin again.
   */
  private readonly coinLook = computed<CoinLook>(
    () => {
      this.objectChange.collectionOf(Coin.aliasName)();
      const playing = this.motions.posesNow();
      const poses = new Map<string, PlayingPose>();
      for (const coin of this.tabletop.coins) {
        const pose = playing.get(coin.identifier);
        if (pose) poses.set(coin.identifier, pose);
      }
      return { gridSize: this.gridLook().gridSize, poses };
    },
    {
      equal: (a, b) =>
        a.gridSize === b.gridSize &&
        a.poses.size === b.poses.size &&
        [...a.poses].every(([coin, pose]) => b.poses.get(coin) === pose),
    }
  );

  private readonly coinDrawing = this.drawingOf<Coin, TableWorldCoin, CoinLook>({
    look: () => {
      this.objectChange.collectionOf(WhiteBoard.aliasName)();
      this.objectChange.fileVersion();
      return this.coinLook();
    },
    shown: (coin) => this.coinShown(coin),
    draw: (coin, place, _moving, look) => drawCoin(coin, place, look, this.pictures),
  });

  /** The walls drawn on the table in view, which are drawn only with a picture. */
  private readonly drawnWalls = computed<ReadonlySet<string>>(
    () => {
      this.objectChange.fileVersion();
      return new Set(
        tableWallSettings(this.tabletop.currentTableFields())
          .filter((wall) => wall.shown && this.images.getEmptyOr(wall.imageIdentifier).url)
          .map((wall) => wall.surface)
      );
    },
    { equal: sameSet }
  );

  /**
   * The characters this seat may see, drawn from their pictures and the pictures the page takes of
   * their pedestals: a character whose pedestal the page keeps to itself is drawn by the page.
   */
  private readonly characterSprites = computed(() => this.drawnNow(this.standingCharacters()));

  private readonly standingCharacters = computed<StandingParts<TableWorldSprite>>(() => {
    this.tableInView();
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    return this.characterDrawing(this.tabletop.characters);
  });

  private readonly characterLook = computed<CharacterLook>(
    () => {
      const table = this.tabletop.currentTableFields();
      const mode2d = this.tabletop.mode2d();
      this.objectChange.versionOf('Config')();
      const rules = this.roomRules.rulesFor(table);
      const followed = this.eyes.followed();
      return {
        gridSize: table.gridSize,
        mode2d,
        facesEye: this.tabletop.imageBillboard() || mode2d || this.eyes.scene() !== null,
        fitsInCell: mode2d && rules.pieceImageInCell,
        turnsWithPiece:
          mode2d && !this.tabletop.display().multiAngleEnabled && asTableFacingMark(rules.facingMark) === 'turn',
        lookedThrough: followed?.near ? followed.owner : '',
        bare: this.topDownLook.bare(),
      };
    },
    { equal: sameFields }
  );

  private readonly characterDrawing = this.drawingOf<GameCharacter, TableWorldSprite, CharacterLook>({
    look: () => {
      this.objectChange.collectionOf(WhiteBoard.aliasName)();
      this.objectChange.collectionOf(Terrain.aliasName)();
      this.objectChange.networkVersion();
      this.myUserId();
      return this.characterLook();
    },
    shown: (character) => this.characterShown(character),
    draw: this.characterDrawnFrom(this.pictures),
  });

  /**
   * How a character is drawn from the pictures given, its pedestal the picture they hand over of it
   * and its own picture as the table shows it.
   */
  private characterDrawnFrom(
    pictures: PiecePictures
  ): PieceDrawing<GameCharacter, TableWorldSprite, CharacterLook>['draw'] {
    return (character, place, _moving, look) => {
      const model = pieceModelOf(character);
      return drawCharacter(character, place, look, {
        pedestal: pictures.pageOf(character.identifier),
        picture: this.partPictures.pictureOf(character) ?? pictures.sized(this.shownPicture.urlOf(character)),
        lean: look.mode2d || !place.onFloor ? null : this.leanUnder(character, look.gridSize, place),
        modelled: !!model && place.onFloor && this.modelUrlOf(model.identifier) !== '',
        pictureLook: this.pictureLookShown(character),
        seenAs: this.links.seenAs(character),
      });
    };
  }

  /**
   * The effects a character's picture shows this seat on the table, as a code `readPictureEffects`
   * reads, those laid by hand and the looks of the states it wears alike: what the table draws on a
   * piece's picture, and on whatever else stands for the piece on it, asks here, with the edge of the
   * piece a press would take up glowing (see {@link PointedPieceService}). Read while the piece is
   * drawn, it draws the piece again as they change (see {@link PictureLookService}).
   */
  private pictureLookShown(character: GameCharacter): string {
    const code = this.pictureLooks.lookOf(character);
    return this.pointedPieces.isPointed(character) ? pointedLookOf(code) : code;
  }

  /** The white boards, drawn from the pictures the page takes of their faces. */
  private readonly boardSprites = computed(() => {
    this.objectChange.collectionOf(WhiteBoard.aliasName)();
    this.transient.version();
    const sprites: TableWorldSprite[] = [];
    for (const board of this.tabletop.whiteBoards) {
      this.objectChange.versionOf(board.identifier)();
      const frame = this.surfaces.frameOf(board.identifier);
      if (!frame || !this.vision.isBoardShown(board)) continue;
      sprites.push(
        ...whiteBoardSprites({
          id: board.identifier,
          frame,
          picture: this.pagePictures.pictureOf(board.identifier),
          colour: board.color,
          opacity: board.opacity,
          tag: castPlaceOf(board) ? this.pagePictures.pictureOf(boardTagPictureOf(board.identifier)) : null,
        })
      );
    }
    return sprites;
  });

  /**
   * The light sources, drawn from their own pictures where they have them and otherwise from the
   * picture the page takes of what marks them. The page shows a light's own picture as a background,
   * which a picture it takes of itself comes out without.
   */
  private readonly lightSprites = computed(() => this.drawnNow(this.standingLights()));

  private readonly standingLights = computed<StandingParts<TableWorldSprite>>(() => {
    this.tableInView();
    this.objectChange.collectionOf(LightSource.aliasName)();
    return this.lightDrawing(this.tabletop.lightSources);
  });

  private readonly lightDrawing = this.drawingOf<LightSource, TableWorldSprite, GridLook>({
    look: () => {
      this.objectChange.fileVersion();
      return this.gridLook();
    },
    shown: (light) => this.lightShown(light),
    draw: (light, place, _moving, { gridSize }) => {
      const model = this.lightModelHeld(light, place)?.model;
      if (!model) return drawLight(light, place, gridSize, this.pictures);
      return drawLight(light, this.hungOnWall(light, model, place, gridSize), gridSize, this.pictures, true);
    },
  });

  /**
   * Whether the lights that burn with a fire are drawn as the 3D models made after their pictures: not
   * where the table is looked at from straight above, where a picture reads and a flame does not.
   */
  private readonly lightsModelled = computed(() => !this.topDownLook.lookingStraightDown());

  /**
   * The 3D model a light standing at a place is drawn as in place of its picture, with where its bytes
   * are read from, or null for one drawn as its picture: one hung on the side of a block, one wearing a
   * picture no model is made after, and one whose model has not come yet.
   */
  private lightModelHeld(light: LightSource, place: DrawnPlace): { model: LightModel; url: string } | null {
    if (!place.onFloor || !this.lightsModelled()) return null;
    const model = lightModelOf(light.imageFile.identifier);
    const url = model ? this.modelUrlOf(model.identifier) : '';
    return model && url ? { model, url } : null;
  }

  private readonly standingLightModels = computed<StandingParts<TableWorldModel>>(() => {
    this.tableInView();
    this.objectChange.collectionOf(LightSource.aliasName)();
    return this.lightModelDrawing(this.tabletop.lightSources);
  });

  private readonly lightModelDrawing = this.drawingOf<LightSource, TableWorldModel, GridLook>({
    look: () => this.gridLook(),
    shown: (light) => this.lightShown(light),
    draw: (light, place, _moving, { gridSize }) => {
      const held = this.lightModelHeld(light, place);
      if (!held) return [];
      return [
        drawLightModel(light, this.hungOnWall(light, held.model, place, gridSize), gridSize, held.model, held.url),
      ];
    },
  });

  /**
   * Where a light made to hang on a wall is drawn: with its back against the face of the wall it shines
   * away from, as that wall is drawn, a wall drawn out of a kit standing back from the edge of its cell.
   * The light itself stays where it stands, as one in the wall would shine on nothing. Any other light,
   * and one with no wall right behind it as high as it hangs, is drawn where it stands.
   */
  private hungOnWall(light: LightSource, model: LightModel, place: DrawnPlace, gridSize: number): DrawnPlace {
    if (model.backCells === undefined || light.lightAngle >= 360) return place;
    const table = this.tableShape();
    const grid = cellGridOf(table.width, table.height, gridSize, table.gridType);
    const foot = light.altitude + place.placedZ / gridSize;
    const wallAt = (point: CellPoint): WallThere | null => {
      const wall = this.blocksOver(point.x, point.y).find(
        (block) =>
          block.hasWall &&
          !block.isDoor &&
          block.altitude <= foot &&
          foot < block.altitude + block.height &&
          terrainCovers(block, gridSize, point.x, point.y)
      );
      if (!wall) return null;
      const drawnAs = pieceModelOf(wall);
      const half = drawnAs ? this.modelFits.wallHalfOf(this.modelUrlOf(drawnAs.identifier)) : null;
      const cell = cellIndexAt(grid, point.x, point.y);
      return {
        middle: cell < 0 ? point : cellCenterOf(grid, cell),
        halfPx: half === null || cell < 0 ? null : half * gridSize,
      };
    };
    const middle = { x: place.x + gridSize / 2, y: place.y + gridSize / 2 };
    const face = wallBehindPx(middle, light.rotate, gridSize, wallAt);
    if (face === null) return place;
    const back = face - model.backCells * gridSize;
    const turn = (light.rotate * Math.PI) / 180;
    return { ...place, x: place.x - Math.cos(turn) * back, y: place.y - Math.sin(turn) * back };
  }

  /** The map masks, drawn from the pictures the page takes of them cut to their open cells. */
  private readonly maskSprites = computed(() => this.drawnNow(this.standingMasks()));

  private readonly standingMasks = computed<StandingParts<TableWorldSprite>>(() => {
    this.tableInView();
    this.objectChange.collectionOf(GameTableMask.aliasName)();
    return this.maskDrawing(this.tabletop.tableMasks);
  });

  private readonly maskDrawing = this.drawingOf<GameTableMask, TableWorldSprite, GridLook>({
    look: () => this.gridLook(),
    shown: () => true,
    draw: (mask, place, _moving, { gridSize }) => drawMask(mask, place, gridSize, this.pictures),
  });

  /**
   * The ranges lying flat, drawn from the pictures the page takes of their cells. A range standing up
   * off the floor is drawn as the solid it stands up as instead (`SolidRangeService`).
   */
  private readonly rangeSprites = computed(() => this.drawnNow(this.standingRanges()));

  private readonly standingRanges = computed<StandingParts<TableWorldSprite>>(() => {
    this.tableInView();
    this.objectChange.collectionOf(RangeArea.aliasName)();
    return this.rangeDrawing(this.tabletop.ranges);
  });

  private readonly rangeDrawing = this.drawingOf<RangeArea, TableWorldSprite, GridLook>({
    look: () => this.gridLook(),
    shown: () => true,
    draw: this.rangeDrawnFrom(this.pictures),
  });

  /**
   * How a range is drawn from the pictures given: lying flat, as a range standing up off the floor is
   * drawn as the solid it stands up as instead (`SolidRangeService`).
   */
  private rangeDrawnFrom(pictures: PiecePictures): PieceDrawing<RangeArea, TableWorldSprite, GridLook>['draw'] {
    return (range, place, _moving, { gridSize }) =>
      range.isSolid && place.onFloor ? [] : drawRange(range, place, gridSize, pictures);
  }

  /** The notes, drawn from the pictures the page takes of their panels. */
  private readonly noteSprites = computed(() => this.drawnNow(this.standingNotes()));

  private readonly standingNotes = computed<StandingParts<TableWorldSprite>>(() => {
    this.tableInView();
    this.objectChange.collectionOf(TextNote.aliasName)();
    return this.noteDrawing(this.tabletop.textNotes);
  });

  private readonly noteDrawing = this.drawingOf<TextNote, TableWorldSprite, GridLook>({
    look: () => {
      this.objectChange.collectionOf(WhiteBoard.aliasName)();
      return this.gridLook();
    },
    shown: (note) => this.noteShown(note),
    draw: (note, place, _moving, { gridSize }) => drawTextNote(note, place, gridSize, this.pictures),
  });

  private readonly cardSprites = computed(() => this.drawnNow(this.standingCards()));

  private readonly standingCards = computed<StandingParts<TableWorldSprite>>(() => {
    this.tableInView();
    this.objectChange.collectionOf(Card.aliasName)();
    this.objectChange.collectionOf(CardStack.aliasName)();
    return this.bothStanding(this.cardDrawing(this.tabletop.cards), this.stackDrawing(this.tabletop.cardStacks));
  });

  private readonly cardLook = computed<CardLook>(
    () => {
      this.theme.resolved();
      return {
        gridSize: this.tabletop.currentTableFields().gridSize,
        thick: !this.tabletop.mode2d(),
        plate: this.theme.cssColor(STACK_PLATE_COLOUR_PROPERTY, STACK_PLATE_COLOUR),
      };
    },
    { equal: sameFields }
  );

  private readonly cardDrawing = this.drawingOf<Card, TableWorldSprite, CardLook>({
    look: () => this.cardsLook(),
    shown: (card) => this.cardShown(card),
    draw: (card, place, _moving, look) => drawCard(card, place, look, this.pictures),
  });

  private readonly stackDrawing = this.drawingOf<CardStack, TableWorldSprite, CardLook>({
    look: () => this.cardsLook(),
    shown: (stack) => this.stackShown(stack),
    draw: (stack, place, _moving, look) => drawCardStack(stack, place, look, this.pictures),
  });

  /** What a card or a stack of cards is drawn with, following the boards, the files held here and who may see what. */
  private cardsLook(): CardLook {
    this.objectChange.collectionOf(WhiteBoard.aliasName)();
    this.objectChange.fileVersion();
    this.objectChange.networkVersion();
    this.myUserId();
    return this.cardLook();
  }

  /**
   * How the ground under the middle of a piece on the floor leans, where it is drawn, as the blocks it
   * stands over lean, or null where it is level.
   */
  private leanUnder(piece: GameCharacter, gridSize: number, place: DrawnPlace): SurfaceLean | null {
    const middle = pieceCentreOffsetPx(piece, gridSize);
    const x = place.x + middle;
    const y = place.y + middle;
    return landingLeanAt(this.blocksOver(x, y), gridSize, x, y, this.tableShape().gridType);
  }

  private readonly diceSprites = computed(() => this.drawnNow(this.standingDice()));

  private readonly standingDice = computed<StandingParts<TableWorldSprite>>(() => {
    this.tableInView();
    this.objectChange.collectionOf(DiceSymbol.aliasName)();
    return this.diceDrawing(this.tabletop.diceSymbols);
  });

  private readonly diceLook = computed<DiceLook>(
    () => {
      this.theme.resolved();
      return {
        gridSize: this.tabletop.currentTableFields().gridSize,
        facesEye: this.tabletop.imageBillboard() || this.tabletop.mode2d() || this.eyes.scene() !== null,
        owned: this.theme.cssColor(OWNED_FRAME_COLOUR_PROPERTY, DICE_FRAME_COLOUR),
        seesHidden: this.rolePermission.canSeeHidden(),
      };
    },
    { equal: sameFields }
  );

  private readonly diceDrawing = this.drawingOf<DiceSymbol, TableWorldSprite, DiceLook>({
    look: () => {
      this.objectChange.collectionOf(WhiteBoard.aliasName)();
      this.objectChange.fileVersion();
      this.objectChange.networkVersion();
      this.myUserId();
      return this.diceLook();
    },
    shown: (die) => this.dieShown(die),
    draw: (die, place, _moving, look) => drawDie(die, place, look, this.pictures),
  });

  /** The drawings of the things put out of sight, of each kind as it is drawn on the table, kept apart. */
  private readonly faintDrawings = {
    lights: this.lightDrawing.apart((light, place, _moving, { gridSize }) =>
      drawLight(light, place, gridSize, this.faintPictures)
    ),
    masks: this.maskDrawing.apart((mask, place, _moving, { gridSize }) =>
      drawMask(mask, place, gridSize, this.faintPictures)
    ),
    ranges: this.rangeDrawing.apart(this.rangeDrawnFrom(this.faintPictures)),
    notes: this.noteDrawing.apart((note, place, _moving, { gridSize }) =>
      drawTextNote(note, place, gridSize, this.faintPictures)
    ),
    cards: this.cardDrawing.apart(),
    stacks: this.stackDrawing.apart(),
    dice: this.diceDrawing.apart(),
    characters: this.characterDrawing.apart(this.characterDrawnFrom(this.faintPictures)),
    models: this.modelDrawing.apart(),
    coins: this.coinDrawing.apart(),
  };

  /**
   * The sprites of the things put out of sight on the table in view that this seat draws faint where
   * they stood (see `FaintConcealedService`): each drawn as it would be on the table, as faint as such
   * a thing is drawn, throwing no shadow. Not among {@link sprites}, so nothing picks them as pieces.
   */
  readonly faintSprites = computed<readonly TableWorldSprite[]>(() => {
    if (this.faint.things().length === 0) return NO_SPRITES;
    this.tableInView();
    const drawings = this.faintDrawings;
    return [
      ...drawings.lights(this.faint.lights()).all,
      ...drawings.masks(this.faint.masks()).all,
      ...drawings.ranges(this.faint.ranges()).all,
      ...drawings.notes(this.faint.notes()).all,
      ...drawings.cards(this.faint.cards()).all,
      ...drawings.stacks(this.faint.stacks()).all,
      ...drawings.dice(this.faint.dice()).all,
      ...drawings.characters(this.faint.characters()).all,
      ...this.faintBoardSprites(),
    ].map(faintSprite);
  });

  /** The white boards put out of sight, drawn on their faces as they stood; see {@link faintSprites}. */
  private readonly faintBoardSprites = computed(() => {
    const { gridSize } = this.tableShape();
    return this.faint.whiteBoards().flatMap((board) => {
      this.objectChange.versionOf(board.identifier)();
      return whiteBoardSprites({
        id: board.identifier,
        frame: whiteBoardFrame(board, gridSize),
        picture: this.faintPictures.pageOf(board.identifier),
        colour: board.color,
        opacity: board.opacity,
      });
    });
  });

  /** The coins put out of sight this seat draws faint where they lay; see {@link faintSprites}. */
  readonly faintCoins = computed<readonly TableWorldCoin[]>(() =>
    this.faintDrawings.coins(this.faint.coins()).all.map(faintCoin)
  );

  /** The models of the characters put out of sight this seat draws faint where they stood; see {@link faintSprites}. */
  readonly faintModels = computed<readonly TableWorldModel[]>(() =>
    this.faintDrawings.models(this.faint.characters()).all.map(faintModel)
  );

  /**
   * Whether a character is drawn as itself: not as one of the parts of another, which is drawn as its
   * body alone. Follows the body, so a part is drawn again once the body leaves the table.
   */
  private drawnAsItself(character: GameCharacter): boolean {
    if (character.ridingOn !== '') this.objectChange.versionOf(character.ridingOn)();
    return this.links.bodyOf(character) === null;
  }

  /**
   * How to draw the pieces of a kind where each stands: each piece once, and again only when it or
   * what it reads changes, so that a piece another seat drags is drawn again alone. Nothing here
   * reads what this seat is moving, so its own drags draw none of it again.
   */
  private drawingOf<P extends TabletopObject, T, L>(drawing: PieceDrawing<P, T, L>): KindDrawing<P, T, L> {
    let drawn = new Map<P, Signal<StandingPiece<T> | null>>();
    const draw = (pieces: readonly P[]): StandingParts<T> => {
      const kept = new Map<P, Signal<StandingPiece<T> | null>>();
      const owners: string[] = [];
      const standing = new Map<string, StandingPiece<T>>();
      const riders = new Map<string, string[]>();
      const all: T[] = [];
      for (const piece of pieces) {
        const one = drawn.get(piece) ?? this.pieceDrawn(piece, drawing);
        kept.set(piece, one);
        const now = one();
        if (!now) continue;
        owners.push(piece.identifier);
        standing.set(piece.identifier, now);
        all.push(...now.parts);
        if (now.surface === 'floor') continue;
        const riding = riders.get(now.surface);
        if (riding) riding.push(piece.identifier);
        else riders.set(now.surface, [piece.identifier]);
      }
      drawn = kept;
      return { owners, pieces: standing, riders, all };
    };
    return Object.assign(draw, {
      apart: (own?: PieceDrawing<P, T, L>['draw']) => this.drawingOf(own ? { ...drawing, draw: own } : drawing),
    });
  }

  /**
   * A piece drawn where it stands, as it is drawn now, or null for one not drawn. It follows the shape
   * of the table in view, which says where the faces it may stand on are, and whether it is shown,
   * which is worked out on its own, so that what the seat sees changing elsewhere draws it again only
   * where it comes into view or goes out of it.
   */
  private pieceDrawn<P extends TabletopObject, T, L>(
    piece: P,
    drawing: PieceDrawing<P, T, L>
  ): Signal<StandingPiece<T> | null> {
    const shown = computed(() => {
      const look = drawing.look();
      this.objectChange.versionOf(piece.identifier)();
      return drawing.shown(piece, look);
    });
    return computed(() => {
      this.tableShape();
      const look = drawing.look();
      this.objectChange.versionOf(piece.identifier)();
      if (!shown()) return null;
      const surface = this.surfaceOn(piece, null);
      const place = this.placeOn(piece, surface, null);
      if (!place) return null;
      return {
        surface,
        parts: drawing.draw(piece, place, false, look),
        again: (moving, isInHand) => {
          const moved = this.placeOf(piece, moving);
          return moved ? drawing.draw(piece, moved, isInHand, look) : [];
        },
      };
    });
  }

  /** Two kinds of piece drawn one after the other, as one. */
  private bothStanding<T>(first: StandingParts<T>, second: StandingParts<T>): StandingParts<T> {
    const riders = new Map<string, readonly string[]>(first.riders);
    for (const [surface, riding] of second.riders) riders.set(surface, [...(riders.get(surface) ?? []), ...riding]);
    return {
      owners: [...first.owners, ...second.owners],
      pieces: new Map([...first.pieces, ...second.pieces]),
      riders,
      all: [...first.all, ...second.all],
    };
  }

  /**
   * The parts of a kind of piece as this seat draws them: where each stands, but each piece this seat
   * is moving drawn again where it moves it, each on its way from cell to cell where it has come to, and each
   * standing on a board it moves drawn again on the board where it is. Where none of them moves, the parts as they
   * stand.
   */
  private drawnNow<T>(standing: StandingParts<T>): readonly T[] {
    const placed = this.transient.placed();
    const gliding = this.glides.placed();
    const again = new Set<string>();
    for (const owner of placed.keys()) {
      if (standing.pieces.has(owner)) again.add(owner);
      for (const riding of standing.riders.get(owner) ?? []) again.add(riding);
    }
    for (const owner of gliding.keys()) if (standing.pieces.has(owner)) again.add(owner);
    if (again.size === 0) return standing.all;
    const drawn: T[] = [];
    for (const owner of standing.owners) {
      const piece = standing.pieces.get(owner);
      if (!piece) continue;
      const held = placed.get(owner) ?? null;
      drawn.push(...(again.has(owner) ? piece.again(held ?? gliding.get(owner) ?? null, held !== null) : piece.parts));
    }
    return drawn;
  }

  /**
   * Where a piece is drawn: where this seat is moving it, as `moving` says, or where it stands. A
   * piece on a wall the table does not draw, or on a board no longer there, is drawn on the floor, as
   * the page draws it.
   */
  private placeOf(piece: TabletopObject, moving: TransientPlacement | null): DrawnPlace | null {
    return this.placeOn(piece, this.surfaceOn(piece, moving), moving);
  }

  /** Where a piece is drawn on the face given, which is the one it is drawn on; see {@link placeOf}. */
  private placeOn(piece: TabletopObject, surface: string, moving: TransientPlacement | null): DrawnPlace | null {
    const frame = this.surfaces.frameOf(surface);
    if (!frame) return null;
    const x = moving?.x ?? piece.location.x;
    const y = moving?.y ?? piece.location.y;
    const z = moving?.z ?? piece.posZ;
    const onFloor = surface === 'floor';
    return { frame, onFloor, x, y, z: onFloor ? z + this.groundLiftOf(piece, x, y, z) : z, placedZ: z };
  }

  /**
   * How high what comes down on a point of the table from `belowPx` lands, in table pixels: on the
   * top of a block there that can be stood on, as the table draws it, or else on the ground. Read
   * inside a computed, the blocks over the point and the ground are followed.
   */
  landingPxAt(x: number, y: number, belowPx: number): number {
    const table = this.tableShape();
    const gridSize = table.gridSize > 0 ? table.gridSize : 50;
    return standingTopPxAt(this.ground.surface(), gridSize, table.gridType, this.blocksOver(x, y), x, y, belowPx);
  }

  /**
   * How far the raised ground lifts a piece on the floor, in table pixels: as far as the block it stands
   * on is lifted, so it stays on the block's top, or else by the ground under its middle.
   */
  private groundLiftOf(piece: TabletopObject, x: number, y: number, z: number): number {
    const ground = this.ground.surface();
    if (ground.isFlat) return 0;
    const table = this.tableShape();
    const gridSize = table.gridSize > 0 ? table.gridSize : 50;
    const size = 'size' in piece && typeof piece.size === 'number' ? piece.size : 0;
    const half = size > 0 ? (size * gridSize) / 2 : 0;
    const [middleX, middleY] = [x + half, y + half];
    return pieceGroundLiftAt(ground, gridSize, table.gridType, this.blocksOver(middleX, middleY), middleX, middleY, z);
  }

  /**
   * The face a piece is drawn on, as a location names it: the one this seat is moving it on, or the
   * one it stands on. A piece on a wall the table does not draw, or on a board no longer there, is
   * drawn on the floor.
   */
  surfaceOf(piece: TabletopObject): string {
    return this.surfaceOn(piece, this.transient.placementOf(piece.identifier));
  }

  /** The face a piece is drawn on, where this seat moves it as `moving` says; see {@link surfaceOf}. */
  private surfaceOn(piece: TabletopObject, moving: TransientPlacement | null): string {
    const named = moving?.surface ?? (boardSurfaceOf(piece) || surfaceOf(piece));
    if (named === 'floor') return named;
    this.objectChange.collectionOf(WhiteBoard.aliasName)();
    const board = this.objectStore.get(named);
    if (board instanceof WhiteBoard) this.objectChange.versionOf(board.identifier)();
    return board instanceof WhiteBoard || this.drawnWalls().has(named) ? named : 'floor';
  }

  /**
   * Where a piece drawn on the table stands: the point of the face it is drawn on that its place
   * is at, in the face's own pixels, and how far off the face that is, lifted onto the ground under
   * it on the floor and following it while this seat moves it. A piece on no face the table draws
   * stands where it is kept. Where this seat moves it is read as it is, not followed: a computed that
   * is to follow each step of a drag reads `TransientPlacementService.version` as well.
   */
  footOf(piece: TabletopObject): { surface: string; x: number; y: number; height: number } {
    const moving = this.transient.placementOf(piece.identifier);
    const surface = this.surfaceOn(piece, moving);
    const place = this.placeOn(piece, surface, moving);
    return place
      ? { surface, x: place.x, y: place.y, height: place.z }
      : { surface, x: piece.location.x, y: piece.location.y, height: piece.posZ };
  }

  /**
   * The middle of the topmost picture of a thing lying on the face it is drawn on, in the room, as it
   * stands before what it plays moves it: a card as tall as its picture, the top card of a stack of
   * cards, over the cards under it. Null for a thing drawn with nothing lying on its face, and for a
   * character, which is read where it stands instead (see `PiecePlaceService.standingCentreOf`). Read
   * inside a computed, it is read again as what lies on the table moves, a thing this seat drags at
   * each step, and not as it is only posed or as a character moves.
   */
  lyingMiddleOf(thing: TabletopObject): { x: number; y: number; z: number } | null {
    return this.lyingMiddles().get(thing.identifier) ?? null;
  }

  private readonly lyingMiddles = computed<ReadonlyMap<string, { x: number; y: number; z: number }>>(
    () => {
      const topmost = new Map<string, TableWorldSprite>();
      for (const sprite of this.standing()) {
        if (sprite.order === undefined || sprite.facing === 'eye' || sprite.kind === CHARACTER_KIND) continue;
        const kept = topmost.get(sprite.owner);
        if (!kept || sprite.order > kept.order!) topmost.set(sprite.owner, sprite);
      }
      return new Map([...topmost].map(([owner, sprite]) => [owner, sprite.centre]));
    },
    { equal: sameMiddles }
  );

  /**
   * Where a piece drawn on the table turns about: the middle of the first of its sprites lying on
   * its face, on the face it is drawn on, in the face's own pixels, and how far off the face that
   * lies. Null for a piece not drawn, or drawn with nothing lying on its face.
   */
  turnAboutOf(piece: TabletopObject): { surface: string; x: number; y: number; height: number } | null {
    const lying = lyingSpriteOf(untracked(this.sprites), piece);
    const surface = this.surfaceOf(piece);
    const frame = this.surfaces.frameOf(surface);
    if (!lying || !frame) return null;
    const from = {
      x: lying.centre.x - frame.origin.x,
      y: lying.centre.y - frame.origin.y,
      z: lying.centre.z - frame.origin.z,
    };
    const along = (axis: { x: number; y: number; z: number }) => from.x * axis.x + from.y * axis.y + from.z * axis.z;
    return { surface, x: along(frame.u), y: along(frame.v), height: along(frame.normal) };
  }

  /**
   * Where a character drawn on the table is tipped over about when it is rolled, as its picture is
   * drawn: on the table, in table pixels. Null for one not drawn, or on a wall or a board.
   */
  rollPivotOf(character: GameCharacter): { x: number; y: number; z: number } | null {
    const place = untracked(() => this.placeOf(character, this.transient.placementOf(character.identifier)));
    if (!place) return null;
    const gridSize = this.tabletop.currentTable.gridSize;
    return characterRollPivot({
      ...place,
      sizePx: Math.max(0, character.size) * gridSize,
      altitudePx: character.altitude * gridSize,
    });
  }
}

/** The first of a thing's sprites lying on the face it is drawn on, if it has one. */
function lyingSpriteOf(sprites: readonly TableWorldSprite[], thing: TabletopObject): TableWorldSprite | undefined {
  return sprites.find(
    (sprite) => sprite.owner === thing.identifier && sprite.order !== undefined && sprite.facing !== 'eye'
  );
}

/** Whether two sets of the middles things lie at name the same things at the same points. */
function sameMiddles(
  a: ReadonlyMap<string, { x: number; y: number; z: number }>,
  b: ReadonlyMap<string, { x: number; y: number; z: number }>
): boolean {
  if (a.size !== b.size) return false;
  for (const [owner, at] of a) {
    const other = b.get(owner);
    if (!other || other.x !== at.x || other.y !== at.y || other.z !== at.z) return false;
  }
  return true;
}

/** The column or row of the floor's cells a point lies in. */
function cellOf(position: number, cellPx: number): number {
  return Math.floor(position / cellPx);
}

/** One number for a cell of the floor, for cells on and some way off the table alike. */
function cellKey(across: number, down: number): number {
  return (across + 0x8000) * 0x10000 + (down + 0x8000);
}

/** A point drawn off where it is by a jolt. */
function jolted(point: { x: number; y: number; z: number }, jolt: EffectJolt): { x: number; y: number; z: number } {
  return { x: point.x + jolt.x, y: point.y + jolt.y, z: point.z + jolt.z };
}
