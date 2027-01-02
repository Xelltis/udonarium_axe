import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { SCENE_IMAGE_EXPORTER } from '@axe/application/file/scene-image-exporter';
import { ImageService } from '@axe/application/storage/image.service';
import { ModelFitService } from '@axe/application/tabletop/model-fit.service';
import { ModelPreviews } from '@axe/application/tabletop/model-previews';
import { MotionService } from '@axe/application/ui/motion.service';
import { sameList } from '@axe/core/util/same-list';
import { ambienceKindOf } from '@axe/domain/effect/ambience/ambience-kind';
import type { EditorTool } from '@axe/domain/map-editor/editor-tool';
import { cellsUnderThing } from '@axe/domain/map-editor/rooms';
import { type MapScene, sceneHeightPx, sceneWidthPx } from '@axe/domain/map-editor/scene';
import { isOfWalls, NO_LOW_WALLS, sceneLowWallsOf, withLowered } from '@axe/domain/map-editor/scene-low-walls';
import { floorOf } from '@axe/domain/map-editor/scene-on-table';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { lookBoxOf, mapWaterOf, paintedWaterOf } from '@axe/domain/map-editor/scene-water';
import { groundLiftOfThing, sceneWorldOf } from '@axe/domain/map-editor/scene-world';
import { STAMPS } from '@axe/domain/map-editor/stamps';
import { slabThingsOf, stoodOnTable, thingsOfStoreys } from '@axe/domain/map-editor/storey-things';
import { SLAB_COLOUR, type StoreyLaid, storeysOf } from '@axe/domain/map-editor/storeys';
import { sceneAmbienceBlocks, sceneSpeaksForLooks } from '@axe/domain/map-editor/table-apply';
import { wallBodiesOf, wallPlanOf } from '@axe/domain/map-editor/wall-plan';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import type { AmbienceBlock } from '@axe/domain/tabletop/function-paint';
import { towardEyeOf } from '@axe/domain/tabletop/world/near-walls';
import type { TableWorld } from '@axe/domain/tabletop/world/table-world';
import { MapEditorGuests } from '@axe/features/map-editor/editor/map-editor-guests';
import { MapEditorRooms } from '@axe/features/map-editor/editor/map-editor-rooms';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { MapEditorStoreys } from '@axe/features/map-editor/editor/map-editor-storeys';
import { MapEditorThings } from '@axe/features/map-editor/editor/map-editor-things';
import type { Table3dArea } from '@axe/infrastructure/table-3d/table-3d-port';

/** How long the floor is left alone after a change before it is painted afresh, in milliseconds. */
const REST_MS = 120;
/** How large the longer side of the floor's picture is at most, in pixels. */
const LONGEST_FLOOR_PX = 4096;
/** What a board with no colour of its own is shown in, for what is sunk into it not to be seen through it. */
const BARE_BOARD = '#c4cad2';
/** What is painted on a map to stand on it. */
const PAINTED_TO_STAND: ReadonlySet<string> = new Set(['terrain', 'object']);
/** The tools that touch no floor, with which a wall is lowered only for what is picked. */
const OFF_THE_FLOOR: ReadonlySet<EditorTool> = new Set(['select', 'room', 'wall', 'settings']);

/**
 * What the map being made is drawn from in three dimensions: its things, its ground as it is shaped,
 * and its floor, painted into a picture for the board to wear once a change to it has come to rest.
 * The room is given none of the models it shows until the map is put out (`ModelPreviews`).
 */
@Injectable()
export class MapEditorScene3d {
  private readonly state = inject(MapEditorState);
  private readonly things = inject(MapEditorThings);
  private readonly rooms = inject(MapEditorRooms);
  private readonly guests = inject(MapEditorGuests);
  private readonly images = inject(ImageService);
  private readonly models = inject(ModelPreviews);
  private readonly motion = inject(MotionService);
  private readonly fits = inject(ModelFitService);
  private readonly exportScene = inject(SCENE_IMAGE_EXPORTER);
  private readonly storeys = inject(MapEditorStoreys);

