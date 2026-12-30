import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  output,
  signal,
  untracked,
} from '@angular/core';
import { LanguageService } from '@axe/application/i18n/language.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PlacingService, PlacingThing } from '@axe/application/tabletop/placing.service';
import { PlaceSpotlightService } from '@axe/application/ui/place-spotlight.service';
import { spotKeyOf } from '@axe/domain/ui/place-spotlight';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { CreateEntry } from '@axe/features/tabletop/create-menu/create-object-context-menu';
import { CreateObjectMenuService } from '@axe/features/tabletop/create-menu/create-object-menu.service';
import { TranslocoModule } from '@jsverse/transloco';

/** The space of no width a translation puts where a name may go on to a second line. */
const BREAKS_HERE = '\u200b';

/** How far a press may move, in px, and still be a press rather than a drag. */
export const PLACE_DRAG_SLOP_PX = 6;

/** The tile of terrain, which has a shelf of it to choose from: a press brings the shelf out, and carried it is a plain block. */
const SHELVED_TILE = 'terrain';

/** A thing being carried from the list to the table, and where the pointer has it. */
interface Carried {
  readonly thing: PlacingThing;
  readonly x: number;
  readonly y: number;
}

/** A row of the list of kinds: a thing to place, or the caption over the things of one family. */
interface KindRow {
  readonly entry: CreateEntry;
  readonly caption: boolean;
}

/**
 * The things the table can have made on it, each as a tile with its mark and its name, to be put
 * on the table from here.
 *
 * A tile is carried to the table and let go of there, or pressed and then put down by the next
 * press on the table. A tile for a kind of thing opens the list of that kind in place of the
 * tiles, and each row of it is carried or pressed the same way; the tile for terrain opens the shelf
 * of what a map is set out with. The tiles are the entries of the
 * table's own right-click menu, so what one offers the other offers, made the same way.
 */
@Component({
  selector: 'place-tiles',
  templateUrl: './place-tiles.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoModule],
  host: { class: 'block' },
})
export class PlaceTilesComponent {
  private readonly createMenu = inject(CreateObjectMenuService);
  private readonly language = inject(LanguageService);
  private readonly t = inject(TRANSLATE_FN);
  protected readonly placing = inject(PlacingService);
  private readonly panels = inject(RoomPanelService);

  /** A thing was taken up to be put down by the next press, for a list that goes away once one is. */
  readonly taken = output<void>();

  /** Everything the table can have made on it, named in the language in use. */
  protected readonly entries = computed<CreateEntry[]>(() => {
    this.language.currentLang();
    return this.createMenu.entries();
  });

  private readonly openId = signal<string | null>(null);

  /** The kind whose list is open in place of the tiles, once the table still offers it. */
  protected readonly openKind = computed<CreateEntry | null>(() => {
    const id = this.openId();
    return (id && this.entries().find((entry) => entry.id === id && entry.children)) || null;
  });

  /** The list of the open kind: its things in order, a family of them under its caption. */
  protected readonly kindRows = computed<KindRow[]>(() =>
    (this.openKind()?.children ?? []).flatMap((child) =>
      child.children
        ? [{ entry: child, caption: true }, ...child.children.map((entry) => ({ entry, caption: false }))]
        : [{ entry: child, caption: false }]
    )
  );

  /** The thing being carried to the table, drawn under the pointer; null while none is. */
  protected readonly carried = signal<Carried | null>(null);

