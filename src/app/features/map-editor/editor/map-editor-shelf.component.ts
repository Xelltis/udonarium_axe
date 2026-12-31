import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { DungeonBuildService } from '@axe/application/tabletop/dungeon-build.service';
import { FileArchiver } from '@axe/core/storage/file-archiver';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { modelNameOf } from '@axe/core/storage/model-file';
import { ModelStorage } from '@axe/core/storage/model-storage';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { answersSearch, foundBy, readShelfWords } from '@axe/domain/map-editor/shelf-search';
import { roomModelThing, type ThingInHand } from '@axe/domain/map-editor/thing-catalogue';
import {
  type BlockPictures,
  SHELF_THINGS,
  type ShelfThing,
  THING_SHELVES,
  thingOffShelf,
} from '@axe/domain/map-editor/thing-shelves';
import { LAYINGS, type Strewing } from '@axe/domain/map-editor/thing-strew';
import {
  DUNGEON_PROP_ASSET_URLS,
  TEXTURE_ASSET_URLS,
  WALL_TEXTURE_ASSET_URLS,
  WALL_TOP_TEXTURE,
} from '@axe/domain/media/texture-catalog';
import { dungeonKitPictureUrl } from '@axe/domain/tabletop/dungeon/dungeon-models';
import { placeableModelIconUrl, placeableModelLabelKey } from '@axe/domain/tabletop/placeable-models';
import { MapEditorThings } from '@axe/features/map-editor/editor/map-editor-things';
import { TranslocoModule } from '@jsverse/transloco';

type Shelf = 'all' | 'mine' | (typeof THING_SHELVES)[number] | 'room';

/** One thing on the shelf: what it is called and found by, its picture where it has one, and how it is taken in hand. */
interface ShelfItem {
  readonly id: string;
  readonly shelf: Shelf;
  readonly name: string;
  readonly found: string;
  readonly icon: string;
  readonly take: () => ThingInHand;
}

/** The things of one shelf, under its name. */
interface ShelfSection {
  readonly shelf: Shelf;
  readonly items: readonly ShelfItem[];
}

/** How many things taken off the shelf last are kept at the head of it. */
const MOST_RECENT = 6;

function idsKept(key: string): string[] {
  try {
    const kept: unknown = JSON.parse(readLocal(key) ?? '[]');
    return Array.isArray(kept) ? kept.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * The shelf of what a map is set out with: walls, blocks and lamps, the models bundled with the app and those of
 * the room, by their pictures, narrowed by kind and by name, with those taken last and those marked at its head.
 * One is dragged onto the map, or pressed to be taken in hand and set down wherever the map is pressed until it is
 * let go of: one at a press, one to a cell along the way, or strewn about.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'map-editor-shelf',
  templateUrl: './map-editor-shelf.component.html',
  host: { class: 'flex min-h-0 grow flex-col gap-2' },
  imports: [FormsModule, TranslocoModule],
})
export class MapEditorShelfComponent {
  protected readonly things = inject(MapEditorThings);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly modelStorage = inject(ModelStorage);
  private readonly fileArchiver = inject(FileArchiver);
  private readonly dungeonBuild = inject(DungeonBuildService);
  private readonly t = inject(TRANSLATE_FN);

  /** Whether it stands in a column of its own, and shows its things row by row though that is a narrow one. */
  readonly tall = input(false);
  /** Whether things are only ever set down one at a press, with no other way of laying them offered. */
  readonly oneByOne = input(false);

  /** A thing taken off the shelf by a pointer that may go on to carry it over the map. */
  readonly taken = output<PointerEvent>();

  protected readonly shelves: readonly Shelf[] = ['all', 'mine', ...THING_SHELVES, 'room'];
  protected readonly shelf = signal<Shelf>('all');
  protected readonly sought = signal('');
  protected readonly layings = LAYINGS;
  /** What is set of how things are strewn, each by a slider. */
  protected readonly knobs = [
    { key: 'radius', least: 0.5, most: 6, step: 0.5 },
    { key: 'density', least: 0.05, most: 1, step: 0.05 },
    { key: 'jitter', least: 0, most: 0.6, step: 0.05 },
  ] as const;