  private readonly floor = signal<PaintedFloor>({ url: '', of: '' });
  /** The pictures of the floors of the storeys over the ground, by the number of each. */
  private readonly upperFloors = signal<ReadonlyMap<number, PaintedFloor>>(new Map());
  private resting: ReturnType<typeof setTimeout> | null = null;
  private restingAs = '';
  /** How often each storey was begun to be painted, for a picture come late not to take the place of a later one. */
  private readonly painting = new Map<number, number>();
  private gone = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.gone = true;
      if (this.resting !== null) clearTimeout(this.resting);
      if (this.floor().url) URL.revokeObjectURL(this.floor().url);
      for (const { url } of this.upperFloors().values()) URL.revokeObjectURL(url);
    });
  }

  private readonly ground = this.storeys.ground;
  /** How high the floor of the storey in hand is over the board, in cells. */
  private readonly floorAt = computed(() => this.storeys.inHand().floorAt);

  /**
   * Whether the walls between the eye and the room worked in are drawn low, for what stands there to be seen and taken
   * hold of.
   */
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
  /**
   * The floor worked on, which no wall is to stand before: that of the room picked and under the things picked, and
   * all there is with a thing in hand or a brush for the floor. None while the map is only looked at.
   */
  private readonly worked = computed<readonly number[] | 'everywhere'>(
    () => {
      if (this.things.inHand() || !OFF_THE_FLOOR.has(this.state.tool())) return 'everywhere';
      const under = this.things.picked().flatMap((thing) => cellsUnderThing(thing, this.grid()));
      return [...(this.rooms.room()?.cells ?? []), ...under];
    },
    { equal: isToldAlike }
  );
  /** The walls in sight and what is let into them, the very same list while a hand is at anything else. */
  private readonly walls = computed(() => this.things.seen().filter(isOfWalls), { equal: sameList });
  private readonly lowered = computed(() => {
    const toward = this.towardEye();
    if (!toward) return NO_LOW_WALLS;
    return sceneLowWallsOf(this.walls(), this.grid(), toward, this.worked());
  });
  /** The walls drawn out of a kit that are drawn low, for the engine. */
  readonly lowWalls = computed(() => this.lowered().kit);

  /** The things in sight as high as they are drawn, for a hand to reach over the walls drawn low. */
  readonly reachable = computed(() => withLowered(this.things.seen(), this.lowered().all));

  /** What the walls among the things fill, rather than all of their cells. */
  readonly wallBodies = computed(() => {
    this.state.sceneTick();
    return wallBodiesOf(wallPlanOf(this.walls(), this.state.current.gridType));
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
  private readonly looks = computed<readonly AmbienceBlock[]>(
    () => {
      this.state.sceneTick();
      const { layers } = this.state.whole;
      return sceneAmbienceBlocks({ ...this.state.whole, layers: layers.filter(({ visible }) => visible) });
    },
    { equal: isToldAlike }
  );
  private readonly speaksForLooks = computed(() => {
    this.state.sceneTick();
    return sceneSpeaksForLooks(this.state.whole);
  });

  private readonly grid = computed(
    () => {
      this.state.sceneTick();
      const { cols, rows, cellPx, gridType } = this.state.current;
      return cellGridOf(cols, rows, cellPx, gridType);
    },
    { equal: isToldAlike }
  );

  /**
   * The water of the map together with the table's own; null while the map answers for none, and the table's is drawn
   * as it is.
   */
  private readonly water = computed(() => {
    if (!this.speaksForLooks()) return null;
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

  /**
   * All that stands on the map up to the storey in hand, as it stands on the ground: the same list for as long as
   * nothing of it changes.
   */
  private readonly standing = computed<readonly SceneThing[]>(
    () => {
      this.state.sceneTick();
      const [storey, floorAt, ground] = [this.state.storey(), this.floorAt(), this.ground()];
      const under = [...thingsOfStoreys(this.state.whole, ground, storey - 1), ...this.floors()];
      const own = withLowered(this.things.seen(), this.lowered().blocks);
      return [...under, ...own.map((one) => stoodOnTable(one, storey, floorAt, ground))];
    },
    { equal: sameList }
  );
  /** What else of the map anything stands on it by: how it is laid out, and what is painted on it to stand there. */
  private readonly standsBy = computed(() => {
    this.state.sceneTick();
    const { cols, rows, cellPx, gridType, layers, paintedRoles } = this.state.whole;
    const painted = layers.filter((layer) => layer.kind === 'function' && PAINTED_TO_STAND.has(layer.role));
    return JSON.stringify([cols, rows, cellPx, gridType, paintedRoles, painted]);
  });

  private readonly mapWorld = computed<TableWorld>(() => {
    // The floor being painted is nothing to what stands on it.
    this.standsBy();
    const [storey, floorAt, ground] = [this.state.storey(), this.floorAt(), this.ground()];
    const stood = (one: SceneThing) => stoodOnTable(one, storey, floorAt, ground);
    const things = this.standing();
    const thing = this.things.inHand();
    const stand = this.things.inHandAt();
    const held: SceneThing | null = thing && stand ? stood({ ...thing, ...stand, id: 'in hand' }) : null;
    const upper = new Map([...this.upperFloors()].map(([of, { url }]) => [upperPictureOf(of), url]));
    return sceneWorldOf({ ...this.state.whole, things: [...things] }, held, ground, {
      floorUrl: this.floor().url,
      pictureOf: (identifier) => upper.get(identifier) ?? this.images.urlOf(identifier),
      modelUrlOf: (model) => this.models.urlOf(model),
      isJoined: (url) => this.fits.isJoined(url),
    });
  });

  /** The floors of the storeys over the ground up to the one in hand, piece by piece, as they stand on the ground. */
  private readonly floors = computed<readonly SceneThing[]>(
    () => {
      const painted = this.upperFloors();
      return slabThingsOf(this.storeys.laid().slice(0, this.state.storey()), this.ground(), (storey) =>
        this.storeys.lookOf(storey, painted.has(storey) ? upperPictureOf(storey) : '')
      );
    },
    { equal: sameList }
  );

  /**
   * How far what stands on the storey in hand is lifted over the board, in cells: by the ground, or all alike by the
   * floor of a storey over it.
   */
  readonly liftOf = computed(() => {
    const [storey, floorAt] = [this.state.storey(), this.floorAt()];
    if (storey > 1) return () => floorAt;
    const ground = this.ground();
    return (thing: SceneThing) => groundLiftOfThing(thing, ground);
  });

  /** How high the storey in hand is at a point, all in cells: the ground there, or the floor of a storey over it. */
  readonly heightAt = computed(() => {
    const [storey, floorAt] = [this.state.storey(), this.floorAt()];
    if (storey > 1) return () => floorAt;
    const ground = this.ground();
    return (x: number, y: number) => ground.heightAt(x, y);
  });

  /** Whether the board wears the floor as it is painted now, or a picture of it from before a change. */
  readonly isFloorShown = computed(() => {
    if (this.floor().of !== this.floorTold()[0] || this.unpainted().length > 0) return false;
    const [upper, shown] = [this.upperFloors(), this.shown()];
    const laid = this.storeys.laid().slice(1, this.state.storey());
    const over = laid.filter(({ slabs }) => slabs.length > 0).map(({ storey }) => upper.get(storey)!);
    return [this.floor(), ...over].every(({ url }) => shown.has(url));
  });
  /** The pictures that have come to where the map is drawn, by where each was read from. */
  private readonly shown = signal<ReadonlySet<string>>(new Set());

  pictureShown(url: string): void {
    if (!url.startsWith('blob:')) return;
    this.shown.update((before) => new Set([...before, url]));
  }

  /** Has what the pictures come to begun anew, as the map is about to be drawn by another. */
  forgetShown(): void {
    this.shown.set(new Set());
  }

  /** The floors of the storeys up to the one in hand, that of the ground first, each told in full. */
  private readonly floorTold = computed(() => {
    this.state.sceneTick();
    return storeysOf(this.state.whole).slice(0, this.state.storey()).map(floorOf);
  });

  /**
   * Paints the floors in sight afresh once they have been left alone for a moment, where one is not shown as it is.
   * Whatever else is done on the map meanwhile, as a thing carried over it, puts it off no longer.
   */
  floorChanged(): void {
    const told = this.floorTold().join();
    if (this.resting !== null && told === this.restingAs) return;
    this.restingAs = told;
    if (this.resting !== null) clearTimeout(this.resting);
    this.resting = setTimeout(() => {
      this.resting = null;
      void this.paintFloors();
    }, REST_MS);
  }

  /** The colour the board is shown in under all that is painted on it. */
  boardColour(): string {
    const { background } = this.state.whole;
    return background === 'transparent' ? BARE_BOARD : background;
  }

  private async paintFloors(): Promise<void> {
    if (this.floorTold()[0] !== this.floor().of) {
      const made = await this.painted(1, this.state.whole, this.boardColour(), this.floor());
      if (made) this.floor.set(made);
    }
    for (const { storey, scene } of this.unpainted()) {
      const made = await this.painted(storey, scene, SLAB_COLOUR, this.upperFloors().get(storey));
      if (made) this.upperFloors.update((before) => new Map(before).set(storey, made));
    }
  }

  /** Paints the floor of a storey over a colour, or answers null where that failed or the floor was painted again since. */
  private async painted(
    storey: number,
    scene: MapScene,
    background: string,
    before: PaintedFloor | undefined
  ): Promise<PaintedFloor | null> {
    const of = floorOf(scene);
    const turn = (this.painting.get(storey) ?? 0) + 1;
    this.painting.set(storey, turn);
    const scale = Math.min(1, LONGEST_FLOOR_PX / Math.max(sceneWidthPx(scene), sceneHeightPx(scene)));
    const resolveImageUrl = (identifier: string) => this.images.urlOf(identifier) || null;
    const options = { scale, drawGrid: false, resolveImageUrl };
    const picture = await this.exportScene({ ...scene, background }, STAMPS, options).catch(() => null);
    if (!picture || this.gone || turn !== this.painting.get(storey)) return null;
    if (before?.url) setTimeout(() => URL.revokeObjectURL(before.url), 5000);
    return { url: URL.createObjectURL(picture), of };
  }

  /** The storeys over the ground up to the one in hand whose floor is not painted as it is now. */
  private unpainted(): readonly StoreyLaid[] {
    const [painted, told] = [this.upperFloors(), this.floorTold()];
    return this.storeys
      .laid()
      .slice(1, this.state.storey())
      .filter(({ storey, slabs }) => slabs.length > 0 && painted.get(storey)?.of !== told[storey - 1]);
  }
}

function isToldAlike(one: unknown, other: unknown): boolean {
  return JSON.stringify(one) === JSON.stringify(other);
}

/** A floor painted into a picture, and all it was painted from, told in full. */
interface PaintedFloor {
  readonly url: string;
  readonly of: string;
}

/** What the picture of the floor of a storey over the ground goes by while the map is being made. */
function upperPictureOf(storey: number): string {
  return `the floor of storey ${storey}`;
}
