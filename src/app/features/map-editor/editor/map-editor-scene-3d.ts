import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { SCENE_IMAGE_EXPORTER } from '@axe/application/file/scene-image-exporter';
import { ImageService } from '@axe/application/storage/image.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ModelFitService } from '@axe/application/tabletop/model-fit.service';
import { MotionService } from '@axe/application/ui/motion.service';
import { bundledModelFileUrl, bundledModelName } from '@axe/core/storage/bundled-models';
import { MODEL_TYPE } from '@axe/core/storage/model-file';
import { ModelStorage } from '@axe/core/storage/model-storage';
import { ambienceKindOf } from '@axe/domain/effect/ambience/ambience-kind';
import { sceneHeightPx, sceneWidthPx } from '@axe/domain/map-editor/scene';
import { NO_LOW_WALLS, sceneLowWallsOf, withLowered } from '@axe/domain/map-editor/scene-low-walls';
import { floorOf } from '@axe/domain/map-editor/scene-on-table';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { lookBoxOf, mapWaterOf, paintedWaterOf } from '@axe/domain/map-editor/scene-water';
import { groundLiftOfThing, sceneGroundOf, sceneWorldOf } from '@axe/domain/map-editor/scene-world';
import { STAMPS } from '@axe/domain/map-editor/stamps';
import { sceneAmbienceBlocks, sceneSpeaksForLooks } from '@axe/domain/map-editor/table-apply';
import { wallBodiesOf, wallPlanOf } from '@axe/domain/map-editor/wall-plan';
import { bundledModelUrl } from '@axe/domain/tabletop/bundled-model-url';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import type { AmbienceBlock } from '@axe/domain/tabletop/function-paint';
import { towardEyeOf } from '@axe/domain/tabletop/world/near-walls';
import type { TableWorld } from '@axe/domain/tabletop/world/table-world';
import { MapEditorGuests } from '@axe/features/map-editor/editor/map-editor-guests';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { MapEditorThings } from '@axe/features/map-editor/editor/map-editor-things';
import type { Table3dArea } from '@axe/infrastructure/table-3d/table-3d-port';

/** How long the floor is left alone after a change before it is painted afresh, in milliseconds. */
const REST_MS = 120;
/** How large the longer side of the floor's picture is at most, in pixels. */
const LONGEST_FLOOR_PX = 4096;
/** What a board with no colour of its own is shown in, for what is sunk into it not to be seen through it. */
const BARE_BOARD = '#c4cad2';

/**
 * What the map being made is drawn from in three dimensions: its things, its ground as it is shaped,
 * and its floor, painted into a picture for the board to wear once a change to it has come to rest.
 * The models it shows are read for this editor alone: the room is given one only as the map is put out.
 */