  /** The things marked to be found at once, and those taken last, the last first; kept in this browser. */
  protected readonly marked = signal<ReadonlySet<string>>(new Set(idsKept(STORAGE_KEYS.mapEditorMarked)));
  private readonly recent = signal<readonly string[]>(idsKept(STORAGE_KEYS.mapEditorRecent));

  private readonly bundled = computed<readonly ShelfItem[]>(() => {
    const words = readShelfWords(this.t('feature.mapEditor.shelf.words'));
    return SHELF_THINGS.map((thing) => {
      const name = this.nameOf(thing);
      const found = foundBy(name, words);
      return {
        id: thing.id,
        shelf: thing.shelf,
        name,
        found,
        icon: this.iconOf(thing),
        take: () => this.take(thing, name),
      };
    });
  });

  private readonly ofRoom = computed<readonly ShelfItem[]>(() => {
    this.objectChange.fileVersion();
    return this.modelStorage.drawableModels
      .map(({ identifier, name }) => ({ identifier, name: modelNameOf(name) }))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(({ identifier, name }) => ({
        id: identifier,
        shelf: 'room',
        name,
        found: foundBy(name, []),
        icon: '',
        take: () => roomModelThing(identifier, name),
      }));
  });

  /** What the shelf shows, by the words looked for: section by section where all of it is shown. */
  protected readonly sections = computed<readonly ShelfSection[]>(() => {
    const shelf = this.shelf();
    const sought = this.sought();
    const answers = ({ found }: ShelfItem) => answersSearch(found, sought);
    const all = [...this.bundled(), ...this.ofRoom()];
    const byId = new Map(all.map((item) => [item.id, item]));
    const those = (ids: Iterable<string>) => [...ids].flatMap((id) => byId.get(id) ?? []).filter(answers);
    if (shelf === 'mine') return [{ shelf, items: those(this.marked()) }];
    if (shelf !== 'all') return [{ shelf, items: all.filter((item) => item.shelf === shelf && answers(item)) }];
    const sections = [
      ...(sought.trim() ? [] : [{ shelf: 'mine' as const, items: this.atHead(those) }]),
      ...[...THING_SHELVES, 'room' as const].map((one) => ({
        shelf: one,
        items: all.filter((item) => item.shelf === one && answers(item)),
      })),
    ];
    return sections.filter(({ items }) => items.length > 0);
  });

  protected readonly isBare = computed(() => this.sections().every(({ items }) => items.length < 1));

  /** Those at the head of the whole shelf: the ones taken last, and then the ones marked. */
  private atHead(those: (ids: Iterable<string>) => ShelfItem[]): ShelfItem[] {
    return those(new Set([...this.recent(), ...this.marked()]));
  }

  protected shelfLabelKey(shelf: Shelf): string {
    return `feature.mapEditor.shelf.of_${shelf}`;
  }

  private nameOf(thing: ShelfThing): string {
    if (thing.kind === 'model') {
      if (!thing.worn) return this.t(placeableModelLabelKey(thing.id));
      const { of, as } = thing.worn;
      return this.t(`feature.mapEditor.shelf.${as}`, { thing: this.t(placeableModelLabelKey(of)) });
    }
    if (thing.kind === 'stair') return this.t(`feature.mapEditor.shelf.${thing.id}`);
    if (thing.kind === 'light') return this.t(`feature.mapEditor.shelf.${thing.id}`);
    if (thing.kind === 'wall') {
      const place = this.t(`feature.tabletop.dungeonGenerator.atmosphere.${thing.id.replace(/^wall_/, '')}`);
      return this.t('feature.mapEditor.shelf.wallOf', { place });
    }
    if (thing.kind === 'door') return this.t(`feature.tabletop.dungeonGenerator.doorKind.${thing.id}`);
    if (thing.id === 'clear') return this.t('feature.mapEditor.shelf.clearBlock');
    return this.t(`common.textures.${thing.id}`);
  }

