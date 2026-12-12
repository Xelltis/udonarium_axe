import { computed, inject, Injectable, signal } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ObjectStore } from '@axe/core/sync/object-store';
import { DEFAULT_MINIGAME_LOOK, isMinigameLook, type MinigameLook } from '@axe/domain/minigame/minigame-look';
import { Config } from '@axe/domain/peer/config';

/** The dressing this browser chose for the table, or null where it follows the room's. */
function storedLook(): MinigameLook | null {
  const stored = readLocal(STORAGE_KEYS.minigameLook);
  return isMinigameLook(stored) ? stored : null;
}

/**
 * Which dressing the table of the room's games of chance wears on this screen, every game alike: the
 * one this browser chose, or the room's, which the game master chooses for everyone who has not chosen
 * their own.
 */
@Injectable({ providedIn: 'root' })
export class MinigameLookService {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly objectStore = inject(ObjectStore);
  private readonly permission = inject(RolePermissionService);
  private readonly own = signal<MinigameLook | null>(storedLook());

  /** The dressing this browser chose, or null where it follows the room's. */
  readonly chosen = this.own.asReadonly();

  /**
   * The room's dressing, the default before the room has its config. The config is looked up rather
   * than made here, so that reading this never makes one.
   */
  readonly roomLook = computed<MinigameLook>(() => {
    this.objectChange.versionOf('Config')();
    return this.objectStore.get<Config>('Config')?.minigameLook ?? DEFAULT_MINIGAME_LOOK;
  });

  /** The dressing shown on this screen. */
  readonly look = computed<MinigameLook>(() => this.own() ?? this.roomLook());

  /** Chooses a dressing for this browser, or with null goes back to following the room's. */
  choose(look: MinigameLook | null): void {
    writeLocal(STORAGE_KEYS.minigameLook, look);
    this.own.set(look);
  }

  /** Whether this reader may choose the room's dressing, which only the game master may. */
  mayChooseForRoom(): boolean {
    return this.permission.canEditShared();
  }

  /** Chooses the room's dressing for everyone who has not chosen their own; answers whether it was. */
  chooseForRoom(look: MinigameLook): boolean {
    if (!this.mayChooseForRoom()) return false;
    Config.instance.minigameLook = look;
    return true;
  }
}
