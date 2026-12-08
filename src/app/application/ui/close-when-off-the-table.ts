import { effect, inject, untracked } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { PanelService } from '@axe/application/ui/panel.service';

/**
 * Closes the panel it is called in once this seat may no longer change the table, as when the game
 * master makes it a guest: a panel that writes to the table would otherwise go on writing what the
 * room no longer takes from it. Called from the panel's constructor. A panel that writes to things a
 * narrower rule keeps hands off says who may still write with `mayEdit`, which every seat that may
 * change the table is otherwise.
 */
export function closeWhenOffTheTable(mayEdit?: () => boolean): void {
  const rolePermission = inject(RolePermissionService);
  const panelService = inject(PanelService);
  const stays = mayEdit ?? (() => rolePermission.canEditTabletop());
  effect(() => {
    if (!stays()) untracked(() => panelService.close());
  });
}
