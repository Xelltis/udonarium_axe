import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import {
  EMPTY_PORTRAIT_SHELF,
  portraitLabelOf,
  type PortraitShelf,
  steppedPortrait,
} from '@axe/domain/character/portrait-shelf';
import { PortraitListComponent } from '@axe/ui/components/portrait-list/portrait-list.component';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * A strip along the foot of a speaker's face: the portrait in use by its name, an arrow to either side
 * that steps along those of the folder in use, and all of them to choose from on a press between.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'portrait-picker',
  templateUrl: './portrait-picker.component.html',
  host: {
    class:
      'rounded-b-ui-sm flex h-4.5 items-center justify-between overflow-hidden bg-[rgba(0,0,0,0.55)] px-0.5 select-none',
  },
  imports: [PortraitListComponent, TranslocoModule],
})
export class PortraitPickerComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  /** What the list hangs off: the face the strip is laid along the foot of, for it not to be covered. */
  protected get face(): HTMLElement {
    return this.host.parentElement ?? this.host;
  }
  private readonly list = viewChild.required(PortraitListComponent);

  readonly shelf = input<PortraitShelf>(EMPTY_PORTRAIT_SHELF);
  readonly selectedIndex = input(0);
  /** Whether this seat may put the portraits in order, which it is offered to from the list. */
  readonly mayKeep = input(false);
  readonly picked = output<number>();
  /** A folder turned to on the list, by its name; empty for all of the portraits. */
  readonly folderPicked = output<string>();
  readonly arrange = output<void>();

  readonly label = computed(() => portraitLabelOf(this.shelf(), this.selectedIndex()));
  protected readonly before = computed(() => steppedPortrait(this.shelf(), this.selectedIndex(), -1));
  protected readonly after = computed(() => steppedPortrait(this.shelf(), this.selectedIndex(), 1));
  protected readonly isOpen = computed(() => this.list().isOpen());

  /** Picks the previous or next portrait of the folder in use from the arrow buttons; nothing past either end. */
  step(direction: number): void {
    const next = direction > 0 ? this.after() : this.before();
    if (next !== null) this.picked.emit(next);
  }

  /** Opens the list of portraits, or closes it if it is open. */
  toggle(): void {
    this.list().toggle();
  }
}