@Injectable()
export class MapEditorScene3d {
  private readonly state = inject(MapEditorState);
  private readonly things = inject(MapEditorThings);
  private readonly guests = inject(MapEditorGuests);
  private readonly images = inject(ImageService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly modelStorage = inject(ModelStorage);
  private readonly motion = inject(MotionService);
  private readonly fits = inject(ModelFitService);
  private readonly exportScene = inject(SCENE_IMAGE_EXPORTER);

  private readonly floor = signal({ url: '', of: '' });
  private readonly models = signal<ReadonlyMap<string, string>>(new Map());
  private readonly asked = new Set<string>();
  private resting: ReturnType<typeof setTimeout> | null = null;
  private painting = 0;
  private gone = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.gone = true;
      if (this.resting !== null) clearTimeout(this.resting);
      for (const url of [this.floor().url, ...this.models().values()]) if (url) URL.revokeObjectURL(url);
    });
  }

  private readonly ground = computed(() => {
    this.state.sceneTick();
    return sceneGroundOf(this.state.current);
  });

  /** Whether the walls between the eye and the ground behind them are drawn low, for what stands there to be seen and taken hold of. */
  readonly lowersWalls = signal(true);
  /** How far the board is turned on the screen, in degrees, or null while it is not looked at aslant. */
  readonly turned = signal<number | null>(null);
  /** The way to the eye across the board, told in steps, so that the walls are not weighed again at every degree. */
  private readonly towardEye = computed(
    () => {
      const turned = this.turned();
      return turned === null || !this.lowersWalls() ? null : towardEyeOf(turned);
    },
    { equal: (a, b) => a === b || (!!a && !!b && a.x === b.x && a.y === b.y) }
  );
  private readonly lowered = computed(() => {
    const toward = this.towardEye();
    if (!toward) return NO_LOW_WALLS;
    const things = this.things.seen();
    const { cols, rows, cellPx, gridType } = this.state.current;
    return sceneLowWallsOf(things, cellGridOf(cols, rows, cellPx, gridType), toward);
  });
  /** The walls drawn out of a kit that are drawn low, for the engine. */
  readonly lowWalls = computed(() => this.lowered().kit);

  /** The things in sight as high as they are drawn, for a hand to reach over the walls drawn low. */
  readonly reachable = computed(() => withLowered(this.things.seen(), this.lowered().all));

  /** What the walls among the things fill, rather than all of their cells. */
  readonly wallBodies = computed(() => {
    const things = this.things.seen();
    return wallBodiesOf(wallPlanOf(things, this.state.current.gridType).cells);
  });

  /** The map as a table would be drawn with it, with what stands on the table besides. */
  readonly world = computed<TableWorld>(() => {
    const map = this.mapWorld();
    const guests = this.guests.world();
    const world = guests ? { ...map, ...guests, models: [...map.models, ...guests.models] } : map;
    const water = this.water();
    return water ? { ...world, water } : world;
  });

  /** What is laid over the ground of the map, by what is in sight of it. */
  private readonly looks = computed<readonly AmbienceBlock[]>(() => {
    this.state.sceneTick();
    const { layers } = this.state.current;
    return sceneAmbienceBlocks({ ...this.state.current, layers: layers.filter(({ visible }) => visible) });
  });

  private readonly grid = computed(() => {
    this.state.sceneTick();
    const { cols, rows, cellPx, gridType } = this.state.current;
    return cellGridOf(cols, rows, cellPx, gridType);
  });

  /** The water of the map together with the table's own; null while the map answers for none, and the table's is drawn as it is. */
  private readonly water = computed(() => {
    this.state.sceneTick();
    if (!sceneSpeaksForLooks(this.state.current)) return null;
    const painted = this.looks().filter(({ spec }) => spec.kind === 'water');
    const areas = [...this.guests.waters(), ...painted.map((block) => paintedWaterOf(block, this.grid()))];
    return mapWaterOf(areas, this.grid(), this.ground(), this.motion.enabled());
  });

  /** The looks over the ground that are drawn as such, those of the map after the table's own; water is drawn as water. */
  readonly areas = computed<readonly Table3dArea[]>(() => {
    const painted = this.looks()
      .filter(({ spec }) => spec.kind !== 'water')
      .map((block): Table3dArea => {
        const at = `${block.col},${block.row}`;
        return {
          identifier: `painted ${block.spec.kind} ${at}`,
          kind: ambienceKindOf(block.spec.kind, 'swamp'),
          colour: block.spec.color.trim() || null,
          density: block.spec.density,
          ...lookBoxOf(block, this.grid()),
          seed: block.col * 31 + block.row * 7,
        };
      });
    return painted.length > 0 ? [...this.guests.areas(), ...painted] : this.guests.areas();
  });

  private readonly mapWorld = computed<TableWorld>(() => {
    this.state.sceneTick();
    const things = withLowered(this.things.seen(), this.lowered().blocks);
    const thing = this.things.inHand();
    const stand = this.things.inHandAt();
    const held: SceneThing | null = thing && stand ? { ...thing, ...stand, id: 'in hand' } : null;
    return sceneWorldOf({ ...this.state.current, things }, held, this.ground(), {
      floorUrl: this.floor().url,
      pictureOf: (identifier) => this.images.urlOf(identifier),
      modelUrlOf: (model) => this.modelUrlOf(model),
      isJoined: (url) => this.fits.isJoined(url),
    });
  });

  /** How far the ground of the map lifts each thing standing on it, in cells. */
  readonly liftOf = computed(() => {
    const ground = this.ground();
    return (thing: SceneThing) => groundLiftOfThing(thing, ground);
  });

  /** How high the ground of the map stands at a point, all in cells. */
  readonly heightAt = computed(() => {
    const ground = this.ground();
    return (x: number, y: number) => ground.heightAt(x, y);
  });

  /** Whether the board wears the floor as it is painted now, or a picture of it from before a change. */
  isFloorShown(): boolean {
    return this.floor().of === floorOf(this.state.current);
  }

  /** Paints the floor afresh once it has been left alone for a moment, where it is not shown as it is. */
  floorChanged(): void {
    if (this.resting !== null) clearTimeout(this.resting);
    this.resting = setTimeout(() => {
      this.resting = null;
      void this.paintFloor();
    }, REST_MS);
  }

  /** The colour the board is shown in under all that is painted on it. */
  boardColour(): string {
    const { background } = this.state.current;
    return background === 'transparent' ? BARE_BOARD : background;
  }

  private async paintFloor(): Promise<void> {
    const scene = this.state.current;
    const of = floorOf(scene);
    if (of === this.floor().of) return;
    const turn = ++this.painting;
    const scale = Math.min(1, LONGEST_FLOOR_PX / Math.max(sceneWidthPx(scene), sceneHeightPx(scene)));
    const resolveImageUrl = (identifier: string) => this.images.urlOf(identifier) || null;
    const painted = { ...scene, background: this.boardColour() };
    const picture = await this.exportScene(painted, STAMPS, { scale, drawGrid: false, resolveImageUrl }).catch(
      () => null
    );
    if (!picture || this.gone || turn !== this.painting) return;
    const before = this.floor().url;
    this.floor.set({ url: URL.createObjectURL(picture), of });
    if (before) setTimeout(() => URL.revokeObjectURL(before), 5000);
  }

  /** Where a model is read from: the room's own where it holds it, and a bundled one once this editor has fetched it. */
  private modelUrlOf(model: string): string {
    this.objectChange.fileVersion();
    const held = this.modelStorage.get(model)?.url;
    if (held) return held;
    const read = this.models().get(model);
    if (read === undefined) this.fetchModel(model);
    return read ?? '';
  }

  private fetchModel(model: string): void {
    const light = bundledModelName(model);
    const url = light ? bundledModelFileUrl(light) : bundledModelUrl(model);
    if (!url || this.asked.has(model)) return;
    this.asked.add(model);
    fetch(url)
      .then((response) => (response.ok ? response.blob() : Promise.reject(new Error(model))))
      .then((bytes) => {
        if (this.gone) return;
        const read = URL.createObjectURL(new Blob([bytes], { type: MODEL_TYPE }));
        this.models.update((models) => new Map(models).set(model, read));
      })
      .catch(() => this.asked.delete(model));
  }
}
