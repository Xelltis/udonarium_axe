import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { FileArchiver } from '@axe/core/storage/file-archiver';
import { modelNameOf } from '@axe/core/storage/model-file';
import { ModelStorage } from '@axe/core/storage/model-storage';
import { bundledThing, roomModelThing, type ThingInHand } from '@axe/domain/map-editor/thing-catalogue';
import {
  PLACEABLE_MODEL_GROUPS,
  PLACEABLE_MODELS,
  type PlaceableModelGroup,
  placeableModelGroupLabelKey,
  placeableModelIconUrl,
  placeableModelLabelKey,
} from '@axe/domain/tabletop/placeable-models';
import { MapEditorThings } from '@axe/features/map-editor/editor/map-editor-things';
import { TranslocoModule } from '@jsverse/transloco';

type Shelf = 'all' | PlaceableModelGroup | 'room';

/** One thing on the shelf: what it is called, its picture where it has one, and how it is taken in hand. */
interface ShelfItem {
  readonly id: string;
  readonly name: string;
  readonly icon: string;
  readonly take: () => ThingInHand;
}

/**
 * The shelf of what a map is set out with: the models bundled with the app and those of the room, by
 * their pictures, narrowed by kind and by name. One is dragged onto the map, or pressed to be taken
 * in hand and set down wherever the map is pressed until it is let go of.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'map-editor-shelf',
  templateUrl: './map-editor-shelf.component.html',
  host: { class: 'flex min-h-0 grow flex-col gap-2' },
  imports: [TranslocoModule],
})
export class MapEditorShelfComponent {
  protected readonly things = inject(MapEditorThings);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly modelStorage = inject(ModelStorage);
  private readonly fileArchiver = inject(FileArchiver);
  private readonly t = inject(TRANSLATE_FN);

  /** A thing taken off the shelf by a pointer that may go on to carry it over the map. */
  readonly taken = output<PointerEvent>();

  protected readonly shelves: readonly { shelf: Shelf; labelKey: string }[] = [
    { shelf: 'all', labelKey: 'feature.mapEditor.shelf.all' },
    ...PLACEABLE_MODEL_GROUPS.map((group) => ({ shelf: group, labelKey: placeableModelGroupLabelKey(group) })),
    { shelf: 'room', labelKey: 'feature.mapEditor.object.group_room' },
  ];
  protected readonly shelf = signal<Shelf>('all');
  protected readonly sought = signal('');

  private readonly bundled = computed(() =>
    PLACEABLE_MODELS.map((model) => {
      const name = this.t(placeableModelLabelKey(model.id));
      const icon = placeableModelIconUrl(model.id) ?? '';
      return { id: model.id, group: model.group, name, icon, take: () => bundledThing(model, name) };
    })
  );

  private readonly ofRoom = computed<readonly ShelfItem[]>(() => {
    this.objectChange.fileVersion();
    return this.modelStorage.drawableModels
      .map(({ identifier, name }) => ({ identifier, name: modelNameOf(name) }))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(({ identifier, name }) => ({
        id: identifier,
        name,
        icon: '',
        take: () => roomModelThing(identifier, name),
      }));
  });

  /** What the shelf shows: what it holds of the kind chosen, by the words looked for, whichever case they are in. */
  protected readonly items = computed<readonly ShelfItem[]>(() => {
    const shelf = this.shelf();
    const sought = this.sought().trim().toLowerCase();
    const held =
      shelf === 'room' ? this.ofRoom() : this.bundled().filter(({ group }) => shelf === 'all' || group === shelf);
    return sought ? held.filter(({ name }) => name.toLowerCase().includes(sought)) : held;
  });

  protected isHeld(item: ShelfItem): boolean {
    return this.things.inHand()?.look.model === item.id;
  }

  /** Takes a thing off the shelf with a mouse or a pen, to be dragged onto the map; a finger drags the shelf instead. */
  protected onPress(event: PointerEvent, item: ShelfItem): void {
    if (event.button !== 0 || event.pointerType === 'touch' || this.things.swapping()) return;
    event.preventDefault();
    this.things.hold(item.take());
    this.taken.emit(event);
  }

  /** Takes a thing in hand by a press or a key alone, or puts it back where it is held already. */
  protected onChoose(event: MouseEvent, item: ShelfItem): void {
    if (this.things.swapping()) return this.things.swapFor(item.take());
    // A press of a mouse has taken it in hand already, as it went down.
    if (event.detail > 0 && !this.byTouch(event)) return;
    this.things.hold(this.isHeld(item) ? null : item.take());
  }

  private byTouch(event: MouseEvent): boolean {
    return (event as PointerEvent).pointerType === 'touch';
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
  }
}
