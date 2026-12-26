import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { BoardSwitchService } from '@axe/application/tabletop/board-switch.service';
import { SwitchFlagService } from '@axe/application/tabletop/switch-flag.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import { SwitchFlag, switchUsesFlag } from '@axe/domain/tabletop/board-switch/switch-flag';
import { clampSwitchNumber } from '@axe/domain/tabletop/board-switch/switch-requirement';
import { BlockFaceService } from '@axe/features/tabletop/board-switch/block-face.service';
import { UiEmptyStateComponent } from '@axe/ui/components/empty-state/empty-state.component';
import { TranslocoModule } from '@jsverse/transloco';

/** A flag of the room as the list shows it: what it holds, and the switches that read or change it. */
interface FlagRow {
  readonly flag: SwitchFlag;
  readonly users: readonly string[];
}

/**
 * The master's list of the room's flags: each one's name and what it holds, both written in place,
 * and how many switches read or change it. Flags are added, set back to nought all at once, and taken
 * out here. Shown to the master alone, though every seat holds the flags, as the seat that presses a
 * switch reads them.
 */
@Component({
  selector: 'switch-flag-list',
  templateUrl: './switch-flag-list.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoModule, UiEmptyStateComponent],
})
export class SwitchFlagListComponent {
  private readonly flagService = inject(SwitchFlagService);
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly blockFaces = inject(BlockFaceService);
  private readonly confirm = inject(ConfirmService);
  private readonly t = inject(TRANSLATE_FN);

  protected readonly canEdit = inject(BoardSwitchService).canEdit;

  /** The flag whose new name was turned away, as another flag goes by it; null where none was. */
  protected readonly refusedName = signal<string | null>(null);

  /** Every switch of the room that hangs under something, followed as they are written. */
  private readonly switches = computed<BoardSwitch[]>(() => {
    this.objectChange.collectionOf(BoardSwitch.aliasName)();
    return this.objectStore.getObjects<BoardSwitch>(BoardSwitch).filter((held) => {
      this.objectChange.versionOf(held.identifier)();
      return held.parent !== null;
    });
  });

  protected readonly rows = computed<FlagRow[]>(() => {
    const switches = this.switches();
    return this.flagService.flags().map((flag) => ({
      flag,
      users: switches
        .filter((held) => switchUsesFlag(held.def, flag.name))
        .map((held) => this.blockFaces.listedSwitch(held)),
    }));
  });

  protected add(): void {
    this.flagService.create(this.flagService.freeName((index) => this.t('feature.boardSwitch.flagName', { index })));
  }

  /** Calls a flag by the name written, or puts its name back where another flag goes by that one. */
  protected rename(flag: SwitchFlag, field: HTMLInputElement): void {
    if (this.flagService.rename(flag, field.value)) {
      this.refusedName.set(null);
    } else {
      this.refusedName.set(flag.identifier);
    }
    field.value = flag.name;
  }

  protected setValue(flag: SwitchFlag, field: HTMLInputElement): void {
    this.flagService.setValue(flag, clampSwitchNumber(field.value));
    field.value = String(flag.amount);
  }

  protected async resetAll(): Promise<void> {
    const asked = await this.confirm.ask({
      message: this.t('feature.boardSwitch.flags.resetAllConfirm'),
      okLabel: this.t('feature.boardSwitch.flags.resetAll'),
      danger: true,
    });
    if (asked) this.flagService.resetAll();
  }

  protected async remove(flag: SwitchFlag): Promise<void> {
    if (!(await this.confirm.askToDelete(flag.name))) return;
    if (this.refusedName() === flag.identifier) this.refusedName.set(null);
    this.flagService.remove(flag);
  }
}
