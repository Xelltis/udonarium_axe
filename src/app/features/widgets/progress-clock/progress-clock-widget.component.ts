import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ProgressClockService } from '@axe/application/progress-clock/progress-clock.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { MobileLayoutService } from '@axe/application/ui/mobile-layout.service';
import { WIDGET_PROGRESS_CLOCKS } from '@axe/application/ui/widget-place';
import {
  clockSegmentPaths,
  MAX_CLOCK_SEGMENTS,
  MIN_CLOCK_SEGMENTS,
  type ProgressClock,
  USUAL_CLOCK_SEGMENTS,
} from '@axe/domain/progress-clock/progress-clock';
import { progressClockLookOf } from '@axe/features/widgets/progress-clock/progress-clock-look';
import { DraggableDirective } from '@axe/ui/directives/draggable.directive';
import { TableToolDirective } from '@axe/ui/directives/table-tool.directive';
import { TextTooltipDirective } from '@axe/ui/directives/text-tooltip.directive';
import { type DockToolHead, ToolDockDirective } from '@axe/ui/directives/tool-dock.directive';
import { topLeftFallback, WidgetPlaceDirective } from '@axe/ui/directives/widget-place.directive';
import { TranslocoModule } from '@jsverse/transloco';

/** Where the widget stands until it is dragged: at the left of the table, under the menu button. */
const PROGRESS_CLOCK_SPOT = { left: 8, top: 80 } as const;

/** The box a clock is drawn in, with a rim left about the circle. */
const FACE = { size: 64, middle: 32, radius: 29 } as const;

/** One clock as it is drawn. */
interface ClockFace {
  readonly clock: ProgressClock;
  readonly name: string;
  readonly filled: number;
  readonly size: number;
  readonly isFull: boolean;
  readonly movable: boolean;
  readonly segments: readonly { readonly path: string; readonly fill: string }[];
  readonly label: string;
}

/**
 * The room's clocks of progress as a widget over the table, there while the seat has any to see: a press
 * fills a segment and a right-click empties one, for a seat that may, and the game master sets them up in it.
 * On a small screen it stands folded, as the clocks alone, until it is opened.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'progress-clock-widget',
  templateUrl: './progress-clock-widget.component.html',
  imports: [
    DraggableDirective,
    FormsModule,
    TableToolDirective,
    TextTooltipDirective,
    ToolDockDirective,
    TranslocoModule,
    WidgetPlaceDirective,
  ],
})
export class ProgressClockWidgetComponent {
  private readonly t = inject(TRANSLATE_FN);
  private readonly confirm = inject(ConfirmService);
  protected readonly clocks = inject(ProgressClockService);
  protected readonly isSmall = inject(MobileLayoutService).isActive;

  protected readonly widgetName = WIDGET_PROGRESS_CLOCKS;
  protected readonly fallback = topLeftFallback(PROGRESS_CLOCK_SPOT.left, PROGRESS_CLOCK_SPOT.top);
  /** The head it is drawn with docked, which hides it as its own close button does. */
  protected readonly dockHead: DockToolHead = {
    icon: 'data_usage',
    label: 'app.fab.progressClocks',
    hide: () => this.close(),
  };
  private readonly toolDock = viewChild(ToolDockDirective);
  protected readonly look = computed(() => progressClockLookOf(this.toolDock()?.markedSide() ?? null));
  protected readonly face = FACE;
  protected readonly usualSegments = USUAL_CLOCK_SEGMENTS;
  protected readonly minSegments = MIN_CLOCK_SEGMENTS;
  protected readonly maxSegments = MAX_CLOCK_SEGMENTS;

  protected readonly faces = computed(() => this.clocks.clocks().map((clock) => this.faceOf(clock)));
  /** Whether the game master is setting the clocks up, as with none yet there is nothing else to do. */
  private readonly settingAsked = signal(false);
  protected readonly isSetting = computed(
    () => this.clocks.canEdit() && (this.settingAsked() || this.clocks.clocks().length < 1)
  );
  protected readonly isOpen = signal(false);
  protected readonly isFolded = computed(() => this.isSmall() && !this.isOpen() && this.clocks.clocks().length > 0);

  protected readonly newName = signal('');
  protected readonly newSegments = signal(6);

  protected toggleSetting(): void {
    this.settingAsked.update((asked) => !asked);
  }

  protected add(): void {
    const name = this.newName().trim() || this.t('feature.progressClock.defaultName');
    if (this.clocks.add(name, this.newSegments())) this.newName.set('');
    this.settingAsked.set(true);
  }

  /** Empties a segment on a right-click, or a press held, in place of the browser's own menu. */
  protected moveBack(event: Event, face: ClockFace): void {
    event.preventDefault();
    event.stopPropagation();
    this.clocks.move(face.clock, -1);
  }

  /** Takes a clock out of the room once the reader has said so, as nothing brings back how far it had run. */
  protected async remove(face: ClockFace): Promise<void> {
    if (await this.confirm.askToDelete(face.name)) this.clocks.remove(face.clock);
  }

  protected close(): void {
    if (this.isSmall() && this.clocks.clocks().length > 0) this.isOpen.set(false);
    else this.clocks.toggleShown();
  }

  private faceOf(clock: ProgressClock): ClockFace {
    const { progress: filled, size, isFull, color } = clock;
    const name = clock.name || this.t('feature.progressClock.defaultName');
    return {
      clock,
      name,
      filled,
      size,
      isFull,
      movable: this.clocks.mayMove(clock),
      segments: clockSegmentPaths(size, FACE.middle, FACE.radius).map((path, index) => ({
        path,
        fill: index < filled ? color : 'var(--ui-input-bg)',
      })),
      label: this.t('feature.progressClock.label', { name, filled, segments: size }),
    };
  }
}
