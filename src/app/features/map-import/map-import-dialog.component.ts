import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { uvttWallsOf } from '@axe/application/tabletop/uvtt-build.service';
import { type ModalContent, ModalService } from '@axe/application/ui/modal.service';
import type { MapImportChoice, MapImportQuestion } from '@axe/features/map-import/map-import.service';
import { TranslocoModule } from '@jsverse/transloco';

/** How many blocks a table is told to grow slow with. */
const MANY_BLOCKS = 1000;

/**
 * Asks what of a map drawn for a virtual table a table is made with: which of its walls, doors and lights, and
 * whether the walls are seen or left to its picture. It tells how many there are of each, and how many of
 * them could not be read.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'map-import-dialog',
  templateUrl: './map-import-dialog.component.html',
  imports: [TranslocoModule],
  host: { class: 'block text-ui-text', '(keydown.escape)': 'onEscape($event)' },
})
export class MapImportDialogComponent implements ModalContent {
  private readonly modal = inject(ModalService);
  private readonly question = this.modal.option as MapImportQuestion;
  private readonly makeButton = viewChild<ElementRef<HTMLButtonElement>>('makeButton');

  readonly modalTitle = this.question.title;
  readonly modalFitsContent = true;
  protected readonly map = this.question.map;
  /** Where the picture of the map is shown from, or null for a map without one. */
  protected readonly pictureUrl = this.question.picture && URL.createObjectURL(this.question.picture);

  protected readonly name = signal(this.question.name);
  protected readonly walls = signal(true);
  protected readonly things = signal(true);
  protected readonly doors = signal(true);
  protected readonly lights = signal(true);
  /** Left to the picture at first, or standing where there is none to show them. */
  protected readonly standing = signal(this.question.picture === null);
  protected readonly dark = signal(false);

  /** How many blocks of wall it comes to with what is ticked, stretches along one line being one. */
  protected readonly wallCount = computed(
    () => uvttWallsOf(this.map, { walls: this.walls(), things: this.things() }).length
  );
  protected readonly isMany = computed(
    () => this.wallCount() + (this.doors() ? this.map.doors.length : 0) > MANY_BLOCKS
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      if (this.pictureUrl) URL.revokeObjectURL(this.pictureUrl);
    });
    afterNextRender(() => this.makeButton()?.nativeElement.focus());
  }

  protected make(): void {
    const choice: MapImportChoice = {
      name: this.name().trim() || this.question.name,
      walls: this.walls(),
      things: this.things(),
      doors: this.doors(),
      lights: this.lights(),
      standing: this.standing(),
      dark: this.dark(),
    };
    this.modal.resolve(choice);
  }

  protected leave(): void {
    this.modal.resolve(null);
  }

  /** Leaves the map alone from Escape, keeping the key from the table behind. */
  protected onEscape(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.leave();
  }
}
