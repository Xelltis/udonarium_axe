import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Something there is to do, as a picture with its name under it and nothing behind either, for the bands over the
 * foot of the table to be made of. What is marked `onPicture` in it is laid over the picture, and the rest of it
 * under the name. What cannot be done now is told by `aria-disabled`, for it to be told of still.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'button[deedTile]',
  templateUrl: './deed-tile.component.html',
  host: {
    type: 'button',
    class:
      'group tight-band:w-13.5 tight-band:text-[10px] pointer-events-auto relative m-0 flex w-16 shrink-0 cursor-pointer flex-col items-center gap-1 border-none bg-transparent p-0 text-[10.5px] shadow-none text-shadow-[inherit] hover:bg-transparent hover:shadow-none aria-disabled:cursor-default',
    '[class]': "isUp() ? 'text-[#ffd166]' : 'text-inherit'",
  },
})
export class DeedTileComponent {
  readonly picture = input.required<string>();
  readonly name = input.required<string>();
  /** Whether it has been taken up, and stands out from the rest. */
  readonly isUp = input(false);
  /** Whether what it is struck with is out of hand, which its name is struck through for. */
  readonly isStruck = input(false);
}
