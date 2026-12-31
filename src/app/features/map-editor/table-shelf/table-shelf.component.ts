import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ModelPreviews } from '@axe/application/tabletop/model-previews';
import { PlacingService } from '@axe/application/tabletop/placing.service';
import { TableGroundPointService } from '@axe/application/tabletop/table-ground-point.service';
import { TableSetDownService } from '@axe/application/tabletop/table-set-down.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { MobileLayoutService } from '@axe/application/ui/mobile-layout.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { isTypingTarget } from '@axe/core/input/typing-target';
import type { ThingInHand } from '@axe/domain/map-editor/thing-catalogue';
import type { MapSpot } from '@axe/domain/map-editor/thing-hands';
import { MapEditorShelfComponent } from '@axe/features/map-editor/editor/map-editor-shelf.component';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { MapEditorThings } from '@axe/features/map-editor/editor/map-editor-things';
import { TableShelfLaying } from '@axe/features/map-editor/table-shelf/table-shelf-laying';
import { TableToolPress } from '@axe/features/tabletop/game-table/table-tool-press';
import { TranslocoModule } from '@jsverse/transloco';

/** How far a pointer goes, in pixels, before what it took off the shelf is carried rather than chosen. */
const CARRIED_PX = 6;
/** How far a notch of the wheel turns what is held, in degrees, and how much larger or smaller it makes it with Shift. */
const WHEEL_TURN_DEG = 15;
const WHEEL_SIZE_BY = 1.1;
/** The keys that turn what is held, and how far, in degrees clockwise. */
const TURNS: Readonly<Record<string, number>> = { '[': -15, ']': 15, '{': -45, '}': 45 };

/**
 * The shelf of the map editor beside the table itself: what is dragged off it, or chosen on it, is set down on the
 * table where it is pressed. While the hand is empty the table is worked as it always is.
 */
@Component({
  selector: 'table-shelf',
  templateUrl: './table-shelf.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MapEditorShelfComponent, TranslocoModule],
  providers: [MapEditorState, MapEditorThings, ModelPreviews, TableShelfLaying],
  host: { class: 'flex h-full min-h-0 flex-col gap-2 p-2 text-[12px]' },
})
export class TableShelfComponent {
  protected readonly things = inject(MapEditorThings);
  protected readonly laying = inject(TableShelfLaying);
  protected readonly viewport = inject(ViewportService);
  private readonly groundPoint = inject(TableGroundPointService);
  private readonly t = inject(TRANSLATE_FN);

  protected readonly isHolding = computed(() => this.things.inHand() !== null);
  /** What stops the pointer carrying a thing off the shelf being followed. */
  private carrying: AbortController | null = null;
  private readonly presses = new TableToolPress({
    begin: (event) => this.begin(event),
    goOn: (event) => this.goOn(event),
    end: (event) => this.end(event),
    cancel: () => {
      this.things.callOffStroke();
      this.things.bring(null);
    },
  });

  /** Whether the shelf fills a phone's screen, and gives way to the table once a thing is chosen on it. */
  protected readonly givesWay = inject(MobileLayoutService).isActive;
  private readonly placing = inject(PlacingService);
  private readonly table = inject(TableSetDownService);
  private readonly tabletop = inject(TabletopService);

  constructor() {
    const panel = inject(PanelService);
    effect(() => {
      const thing = this.givesWay() ? this.things.inHand() : null;
      if (!thing) return;
      untracked(() => {
        this.putAway();
        this.handOver(thing);
        panel.close();
      });
    });
    queueMicrotask(() => (panel.title = this.t('feature.mapEditor.tableShelf.title')));
    // What is on the table shows nothing of itself under a hand that is about to set something down on it.
    const keepFromPieces = (event: MouseEvent) => {
      if (event.buttons === 0 && TableToolPress.isOnTable(event)) event.stopPropagation();
    };
    const onHover = (event: PointerEvent) => {
      this.hover(event);
      keepFromPieces(event);
    };
    const onWheel = (event: WheelEvent) => this.turnByWheel(event);
    const onKey = (event: KeyboardEvent) => this.turnByKey(event);
    effect((onCleanup) => {
      if (!this.isHolding() || this.givesWay()) return;
      untracked(() => this.laying.readTable());
      const stop = this.presses.listen();
      window.addEventListener('pointermove', onHover, true);
      window.addEventListener('mousemove', keepFromPieces, true);
      window.addEventListener('wheel', onWheel, { capture: true, passive: false });
      document.addEventListener('keydown', onKey, true);
      onCleanup(() => {
        stop();
        window.removeEventListener('pointermove', onHover, true);
        window.removeEventListener('mousemove', keepFromPieces, true);
        window.removeEventListener('wheel', onWheel, { capture: true });
        document.removeEventListener('keydown', onKey, true);
      });
    });
    inject(DestroyRef).onDestroy(() => this.carrying?.abort());
  }

