import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { StagePlanService } from '@axe/application/stage-plan/stage-plan.service';
import { WIDGET_STAGE } from '@axe/application/ui/widget-place';
import { StageRunnerService } from '@axe/features/stage-plan/stage-runner.service';
import { STAGE_PLAIN, STAGE_SOLID } from '@axe/features/stage-plan/stage-styles';
import { stageTime } from '@axe/features/stage-plan/stage-time';
import { AnchoredPopover } from '@axe/ui/anchored-popover';
import { DraggableDirective } from '@axe/ui/directives/draggable.directive';
import { type WidgetFallback, WidgetPlaceDirective } from '@axe/ui/directives/widget-place.directive';
import { Z_TABLE_BANDS } from '@axe/ui/z-layers';
import { TranslocoModule } from '@jsverse/transloco';

/** How far down from the top of the range it stands until it is moved, clear of the toolbar there. */
const BELOW_TOP = 64;
/** The seconds from which on the time left is told as nearly up. */
const NEARLY_UP = 60;

const topMiddle: WidgetFallback = (element, range) => ({
  left: range.left + Math.max(8, (range.width - element.offsetWidth) / 2),
  top: range.top + BELOW_TOP,
});

/**
 * Where the session stands in its plan, on every screen: the step at hand and how much is left of it. The game master
 * goes on to the next from here, stops the clock or gives more time; those who play draw apart to talk while they may.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'stage-band',
  templateUrl: './stage-band.component.html',
  imports: [DraggableDirective, TranslocoModule, WidgetPlaceDirective],
})
export class StageBandComponent {
  protected readonly stages = inject(StagePlanService);
  private readonly runner = inject(StageRunnerService);
  private readonly talkButton = viewChild<ElementRef<HTMLElement>>('opener');
  private readonly talkList = viewChild<ElementRef<HTMLElement>>('choices');

  protected readonly zIndex = Z_TABLE_BANDS;
  protected readonly widgetName = WIDGET_STAGE;
  protected readonly fallback = topMiddle;
  protected readonly plain = STAGE_PLAIN;
  protected readonly solid = STAGE_SOLID;

  protected readonly time = computed(() => {
    const seconds = this.stages.secondsLeft();
    return seconds === null ? null : { told: stageTime(seconds), isUp: seconds <= 0, isNearly: seconds <= NEARLY_UP };
  });
  protected readonly isPaused = computed(() => this.stages.plan()?.isPaused === true);
  /** Those picked to talk with, by user id. */
  protected readonly picked = signal<ReadonlySet<string>>(new Set());

  private readonly choice = new AnchoredPopover(
    () => this.talkButton()!.nativeElement,
    () => this.talkList()?.nativeElement ?? null,
    { width: 240, minHeight: 120, align: 'center' }
  );
  protected readonly isChoosing = this.choice.isOpen;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.choice.destroy());
  }

  protected goOn(): void {
    const next = this.stages.next();
    if (next) void this.runner.begin(next);
    else this.stages.end();
  }

  protected choose(): void {
    this.picked.set(new Set());
    this.choice.toggle();
  }

  protected toggle(userId: string): void {
    const picked = new Set(this.picked());
    if (!picked.delete(userId)) picked.add(userId);
    this.picked.set(picked);
  }

  protected talk(): void {
    this.choice.close();
    this.stages.talkWith([...this.picked()]);
  }
}
