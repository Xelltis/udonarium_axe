import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { SeatViewService } from '@axe/application/tabletop/seat-view.service';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { RECOMMENDED_VIEWS, RecommendedView, viewRecommendationOf } from '@axe/domain/tabletop/seat-view';
import { TOP_DOWN_LOOK_KEYS, TopDownLookKey, withTopDownChoice } from '@axe/domain/tabletop/top-down-look';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * What a table recommends to the seats that have chosen no way of looking at it, along it or straight down
 * on it, and how it is best shown from straight above, which a seat that looks so by its own choice may go
 * by as well, on a table that recommends looking along it too.
 *
 * It stands in the window a seat chooses its own way of looking in, for the table in view, and in the
 * settings of any table, for getting one ready that nobody is looking at yet.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'view-recommendation-field',
  templateUrl: './view-recommendation-field.component.html',
  host: { class: 'flex flex-col gap-1.5' },
  imports: [TranslocoModule],
})
export class ViewRecommendationFieldComponent {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly roles = inject(RolePermissionService);
  private readonly seatView = inject(SeatViewService);

  /** The table whose recommendation is shown and written, or null while there is none. */
  readonly table = input<GameTable | null>(null);
  /** Whether this seat may change the table at all. */
  readonly editable = input(true);

  protected readonly views = RECOMMENDED_VIEWS;
  protected readonly keys = TOP_DOWN_LOOK_KEYS;

  protected readonly mayWrite = computed(() => this.editable() && this.table() !== null);

  /** Only the master says how a table is shown from straight above. */
  protected readonly mayWriteLook = computed(() => this.mayWrite() && this.roles.isGameMaster());

  protected readonly recommendation = computed(() => {
    const table = this.table();
    if (!table) return null;
    this.objectChange.fieldsVersionOf(table.identifier)();
    return viewRecommendationOf(table);
  });

  /** Has the table recommend looking at it one way. */
  protected choose(view: RecommendedView): void {
    if (this.mayWrite()) this.seatView.recommend(view, this.table());
  }

  /**
   * Has the table say how it is best shown from straight above, starting from the look this seat is shown by,
   * or say nothing of it.
   */
  protected setAdvising(advising: boolean): void {
    if (this.mayWriteLook()) this.seatView.recommendLook(advising ? this.seatView.look() : null, this.table());
  }

  /** Takes one choice of the look the table says or lets go of it, the rest as they stand. */
  protected chooseLook(key: TopDownLookKey, taken: boolean): void {
    const advised = this.recommendation()?.advised;
    if (advised && this.mayWriteLook()) {
      this.seatView.recommendLook(withTopDownChoice(advised, key, taken), this.table());
    }
  }
}
