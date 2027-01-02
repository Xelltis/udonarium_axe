import { ChangeDetectionStrategy, Component, DestroyRef, type ElementRef, inject, viewChild } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { SafetyService } from '@axe/application/safety/safety.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { WIDGET_SAFETY } from '@axe/application/ui/widget-place';
import { SAFETY_SIGNALS, type SafetySignal } from '@axe/core/event/domain-events';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { SIGNAL_LOOKS, STOPPED_LOOK } from '@axe/features/safety/safety-looks';
import { SafetyMarkComponent } from '@axe/features/safety/safety-mark/safety-mark.component';
import { AnchoredPopover } from '@axe/ui/anchored-popover';
import { DraggableDirective } from '@axe/ui/directives/draggable.directive';
import { type WidgetFallback, WidgetPlaceDirective } from '@axe/ui/directives/widget-place.directive';
import { Z_SAFETY_BUTTON } from '@axe/ui/z-layers';
import { TranslocoModule } from '@jsverse/transloco';

const EDGE_GAP = 8;
/** How far up from the foot of the table it stands, clear of the switch of the ways to look at it under it. */
const OVER_SWITCH = 62;
/** How far down from the top of the table the dock of things to place reaches as it stands open at its right. */
const DOCK_REACH = 756;
/** How far in from the right edge it stands where that dock leaves no room under it. */
const BESIDE_DOCK = 164;
/** The narrowest range counted as a wide screen, where the foot of the table is clear. */
const WIDE = 720;
/** How far down a narrow range it stands, as a share of its height: clear of the bars at the top and the foot. */
const DOWN = 0.42;

/** Where it stands until somebody moves it: at the foot of a wide screen, and at the right edge of a narrow one. */
export const standing: WidgetFallback = (element, range) => {
  const isWide = range.width >= WIDE;
  const top = isWide
    ? range.bottom - element.offsetHeight - OVER_SWITCH
    : range.top + (range.bottom - range.top) * DOWN;
  const right = isWide && top < range.top + DOCK_REACH ? BESIDE_DOCK : EDGE_GAP;
  return { left: range.right - element.offsetWidth - right, top };
};

/**
 * The button that stands over everything while the room uses the safety signal, to be moved but not hidden, so that
 * nobody has to look for it. A press opens the three signals, and one more gives one. While the table is stopped it
 * says so itself, with the way to go on beside it for whoever may have the table do so.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'safety-button',
  templateUrl: './safety-button.component.html',
  imports: [DraggableDirective, SafetyMarkComponent, TranslocoModule, WidgetPlaceDirective],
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
  protected readonly looks = SIGNAL_LOOKS;
  protected readonly stoppedLook = STOPPED_LOOK;
  private readonly plateRef = viewChild.required<ElementRef<HTMLElement>>('plate');
  private readonly choiceRef = viewChild.required<ElementRef<HTMLElement>>('choice');
  private readonly choice = new AnchoredPopover(
    () => this.plateRef().nativeElement,
    () => this.choiceRef().nativeElement,
    { width: 312, minHeight: 120, align: 'end', prefer: 'up' }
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
