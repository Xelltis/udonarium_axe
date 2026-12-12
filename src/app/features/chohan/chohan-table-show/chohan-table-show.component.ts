import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { MinigameLookService } from '@axe/application/minigame/minigame-look.service';
import { ChohanSceneFeedService } from '@axe/features/chohan/chohan-scene-feed.service';
import { ChohanStageComponent } from '@axe/features/chohan/chohan-stage/chohan-stage.component';
import { ChohanTableShowService } from '@axe/features/chohan/chohan-table-show.service';

/** How long the table stays over the play table once it has drawn, before it fades. */
export const CHOHAN_TABLE_SHOW_MS = 4000;
/** How long it takes to fade. */
const FADE_MS = 600;

/**
 * The chō-han table floated large over the middle of the play table as the cup is lifted off a throw:
 * the same scene as the panel's, with nothing about the cloth, playing the reveal and fading four
 * seconds after. It takes no pointer, so the play table is worked through it, and it stands under
 * every panel.
 */
@Component({
  selector: 'chohan-table-show',
  templateUrl: './chohan-table-show.component.html',
  imports: [ChohanStageComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'pointer-events-none absolute inset-0 z-10 flex items-center justify-center [container-type:size]' },
})
export class ChohanTableShowComponent {
  protected readonly feed = inject(ChohanSceneFeedService);
  protected readonly looks = inject(MinigameLookService);
  private readonly tableShow = inject(ChohanTableShowService);
  private readonly timers: ReturnType<typeof setTimeout>[] = [];

  /** Whether the scene has drawn, from when it is faded in. */
  protected readonly drawn = signal(false);
  /** Whether it is fading out. */
  protected readonly fading = signal(false);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stopTimers());
    effect(() => {
      this.tableShow.round();
      untracked(() => {
        this.fading.set(false);
        if (this.drawn()) this.startTimers();
      });
    });
  }

  protected onDrawn(): void {
    this.drawn.set(true);
    this.startTimers();
  }

  /** Fades the table a while after it drew, and takes it off once faded. */
  private startTimers(): void {
    this.stopTimers();
    this.timers.push(setTimeout(() => this.fading.set(true), CHOHAN_TABLE_SHOW_MS));
    this.timers.push(setTimeout(() => this.tableShow.hide(), CHOHAN_TABLE_SHOW_MS + FADE_MS));
  }

  private stopTimers(): void {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.length = 0;
  }
}
