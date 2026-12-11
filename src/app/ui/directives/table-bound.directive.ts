import {
  afterNextRender,
  DestroyRef,
  Directive,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  untracked,
} from '@angular/core';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { WidgetLayoutService, type WidgetSpot } from '@axe/application/ui/widget-layout.service';
import { keepOffDockedColumns, writtenSpot } from '@axe/application/ui/widget-place';
import { keptAcross, keptDown } from '@axe/domain/ui/panel-dock';
import { DraggableDirective } from '@axe/ui/directives/draggable.directive';
import { ToolDockDirective } from '@axe/ui/directives/tool-dock.directive';
import { TableToolSpread } from '@axe/ui/table-tool-spread';
import { markPutByHand } from '@axe/ui/tool-spread-marks';

/** How far in from the panels docked at the table's edges a thing drawn in from them stands, in px. */
const PULLED_GAP_PX = 8;

/**
 * Keeps a thing dragged about over the table, such as a toolbar or the hand of cards, to the table's
 * part of the screen while panels are docked at its edges: dragged, it stops at their edge.
 *
 * Asked to pull it as well, it draws the thing in from panels docked over where it stands, and puts
 * it back there once they are gone, unless something has moved it from where it was drawn in the
 * meantime, as a hand dragging it does. Only the drawing is moved: what the thing keeps of where it
 * was put is its own. A thing docked at an edge of the screen (see `ToolDockDirective`), or being
 * carried to be, is drawn where docking says, and left alone here.
 *
 * Where a hand moves a thing docked by a name to is written down under that name in this browser
 * (see `WidgetLayoutService`), for the thing to be put there as it opens next time, which it reads
 * for itself. A thing it pulls is marked as standing where a hand put it (see `markPutByHand`) while
 * it stands where it was put, only once a hand has put it there, now or before under its name: until
 * then it stands where it was first put, and makes way for the other tools.
 */
@Directive({ selector: '[appTableBound]', host: { 'data-table-fit': '' } })
export class TableBoundDirective {
  private readonly dock = inject(PanelDockService);
  private readonly injector = inject(Injector);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly draggable = inject(DraggableDirective, { self: true, optional: true });
  private readonly toolDock = inject(ToolDockDirective, { self: true, optional: true });
  private readonly layout = inject(WidgetLayoutService);

  /** Whether the thing is drawn in from docked panels as they come, and put back as they go. */
  readonly pulls = input(false, { alias: 'tableBound.pulls' });

  private stood: WidgetSpot | null = null;
  private drawnAt: WidgetSpot | null = null;
  private heldAt: WidgetSpot | null = null;
  /**
   * Whether a hand has put the thing where it is put: dragged there now, or before in this browser,
   * where it was written down under its name.
   */
  private putByHand = false;

  constructor() {
    const spread = inject(TableToolSpread).register(this.element);
    inject(DestroyRef).onDestroy(spread);
    this.draggable?.onstart.subscribe(() => (this.heldAt = writtenSpot(this.element)));
    this.draggable?.onmove.subscribe(() => {
      if (!this.toolDock?.docking()) keepOffDockedColumns(this.element, this.dock);
    });
    this.draggable?.onend.subscribe(() => this.rememberDrop());
    this.draggable?.oncancel.subscribe(() => this.rememberDrop());
    effect((onCleanup) => {
      this.dock.columns();
      if (!this.pulls() || this.toolDock?.placesItself()) return;
      const pending = afterNextRender(() => untracked(() => this.pull()), { injector: this.injector });
      onCleanup(() => pending.destroy());
    });
  }

  private pull(): void {
    const name = this.toolDock?.toolName();
    if (name && this.layout.spotOf(name)) this.putByHand = true;
    const now = writtenSpot(this.element);
    if (!sameSpot(now, this.drawnAt)) this.stood = null;
    if (this.dock.docked()) {
      this.stood ??= now;
      if (!this.stood) return;
      const range = this.dock.tableRange();
      const left = keptAcross(this.stood.left, this.element.offsetWidth, range, PULLED_GAP_PX);
      const top = keptDown(this.stood.top, this.element.offsetHeight, range, PULLED_GAP_PX);
      this.draw({ left, top });
      this.drawnAt = writtenSpot(this.element);
      markPutByHand(this.element, this.putByHand && left === this.stood.left && top === this.stood.top);
      return;
    }
    const stood = this.stood;
    this.stood = null;
    this.drawnAt = null;
    if (stood) this.draw(stood);
    markPutByHand(this.element, this.putByHand);
  }

  /**
   * Writes down where a drag let go of or gave up left the thing, once all that answers the drag has
   * drawn it, as a toolbar fitted back to where it was put is, and takes it as put there by a hand:
   * nothing where it stands where it was taken hold of, as a press that moved it nowhere leaves it,
   * nor where it is docked or let go of to be, which is not where it floats.
   */
  private rememberDrop(): void {
    const held = this.heldAt;
    this.heldAt = null;
    const name = this.toolDock?.toolName();
    if (this.toolDock?.standsDocked()) return;
    queueMicrotask(() => {
      if (this.toolDock?.standsDocked()) return;
      const now = writtenSpot(this.element);
      if (!now || sameSpot(now, held)) return;
      if (name) this.layout.remember(name, now);
      this.putByHand = true;
      if (this.pulls()) markPutByHand(this.element, true);
    });
  }

  private draw(spot: WidgetSpot): void {
    this.element.style.left = `${spot.left}px`;
    this.element.style.top = `${spot.top}px`;
  }
}

function sameSpot(a: WidgetSpot | null, b: WidgetSpot | null): boolean {
  return a !== null && b !== null && a.left === b.left && a.top === b.top;
}
