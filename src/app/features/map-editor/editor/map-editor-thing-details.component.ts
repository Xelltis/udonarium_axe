import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { modelNameOf } from '@axe/core/storage/model-file';
import { ModelStorage } from '@axe/core/storage/model-storage';
import { clamp } from '@axe/core/util/clamp';
import { doorMirroredTo } from '@axe/domain/map-editor/doors';
import type { SceneThing, ThingLook } from '@axe/domain/map-editor/scene-things';
import { bundledNameOf } from '@axe/domain/map-editor/thing-catalogue';
import { wholeTurn } from '@axe/domain/map-editor/thing-hands';
import { lightOfPreset } from '@axe/domain/map-editor/thing-light';
import { alikeIn, isKitWall, WALL_DRESSES, wallDressed } from '@axe/domain/map-editor/thing-look';
import { DUNGEON_KIT_IDS, dungeonKitPictureUrl } from '@axe/domain/tabletop/dungeon/dungeon-models';
import type { TerrainFaceImages, TerrainLightSpec } from '@axe/domain/tabletop/function-paint';
import { TERRAIN_PASSAGES } from '@axe/domain/tabletop/move/terrain-passage';
import { placeableModelIconUrl } from '@axe/domain/tabletop/placeable-models';
import { DOOR_STYLES, DoorStyle, TerrainViewState } from '@axe/domain/tabletop/terrain';
import { MAX_TILE_CELLS, readTileCells } from '@axe/domain/tabletop/terrain-tile';
import { LightPreset } from '@axe/domain/tabletop/vision-types';
import { type WallLook, wallLookOf } from '@axe/domain/tabletop/wall-look';
import { MapEditorFacePicturesComponent } from '@axe/features/map-editor/editor/map-editor-face-pictures.component';
import { MapEditorThings } from '@axe/features/map-editor/editor/map-editor-things';
import { TranslocoModule } from '@jsverse/transloco';

/** A size of a thing that is typed in as a number of cells. */
type Measure = 'width' | 'depth' | 'height' | 'lift' | 'turn';

interface MeasureField {
  readonly key: Measure;
  readonly labelKey: string;
  readonly least: number;
  readonly most: number;
  readonly step: number;
}

const MEASURES: readonly MeasureField[] = [
  { key: 'width', labelKey: 'feature.mapEditor.details.width', least: 0.05, most: 100, step: 0.1 },
  { key: 'depth', labelKey: 'feature.mapEditor.details.depth', least: 0.05, most: 100, step: 0.1 },
  { key: 'height', labelKey: 'feature.mapEditor.details.height', least: 0, most: 99, step: 0.1 },
  { key: 'lift', labelKey: 'feature.mapEditor.details.lift', least: -99, most: 99, step: 0.1 },
  { key: 'turn', labelKey: 'feature.mapEditor.details.turn', least: -360, most: 360, step: 15 },
];

/** A setting of a thing that is either on or off, kept on it as it is on the block it is on the table. */
type LookFlag =
  | 'blocksSight'
  | 'blocksLight'
  | 'blocksClimb'
  | 'showsGrid'
  | 'dropShadow'
  | 'surfaceShading'
  | 'doorOpen'
  | 'doorLocked'
  | 'doorMirrored'
  | 'locked';

/** The parts of the details laid open one by one, what is asked for less often than the rest. */
type Fold = 'door' | 'light' | 'faces';

