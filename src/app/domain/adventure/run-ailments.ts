import type { AdventureZoneId } from '@axe/domain/adventure/adventure-zone';
import type { RunThing } from '@axe/domain/adventure/run-things';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/** The places of an adventure as foul as a sewer, where the plague of those is about. */
const FOUL_ZONES: readonly AdventureZoneId[] = ['cathedral', 'catacombs'];
/** The places the water of a spring may be tainted in, and how often it is there. */
const TAINTED_ZONES: readonly AdventureZoneId[] = ['catacombs', 'caverns'];
const TAINTED_CHANCE = 1 / 4;
/** The place demons without a body wait in. */
const HAUNTED_ZONES: readonly AdventureZoneId[] = ['keep'];

/** The creatures some of which carry the plague of the sewers, and how often a band of them does. */
const CARRIERS: Readonly<Record<RulesEdition, readonly string[]>> = {
  '5.1': ['rat', 'giant-rat', 'swarm-of-rats', 'wererat'],
  '5.2.1': ['rat', 'giant-rat', 'swarm-of-rats', 'wererat', 'otyugh'],
};
const CARRIER_CHANCE = 1 / 3;

/** How often one of the foes of a floor has the fever that makes one laugh. */
const FEVER_CHANCE = 1 / 8;

/** One of the foes of a floor just set out, by the mark of its piece. */
export interface FoeMet {
  readonly mark: string;
  readonly creature: Pick<Creature, 'id' | 'type' | 'tags'>;
}

/** What the sicknesses of a floor are dealt out over. */
export interface AilingWanted {
  readonly zone: AdventureZoneId;
  readonly edition: RulesEdition;
  /** Its foes, band by band. */
  readonly bands: readonly (readonly FoeMet[])[];
  readonly things: readonly RunThing[];
  readonly draw: Draw;
}

/** What there is to catch on a floor, but for its filth: of whom, and of which of its springs. */
export interface Ailing {
  /** The marks of the foes who carry the plague of the sewers. */
  readonly carriers: readonly string[];
  /** The mark of the foe who has the fever that makes one laugh, where one does. */
  readonly feverish?: string;
  /** The springs whose water is tainted, by their ids. */
  readonly foul: readonly string[];
}

/** Whether a place is as foul as a sewer, so that there may be filth about it with the plague of those in it. */
export function isFoulZone(zone: AdventureZoneId): boolean {
  return FOUL_ZONES.includes(zone);
}

/** Whether a place is so desecrated that demons without a body wait there for somebody to have. */
export function isHauntedZone(zone: AdventureZoneId): boolean {
  return HAUNTED_ZONES.includes(zone);
}

/**
 * Deals out who of a floor’s foes has a sickness to be caught, and which of its springs give one: vermin that carry the
 * plague of the sewers in places as foul, now and then a humanoid with the fever, and water that rots the eyes. The
 * same draws deal out the same.
 */
export function ailingOf({ zone, edition, bands, things, draw }: AilingWanted): Ailing {
  const isVermin = ({ creature: { id } }: FoeMet): boolean => CARRIERS[edition].includes(id);
  const carriers = bands.flatMap((band) => {
    const vermin = isFoulZone(zone) ? band.filter(isVermin) : [];
    return vermin.length > 0 && draw() < CARRIER_CHANCE ? vermin.map(({ mark }) => mark) : [];
  });
  const mayLaugh = bands
    .flat()
    .filter(({ creature: { type, tags = [] } }) => type === 'humanoid' && !tags.includes('gnome'));
  const isAbout = mayLaugh.length > 0 && draw() < FEVER_CHANCE;
  const feverish = isAbout ? mayLaugh[Math.floor(draw() * mayLaugh.length)].mark : undefined;
  const springs = TAINTED_ZONES.includes(zone) ? things.filter(({ kind }) => kind === 'holyFountain') : [];
  const foul = springs.filter(() => draw() < TAINTED_CHANCE).map(({ id }) => id);
  return { carriers, ...(feverish === undefined ? {} : { feverish }), foul };
}
