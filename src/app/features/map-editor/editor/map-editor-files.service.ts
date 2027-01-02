import { inject, Injectable, signal } from '@angular/core';
import { SCENE_IMAGE_EXPORTER } from '@axe/application/file/scene-image-exporter';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { BundledModelIntakeService } from '@axe/application/tabletop/bundled-model-intake.service';
import { FunctionalPaintService } from '@axe/application/tabletop/functional-paint.service';
import { TableHistoryService } from '@axe/application/tabletop/history/table-history.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { ImageFile } from '@axe/core/storage/image-file';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { downloadBlob } from '@axe/core/util/download-blob';
import { asPlayersSee } from '@axe/domain/map-editor/flat-map';
import { paintedAsThings } from '@axe/domain/map-editor/painted-things';
import { groundLevelled, sceneSpeaksForRelief } from '@axe/domain/map-editor/relief';
import type { MapLayer, MapScene } from '@axe/domain/map-editor/scene';
import {
  allOnTable,
  arePaintedAlike,
  floorOf,
  NOTHING_ON_TABLE,
  paintedOf,
  type SceneOnTable,
  upperFloorsOf,
} from '@axe/domain/map-editor/scene-on-table';
import { laidByPlan, type LaidThings, planThings } from '@axe/domain/map-editor/scene-things';
import { deserializeScene } from '@axe/domain/map-editor/serialize';
import { STAMPS } from '@axe/domain/map-editor/stamps';
import { slabThingsOf, storeyOfSlab, thingsOfStoreys } from '@axe/domain/map-editor/storey-things';
import { SLAB_COLOUR } from '@axe/domain/map-editor/storeys';
import { objectModelsOf, planFunctionPaint, sceneSpeaksFor } from '@axe/domain/map-editor/table-apply';
import { sceneFromTable, type TableSnapshot } from '@axe/domain/map-editor/table-import';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import type { GroundChunkData } from '@axe/domain/tabletop/ground/ground-chunk-data';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { MapEditorStoreys } from '@axe/features/map-editor/editor/map-editor-storeys';
import { isZipArchive } from '@axe/infrastructure/map-editor/scene-archive';
import { packSceneWithImages, unpackSceneWithImages } from '@axe/infrastructure/map-editor/scene-archive-images';

/** What laying what was painted on the table came to: done, no table to lay it on, or a table of another grid. */
export type FunctionApplyResult = 'done' | 'noTable' | 'gridMismatch' | 'modelMissing';

/**
 * A map ready to be laid: its things those of all its storeys, as the table holds them, and what the floors of the
 * upper ones are told by.
 */
interface ToLay {
  readonly scene: MapScene;
  readonly storeys: Readonly<Record<string, string>>;
}

/** What a table has of the map: its floor and what is painted, and the blocks the map answers for. */
interface HeldByTable {
  readonly laid: LaidThings | undefined;
  readonly onTable: SceneOnTable;
}

/** What is left on the table of another place: how many blocks, and whether its ground is raised or painted. */
export interface Strangers {
  readonly blocks: number;
  readonly ground: boolean;
}

/**
 * What a map editor reads from files and writes out: the scene as an archive, the scene baked into
 * a picture, and the table the scene is brought in from or laid on.
 *
 * Provided with the editor's own state, one apiece.
 */
