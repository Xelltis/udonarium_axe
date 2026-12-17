import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { RollFace } from '@axe/application/adventure/roll-show.service';
import { FacePictureDirective } from '@axe/ui/directives/face-picture.directive';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';

/** The face of somebody who rolls or is rolled at, ringed in the colour of the side they are on. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'roll-face',
  templateUrl: './roll-face.component.html',
  host: { class: 'relative z-1 block shrink-0' },
  imports: [FacePictureDirective, SafePipe],
})
export class RollFaceComponent {
  readonly face = input.required<RollFace>();
  /** How wide and how high it stands, in CSS pixels. */
  readonly size = input.required<number>();
}
