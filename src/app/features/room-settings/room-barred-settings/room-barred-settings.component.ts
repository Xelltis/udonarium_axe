import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { type BarredMember, ExpelService } from '@axe/application/lobby/expel.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { formatSnapshotSavedAt } from '@axe/core/util/snapshot-format';
import { TranslocoModule } from '@jsverse/transloco';

/** Whom the game master keeps out of the room, each to be let back in; nothing to anybody else, or while nobody is. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'room-barred-settings',
  templateUrl: './room-barred-settings.component.html',
  host: { class: 'contents' },
  imports: [TranslocoModule],
})
export class RoomBarredSettingsComponent {
  private readonly expelling = inject(ExpelService);
  private readonly permission = inject(RolePermissionService);

  protected readonly members = computed(() =>
    this.permission.isGameMaster()
      ? this.expelling.barred().map((member) => ({ member, since: formatSnapshotSavedAt(member.barredAt) }))
      : []
  );

  protected admit(member: BarredMember): void {
    this.expelling.admit(member);
  }
}
