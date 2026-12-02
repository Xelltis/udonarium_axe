import { DestroyRef, effect, inject, Injectable, untracked } from '@angular/core';
import { LanguageService } from '@axe/application/i18n/language.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ReplayPlaybackService } from '@axe/application/replay/replay-playback.service';
import { TopDownLookService } from '@axe/application/tabletop/top-down-look.service';
import { OverlayModeService } from '@axe/application/ui/overlay-mode.service';
import { SnackbarAction, SnackbarService } from '@axe/application/ui/snackbar.service';
import { StartupLoadingService } from '@axe/application/ui/startup-loading.service';
import { TopDownLookPreferenceService } from '@axe/application/ui/top-down-look-preference.service';
import { ObjectSynchronizer } from '@axe/core/sync/object-synchronizer';
import { debounce } from '@axe/core/util/debounce';
import { sameTopDownLook, TopDownLook, wordsOfTopDownLook } from '@axe/domain/tabletop/top-down-look';
import { summarizeTopDownLook } from '@axe/features/tabletop/top-down-look/top-down-look-summary';

/** How long a notice about a table's advice stays, long enough to read and answer. */
export const TOP_DOWN_NOTICE_MS = 10_000;

/**
 * How long the table in view and its advice have to hold still before either is told of, so that a
 * run of changes, as the master trying the choices one after another or a room arriving, is told
 * once, as it ends.
 */
export const TOP_DOWN_SETTLE_MS = 1_000;

/**
 * A notice about a table's advice on screen now: which one it is, until when it stays, and how to
 * have it told again.
 */
interface Shown {
  readonly snackbarId: number;
  readonly until: number;
  readonly untell: () => void;
}

/**
 * Tells this seat, at the bottom of the screen, of the look the table in view advises those who look
 * at it from straight above.
 *
 * A seat that asks each time is asked whether to follow advice it has not answered, where following
 * it would show the table otherwise; a seat that follows the advice is told when the master changes
 * it, and offered to stop. No seat is told of advice it wrote itself. Advice is told of only as it
 * may matter: when the seat comes to look straight down, as it enters the room, the table in view
 * changes or it lays its view flat, and when the advice changes. Nothing is told while there is nothing to see it by: an overlay for streaming,
 * a recording played back, the start still loading or the room still arriving, or a view through or
 * after a piece; what is due is told once that is over. A notice the seat let go by is not told
 * again for the same advice on the same table until the page is opened again, and none takes the
 * place of another notice at the bottom of the screen: it is told once that one goes, and told again where a
 * newer one took its place before its time.
 */
@Injectable({ providedIn: 'root' })
export class TopDownLookEventHandlerService {
  private readonly topDownLook = inject(TopDownLookService);
  private readonly preference = inject(TopDownLookPreferenceService);
  private readonly snackbar = inject(SnackbarService);
  private readonly overlay = inject(OverlayModeService);
  private readonly replay = inject(ReplayPlaybackService);
  private readonly startup = inject(StartupLoadingService);
  private readonly synchronizer = inject(ObjectSynchronizer);
  private readonly language = inject(LanguageService);
  private readonly t = inject(TRANSLATE_FN);

  /** The advice this seat has been asked about, by the table and the advice's words. */
  private readonly asked = new Set<string>();
  /** The advice each table was last told of with, as its words, empty for none. */
  private readonly seen = new Map<string, string>();
  /** Whether a moment worth telling of has come and not yet been told. */
  private due = false;
  private shown: Shown | null = null;
  private readonly tellSoon = debounce(() => this.tell(), TOP_DOWN_SETTLE_MS);

  constructor() {
    effect(() => {
      this.topDownLook.tableInView();
      this.topDownLook.advice();
      this.topDownLook.lookingStraightDown();
      untracked(() => {
        this.due = true;
        this.tellSoon();
      });
    });
    effect(() => {
      this.overlay.active();
      this.replay.isOpen();
      this.startup.finished();
      const current = this.snackbar.current();
      untracked(() => this.noticeChanged(current?.id ?? null));
    });
    inject(DestroyRef).onDestroy(() => this.tellSoon.cancel());
  }

