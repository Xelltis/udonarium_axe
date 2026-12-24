import { inject, Injectable } from '@angular/core';
import { RULES_BOOKS } from '@axe/application/adventure/rules-books';
import { RulesWords } from '@axe/application/adventure/rules-words';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import type { BookKey, HeroKey } from '@axe/domain/adventure/rules-key';
import { adventurerOf, choicesMadeBy } from '@axe/domain/rules5e/adventurers';
import type { ChoiceMade } from '@axe/domain/rules5e/class-choices';
import { withFeatureSpells } from '@axe/domain/rules5e/feature-spells';
import type { ClothesOver } from '@axe/domain/rules5e/gear-armour';
import { withItemSpells } from '@axe/domain/rules5e/item-spells';
import { inVariant } from '@axe/domain/rules5e/monster-variants';
import type { Creature, RulesEdition, Spell } from '@axe/domain/rules5e/rules-data';
import { TranslocoService } from '@jsverse/transloco';

/** An edition of the rules, read and ready to be asked. */
export interface RulesShelf {
  readonly edition: RulesEdition;
  readonly monsters: readonly Creature[];
  /**
   * The creature a piece is, a monster of the edition or an adventurer, or undefined for one it does not have; an
   * adventurer in the clothes that are told, where any are, and not in those of its pack.
   */
  creatureOf(key: BookKey, clothes?: ClothesOver): Creature | undefined;
  /** All an adventurer of the edition was asked to choose as it was put together, and what it came to. */
  choicesOf(key: HeroKey): readonly ChoiceMade[];
  readonly spells: readonly Spell[];
  spellOf(id: string): Spell | undefined;
}

/**
 * The monsters and the spells of the rules, read the first time an adventure wants them: they are far
 * more than a room that goes on none should have to load. Each edition is put together once. One that
 * could not be read is asked for again the next time.
 */
@Injectable({ providedIn: 'root' })
export class RulesLibraryService {
  private readonly books = inject(RULES_BOOKS);
  private readonly transloco = inject(TranslocoService);
  private readonly t = inject(TRANSLATE_FN);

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
    const [shelf, names] = await Promise.all([this.shelf(edition), this.books.names(this.transloco.getActiveLang())]);
    return new RulesWords(this.t, names, (id) => shelf.spellOf(id), edition);
  }

  private async shelve(edition: RulesEdition): Promise<RulesShelf> {
    const { monsters, spells } = await this.books.book(edition);
    const creatures = new Map(monsters.map((one) => [one.id, one]));
    const cast = new Map(spells.map((one) => [one.id, one]));
    const settled = new Map<string, Creature>();
    return {
      edition,
      monsters,
      creatureOf: (key, clothes) => {
        if (!('monster' in key))
          return adventurerOf(key.role, key.level, key.edition, {
            spells,
            seed: key.seed,
            picks: key.picks,
            pack: key.pack,
            clothes,
          });
        const written = `${key.monster}/${key.variant ?? ''}`;
        const creature = creatures.get(key.monster);
        if (creature && !settled.has(written)) settled.set(written, inVariant(creature, key.variant, spells));
        return settled.get(written);
      },
      choicesOf: ({ role, level, edition: of, seed, picks, pack }) =>
        choicesMadeBy(role, level, of, { spells, seed, picks, pack }),
      spells,
      spellOf: withFeatureSpells(
        withItemSpells((id) => cast.get(id), edition),
        edition
      ),
    };
  }
}
