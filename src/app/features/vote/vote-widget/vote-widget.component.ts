import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal, viewChild } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { WIDGET_VOTE } from '@axe/application/ui/widget-place';
import { AwaySeatsService } from '@axe/application/vote/away-seats.service';
import { VoteService } from '@axe/application/vote/vote.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerFace, peerFaceOf } from '@axe/domain/peer/peer-face';
import { Vote } from '@axe/domain/vote/vote';
import { DraggableDirective } from '@axe/ui/directives/draggable.directive';
import { TextTooltipDirective } from '@axe/ui/directives/text-tooltip.directive';
import { type DockToolHead, ToolDockDirective } from '@axe/ui/directives/tool-dock.directive';
import { bottomMiddleFallback, WidgetPlaceDirective } from '@axe/ui/directives/widget-place.directive';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { TranslocoModule } from '@jsverse/transloco';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'vote-widget',
  templateUrl: './vote-widget.component.html',
  imports: [
    TextTooltipDirective,
    DraggableDirective,
    WidgetPlaceDirective,
    ToolDockDirective,
    SafePipe,
    TranslocoModule,
  ],
})
export class VoteWidgetComponent {
  private readonly votes = inject(VoteService);
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  protected readonly widgetName = WIDGET_VOTE;
  protected readonly fallback = bottomMiddleFallback(96);
  /**
   * The head it is drawn with docked, which folds it in place of its own button folding it, and
   * comes unfolded with each vote.
   */
  protected readonly dockHead: DockToolHead = { icon: 'how_to_vote', label: 'feature.vote.vote', unfoldsAnew: true };
  private readonly awaySeats = inject(AwaySeatsService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly toolDock = viewChild(ToolDockDirective);

  protected readonly isCollapsed = signal(false);
  /**
   * Whether the choices and answers are shown: unless the widget is folded by its own button, which is
   * not drawn while it is docked, where the head it is drawn with folds it instead.
   */
  protected readonly showsBody = computed(() => !this.isCollapsed() || (this.toolDock()?.side() ?? null) !== null);

  protected readonly vote = computed(
    () => {
      this.objectChange.versionOf('Vote')();
      const vote = this.objectStore.get<Vote>('Vote');
      if (!vote) return null;
      for (const peerId of vote.targetPeerId) {
        const cursor = PeerCursor.findByPeerId(peerId);
        if (cursor) this.objectChange.versionOf(cursor.identifier)();
      }
      return vote;
    },
    { equal: () => false }
  );

  protected readonly isShown = computed(() => {
    const vote = this.vote();
    if (!vote || !PeerCursor.myCursor) return false;
    if (!vote.isOpen()) return false;
    return vote.chkToMe() || vote.isChair();
  });

  /** Whether this reader may answer now: asked, not yet answered, and no guest, who answers nothing. */
  protected readonly mayAnswer = computed(() => {
    this.vote();
    this.objectChange.trackMyCursor();
    return this.votes.mayAnswer();
  });

  protected readonly isTarget = computed(() => {
    const vote = this.vote();
    return vote != null && PeerCursor.myCursor != null && vote.chkToMe();
  });

  /** Whether who answered what may be shown, which a secret vote holds back until it closes. */
  protected readonly answersShown = computed(() => this.vote()?.answersShown() ?? true);

  protected readonly isAnswered = computed(() => {
    const vote = this.vote();
    return vote != null && PeerCursor.myCursor != null && vote.isVoteEnd(PeerCursor.myCursor.peerId);
  });

  constructor() {
    this.objectChange.startVote$.subscribe(() => this.isCollapsed.set(false), this.destroyRef);
  }

  protected toggleCollapsed(): void {
    this.isCollapsed.update((collapsed) => !collapsed);
  }

  /** Answers the vote with a choice through {@link VoteService.answer}. */
  protected voteSend(choice: string): void {
    this.votes.answer(choice);
  }

  /** Abstains from the vote through {@link VoteService.answer}. */
  protected abstain(): void {
    this.votes.answer(null);
  }

  /** Ends the vote early, as its chair may, through {@link VoteService.finish}. */
  protected finishByChair(): void {
    this.votes.finish();
  }

  /**
   * Whether a peer's answer is kept from view: a secret vote that is still open shows only that
   * somebody has answered, except to the one who gave the answer.
   */
  protected answerHidden(peerId: string, answer: number): boolean {
    return !this.answersShown() && answer !== -1 && peerId !== PeerCursor.myCursor?.peerId;
  }

  /** How the seat a row is for is shown. */
  protected faceOf(peerId: string): PeerFace {
    const face = peerFaceOf(peerId);
    return face.name ? face : { ...face, name: this.awaySeats.nameOf(peerId) };
  }
}