  /**
   * Takes note of what is at the bottom of the screen now: a notice of this seat's that a newer one
   * took the place of before its time is due to be told again, and anything due is told once the
   * way is clear.
   */
  private noticeChanged(current: number | null): void {
    const shown = this.shown;
    if (shown && current !== shown.snackbarId) {
      this.shown = null;
      if (current !== null && Date.now() < shown.until) {
        shown.untell();
        this.due = true;
      }
    }
    if (this.due) this.tellSoon();
  }

  /**
   * Whether this seat may be told anything now: the table is in front of it, looked at straight down,
   * and the bottom of the screen is clear, or holds a notice of this seat's own about advice, which a
   * newer one takes the place of.
   */
  private mayTell(): boolean {
    const current = this.snackbar.current();
    return (
      !this.overlay.active() &&
      !this.replay.isOpen() &&
      this.startup.finished() &&
      this.topDownLook.lookingStraightDown() &&
      (current === null || current.id === this.shown?.snackbarId)
    );
  }

  private tell(): void {
    if (!this.due || !this.mayTell()) return;
    if (0 < this.synchronizer.pendingCount) {
      this.tellSoon();
      return;
    }
    this.due = false;
    const table = this.topDownLook.tableInView();
    const advice = this.topDownLook.advice();
    const words = advice ? wordsOfTopDownLook(advice) : '';
    const before = this.seen.get(table);
    this.seen.set(table, words);
    if (!advice || this.topDownLook.adviceWrittenHere()) return;
    if (this.topDownLook.asksAboutAdvice()) this.ask(table, advice, words);
    else if (before !== undefined && before !== words && this.followsAdviceThatMatters(advice)) {
      this.tellChanged(table, advice, () => this.seen.set(table, before));
    }
  }

  /**
   * Whether this seat follows the advice of the table in view and is shown something by it it would
   * not be shown by its own look.
   */
  private followsAdviceThatMatters(advice: TopDownLook): boolean {
    return this.topDownLook.followsAdvice() && !sameTopDownLook(this.preference.own(), advice);
  }

  /** Asks whether to follow a table's advice, once for the same advice on the same table. */
  private ask(table: string, advice: TopDownLook, words: string): void {
    const about = `${table} ${words}`;
    if (this.asked.has(about)) return;
    this.asked.add(about);
    const message = this.t('feature.tabletop.topDownLook.askNotice', { look: this.summary(advice) });
    const action: SnackbarAction = {
      label: this.t('feature.tabletop.topDownLook.follow'),
      run: () => {
        if (this.topDownLook.tableInView() === table) this.topDownLook.followAdviceHere();
      },
    };
    this.show(message, action, () => this.asked.delete(about));
  }

  /**
   * Tells a seat that follows a table's advice that the advice has changed, and offers to stop
   * following it.
   */
  private tellChanged(table: string, advice: TopDownLook, untell: () => void): void {
    const message = this.t('feature.tabletop.topDownLook.changedNotice', { look: this.summary(advice) });
    const action: SnackbarAction = {
      label: this.t('feature.tabletop.topDownLook.stopFollowing'),
      run: () => {
        if (this.topDownLook.tableInView() === table) this.topDownLook.declineAdviceHere();
      },
    };
    this.show(message, action, untell);
  }

  private show(message: string, action: SnackbarAction, untell: () => void): void {
    this.snackbar.show(message, { action, ms: TOP_DOWN_NOTICE_MS });
    const current = this.snackbar.current();
    this.shown = current ? { snackbarId: current.id, until: Date.now() + TOP_DOWN_NOTICE_MS, untell } : null;
  }

  private summary(advice: TopDownLook): string {
    return summarizeTopDownLook(advice, this.t, this.language.currentLang());
  }
}
