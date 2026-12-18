import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { DungeonMaterial } from '@axe/application/tabletop/dungeon-build.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { FileSelecterComponent } from '@axe/ui/components/file-selecter/file-selecter.component';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { TranslocoModule } from '@jsverse/transloco';

/** What a place builds of its own in place of a material, offered ahead of the materials. */
export interface DungeonOwnMaterial {
  /** The pictures it is shown by, side by side. */
  pictures: readonly string[];
  name: string;
  /** What it is, said under its name. */
  note: string;
}

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'dungeon-material-picker',
  templateUrl: './dungeon-material-picker.component.html',
  imports: [SafePipe, TranslocoModule],
})
export class DungeonMaterialPickerComponent {
  private readonly modalService = inject(ModalService);
  private readonly imageStorage = inject(ImageStorage);

  readonly ids = input.required<readonly string[]>();
  readonly urls = input.required<Record<string, string>>();
  readonly value = input.required<DungeonMaterial>();
  readonly changed = output<DungeonMaterial>();
  /** What the place builds of its own, or null where it builds only of the materials. */
  readonly own = input<DungeonOwnMaterial | null>(null);
  /** Whether what the place builds of its own is what it is built of now, no material having been chosen. */
  readonly ownChosen = input(false);
  /** Tells that what the place builds of its own was picked again over the material chosen. */
  readonly ownPicked = output<void>();

  /** Whether the place is built of its own, which leaves every material unmarked. */
  protected readonly keepsOwn = computed(() => this.own() !== null && this.ownChosen());

  protected readonly chosenTexture = computed(() => {
    const value = this.value();
    return value.kind === 'texture' && !this.keepsOwn() ? value.id : '';
  });

  protected readonly libraryUrl = computed(() => {
    const value = this.value();
    if (value.kind !== 'library') return '';
    return this.imageStorage.get(value.identifier)?.url ?? '';
  });

  protected choose(id: string): void {
    this.changed.emit({ kind: 'texture', id });
  }

  protected chooseFromLibrary(): void {
    this.modalService.open<string>(FileSelecterComponent, { isAllowedEmpty: true }).then((identifier) => {
      if (!identifier) return;
      this.changed.emit({ kind: 'library', identifier });
    });
  }
}
