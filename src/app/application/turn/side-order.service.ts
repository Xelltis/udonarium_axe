import { inject, Injectable } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { RoomSettingWriteService } from '@axe/application/tabletop/room-setting-write.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Party } from '@axe/domain/party/party';
import { Config } from '@axe/domain/peer/config';
import { encodeFactionOrder, normalizeFactionOrder, type SideMove, sideMoved } from '@axe/domain/tabletop/turn-side';

/**
 * The order the round takes the sides in, as the room's settings hold it, and the one way it is changed:
 * by a side moved, from the room settings or from the turn order bar alike. Only a reader who may change
 * the room's settings of the round moves one.
 */
@Injectable({ providedIn: 'root' })
export class SideOrderService {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly writes = inject(RoomSettingWriteService);

  /** Whether this reader may put the sides in order. Read as a signal. */
  mayReorder(): boolean {
    return this.writes.mayChange('factionOrder');
  }

  /**
   * The sides in the order the round takes them as the room's settings stand. Read as a signal: it
   * changes with the room's settings, the parties and any one party.
   */
  order(): string[] {
    this.objectChange.versionOf('Config')();
    this.objectChange.collectionOf(Party.aliasName)();
    const parties = this.objectStore.getObjects<Party>(Party);
    for (const party of parties) this.objectChange.versionOf(party.identifier)();
    const config = Config.instance;
    return normalizeFactionOrder(config.factionOrder, parties, { skipUnassigned: config.factionSkipUnassigned });
  }

  /**
   * Moves a side in the order, past the sides `takesPart` says take part (see `sideMoved`), and says
   * whether it moved: nothing moves for a reader who may not, nor a side that cannot go that way.
   */
  move(side: string, move: SideMove, takesPart?: (side: string) => boolean): boolean {
    const order = sideMoved(this.order(), side, move, takesPart);
    return order !== null && this.writes.write('factionOrder', encodeFactionOrder(order));
  }
}
