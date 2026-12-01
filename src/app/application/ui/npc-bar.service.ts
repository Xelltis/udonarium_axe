import { Injectable, signal } from '@angular/core';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { matchesSearchText, normalizeSearchText, splitSearchTerms } from '@axe/core/util/text-search';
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
   * The words the bar's list is narrowed to by name, as typed. They stay while the bar is put away
   * and shown again, as they always have for as long as the toolbar the bar hangs from stands.
   */
  readonly search = signal('');

  /**
   * Has the bar list a piece, by where it is kept and by its name, where the scope picked or the
   * words searched for leave it out: by listing all of them, and by searching for nothing. A piece
   * the bar lists under no scope, as one in the graveyard, changes neither. For a piece just registered by being let go over the bar,
   * which would otherwise seem not to have been taken.
   */
  reveal(locationName: string, name: string): void {
    if (!inNpcBarScope('all', locationName)) return;
    if (!inNpcBarScope(this._scope(), locationName)) this.setScope('all');
    if (!this.matches(name)) this.search.set('');
  }

  /** Whether a name is one the words searched for leave in the list: every name, with none searched for. */
  matches(name: string): boolean {
    const terms = splitSearchTerms(this.search());
    return terms.length < 1 || matchesSearchText(normalizeSearchText(name), terms);
  }

  /** Has the bar list another part of the room's NPCs, and has this browser keep the choice. */
  setScope(scope: NpcBarScope): void {
    this._scope.set(scope);
    writeLocal(STORAGE_KEYS.npcBarScope, scope);
  }
}
