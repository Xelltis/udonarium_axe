import type { Injector } from '@angular/core';
import { RulesLibraryService } from '@axe/application/adventure/rules-library.service';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import type { CreatureType } from '@axe/domain/rules5e/creature-types';
import { RULES_EDITIONS } from '@axe/domain/rules5e/rules-data';

/**
 * The kind of every monster of an edition of the rules, by what a piece of it is by the rules with
 * nothing settled of it, as `CreatureTypesService` asks for them; none for a name that is no edition's.
 */
export async function creatureTypesOf(injector: Injector, named: string): Promise<Map<string, CreatureType>> {
  const edition = RULES_EDITIONS.find((one) => one === named);
  if (!edition) return new Map();
  const shelf = await injector.get(RulesLibraryService).shelf(edition);
  return new Map(shelf.monsters.map(({ id: monster, type }) => [writeRulesKey({ edition, monster }), type] as const));
}
