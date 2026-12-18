import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { EMOTION_MARK_RISE_PX, SHOCK_MARK_RISE_PX } from '@axe/domain/visual-novel/vn-balloon-reach';
import type { EmotionMarkLook } from '@axe/ui/visual-novel/vn-emote-look';

/**
 * A mark over the corner of a speaker's balloon or portrait: a glyph in its colour that pops in, or the
 * sudden ！？, drawn as a picture in black edged with white so that it reads the same on every screen and
 * over any picture, larger than the rest and slammed in with a jolt.
 *
 * Whoever puts it places the host at the corner (`absolute` and the offsets); the ！？ reaches further up
 * and out from there than a glyph does, by `rise`.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'ui-emotion-mark',
  templateUrl: './emotion-mark.component.html',
  host: { class: 'pointer-events-none block select-none', 'aria-hidden': 'true' },
})
export class EmotionMarkComponent {
  readonly look = input.required<EmotionMarkLook>();
  /** How large it is drawn: `lg` over a balloon or a portrait, `md` over the reading window. */
  readonly size = input<'lg' | 'md'>('lg');

  /** How far the mark rises over the top of the box it is put on, in px. */
  readonly rise = computed(() => (this.look().shock ? SHOCK_MARK_RISE_PX : EMOTION_MARK_RISE_PX));

  protected readonly glyphClass = computed(() =>
    [this.size() === 'lg' ? 'text-5xl' : 'text-4xl', this.look().colorClass].join(' ')
  );
  protected readonly shockClass = computed(() =>
    this.size() === 'lg' ? 'w-[5.5rem] -mt-8 -mr-6' : 'w-[4.5rem] -mt-6 -mr-4'
  );
}
