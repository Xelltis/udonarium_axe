import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { USUAL_CHARACTER_SCALE } from '@axe/application/chat/portrait-scale.service';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { TranslocoModule } from '@jsverse/transloco';

/** A size that may be set: whose it is, the picture that tells them, and the size in percent with how far it goes. */
export interface PortraitSizeRow {
  /** The character's name; empty for all of them together. */
  readonly name: string;
  readonly url: string;
  readonly scale: number;
  readonly least: number;
  readonly most: number;
  readonly step: number;
}

/** How large portraits stand, a slider to each character, with the button that puts it back to the usual size. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'portrait-size-list',
  templateUrl: './portrait-size-list.component.html',
  host: { class: 'flex flex-col gap-1.5' },
  imports: [SafePipe, TranslocoModule],
})
export class PortraitSizeListComponent {
  readonly rows = input.required<readonly PortraitSizeRow[]>();
  /** What the sizes are of, as the sliders are named to who has them read out. */
  readonly of = input.required<string>();

  /** A size set, of the characters of a name, or of all of them for none. */
  readonly sized = output<{ readonly name: string; readonly scale: number }>();

  protected readonly usual = USUAL_CHARACTER_SCALE;

  protected slid(name: string, event: Event): void {
    this.sized.emit({ name, scale: Number((event.target as HTMLInputElement).value) });
  }

  /** How far along its slider a size is, as the share of the bar drawn in the accent colour. */
  protected alongOf({ scale, least, most }: PortraitSizeRow): string {
    return `${((scale - least) / (most - least)) * 100}%`;
  }
}
