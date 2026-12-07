import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { TopDownLookService } from '@axe/application/tabletop/top-down-look.service';
import { GameTable } from '@axe/domain/tabletop/game-table';
import {
  TOP_DOWN_LOOK_KEYS,
  topDownAdviceOf,
  TopDownLook,
  TopDownLookKey,
  withTopDownChoice,
} from '@axe/domain/tabletop/top-down-look';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The look a table advises the seats that look at it from straight above, for the master to write:
 * whether it advises one, and which of the three choices that look takes.
 *
 * Every other seat is shown the advice as it stands, faint and out of reach. Whether a seat follows
 * it is that seat's own choice, made where it sets its own look.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'top-down-advice-field',
  templateUrl: './top-down-advice-field.component.html',
  host: { class: 'flex flex-col gap-1.5' },
  imports: [TranslocoModule],
})
export class TopDownAdviceFieldComponent {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly roles = inject(RolePermissionService);
  private readonly topDownLook = inject(TopDownLookService);

  /** The table whose advice is shown and written, or null while there is none. */
  readonly table = input<GameTable | null>(null);

  protected readonly keys = TOP_DOWN_LOOK_KEYS;

  /** Whether this seat may write the advice: the master's, while there is a table to write it on. */
  protected readonly editable = computed(() => this.roles.isGameMaster() && this.table() !== null);

  /** The look the table advises now, or null where it advises none. */
  protected readonly advice = computed<TopDownLook | null>(() => {
    const table = this.table();
    if (!table) return null;
    this.objectChange.fieldsVersionOf(table.identifier)();
    return topDownAdviceOf(table);
  });

  /**
   * Has the table advise a look, starting from the one this seat is shown by, or takes the advice
   * back.
   */
  protected setAdvising(advising: boolean): void {
    this.write(advising ? this.topDownLook.chosen() : null);
  }

  /** Takes one choice of the advised look or lets go of it, the rest as the table advises them. */
  protected choose(key: TopDownLookKey, taken: boolean): void {
    const advice = this.advice();
    if (advice) this.write(withTopDownChoice(advice, key, taken));
  }

  private write(look: TopDownLook | null): void {
    if (this.editable()) this.topDownLook.advise(look, this.table());
  }
}
