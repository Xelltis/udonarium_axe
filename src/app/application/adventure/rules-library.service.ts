import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { RulesWords } from '@axe/application/adventure/rules-words';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import type { BookKey } from '@axe/domain/adventure/rules-key';
import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import { withFeatureSpells } from '@axe/domain/rules5e/feature-spells';
import { withItemSpells } from '@axe/domain/rules5e/magic-called';
import type { Creature, RulesEdition, RulesNames, Spell } from '@axe/domain/rules5e/rules-data';
import { TranslocoService } from '@jsverse/transloco';
import { version as APP_VERSION } from '@pkg';
import { firstValueFrom } from 'rxjs';

/** An edition of the rules, read and ready to be asked. */
export interface RulesShelf {
  readonly edition: RulesEdition;
  readonly monsters: readonly Creature[];
  /** The creature a piece is, a monster of the edition or an adventurer, or undefined for one it does not have. */
  creatureOf(key: BookKey): Creature | undefined;
  readonly spells: readonly Spell[];
  spellOf(id: string): Spell | undefined;
}

/** Where the names of the books are in a language that has them; the rest go by the English ones. */
const NAMES_OF_LANGUAGE: Readonly<Record<string, string>> = { ja: 'names.ja.json' };

/**
 * The monsters and the spells of the rules, read the first time an adventure wants them: they are far
 * more than a room that goes on none should have to load. Each edition is read once. One that could
 * not be read is read again at the next asking.
 */
@Injectable({ providedIn: 'root' })
export class RulesLibraryService {
  private readonly http = inject(HttpClient);
  private readonly transloco = inject(TranslocoService);
  private readonly t = inject(TRANSLATE_FN);

  private readonly read = new Map<string, Promise<unknown>>();
  private readonly shelves = new Map<RulesEdition, Promise<RulesShelf>>();

  /** An edition of the rules. Rejects where it could not be read. */
  shelf(edition: RulesEdition): Promise<RulesShelf> {
    const known = this.shelves.get(edition);
    if (known) return known;
    const shelf = this.shelve(edition).catch((error: unknown) => {
      this.shelves.delete(edition);
      throw error;
    });
    this.shelves.set(edition, shelf);
    return shelf;
  }

  /** The words an edition of the rules is told in, in the language this screen is in now. */
  async words(edition: RulesEdition): Promise<RulesWords> {
    const file = NAMES_OF_LANGUAGE[this.transloco.getActiveLang()];
    const [shelf, names] = await Promise.all([this.shelf(edition), file ? this.fetched<RulesNames>(file) : null]);
    return new RulesWords(this.t, names, (id) => shelf.spellOf(id));
  }

  private async shelve(edition: RulesEdition): Promise<RulesShelf> {
    const [monsters, spells] = await Promise.all([
      this.fetched<Creature[]>(`srd-${edition}/monsters.json`),
      this.fetched<Spell[]>(`srd-${edition}/spells.json`),
    ]);
    const creatures = new Map(monsters.map((one) => [one.id, one]));
    const cast = new Map(spells.map((one) => [one.id, one]));
    return {
      edition,
      monsters,
      creatureOf: (key) =>
        'monster' in key
          ? creatures.get(key.monster)
          : adventurerOf(key.role, key.level, key.edition, { spells, seed: key.seed }),
      spells,
      spellOf: withFeatureSpells(
        withItemSpells((id) => cast.get(id), edition),
        edition
      ),
    };
  }

  private fetched<T>(file: string): Promise<T> {
    const known = this.read.get(file);
    if (known) return known as Promise<T>;
    const asked = firstValueFrom(this.http.get<T>(`assets/rules/${file}?v=${encodeURIComponent(APP_VERSION)}`)).catch(
      (error: unknown) => {
        this.read.delete(file);
        throw error;
      }
    );
    this.read.set(file, asked);
    return asked;
  }
}
