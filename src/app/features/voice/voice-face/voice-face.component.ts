import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { toGraphemes } from '@axe/core/util/graphemes';

/** The face of a seat in the voice call: the first letter of its name, ringed while it speaks. */
@Component({
  selector: 'voice-face',
  templateUrl: './voice-face.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex shrink-0' },
})
export class VoiceFaceComponent {
  readonly name = input.required<string>();
  readonly speaking = input(false);
  /** The size of the face in px. */
  readonly size = input(24);

  protected readonly letter = computed(() => toGraphemes(this.name().trim())[0] ?? '?');
}
