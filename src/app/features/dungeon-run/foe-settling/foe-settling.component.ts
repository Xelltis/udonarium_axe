import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { settledAnew, type SettlingRow, settlingRowsOf } from '@axe/application/adventure/foe-settling';
import { RulesLibraryService, type RulesShelf } from '@axe/application/adventure/rules-library.service';
import type { RulesWords } from '@axe/application/adventure/rules-words';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { Logger } from '@axe/core/logging/logger';
import { ObjectStore } from '@axe/core/sync/object-store';
import { readRulesKey } from '@axe/domain/adventure/rules-key';
import { GameCharacter } from '@axe/domain/character/game-character';
import { TranslocoModule } from '@jsverse/transloco';

/** The rules of an edition, and the words they are told in. */
interface RulesRead {
  readonly shelf: RulesShelf;
  readonly words: RulesWords;
}

/**
 * What its book leaves the game master to settle of a foe of an adventure, each drawn as the foe was made: which of its
 * kinds it is, its size, its languages, a skill, whether it grants wishes. What is picked is so at once.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'foe-settling',
  templateUrl: './foe-settling.component.html',
  imports: [FormsModule, TranslocoModule],
  host: { class: 'block h-full overflow-y-auto' },
})
export class FoeSettlingComponent {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly library = inject(RulesLibraryService);
  private readonly adventure = inject(AdventureRunService);
  private readonly t = inject(TRANSLATE_FN);

  /** The foe, by its identifier. */
  readonly pieceIdentifier = signal('');

  private readonly read = signal<RulesRead | null>(null);
  private readonly piece = computed(
    () => {
      const id = this.pieceIdentifier();
      this.objectChange.versionOf(id)();
      const piece = this.objectStore.get<GameCharacter>(id);
      return piece instanceof GameCharacter ? piece : null;
    },
    { equal: () => false }
  );
  private readonly key = computed(() => {
    const key = readRulesKey(this.piece()?.rulesKey);
    return key && 'monster' in key ? key : null;
  });
  private readonly asWritten = computed(() => {
    const [key, read] = [this.key(), this.read()];
    return key?.edition === read?.shelf.edition
      ? read?.shelf.monsters.find(({ id }) => id === key?.monster)
      : undefined;
  });

  /** Whether this seat may settle it as things stand. */
  protected readonly maySettle = computed(() => {
    const piece = this.piece();
    return piece !== null && this.adventure.maySettle(piece);
  });
  protected readonly rows = computed((): readonly SettlingRow[] => {
    const [creature, read] = [this.asWritten(), this.read()];
    return creature && read ? settlingRowsOf(creature, this.key()?.variant, read.words, this.t) : [];
  });

  constructor() {
    effect(() => {
      const edition = this.key()?.edition;
      if (!edition) return;
      Promise.all([this.library.shelf(edition), this.library.words(edition)]).then(
        ([shelf, words]) => this.read.set({ shelf, words }),
        (error: unknown) => Logger.warn('[Adventure] the rules could not be read', error)
      );
    });
  }

  protected pick(id: string, picked: string): void {
    const [piece, creature] = [this.piece(), this.asWritten()];
    if (piece && creature) this.adventure.settle(piece, settledAnew(creature, this.key()?.variant, id, picked));
  }
}