  private press: { thing: PlacingThing; x: number; y: number; pointerId: number } | null = null;
  private carriedJustNow = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.endPress());

    // Asked where one of its tiles is, the list goes back from a kind to the tiles.
    const spotlight = inject(PlaceSpotlightService);
    effect(() => {
      if (spotlight.shown()?.surface !== 'dock') return;
      untracked(() => this.closeKind());
    });
  }

  /**
   * What a tile calls its entry: the thing itself, where the table's menu names the making of it.
   * What is listed under a kind is named by the menu as the thing already.
   */
  protected labelOf(entry: CreateEntry): string {
    return this.tileLabelOf(entry).replaceAll(BREAKS_HERE, '');
  }

  /** What a tile says, with the places a long name may be broken at marked in it, as between its two words. */
  protected tileLabelOf(entry: CreateEntry): string {
    const isTile = this.entries().some((tile) => tile.id === entry.id);
    return isTile ? this.t(`feature.placeDock.thing.${entry.id}`) : entry.name;
  }

  /** What a tile does that its name does not say: where the table puts what it makes, or that it brings out a shelf; null for the rest. */
  protected hintOf(entry: CreateEntry): string | null {
    if (entry.id === SHELVED_TILE) return this.t('feature.placeDock.opensShelf');
    if (!entry.standsByItself) return null;
    return this.t(
      entry.standsByItself === 'behind' ? 'feature.placeDock.standsByItself' : 'feature.placeDock.standsBeside'
    );
  }

  /** An entry as a thing to place, or null for a kind that only holds others. */
  private thingOf(entry: CreateEntry): PlacingThing | null {
    const make = entry.make;
    if (!make) return null;
    return { id: entry.id, icon: entry.icon, name: this.labelOf(entry), make, standsByItself: entry.standsByItself };
  }

  protected spotOf(entry: CreateEntry): string {
    return spotKeyOf('dock', entry.id);
  }

  protected openKindOf(entry: CreateEntry): void {
    this.openId.set(entry.id);
  }

  protected closeKind(): void {
    this.openId.set(null);
  }

  /**
   * Takes a thing up from a click, or from Enter or Space on its tile, to be put down by the next
   * press on the table, or made at once where the table finds its place by itself: once for a double
   * click, whose second press would make another. A click that ends a carry is the carry's own, and
   * takes nothing up.
   */
  protected take(entry: CreateEntry, event: MouseEvent): void {
    if (this.carriedJustNow) {
      this.carriedJustNow = false;
      return;
    }
    if (entry.id === SHELVED_TILE) {
      // A double click would put away the shelf its first press brought out.
      if (event.detail > 1) return;
      this.placing.disarm();
      this.panels.press('tableShelf');
      this.taken.emit();
      return;
    }
    const thing = this.thingOf(entry);
    if (!thing || (thing.standsByItself && event.detail > 1)) return;
    this.placing.arm(thing, event.detail === 0 ? 'keyboard' : 'pointer');
    if (thing.standsByItself || this.placing.armed()) this.taken.emit();
  }

  /** Begins watching a press on a tile, which becomes a carry once it has moved far enough. */
  protected pressDown(entry: CreateEntry, event: PointerEvent): void {
    if (event.button !== 0) return;
    const thing = this.thingOf(entry);
    if (!thing) return;
    this.endPress();
    this.carriedJustNow = false;
    this.press = { thing, x: event.clientX, y: event.clientY, pointerId: event.pointerId };
    document.addEventListener('pointermove', this.onMove);
    document.addEventListener('pointerup', this.onUp);
    document.addEventListener('pointercancel', this.onCancel);
  }

  private readonly onMove = (event: PointerEvent): void => {
    const press = this.press;
    if (!press || event.pointerId !== press.pointerId) return;
    const moved = Math.hypot(event.clientX - press.x, event.clientY - press.y);
    if (!this.carried() && moved < PLACE_DRAG_SLOP_PX) return;
    if (!this.carried()) this.placing.disarm();
    this.carried.set({ thing: press.thing, x: event.clientX, y: event.clientY });
  };

  private readonly onUp = (event: PointerEvent): void => {
    const press = this.press;
    if (!press || event.pointerId !== press.pointerId) return;
    const wasCarried = this.carried() !== null;
    this.endPress();
    if (!wasCarried) return;
    this.carriedJustNow = true;
    if (isOverTable(event.clientX, event.clientY)) this.placing.place(press.thing, event.pageX, event.pageY);
  };

  private readonly onCancel = (): void => this.endPress();

  private endPress(): void {
    this.press = null;
    this.carried.set(null);
    document.removeEventListener('pointermove', this.onMove);
    document.removeEventListener('pointerup', this.onUp);
    document.removeEventListener('pointercancel', this.onCancel);
  }
}

/** Whether a place on the screen has the table under it, and nothing drawn over the table there. */
export function isOverTable(clientX: number, clientY: number): boolean {
  return document.elementFromPoint(clientX, clientY)?.closest('game-table') != null;
}
