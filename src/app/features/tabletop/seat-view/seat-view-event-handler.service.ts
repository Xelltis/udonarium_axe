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
import { SeatViewChoice, SeenView, showsAlike } from '@axe/domain/tabletop/seat-view';
import { seatViewNameKey, summarizeTopDownLook } from '@axe/features/tabletop/seat-view/seat-view-names';

/** How long a notice that the table is seen another way stays, long enough to read and answer. */
export const SEAT_VIEW_NOTICE_MS = 10_000;

/**
 * How long the way this seat is shown the table has to hold still before it is told of, so that a run of
 * changes, as the master trying the choices one after another or a room arriving, is told once, as it ends.
 */
export const SEAT_VIEW_SETTLE_MS = 1_000;

/** How a table was seen, and what the seat had said of how it looks at one then. */
interface Known {
  readonly seen: SeenView;
  readonly choice: SeatViewChoice;
}

/**
 * Whether the table is seen another way with nothing said by the seat, which leaves what is recommended to
 * have changed it: the view, or a look that is the table's. A table that no longer says how it is shown
 * leaves a seat that went by that to its own look, which is no news to it.
 */
function changedByRecommendation(before: Known, now: Known): boolean {
  if (before.choice !== now.choice || showsAlike(before.seen, now.seen)) return false;
  return isTurned(before.seen, now.seen) || now.seen.follows || now.seen.lookFollows;
}

/** Whether a table is seen by another view, and not by another look alone. */
function isTurned(before: SeenView, now: SeenView): boolean {
  return before.view !== now.view || before.isometric !== now.isometric;
}

/** A notice on screen now: which one it is, until when it stays, and how the table was seen before it. */
interface Shown {
  readonly snackbarId: number;
  readonly until: number;
  readonly before: Known;
}

/**
 * Tells this seat, at the bottom of the screen, why the table is seen another way when what is recommended
 * changed it, and offers the way it was seen before.
 *
 * It tells only of a change this seat made neither by anything it set nor by writing the recommendation
 * itself, whichever part of the recommendation it goes by. Nothing is told while there is nothing to see it by: an overlay for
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

  /** How this seat was last known to see the table, or null before the start has settled. */
  private known: Known | null = null;
  /** Whether a change may have come that has not been looked at yet. */
  private due = false;
  private shown: Shown | null = null;
  private readonly tellSoon = debounce(() => this.tell(), SEAT_VIEW_SETTLE_MS);

  constructor() {
    effect(() => {
      this.seatView.seen();
      this.seatView.choice();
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
    const now: Known = { seen: this.seatView.seen(), choice: this.seatView.choice() };
    if (before !== null && changedByRecommendation(before, now) && !this.seatView.recommendedHere()) {
      const current = this.snackbar.current();
      if (current !== null && current.id !== this.shown?.snackbarId) return;
      this.show(before, now);
    }
    this.known = now;
    this.due = false;
  }

  private show(before: Known, now: Known): void {
    const turned = isTurned(before.seen, now.seen);
    const message = turned
      ? this.t('feature.tabletop.seatView.turnedNotice', {
          view: this.t(seatViewNameKey(this.seatView.recommendation())),
        })
      : this.t('feature.tabletop.seatView.lookNotice', {
          look: summarizeTopDownLook(now.seen.look, this.t, this.language.currentLang()),
        });
    const label = turned
      ? this.t('feature.tabletop.seatView.turnBack', { view: this.t(seatViewNameKey(before.seen)) })
      : this.t('feature.tabletop.seatView.lookBack');
    const action = {
      label,
      run: () => {
        const held = this.seatView.choice();
        if (held.chosen !== now.choice.chosen || held.whereFlat !== now.choice.whereFlat) return;
        if (turned) this.seatView.keep(before.seen);
        else this.seatView.keepLook(before.seen);
      },
    };
    this.snackbar.show(message, { action, ms: SEAT_VIEW_NOTICE_MS });
    const current = this.snackbar.current();
    this.shown = current ? { snackbarId: current.id, until: Date.now() + SEAT_VIEW_NOTICE_MS, before } : null;
  }
}
