import { Injectable, signal } from '@angular/core';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { inNpcBarScope, NpcBarScope, readNpcBarScope } from '@axe/domain/character/npc-bar-scope';

@Injectable({ providedIn: 'root' })
export class NpcBarService {
  readonly isOpen = signal(false);

  private readonly _scope = signal<NpcBarScope>(readNpcBarScope(readLocal(STORAGE_KEYS.npcBarScope)));
  /** Which of the room's NPCs the bar lists, as this browser last left it. */
  readonly scope = this._scope.asReadonly();

  /** Shows the game master's NPC bar. */
  open(): void {
    this.isOpen.set(true);
  }

  /** Puts the NPC bar away. */
  close(): void {
    this.isOpen.set(false);
  }

  /** Shows the NPC bar, or puts it away when it is already showing, from the GM toolbar. */
  toggle(): void {
    this.isOpen.update((v) => !v);
  }

  /**
   * Has the bar list a piece kept at a place, by the name of its location, where the scope picked
   * leaves it out: by listing all of them, unless it is a piece the bar lists under no scope, as one
   * in the graveyard. For a piece just registered by being let go over the bar,
   * which would otherwise seem not to have been taken.
   */
  reveal(locationName: string): void {
    if (!inNpcBarScope(this._scope(), locationName) && inNpcBarScope('all', locationName)) this.setScope('all');
  }

  /** Has the bar list another part of the room's NPCs, and has this browser keep the choice. */
  setScope(scope: NpcBarScope): void {
    this._scope.set(scope);
    writeLocal(STORAGE_KEYS.npcBarScope, scope);
  }
}