@Injectable()
export class MapEditorFilesService {
  private readonly state = inject(MapEditorState);
  private readonly imageStorage = inject(ImageStorage);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly tabletopService = inject(TabletopService);
  private readonly functionalPaint = inject(FunctionalPaintService);
  private readonly history = inject(TableHistoryService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly bundledModels = inject(BundledModelIntakeService);

  private readonly storeys = inject(MapEditorStoreys);
  private readonly exportScene = inject(SCENE_IMAGE_EXPORTER);

  /** What of the map the table has, as it was read from it or last laid on it. */
  readonly onTable = signal<SceneOnTable>(NOTHING_ON_TABLE);

  /** Downloads the scene and the pictures it uses as one archive. */
  async download(): Promise<void> {
    const archive = await packSceneWithImages(this.state.whole, this.imageStorage);
    const blob = new Blob([archive.slice()], { type: 'application/zip' });
    downloadBlob(blob, 'map.zip');
  }

  /** Begins a map anew, as large as the one before it. */
  begin(): void {
    const { cols, rows, cellPx } = this.state.whole;
    this.state.newScene(cols, rows, cellPx, 'transparent');
    this.onTable.set(NOTHING_ON_TABLE);
  }

  /** Opens the scene in a file, an archive or the older bare JSON; false where the file holds none. */
  async open(file: Blob): Promise<boolean> {
    const buffer = new Uint8Array(await file.arrayBuffer());
    const scene = isZipArchive(buffer)
      ? await unpackSceneWithImages(buffer, this.imageStorage, () =>
          this.objectChange.notifyCollectionChanged('image-tag')
        )
      : deserializeScene(new TextDecoder().decode(buffer));
    if (!scene) return false;
    this.state.loadScene(paintedAsThings(scene));
    this.onTable.set(NOTHING_ON_TABLE);
    return true;
  }

  /** Bakes the scene into a picture at a scale and keeps it in the room; throws where the room does not keep it. */
  async bake(scale: number): Promise<ImageFile> {
    return this.kept(this.state.whole, scale);
  }

  /**
   * Bakes the storey in hand as it looks from straight above, all that stands on it among it but for what is put out of
   * sight.
   */
  async bakeSeen(scale: number, hidden: ReadonlySet<string>): Promise<ImageFile> {
    const scene = this.state.current;
    const things = (scene.things ?? []).filter(({ id }) => !hidden.has(id));
    return this.kept({ ...scene, things: asPlayersSee(things) }, scale, true);
  }

  /** Bakes the floor of a storey over the ground, as {@link bake} does that of the ground. */
  private bakeFloor(storey: MapScene, scale: number): Promise<ImageFile> {
    return this.kept({ ...storey, background: SLAB_COLOUR }, scale);
  }

  private async kept(scene: MapScene, scale: number, asSeen = false): Promise<ImageFile> {
    const blob = await this.exportScene(scene, STAMPS, {
      scale,
      drawGrid: false,
      asSeen,
      resolveImageUrl: (id) => this.imageStorage.get(id)?.url ?? null,
    });
    const file = await this.imageStorage.addAsync(blob, { putBack: true });
    if (!file) throw new Error('the room removed the exported picture');
    return file;
  }

  /**
   * Brings the table that is out into the editor, once `confirm` agrees; false where there is no
   * table or the user declined.
   *
   * The floor arrives as a picture, since it was baked into one the moment it was laid down.
   * Everything else arrives as cells and comes under the editor from then on.
   */
  async bringInTable(confirm: () => Promise<boolean>): Promise<'done' | 'noTable' | 'declined'> {
    const snapshot = this.functionalPaint.snapshot();
    if (!snapshot) return 'noTable';
    if (!(await confirm())) return 'declined';
    this.state.loadScene(this.named(sceneFromTable(snapshot)));
    this.onTable.set(allOnTable(this.state.whole));
    return 'done';
  }

  /**
   * Lays what was painted on the table, and leaves the floor as it is.
   *
   * Baking the picture again to add a closed cell would cost the floor its quality and its
   * identity both, and neither has anything to do with what was painted.
   */
  async applyFunctions(): Promise<FunctionApplyResult> {
    return (await this.lay(null, await this.toLay(null))) ?? 'done';
  }

  /** A map read from a table with its layers called what they are in the reader's language. */
  private named(scene: MapScene): MapScene {
    const nameOf = (layer: MapLayer) => {
      if (layer.kind === 'image') return this.t('feature.mapEditor.layers.tableFloor');
      return this.state.layerNameOf(layer.kind, layer.kind === 'function' ? layer.role : undefined);
    };
    const named = ({ layers }: MapScene) => layers.map((layer) => ({ ...layer, name: nameOf(layer) }));
    const upper = scene.upper?.map((storey) => ({ ...storey, layers: named(storey) }));
    return { ...scene, layers: named(scene), ...(upper ? { upper } : {}) };
  }

  /**
   * Puts the map out on the table. Its floor is painted afresh only where it was changed since the table was
   * given it: painting the picture over again would cost it its quality for nothing. Throws where the room
   * does not keep the picture.
   */
  async putOut(scale: number, clearing = false): Promise<FunctionApplyResult> {
    const isFloorOut = floorOf(this.state.whole) === this.onTable().floor;
    const toLay = this.toLay(scale);
    return (await this.lay(isFloorOut ? null : await this.bake(scale), await toLay, clearing)) ?? 'done';
  }

  /**
   * What is on the table that the map knows nothing of, for a map that was not read from the table: how many blocks,
   * and whether its ground is raised or painted where the map says nothing of the ground. Laid over another place, those
   * of that place would stand among its own, on its hills. Nothing for a map the table was read as, which leaves alone
   * what came to the table since.
   */
  strangersOnTable(): Strangers {
    const snapshot = this.onTable().floor === '' ? this.functionalPaint.snapshot() : null;
    return {
      blocks: this.strangers(snapshot).length,
      ground: this.strangeGround(snapshot, this.state.whole).length > 0,
    };
  }

  /** The ground of the table laid flat, where it is not and the map says nothing of it. */
  private strangeGround(snapshot: TableSnapshot | null, scene: MapScene): GroundChunkData[] {
    return snapshot && !sceneSpeaksForRelief(scene) ? groundLevelled(snapshot.groundChunks ?? []) : [];
  }

  private strangers(snapshot: TableSnapshot | null): string[] {
    const { laid = {} } = this.state.whole;
    if (!snapshot) return [];
    const things = thingsOfStoreys(this.state.whole, this.storeys.ground());
    const { cols, rows, cellPx, gridType } = snapshot;
    const grid = cellGridOf(cols, rows, cellPx, gridType);
    const known = new Set([
      ...Object.values(laid).map(({ identifier }) => identifier),
      ...planThings(things, laid, snapshot.terrainBlocks, grid).found.map(({ identifier }) => identifier),
    ]);
    return snapshot.terrainBlocks.flatMap(({ identifier }) =>
      identifier && !known.has(identifier) ? [identifier] : []
    );
  }

  /**
   * Lays the scene on the table that is out: its picture as the floor, its size and grid, and what
   * was painted where it has something to say about the cells. Answers how laying what was painted
   * went, or null where there was nothing to lay; throws where the room does not keep the picture.
   */
  async layOnTable(scale: number): Promise<FunctionApplyResult | null> {
    const toLay = this.toLay(scale);
    return this.lay(await this.bake(scale), await toLay);
  }

  /**
   * Lays the map on the table with the floor it was baked into, or with the one the table wears, as one
   * action to be taken back ({@link takeBack}), once the bundled models its things are drawn as are held in
   * the room: read only where the map can be laid at all, and all of them, or nothing is laid. `clearing` takes
   * what the map knows nothing of off the table along with it ({@link strangersOnTable}).
   */
  private async lay(
    floor: ImageFile | null,
    { scene, storeys }: ToLay,
    clearing = false
  ): Promise<FunctionApplyResult | null> {
    this.takeBack = null;
    // Only where the scene has something to say about the cells. A scene drawn from scratch
    // says nothing, and a plan built from nothing is a plan to take away every wall, mask and
    // no-entry cell the table already had.
    const speaks = !floor || clearing || sceneSpeaksFor(scene);
    if (!floor) {
      const before = this.functionalPaint.snapshot();
      if (!before) return 'noTable';
      if (!planFunctionPaint(scene, before)) return 'gridMismatch';
    }
    const models = speaks ? await this.bundledModels.identifiersOf(objectModelsOf(scene)) : new Map<string, string>();
    if ([...models.values()].some((held) => held.length < 1)) return 'modelMissing';
    return this.history.recordApart(() => {
      const { laid } = scene;
      const onTable = this.onTable();
      if (floor) this.wear(floor, scene);
      const laying = speaks ? this.layPainted(scene, models, clearing) : null;
      if (laying && laying !== 'done') return laying;
      this.onTable.set({
        floor: floor ? floorOf(scene) : onTable.floor,
        painted: speaks ? paintedOf(scene) : {},
        ...(speaks && Object.keys(storeys).length > 0 ? { storeys } : {}),
      });
      this.followReverts({ laid, onTable }, { laid: this.state.whole.laid, onTable: this.onTable() });
      return laying;
    });
  }

  /**
   * The map as it is now, for what is done to it while it is being laid to be no part of what was laid, with the things
   * of all its storeys as the table holds them. The floors of those over the ground are painted at a scale where they
   * were changed since the table was given them, and are left as the table has them where no scale is told.
   */
  private async toLay(scale: number | null): Promise<ToLay> {
    const scene = { ...this.state.whole };
    const ground = this.storeys.ground();
    const things = thingsOfStoreys(scene, ground);
    const held = Object.entries(scene.laid ?? {}).flatMap(([id, { as }]) => (storeyOfSlab(id) === null ? [] : [as]));
    const { storeys: had = {} } = this.onTable();
    if (scale === null) return { scene: { ...scene, things: [...things, ...held] }, storeys: had };
    const storeys = upperFloorsOf(scene, ground);
    const painted = new Map<number, string>();
    const laid = this.storeys.laid().filter(({ slabs }) => slabs.length > 0);
    for (const { storey, scene: own } of laid) {
      const worn = held.find((as) => as.storey === storey)?.look.images.floor;
      const isAsPainted = arePaintedAlike(storeys[storey], had[storey]);
      const picture = worn && isAsPainted ? worn : (await this.bakeFloor(own, scale)).identifier;
      painted.set(storey, picture);
    }
    const slabs = slabThingsOf(laid, ground, (storey) => this.storeys.lookOf(storey, painted.get(storey) ?? ''));
    return { scene: { ...scene, things: [...things, ...slabs] }, storeys };
  }

  /** Has the table wear a floor, at the size and on the grid of the map it was baked from. */
  private wear(floor: ImageFile, scene: MapScene): void {
    const table = this.tabletopService.currentTable;
    table.imageIdentifier = floor.identifier;
    table.width = scene.cols;
    table.height = scene.rows;
    table.gridSize = scene.cellPx;
    table.gridType = scene.gridType;
  }

  private layPainted(scene: MapScene, models: ReadonlyMap<string, string>, clearing: boolean): FunctionApplyResult {
    const snapshot = this.functionalPaint.snapshot();
    if (!snapshot) return 'noTable';
    const going = clearing ? this.strangers(snapshot) : [];
    const plan = planFunctionPaint(scene, snapshot, (model) => models.get(model) ?? model);
    if (!plan) return 'gridMismatch';
    const { add, change, found, remove } = plan.things ?? { add: [], change: [], found: [], remove: [] };
    const made = this.functionalPaint.apply({
      ...plan,
      ...(going.length > 0 ? { things: { add, change, found, remove: [...remove, ...going] } } : {}),
      ...(clearing ? { ground: [...(plan.ground ?? []), ...this.strangeGround(snapshot, scene)] } : {}),
    });
    if (!made) return 'noTable';
    if (plan.things) this.state.keepLaid(laidByPlan(scene.things ?? [], scene.laid ?? {}, plan.things, made));
    return 'done';
  }

  /** Takes the map last laid on the table back off it, the table as it was before; null where that was not kept. */
  takeBack: (() => void) | null = null;

  /** Keeps what the table has of the map true as laying it is taken back or done again, here or from the table. */
  private followReverts(before: HeldByTable, after: HeldByTable): void {
    this.takeBack = this.history.takingBack();
    this.history.whenReverted((direction) => {
      const { laid, onTable } = direction === 'undo' ? before : after;
      this.state.keepLaid(laid);
      this.onTable.set(onTable);
    });
  }
}
