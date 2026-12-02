import { inject, Injectable } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { TablePiecesService } from '@axe/application/tabletop/table-pieces.service';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { Terrain } from '@axe/domain/tabletop/terrain';

/**
 * Why this seat's hand may not open or shut a block: `unreachable` where it reaches no door there,
 * `locked` where the door it reaches is locked with a key.
 */
export type DoorRefusal = 'unreachable' | 'locked';

/**
 * Opens and shuts the doors on the table by hand, with the sound of it for the room, however this seat
 * asks: a click on the door, its menu, the key ahead of the eye, an AI. Locks and unlocks them too.
 *
 * Every hand goes through here, so none of them opens a door a seat may not: a guest none, nobody a door
 * they are not shown, a pane of glass or one the fog lies over whole, whose sound would give it away,
 * and nobody a door locked with a key, the master included, until it is unlocked.
 */
@Injectable({ providedIn: 'root' })
export class DoorService {
  private readonly permission = inject(RolePermissionService);
  private readonly pieces = inject(TablePiecesService);

  /**
   * Why this seat's hand may not open or shut a block, or null where it may. It reaches a door on a
   * table this seat may change things on that it is shown (see `TablePiecesService.isBlockShown`); of
   * any other block it is told nothing, a lock included. A door it reaches that is locked holds every
   * hand, the master's too.
   */
  refusalOf(terrain: Terrain): DoorRefusal | null {
    if (!terrain.isDoor || !this.permission.canEditTabletop() || !this.pieces.isBlockShown(terrain)) {
      return 'unreachable';
    }
    return terrain.isDoorLocked ? 'locked' : null;
  }

  /** Whether this seat's hand may open and shut a block, as {@link refusalOf} answers. */
  mayWork(terrain: Terrain): boolean {
    return this.refusalOf(terrain) === null;
  }

  /**
   * Whether this seat's hand reaches a block as a door, locked or not: what a click on it or the key
   * ahead of the eye reaches for, to open it or to find it locked.
   */
  reaches(terrain: Terrain): boolean {
    return this.refusalOf(terrain) !== 'unreachable';
  }

  /** Opens a door or shuts it by hand, where this seat may, with the sound of it; answers whether it did. */
  setOpen(terrain: Terrain, open: boolean): boolean {
    if (!this.mayWork(terrain)) return false;
    terrain.isDoorOpen = open;
    SoundEffect.play(open ? PresetSound.unlock : PresetSound.lock);
    return true;
  }

  /** Opens a shut door and shuts an open one by hand, where this seat may; answers whether it did. */
  toggle(terrain: Terrain): boolean {
    return this.setOpen(terrain, !terrain.isDoorOpen);
  }

  /** Whether this seat may lock and unlock a block with a key: a door, for the master alone. */
  mayLock(terrain: Terrain): boolean {
    return terrain.isDoor && this.permission.isGameMaster();
  }

  /**
   * Locks a door with a key or unlocks it, where this seat may; answers whether it did. The click of the
   * key is heard by the master alone: the players find a door locked by trying it, not by being told.
   */
  setLocked(terrain: Terrain, locked: boolean): boolean {
    if (!this.mayLock(terrain)) return false;
    terrain.isDoorLocked = locked;
    SoundEffect.playLocal(locked ? PresetSound.lock : PresetSound.unlock);
    return true;
  }
}
