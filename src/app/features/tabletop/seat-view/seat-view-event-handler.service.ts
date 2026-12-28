import { DestroyRef, effect, inject, Injectable, untracked } from '@angular/core';
import { LanguageService } from '@axe/application/i18n/language.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ReplayStateService } from '@axe/application/replay/replay-state.service';
import { SeatViewService } from '@axe/application/tabletop/seat-view.service';
import { TopDownLookService } from '@axe/application/tabletop/top-down-look.service';
import { OverlayModeService } from '@axe/application/ui/overlay-mode.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { StartupLoadingService } from '@axe/application/ui/startup-loading.service';
import { ObjectSynchronizer } from '@axe/core/sync/object-synchronizer';
import { debounce } from '@axe/core/util/debounce';
import { SeenView, showsAlike } from '@axe/domain/tabletop/seat-view';
import { seatViewNameKey, summarizeTopDownLook } from '@axe/features/tabletop/seat-view/seat-view-names';

/** How long a notice that the table is seen another way stays, long enough to read and answer. */
export const SEAT_VIEW_NOTICE_MS = 10_000;

/**
 * How long the way this seat is shown the table has to hold still before it is told of, so that a run of
 * changes, as the master trying the choices one after another or a room arriving, is told once, as it ends.
 */
export const SEAT_VIEW_SETTLE_MS = 1_000;

/** Whether what is recommended, which the seat went by and still does, has the table seen another way. */
function changedByRecommendation(before: SeenView, now: SeenView): boolean {
  const went = before.follows && now.follows;
  const lookWent = before.lookFollows && now.lookFollows && before.view === now.view;
  return (went || lookWent) && !showsAlike(before, now);
}

/** A notice on screen now: which one it is, until when it stays, and the way the table was seen before it. */
interface Shown {
  readonly snackbarId: number;
  readonly until: number;
  readonly before: SeenView;
}

/**
 * Tells this seat, at the bottom of the screen, why the table is seen another way when what is recommended
 * changed it, and offers the way it was seen before.
 *
 * It tells only a seat that goes by what is recommended, the view or the look from straight above alone, of
 * a change it made neither by its own choice nor by writing the recommendation itself. Nothing is told while there is nothing to see it by: an overlay for
 * streaming, a recording played back, the start still loading or the room still arriving, or a view through
 * or after a piece; what is due is told once that is over. No notice takes the place of another at the
 * bottom of the screen: it is told once that one goes, and told again where a newer one took its place
 * before its time.
 */
@Injectable({ providedIn: 'root' })
export class SeatViewEventHandlerService {
  private readonly seatView = inject(SeatViewService);
  private readonly topDownLook = inject(TopDownLookService);
  private readonly snackbar = inject(SnackbarService);
  private readonly overlay = inject(OverlayModeService);
  private readonly replay = inject(ReplayStateService);
  private readonly startup = inject(StartupLoadingService);
  private readonly synchronizer = inject(ObjectSynchronizer);
  private readonly language = inject(LanguageService);
  private readonly t = inject(TRANSLATE_FN);

  /** The way this seat was last known to see the table by, or null before the start has settled. */
  private known: SeenView | null = null;
  /** Whether a change may have come that has not been looked at yet. */
  private due = false;
  private shown: Shown | null = null;
  private readonly tellSoon = debounce(() => this.tell(), SEAT_VIEW_SETTLE_MS);

  constructor() {
    effect(() => {
      this.seatView.seen();
      untracked(() => {
        this.due = true;
        this.tellSoon();
      });
    });
    effect(() => {
      this.overlay.active();
      this.replay.isOpen();
      this.startup.finished();
      this.topDownLook.throughPiece();
      const current = this.snackbar.current();
      untracked(() => this.noticeChanged(current?.id ?? null));
    });
    inject(DestroyRef).onDestroy(() => this.tellSoon.cancel());
  }

  /**
   * Takes note of what is at the bottom of the screen now: a notice of this seat's that a newer one took the
   * place of before its time is due to be told again, and anything due is told once the way is clear.
   */
  private noticeChanged(current: number | null): void {
    const shown = this.shown;
    if (shown && current !== shown.snackbarId) {
      this.shown = null;
      if (current !== null && Date.now() < shown.until) {
        this.known = shown.before;
        this.due = true;
      }
    }
    if (this.due) this.tellSoon();
  }

  /** Whether the table is in front of this seat as it chose or was recommended to see it, all of it there. */
  private get settled(): boolean {
    return (
      !this.overlay.active() && !this.replay.isOpen() && this.startup.finished() && !this.topDownLook.throughPiece()
    );
  }

  private tell(): void {
    if (!this.due || !this.settled) return;
    if (0 < this.synchronizer.pendingCount) {
      this.tellSoon();
      return;
    }
    const before = this.known;
    const now = this.seatView.seen();
    if (before !== null && changedByRecommendation(before, now) && !this.seatView.recommendedHere()) {
      const current = this.snackbar.current();
      if (current !== null && current.id !== this.shown?.snackbarId) return;
      this.show(before, now);
    }
    this.known = now;
    this.due = false;
  }

  private show(before: SeenView, now: SeenView): void {
    const [was, is] = [this.t(seatViewNameKey(before)), this.t(seatViewNameKey(now))];
    const turned = was !== is;
    const message = turned
      ? this.t('feature.tabletop.seatView.turnedNotice', { view: is })
      : this.t('feature.tabletop.seatView.lookNotice', {
          look: summarizeTopDownLook(now.look, this.t, this.language.currentLang()),
        });
    const label = turned
      ? this.t('feature.tabletop.seatView.turnBack', { view: was })
      : this.t('feature.tabletop.seatView.lookBack');
    const action = {
      label,
      run: () => {
        const seen = this.seatView.seen();
        if (!seen.follows && !seen.lookFollows) return;
        if (turned) this.seatView.keep(before);
        else this.seatView.keepLook(before);
      },
    };
    this.snackbar.show(message, { action, ms: SEAT_VIEW_NOTICE_MS });
    const current = this.snackbar.current();
    this.shown = current ? { snackbarId: current.id, until: Date.now() + SEAT_VIEW_NOTICE_MS, before } : null;
  }
}
