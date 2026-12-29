import { ChangeDetectionStrategy, Component, DestroyRef, type ElementRef, inject, viewChild } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { SafetyService } from '@axe/application/safety/safety.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { WIDGET_SAFETY } from '@axe/application/ui/widget-place';
import { SAFETY_SIGNALS, type SafetySignal } from '@axe/core/event/domain-events';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { AnchoredPopover } from '@axe/ui/anchored-popover';
import { DraggableDirective } from '@axe/ui/directives/draggable.directive';
import { type WidgetFallback, WidgetPlaceDirective } from '@axe/ui/directives/widget-place.directive';
import { Z_SAFETY_BUTTON } from '@axe/ui/z-layers';
import { TranslocoModule } from '@jsverse/transloco';

const EDGE_GAP = 12;
/** How far in from the right edge it stands on a wide screen, clear of the dock of things to place. */
const BESIDE_DOCK = 164;
/** The narrowest range counted as a wide screen, where the foot of the table is clear. */
const WIDE = 720;
/** How far down a narrow range it stands, as a share of its height: clear of the bars at the top and the foot. */
const DOWN = 0.42;

/** Where it stands until somebody moves it: at the foot of a wide screen, and at the right edge of a narrow one. */
const standing: WidgetFallback = (element, range) =>
  range.width >= WIDE
    ? {
        left: range.right - element.offsetWidth - BESIDE_DOCK,
        top: range.bottom - element.offsetHeight - EDGE_GAP,
      }
    : { left: range.right - element.offsetWidth - EDGE_GAP, top: range.top + (range.bottom - range.top) * DOWN };

/**
 * The button that stands over everything while the room uses the safety signal, to be moved but not hidden, so that
 * nobody has to look for it. A press opens the three signals, and one more gives one.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'safety-button',
  templateUrl: './safety-button.component.html',
  imports: [DraggableDirective, TranslocoModule, WidgetPlaceDirective],
})
export class SafetyButtonComponent {
  protected readonly safety = inject(SafetyService);
  private readonly panels = inject(RoomPanelService);
  private readonly snackbar = inject(SnackbarService);
  private readonly t = inject(TRANSLATE_FN);

  protected readonly zIndex = Z_SAFETY_BUTTON;
  protected readonly widgetName = WIDGET_SAFETY;
  protected readonly fallback = standing;
  protected readonly signals = SAFETY_SIGNALS;
  private readonly buttonRef = viewChild.required<ElementRef<HTMLElement>>('button');
  private readonly choiceRef = viewChild.required<ElementRef<HTMLElement>>('choice');
  private readonly choice = new AnchoredPopover(
    () => this.buttonRef().nativeElement,
    () => this.choiceRef().nativeElement,
    { width: 232, minHeight: 120, align: 'end', prefer: 'up' }
  );
  protected readonly isOpen = this.choice.isOpen;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.choice.destroy());
  }

  protected toggle(): void {
    this.choice.toggle();
  }

  protected give(given: SafetySignal): void {
    this.choice.close();
    if (!this.safety.give(given)) this.snackbar.show(this.t('feature.safety.wait'));
  }

  protected resume(): void {
    this.choice.close();
    this.safety.resume();
  }

  protected showLines(): void {
    this.choice.close();
    this.panels.show('safety');
  }
}
