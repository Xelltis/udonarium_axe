import { inject, Injectable } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { RoomRulesService } from '@axe/application/tabletop/room-rules.service';
import {
  ROOM_SETTINGS,
  type RoomSettingKey,
  roomSettingOf,
  type RoomSettingSources,
  type RoomSettingValue,
  type RoomSettingWriter,
} from '@axe/application/tabletop/room-settings';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Card } from '@axe/domain/card/card';
import { Config } from '@axe/domain/peer/config';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';

/**
 * Who may change the room's settings, and the one way a setting of the room's config is written by
 * whoever changes it on the screen: the room settings, and what stands over the table, as the turn
 * order bar does. A setting is written only by a reader its entry in {@link ROOM_SETTINGS} lets: the
 * rules of play by whoever may edit the table, and what every screen shows by the master alone.
 */
@Injectable({ providedIn: 'root' })
export class RoomSettingWriteService {
  private readonly rolePermission = inject(RolePermissionService);
  private readonly roomRules = inject(RoomRulesService);
  private readonly objectStore = inject(ObjectStore);

  /** What a setting is written to, each read as it stands when it is written. */
  private readonly sources: RoomSettingSources = {
    config: () => Config.instance,
    rules: () => this.roomRules.rulesFor(TableSelecter.instance.viewTable),
    zone: () => this.roomRules.zoneRules(),
    cards: () => this.objectStore.getObjects<Card>(Card),
  };

  /**
   * Whether this reader may write something of the given writer's. Read as a signal: it changes with
   * the reader's role.
   */
  mayWrite(writer: RoomSettingWriter): boolean {
    return writer === 'shared' ? this.rolePermission.canEditShared() : this.rolePermission.canEditTabletop();
  }

  /** Whether this reader may write a setting of the room's config, as its entry says. Read as a signal. */
  mayChange(key: RoomSettingKey): boolean {
    return this.mayWrite(ROOM_SETTINGS[key].writer);
  }

  /** Writes a setting of the room's config as its entry says, and says whether this reader might. */
  write<K extends RoomSettingKey>(key: K, value: RoomSettingValue<K>): boolean {
    if (!this.mayChange(key)) return false;
    roomSettingOf(key).write(this.sources, value);
    return true;
  }
}
