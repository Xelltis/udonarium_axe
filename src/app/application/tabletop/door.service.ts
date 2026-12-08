import { computed, inject, Injectable, untracked } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ProtocolMarksService } from '@axe/application/sync/protocol-marks.service';
import { TablePiecesService } from '@axe/application/tabletop/table-pieces.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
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
 *
 * A mechanism the master set up, such as a switch, works a door through an entry of its own instead
 * (see {@link setOpenByMechanism}), which none of those hands goes through.
 */
@Injectable({ providedIn: 'root' })
export class DoorService {
  private readonly permission = inject(RolePermissionService);
  private readonly pieces = inject(TablePiecesService);
  private readonly protocolMarks = inject(ProtocolMarksService);
  private readonly snackbar = inject(SnackbarService);
  private readonly t = inject(TRANSLATE_FN);

  /**
   * How many others in the room now run a version that knows nothing of doors locked with a key, nor of
   * switches that work doors: a locked door opens to their hand, and such a switch does nothing to the
   * door when they press it. Follows the seats coming and going.
   */
  readonly unawareSeats = computed(() => this.protocolMarks.seatsWithout('doorLockProtocol').length);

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
    this.swing(terrain, open);
    return true;
  }

  /** Opens a shut door and shuts an open one by hand, where this seat may; answers whether it did. */
  toggle(terrain: Terrain): boolean {
    return this.setOpen(terrain, !terrain.isDoorOpen);
  }

  /**
   * Opens a door or shuts it as a mechanism the master set up does, with the same sound as a hand makes;
   * answers whether it moved. It works a door locked with a key, leaving it locked, and a door this seat
   * is not shown or whose seat could not work it by hand, since the master built it to. A block that is
   * no door, and a door already standing as asked, are left as they are, without a sound.
   */
  setOpenByMechanism(terrain: Terrain, open: boolean): boolean {
    if (!terrain.isDoor || terrain.isDoorOpen === open) return false;
    this.swing(terrain, open);
    return true;
  }

  /** Opens a shut door and shuts an open one as a mechanism does (see {@link setOpenByMechanism}). */
  toggleByMechanism(terrain: Terrain): boolean {
    return this.setOpenByMechanism(terrain, !terrain.isDoorOpen);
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
    const unaware = untracked(this.unawareSeats);
    if (locked && unaware > 0)
      this.snackbar.show(this.t('feature.tabletop.contextMenu.doorLockUnaware', { count: unaware }));
    return true;
  }

  private swing(terrain: Terrain, open: boolean): void {
    terrain.isDoorOpen = open;
    SoundEffect.play(open ? PresetSound.unlock : PresetSound.lock);
  }
}
