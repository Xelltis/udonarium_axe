import { NgClass } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output, viewChild } from '@angular/core';
import { choicesIn, EMPTY_PORTRAIT_SHELF, type PortraitShelf } from '@axe/domain/character/portrait-shelf';
import { PortraitFolderButtonComponent } from '@axe/ui/components/portrait-folder-button/portrait-folder-button.component';
import { PortraitListComponent } from '@axe/ui/components/portrait-list/portrait-list.component';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * A small slider running through the portraits of the folder in use, followed by a button that lists
 * them all, with the place of the one it rests on among all of the character's and its name. Pressed
 * for room, the slider narrows and the button lets go of the name, and beside a folder of the place as
 * well, so it can share a row with other controls.
 *
 * Each portrait is chosen as the knob passes it, so dragging runs through the faces one after
 * another. The wheel over the slider steps it too, as do the arrow keys.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'portrait-slider',
  templateUrl: './portrait-slider.component.html',
  host: { class: '@container/portraits flex min-w-0 items-center gap-1.5' },
  imports: [NgClass, PortraitFolderButtonComponent, PortraitListComponent, TranslocoModule],
})
export class PortraitSliderComponent {
  private readonly list = viewChild.required(PortraitListComponent);

  readonly shelf = input<PortraitShelf>(EMPTY_PORTRAIT_SHELF);
  readonly selectedIndex = input(0);
  /** Whether this seat may turn to another folder and put the portraits in order. */
  readonly mayKeep = input(false);
  /** Whether the folder in use is told before the slider, where no face beside it tells it. */
  readonly foldered = input(false);
  readonly picked = output<number>();
  /** A folder turned to, by its name; empty for all of the portraits. */
  readonly folderPicked = output<string>();
  readonly arrange = output<void>();

  /** Whether a folder is told before the slider, which leaves the button after it less room. */
  protected readonly besideFolder = computed(() => this.foldered() && this.shelf().folders.length > 0);

  /** The portraits the knob runs through: those of the folder in use. */
  private readonly places = computed(() => choicesIn(this.shelf(), this.shelf().folder).map(({ index }) => index));

  /** The highest position of the knob: one for each portrait after the first. */
  readonly last = computed(() => Math.max(0, this.places().length - 1));

  /** Where the knob rests: on the portrait in use, or at the start for one outside the folder in use. */
  readonly knob = computed(() => Math.max(0, this.places().indexOf(this.selectedIndex())));

  /** How far along the knob is, as the share of the bar drawn in the accent colour. */
  readonly progress = computed(() => {
    const last = this.last();
    return last > 0 ? `${(this.knob() / last) * 100}%` : '0%';
  });

  /** The name of the portrait in use, or null when it has none. */
  readonly name = computed(() => this.shelf().choices[this.selectedIndex()]?.name || null);

  protected readonly isOpen = computed(() => this.list().isOpen());

  /** Chooses the portrait at a position of the knob; the one already chosen, or one off either end, is left alone. */
  pick(position: number): void {
    const place = Number.isInteger(position) ? this.places()[position] : undefined;
    if (place === undefined || place === this.selectedIndex()) return;
    this.picked.emit(place);
  }

  /** Chooses the portrait the knob has been moved to. */
  slid(event: Event): void {
    this.pick(Number((event.target as HTMLInputElement).value));
  }

  /** Steps the knob one portrait along with the wheel: down or right for the next, up or left for the one before. */
  wheel(event: WheelEvent): void {
    const delta = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
    if (delta === 0) return;
    event.preventDefault();
    this.pick(this.knob() + (delta > 0 ? 1 : -1));
  }

  /** Opens the list of portraits, or closes it if it is open. */
  toggleList(): void {
    this.list().toggle();
  }
}
