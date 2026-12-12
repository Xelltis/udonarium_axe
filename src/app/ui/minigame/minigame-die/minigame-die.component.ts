import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { DIE_PIPS } from '@axe/ui/minigame/minigame-look-palette';

/**
 * One face of a die, drawn as large as the box it is put in: ivory with dark pips and a red ace
 * unless the dressing says otherwise. Only a picture; what it shows is for the text beside it to say.
 */
@Component({
  selector: 'minigame-die',
  templateUrl: './minigame-die.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-block shrink-0' },
})
export class MinigameDieComponent {
  readonly face = input.required<number>();
  /** The colour of the die. */
  readonly body = input('#f3efe6');
  /** The colour of its pips. */
  readonly pipColour = input('#1f2328');
  /** The colour of the lone pip of the ace. */
  readonly aceColour = input('#d1242f');

  protected readonly pips = computed(() => DIE_PIPS[this.face()] ?? []);
}
