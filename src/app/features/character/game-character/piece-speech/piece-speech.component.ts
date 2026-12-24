import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import type { SpeechBubble } from '@axe/application/chat/speech-bubble.service';
import { RenderLiteService } from '@axe/application/ui/render-lite.service';
import { ThemeService } from '@axe/application/ui/theme.service';
import { bubbleGroundOf, inkOnGround } from '@axe/domain/chat/chat-color';
import { balloonInkClass, balloonWordsClass } from '@axe/ui/balloon/balloon-look';
import { BalloonOutlineComponent } from '@axe/ui/balloon/balloon-outline.component';
import { StampComponent } from '@axe/ui/components/stamp/stamp.component';
import { ReloadNoticeDirective } from '@axe/ui/directives/reload-notice.directive';
import { vnBubbleEnterClass } from '@axe/ui/visual-novel/vn-bubble-look';

/** How large a stamp shows in a bubble, before the labels' supersampling. */
const STAMP_PX = 56;

/**
 * The bubble over a piece with what it just said, in the shape the line is said in. It is fetched as the
 * first piece speaks, as the outlines are no small part of what the table would start with otherwise.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'piece-speech',
  templateUrl: './piece-speech.component.html',
  host: { class: 'contents' },
  imports: [BalloonOutlineComponent, ReloadNoticeDirective, StampComponent],
})
export class PieceSpeechComponent {
  protected readonly renderLite = inject(RenderLiteService);
  private readonly theme = inject(ThemeService);
  protected readonly stampPx = STAMP_PX;
  protected readonly wordsClass = balloonWordsClass;

  /** What the piece is saying, or null for one that says nothing now. */
  readonly bubble = input.required<SpeechBubble | null>();

  /** The colour the body of the balloon is filled with on this reader's shade of page, empty for the shape's own. */
  protected readonly ground = computed(() => {
    const bubble = this.bubble();
    return bubble ? bubbleGroundOf(bubble, this.theme.resolved() === 'dark') : '';
  });

  /** The colour the words are written in on a ground the line asked for, null for the shape's own. */
  protected readonly ink = computed(() => inkOnGround(this.ground()));

  /**
   * The classes the bubble is written and comes up with: an ordinary one popping up from the piece, one of
   * any other shape the way its words are said, and every one popping where the table is drawn the lighter way.
   */
  protected readonly look = computed(() => {
    const shape = this.bubble()?.shape ?? 'normal';
    const pops = shape === 'normal' || this.renderLite.active();
    return `${balloonInkClass(shape)} ${pops ? 'animate-speech-pop' : vnBubbleEnterClass(shape, 'none', false)}`;
  });
}
