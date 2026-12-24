import { seededRandom, seedOf } from '@axe/core/util/seeded-random';
import type { AdventureZoneId } from '@axe/domain/adventure/adventure-zone';
import { isHauntedZone } from '@axe/domain/adventure/run-ailments';
import type { RunThing, RunThingKind } from '@axe/domain/adventure/run-things';
import type { PlaceDread } from '@axe/domain/rules5e/dread';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';

/** How often something of a kind terrifies or frays the mind of whoever puts a hand to it; nothing else ever does. */
const ODDS: Partial<Readonly<Record<RunThingKind, number>>> = {
  sarcophagus: 1 / 3,
  coffin: 1 / 4,
  holyFountain: 1 / 4,
  shrine: 1 / 4,
};

/** Something somebody puts a hand to, and where. */
export interface DreadAsked {
  readonly thing: Pick<RunThing, 'id' | 'kind'>;
  readonly zone: AdventureZoneId;
  readonly floor: number;
  readonly seed: number;
  readonly edition: RulesEdition;
  /** Whether the adventure goes by what the newer book says of fear and of what frays the mind (see `RunOptions`). */
  readonly dreads: boolean;
}

/**
 * What of the kind waits in something as somebody puts a hand to it, or null for nothing: a harmless apparition in what
 * the dead lie in, water that plays tricks on the mind in a spring, and at a shrine an idol of a fiend, or, where demons
 * are at home, a gate that opens on where they come from. It is worked out only then, as what waits there else is (see
 * `surpriseIn`), and comes to the same each time.
 */
export function dreadIn({ thing, zone, floor, seed, edition, dreads }: DreadAsked): PlaceDread | null {
  const odds = ODDS[thing.kind];
  if (!dreads || edition !== '5.2.1' || !odds) return null;
  if (seededRandom(seedOf(`${seed}/${floor}/${thing.id}/dread`))() >= odds) return null;
  if (thing.kind === 'holyFountain') return 'strange-water';
  if (thing.kind !== 'shrine') return 'apparition';
  return isHauntedZone(zone) ? 'nightmare-gate' : 'fiendish-idol';
}

/** Whether all who see something of the kind stand it, and not only whoever put a hand to it. */
export function isForAll(dread: PlaceDread): boolean {
  return dread === 'apparition' || dread === 'nightmare-gate';
}