/**
 * Everything about the things picked that is not where they stand: what each is called, how large it is, what it
 * does to a piece and to sight, the model or the pictures it is drawn with, its door, its lamp. Where several
 * are picked, what they are alike in is shown and what is changed is changed on all of them, as one step.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'map-editor-thing-details',
  templateUrl: './map-editor-thing-details.component.html',
  host: { class: 'flex flex-col gap-2', 'data-testid': 'map-editor-thing-details' },
  imports: [FormsModule, TranslocoModule, MapEditorFacePicturesComponent],
})
export class MapEditorThingDetailsComponent {
  protected readonly things = inject(MapEditorThings);
  private readonly modelStorage = inject(ModelStorage);
  private readonly objectChange = inject(ObjectChangeService);

  protected readonly measures = MEASURES;
  protected readonly passages = TERRAIN_PASSAGES;
  protected readonly dresses = WALL_DRESSES;
  protected readonly doorStyles = [DoorStyle.NONE, ...DOOR_STYLES];
  protected readonly lamps = Object.values(LightPreset);
  protected readonly modes = [
    { mode: TerrainViewState.ALL, key: 'both' },
    { mode: TerrainViewState.WALL, key: 'wall' },
    { mode: TerrainViewState.FLOOR, key: 'floor' },
  ];
  protected readonly stops: readonly { key: LookFlag; labelKey: string }[] = [
    { key: 'blocksClimb', labelKey: 'feature.mapEditor.function.terrainBlocksClimb' },
    { key: 'blocksSight', labelKey: 'feature.mapEditor.function.terrainBlocksSight' },
    { key: 'blocksLight', labelKey: 'feature.mapEditor.function.terrainBlocksLight' },
  ];
  protected readonly dressing: readonly { key: LookFlag; labelKey: string }[] = [
    { key: 'showsGrid', labelKey: 'feature.mapEditor.function.terrainGrid' },
    { key: 'dropShadow', labelKey: 'feature.mapEditor.function.terrainShadow' },
    { key: 'surfaceShading', labelKey: 'feature.mapEditor.function.terrainShading' },
  ];
  protected readonly doorFlags: readonly { key: LookFlag; labelKey: string }[] = [
    { key: 'doorOpen', labelKey: 'feature.mapEditor.details.doorOpen' },
    { key: 'doorLocked', labelKey: 'feature.mapEditor.details.doorLocked' },
    { key: 'doorMirrored', labelKey: 'feature.mapEditor.details.doorMirrored' },
  ];
  protected readonly reaches = [
    { key: 'brightRadius', labelKey: 'feature.mapEditor.details.bright' },
    { key: 'dimRadius', labelKey: 'feature.mapEditor.details.dim' },
  ] as const;
  protected readonly folds: readonly { id: Fold; labelKey: string }[] = [
    { id: 'door', labelKey: 'feature.mapEditor.details.door' },
    { id: 'light', labelKey: 'feature.mapEditor.details.light' },
    { id: 'faces', labelKey: 'feature.mapEditor.details.faces' },
  ];
  protected readonly maxTileCells = MAX_TILE_CELLS;

  protected readonly unfolded = signal<ReadonlySet<Fold>>(new Set());

  protected toggleFold(fold: Fold): void {
    this.unfolded.update((open) => {
      const next = new Set(open);
      if (!next.delete(fold)) next.add(fold);
      return next;
    });
  }

  /** What the things picked are alike in, or null where they differ. */
  protected alike<T>(read: (thing: SceneThing) => T): T | null {
    return alikeIn(this.things.picked(), read);
  }

  protected readonly name = computed(() => this.alike(({ look }) => look.name));
  protected readonly passage = computed(() => this.alike(({ look }) => look.passage));
  protected readonly dressed = computed(() => this.alike(({ look }) => wallLookOf(look.wallLook)));
  protected readonly doorStyle = computed(() => this.alike(({ look }) => look.doorStyle));
  protected readonly mode = computed(() => this.alike(({ look }) => look.mode));
  protected readonly lamp = computed(() => this.alike(({ look }) => look.light.preset));

  protected measure(key: Measure): number | null {
    const value = this.alike((thing) => (key === 'height' ? thing.look.height : thing[key]));
    return value === null ? null : Math.round(value * 100) / 100;
  }

  protected flag(key: LookFlag): boolean | null {
    return this.alike(({ look }) => look[key]);
  }

  /** The first of the things picked, for what is shown of one alone, as its faces. */
  protected readonly first = computed<SceneThing | null>(() => this.things.picked()[0] ?? null);

  /**
   * The model the things are drawn as, by its picture where it has one; null where they are drawn as different ones or
   * as none.
   */
  protected readonly model = computed(() => {
    this.objectChange.fileVersion();
    const model = this.alike(({ look }) => look.model);
    if (!model) return null;
    const bundled = bundledNameOf(model);
    const kit = DUNGEON_KIT_IDS.find((id) => id === bundled);
    return {
      icon: kit ? dungeonKitPictureUrl(kit) : (placeableModelIconUrl(bundled) ?? ''),
      name: modelNameOf(this.modelStorage.get(model)?.name ?? ''),
    };
  });

  protected readonly allModelled = computed(() => this.things.picked().every(({ look }) => look.model !== ''));
  protected readonly allKitWalls = computed(() => this.things.picked().every(isKitWall));
  protected readonly hasDoor = computed(() =>
    this.things.picked().some(({ look }) => look.doorStyle !== DoorStyle.NONE)
  );
  protected readonly isLit = computed(() => this.alike(({ look }) => look.light.enabled));

  /** Writes a change of what the things picked are onto all of them, as one step. */
  protected setLook(patch: Partial<ThingLook>): void {
    this.things.change((things) => things.map((thing) => ({ ...thing, look: { ...thing.look, ...patch } })));
  }

  protected setFlag(key: LookFlag, on: boolean): void {
    if (key !== 'doorMirrored') return this.setLook({ [key]: on });
    this.things.change((things) => things.map((thing) => doorMirroredTo(thing, on)));
  }

  protected setName(name: string): void {
    this.setLook({ name: name.trim() });
  }

  protected setMeasure({ key, least, most }: MeasureField, typed: number): void {
    if (!Number.isFinite(typed)) return;
    const value = clamp(typed, least, most);
    if (key === 'height') return this.setLook({ height: value });
    const held = key === 'turn' ? wholeTurn(value) : value;
    this.things.change((things) => things.map((thing) => ({ ...thing, [key]: held })));
  }

  protected setFaces(images: TerrainFaceImages): void {
    this.setLook({ images });
  }

  protected setTile(side: 'tileCellsWide' | 'tileCellsHigh', typed: unknown): void {
    this.setLook({ [side]: readTileCells(typed) });
  }

  protected dress(as: WallLook | ''): void {
    this.things.change((things) => things.map((thing) => ({ ...thing, look: wallDressed(thing.look, as) })));
  }

  /** Lights a lamp of a kind on every thing picked, or changes something of the lamps they carry. */
  protected setLight(patch: Partial<TerrainLightSpec>): void {
    this.things.change((things) =>
      things.map(({ look, ...thing }) => ({ ...thing, look: { ...look, light: { ...look.light, ...patch } } }))
    );
  }

  protected light(on: boolean): void {
    const [thing] = this.things.picked();
    if (on && thing && thing.look.light.dimRadius <= 0) this.lightAs(LightPreset.TORCH);
    else this.setLight({ enabled: on });
  }

  protected lightAs(preset: LightPreset): void {
    this.things.change((things) =>
      things.map((thing) => ({ ...thing, look: { ...thing.look, light: lightOfPreset(preset, thing.look.light) } }))
    );
  }

  /** Sets how far the lamps reach, bright or dim: one asked to reach otherwise than its kind does is of no kind any more. */
  protected setReach(key: 'brightRadius' | 'dimRadius', typed: number): void {
    if (Number.isFinite(typed)) this.setLight({ [key]: clamp(typed, 0, 99), preset: LightPreset.CUSTOM });
  }

  /** Has the things stand as the block under their model again, without it. */
  protected takeModelOff(): void {
    this.setLook({ model: '', modelScale: '', modelTurn: '', wallLook: '' });
  }

  protected doorLabelKey(style: DoorStyle): string {
    return `feature.tabletop.contextMenu.doorStyle${style[0].toUpperCase()}${style.slice(1)}`;
  }

  /** What a box ticked where the things differ shows: neither on nor off. */
  protected ticked(event: Event): boolean {
    return (event.target as HTMLInputElement).checked;
  }

  protected typed(event: Event): number {
    return (event.target as HTMLInputElement).valueAsNumber;
  }
}
