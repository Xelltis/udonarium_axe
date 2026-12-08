import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  viewChild,
} from '@angular/core';
import { PlacingService } from '@axe/application/tabletop/placing.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { tableRangeCentre } from '@axe/domain/ui/panel-dock';
import { isOverTable, PLACE_DRAG_SLOP_PX } from '@axe/features/tabletop/place-dock/place-tiles.component';
import { Z_TABLE_BANDS } from '@axe/ui/z-layers';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The band that stands at the foot of the screen while a thing is held ready to be placed, and the
 * press on the table that puts it down.
 *
 * The table goes on answering every press as it always does, so the view can still be turned and
 * moved to find the spot: a press that ends where it began, on the table, is what puts the thing
 * down, once the table has done with it. The band offers the middle of the table's part of the
 * screen for whoever has no pointer to press with, and a way out; Escape is the same way out.
 */
@Component({
  selector: 'place-band',
  templateUrl: './place-band.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoModule],
})
export class PlaceBandComponent {
  protected readonly placing = inject(PlacingService);
  private readonly dock = inject(PanelDockService);
  protected readonly zIndex = Z_TABLE_BANDS;

  private readonly centerRef = viewChild<ElementRef<HTMLButtonElement>>('center');
  private pressed: { x: number; y: number; pointerId: number } | null = null;

  constructor() {
    document.addEventListener('pointerdown', this.onDown, true);
    document.addEventListener('pointerup', this.onUp, true);
    document.addEventListener('keydown', this.onKey, true);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('pointerdown', this.onDown, true);
      document.removeEventListener('pointerup', this.onUp, true);
      document.removeEventListener('keydown', this.onKey, true);
    });
    // Taken up from the keyboard, the thing is put down from the keyboard: the focus goes to the
    // button that does it.
    afterNextRender(() => {
      if (this.placing.armedBy() === 'keyboard') this.centerRef()?.nativeElement.focus();
    });
  }

  /** Puts the thing down under the middle of the table's part of the screen. */
  protected putInTheMiddle(): void {
    const middle = tableRangeCentre(this.dock.tableRange());
    this.placing.putDown(middle.x, middle.y);
  }

  private readonly onDown = (event: PointerEvent): void => {
    this.pressed =
      event.button === 0 && isOverTable(event.clientX, event.clientY)
        ? { x: event.clientX, y: event.clientY, pointerId: event.pointerId }
        : null;
  };

  private readonly onUp = (event: PointerEvent): void => {
    const pressed = this.pressed;
    this.pressed = null;
    if (!pressed || pressed.pointerId !== event.pointerId) return;
    if (Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) >= PLACE_DRAG_SLOP_PX) return;
    const { pageX, pageY } = event;
    // After the table has taken the press for its own, so that what it does on a press, such as
    // letting go of what was picked out, does not undo the picking out of what is made.
    setTimeout(() => this.placing.putDown(pageX, pageY));
  };

  private readonly onKey = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || event.isComposing) return;
    event.stopPropagation();
    this.placing.disarm();
  };
}
