import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import {
  emotionMarkLabelOf,
  VN_BUBBLE_ANIMATIONS,
  VN_BUBBLE_SHAPES,
  VN_EMOTION_MARKS,
  VN_PORTRAIT_EMOTES,
  type VnBubbleAnimation,
  type VnBubbleShape,
  type VnEmotionMark,
  type VnPortraitEmote,
} from '@axe/domain/visual-novel/vn-emote';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The four rows a line's staging is picked from, the same wherever a line is written: the shape of its
 * balloon, how the balloon moves, how the speaker's portrait moves, and the mark over the speaker.
 *
 * Holds no choice of its own: each row is bound to the choice of the input it stands in, which keeps
 * it for the next line and puts it back once the line is sent.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'ui-staging-choices',
  templateUrl: './staging-choices.component.html',
  host: { class: 'block' },
  imports: [NgTemplateOutlet, TranslocoModule],
})
export class StagingChoicesComponent {
  readonly shape = model<VnBubbleShape>('normal');
  readonly bubbleAnimation = model<VnBubbleAnimation>('none');
  readonly portraitEmote = model<VnPortraitEmote>('none');
  readonly emotionMark = model<VnEmotionMark>('none');
  /** Whether the rows for the speaker come before those for the balloon, as where the speaker matters most. */
  readonly portraitFirst = input(false);
  /** A word beside the balloon's rows on where a balloon is shown; none where that goes without saying. */
  readonly balloonNote = input('');

  protected readonly shapes = VN_BUBBLE_SHAPES;
  protected readonly bubbleAnimations = VN_BUBBLE_ANIMATIONS;
  protected readonly portraitEmotes = VN_PORTRAIT_EMOTES;
  protected readonly emotionMarks = VN_EMOTION_MARKS;
  protected readonly emotionMarkLabel = emotionMarkLabelOf;
  protected readonly choiceClass =
    'rounded-ui cursor-pointer border border-solid p-1 text-[11px] transition-[color,background] aria-pressed:bg-ui-accent-bg aria-pressed:border-ui-accent aria-pressed:text-ui-accent border-ui-border-panel text-ui-dim hover:bg-ui-hover bg-transparent';
}
