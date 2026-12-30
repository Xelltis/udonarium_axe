import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { type NamedThings, type ThingKind, thingsByKind, type ThingsOfKind } from '@axe/domain/map-editor/thing-kinds';
import { MapEditorThings } from '@axe/features/map-editor/editor/map-editor-things';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * Everything set down on the map, by kind and by name: what is too small to find or lies under something is
 * picked here, all of a name at once or one after another, and a kind or a name is put out of sight while the
 * rest is worked on, or held where it is.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'map-editor-thing-list',
  templateUrl: './map-editor-thing-list.component.html',
  host: { class: 'flex min-h-0 flex-col', 'data-testid': 'map-editor-thing-list' },
  imports: [NgTemplateOutlet, TranslocoModule],
})
export class MapEditorThingListComponent {
  protected readonly things = inject(MapEditorThings);

  /** The one thing to be brought to the middle of the view, picked here. */
  readonly sought = output<SceneThing>();

  protected readonly kinds = computed<ThingsOfKind[]>(() =>
    thingsByKind(this.things.all(), (a, b) => a.localeCompare(b))
  );
  protected readonly open = signal<ReadonlySet<ThingKind>>(new Set());

  protected toggle(kind: ThingKind): void {
    this.open.update((held) => {
      const next = new Set(held);
      if (!next.delete(kind)) next.add(kind);
      return next;
    });
  }

  protected allOf(kind: ThingsOfKind): SceneThing[] {
    return kind.names.flatMap(({ things }) => things);
  }

  private readonly pickedIds = computed(() => new Set(this.things.picked().map(({ id }) => id)));

  protected isPicked({ things }: NamedThings): boolean {
    const picked = this.pickedIds();
    return picked.size > 0 && things.every(({ id }) => picked.has(id));
  }

  protected pick(things: readonly SceneThing[]): void {
    this.things.pick(things.map(({ id }) => id));
    if (things.length === 1) this.sought.emit(things[0]);
  }

  /** Picks the next of the things of a name after the one picked, and brings it into view. */
  protected next({ things }: NamedThings): void {
    const picked = this.things.picked();
    const at = picked.length === 1 ? things.findIndex(({ id }) => id === picked[0].id) : -1;
    const thing = things[(at + 1) % things.length];
    this.things.pick([thing.id]);
    this.sought.emit(thing);
  }

  protected areHidden(things: readonly SceneThing[]): boolean {
    const hidden = this.things.hidden();
    return things.every(({ id }) => hidden.has(id));
  }

  protected arePinned(things: readonly SceneThing[]): boolean {
    return things.every(({ pinned }) => pinned === true);
  }
}