  private iconOf(thing: ShelfThing): string {
    if (thing.kind === 'wall') return dungeonKitPictureUrl(thing.id);
    if (thing.kind === 'block') return thing.id === 'clear' ? '' : WALL_TEXTURE_ASSET_URLS[thing.id];
    return placeableModelIconUrl(thing.id) ?? '';
  }

  /** Takes a thing off the shelf, the room holding the pictures a block or a door wears from now on, and remembers it as the last taken. */
  private take(thing: ShelfThing, name: string): ThingInHand {
    return thingOffShelf(thing, name, this.picturesFor(thing));
  }

  private picturesFor(thing: ShelfThing): BlockPictures | null {
    const held = (url: string) => this.dungeonBuild.registerAsset(url);
    if (thing.kind === 'door') {
      const face = held(DUNGEON_PROP_ASSET_URLS[thing.id]);
      return { wall: face, top: face };
    }
    if (thing.kind !== 'block' || thing.id === 'clear') return null;
    return {
      wall: held(WALL_TEXTURE_ASSET_URLS[thing.id]),
      top: held(TEXTURE_ASSET_URLS[WALL_TOP_TEXTURE[thing.id]]),
    };
  }

  private remember(id: string): void {
    this.recent.update((ids) => [id, ...ids.filter((one) => one !== id)].slice(0, MOST_RECENT));
    writeLocal(STORAGE_KEYS.mapEditorRecent, JSON.stringify(this.recent()));
  }

  /** Marks a thing to be found at once, or takes the mark off. */
  protected mark(event: Event, id: string): void {
    event.stopPropagation();
    this.marked.update((ids) => {
      const next = new Set(ids);
      if (!next.delete(id)) next.add(id);
      return next;
    });
    writeLocal(STORAGE_KEYS.mapEditorMarked, JSON.stringify([...this.marked()]));
  }

  /** The thing held now, by which of the shelf it is. */
  private readonly heldId = signal<string | null>(null);

  protected isHeld(item: ShelfItem): boolean {
    return this.things.inHand() !== null && this.heldId() === item.id;
  }

  private hold(item: ShelfItem): void {
    this.things.hold(item.take());
    this.heldId.set(item.id);
    this.remember(item.id);
  }

  /** Takes a thing off the shelf with a mouse or a pen, to be dragged onto the map; a finger drags the shelf instead. */
  protected onPress(event: PointerEvent, item: ShelfItem): void {
    if (event.button !== 0 || event.pointerType === 'touch' || this.things.swapping()) return;
    event.preventDefault();
    this.hold(item);
    this.taken.emit(event);
  }

  /** Takes a thing in hand by a press or a key alone, or puts it back where it is held already. */
  protected onChoose(event: MouseEvent, item: ShelfItem): void {
    if (this.things.swapping()) return this.things.swapFor(item.take());
    // A press of a mouse has taken it in hand already, as it went down.
    if (event.detail > 0 && !this.byTouch(event)) return;
    if (this.isHeld(item)) this.things.hold(null);
    else this.hold(item);
  }

  private byTouch(event: MouseEvent): boolean {
    return (event as PointerEvent).pointerType === 'touch';
  }

  protected strewBy(key: 'radius' | 'density' | 'jitter', value: number): void {
    this.strew({ [key]: value });
  }

  protected strew(change: Partial<Strewing>): void {
    this.things.strewing.update((strewing) => ({ ...strewing, ...change }));
  }

  /** Reads a model file chosen into the room's models, shows them and takes up the first that may be drawn. */
  protected async readModel(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (files.length < 1) return;
    const { models } = await this.fileArchiver.load(files);
    const drawn = this.modelStorage.firstDrawable(models);
    if (!drawn) return;
    this.shelf.set('room');
    this.things.hold(roomModelThing(drawn, modelNameOf(this.modelStorage.get(drawn)?.name ?? '')));
    this.heldId.set(drawn);
  }
}
