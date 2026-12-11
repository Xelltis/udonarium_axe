import { computed, signal } from '@angular/core';
import {
  encodeVnEmote,
  VN_EMOTE_DEFAULT,
  type VnBubbleAnimation,
  type VnBubbleShape,
  type VnEmote,
  type VnEmotionMark,
  type VnPortraitEmote,
} from '@axe/domain/visual-novel/vn-emote';

/**
 * How a chat input stages its next line: the shape of its balloon and how the balloon moves, how the
 * speaker's portrait moves, and the mark over the speaker. Each input keeps its own, apart from novel
 * mode's, and puts it back to nothing once the line is sent.
 */
export class ChatInputStaging {
  readonly shape = signal<VnBubbleShape>('normal');
  readonly bubbleAnimation = signal<VnBubbleAnimation>('none');
  readonly portraitEmote = signal<VnPortraitEmote>('none');
  readonly emotionMark = signal<VnEmotionMark>('none');

  /** The staging chosen, as a line's staging is read. */
  readonly emote = computed<VnEmote>(() => ({
    ...VN_EMOTE_DEFAULT,
    shape: this.shape(),
    bubbleAnimation: this.bubbleAnimation(),
    portraitEmote: this.portraitEmote(),
    emotionMark: this.emotionMark(),
  }));

  /** The staging as the line carries it, or undefined where nothing is chosen. */
  readonly code = computed<string | undefined>(() => encodeVnEmote(this.emote()) || undefined);

  /** Whether anything is chosen. */
  readonly chosen = computed(() => this.code() !== undefined);

  /** Puts every row back to nothing. */
  reset(): void {
    this.shape.set(VN_EMOTE_DEFAULT.shape);
    this.bubbleAnimation.set(VN_EMOTE_DEFAULT.bubbleAnimation);
    this.portraitEmote.set(VN_EMOTE_DEFAULT.portraitEmote);
    this.emotionMark.set(VN_EMOTE_DEFAULT.emotionMark);
  }
}