  protected putAway(): void {
    this.things.hold(null);
  }

  /** Has the table hold a thing ready, to be set down with each press on it until it is let go of. */
  private handOver(thing: ThingInHand): void {
    const locked = this.laying.holdsDown();
    const held = { ...thing, look: { ...thing.look, locked } };
    const { table, tabletop } = this;
    this.placing.arm({
      id: `shelf-${held.look.name}`,
      icon: 'terrain',
      name: held.look.name,
      staysHeld: true,
      make: ({ x, y }) => {
        const { gridSize } = tabletop.currentTable;
        if (gridSize > 0) void table.setDownAt(held, { x: x / gridSize, y: y / gridSize });
      },
    });
  }

  /** A press on the table with something in hand: it shows where the thing would stand, or begins laying along the way. */
  private begin(event: PointerEvent): boolean {
    if (!this.laying.readTable()) return false;
    const at = this.spotUnder(event);
    if (!at) return false;
    this.things.bring(at, event.altKey);
    const how = this.things.laying();
    if (how !== 'one') this.things.beginStroke(at, event.altKey && how === 'strew');
    return true;
  }

  /** Where a pointer is on the table, on the storey seen there, which the hand works on from then. */
  private spotUnder(event: PointerEvent): MapSpot | null {
    const at = this.groundPoint.seenAt(event.clientX, event.clientY);
    // What is laid along the way of the hand is all of the storey it was begun on.
    if (at && !this.things.isLaying()) this.laying.goToStorey(at.storey);
    return at;
  }

  private goOn(event: PointerEvent): void {
    const at = this.spotUnder(event);
    this.things.bring(at, event.altKey);
    if (at && this.things.laying() !== 'one') this.things.strokeTo(at);
  }

  private end(event: PointerEvent): void {
    if (this.things.laying() === 'one') this.things.setDown();
    else this.things.endStroke();
    // A finger leaves nothing over the table once it is lifted, for the thing to be shown under.
    if (event.pointerType === 'touch') this.things.bring(null);
    void this.laying.lay();
  }

  /** Shows what is in hand where the pointer is over the table, between presses. */
  private hover(event: PointerEvent): void {
    if (this.presses.isDown || this.carrying || event.pointerType === 'touch') return;
    const at = TableToolPress.isOnTable(event) ? this.spotUnder(event) : null;
    this.things.bring(at, event.altKey);
  }

  private turnByWheel(event: WheelEvent): void {
    if (event.ctrlKey || event.metaKey || !TableToolPress.isOnTable(event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    // With Shift a wheel is told across by some and down by others.
    const by = event.deltaY < 0 || event.deltaX < 0 ? -1 : 1;
    if (event.shiftKey) this.things.resize(by < 0 ? WHEEL_SIZE_BY : 1 / WHEEL_SIZE_BY);
    else this.things.turn(by * WHEEL_TURN_DEG);
  }

  private turnByKey(event: KeyboardEvent): void {
    if (event.isComposing || isTypingTarget(event.target) || event.ctrlKey || event.metaKey) return;
    const turn = TURNS[event.key];
    if (!turn && event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    if (turn) this.things.turn(turn);
    else this.putAway();
  }

  /**
   * Follows a pointer that took a thing off the shelf until it is let go: carried over the table, the thing is set
   * down there and the hand is empty again; let go where it was pressed, it stays in hand.
   */
  protected carry(press: PointerEvent): void {
    this.carrying?.abort();
    const ends = new AbortController();
    this.carrying = ends;
    let isCarried = false;
    const heard = (event: PointerEvent) => {
      if (event.pointerId !== press.pointerId) return;
      isCarried ||= Math.hypot(event.clientX - press.clientX, event.clientY - press.clientY) > CARRIED_PX;
      if (isCarried) {
        const over = document.elementFromPoint(event.clientX, event.clientY)?.closest('#app-table-layer');
        this.things.bring(over ? this.spotUnder(event) : null, event.altKey);
      }
      if (event.type === 'pointermove') return;
      ends.abort();
      this.carrying = null;
      if (!isCarried) return;
      if (event.type === 'pointerup' && this.things.setDown()) void this.laying.lay();
      this.things.hold(null);
    };
    for (const type of ['pointermove', 'pointerup', 'pointercancel'] as const) {
      document.addEventListener(type, heard, { signal: ends.signal });
    }
  }
}
