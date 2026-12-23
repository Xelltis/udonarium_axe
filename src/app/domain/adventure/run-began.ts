import { type AdventureZoneId, adventureZoneOf, LAST_FLOOR } from '@axe/domain/adventure/adventure-zone';
import { readSeed } from '@axe/domain/adventure/rules-key';
import { listOf, parsed, recordOf, strings, whole } from '@axe/domain/adventure/run-text';
import { ADVENTURER_ROLES, type AdventurerRole, MOST_LEVEL } from '@axe/domain/rules5e/adventurers';
import { asPicks, type ClassPicks } from '@axe/domain/rules5e/class-choices';

/** One of the party to be made ready for an adventure. */
export interface ReadyHero {
  readonly role: AdventurerRole;
  readonly level: number;
  /** The name it goes by, or empty for that of its role. */
  readonly name?: string;
  /** What draws whatever nobody chose for it, where that is settled before it is made. */
  readonly seed?: string;
  /** What was chosen for it, by the names of the choices, where anything was. */
  readonly picks?: ClassPicks;
}

/** Where an adventure was begun and with whom, for it to be begun the same way again. */
export interface RunBegan {
  readonly zone: AdventureZoneId;
  readonly floor: number;
  readonly heroes: readonly ReadyHero[];
  /** The characters somebody brought of their own, by their marks. */
  readonly own: readonly string[];
}

/** Reads where an adventure was begun and with whom, one of the party who is of no known role left out. */
export function readRunBegan(raw: unknown): RunBegan {
  const read = recordOf(parsed(raw));
  return {
    zone: adventureZoneOf(read['zone']).id,
    floor: whole(read['floor'], 1, LAST_FLOOR, 1),
    heroes: listOf(read['heroes']).flatMap((one) => {
      const { role: named, level, name, ...more } = recordOf(one);
      const role = ADVENTURER_ROLES.find((known) => known === named);
      if (!role) return [];
      const seed = readSeed(more['seed']);
      const picks = asPicks(more['picks']);
      return [
        {
          role,
          level: whole(level, 1, MOST_LEVEL, 1),
          ...(typeof name === 'string' && name ? { name } : {}),
          ...(seed ? { seed } : {}),
          ...(picks ? { picks } : {}),
        },
      ];
    }),
    own: strings(read['own']),
  };
}
