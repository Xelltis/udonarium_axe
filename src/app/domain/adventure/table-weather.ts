import { type AmbienceKind, DEFAULT_AMBIENCE_DENSITY } from '@axe/domain/effect/ambience/ambience-kind';
import type { BattleGround } from '@axe/domain/rules5e/battle-ground';
import type { Weather } from '@axe/domain/rules5e/climate';
import type { GameTable } from '@axe/domain/tabletop/game-table';
import { tableSkyKindOf } from '@axe/domain/tabletop/table-sky';

/** What each kind of weather that is hard on those out in it is by the rules. */
const FOUL: Readonly<Record<string, Weather>> = {
  rain: { falls: 'rain' },
  storm: { falls: 'rain', wind: true },
  snow: { falls: 'snow' },
  blizzard: { falls: 'snow', wind: true },
  sand: { wind: true, sand: true },
  gale: { wind: true },
};

/** The kinds of weather there are only out under the sky: what falls from it, blows through the open or is seen in it. */
const UNDER_THE_SKY: ReadonlySet<string> = new Set<AmbienceKind>([
  'rain',
  'storm',
  'snow',
  'blizzard',
  'hail',
  'diamonddust',
  'sand',
  'gale',
  'clouds',
  'rainbow',
  'aurora',
  'meteors',
]);

/** What is asked of a table for the sky over it. */
type Skied = Pick<GameTable, 'skyKind' | 'weatherKind'> & Partial<Pick<GameTable, 'weatherDensity'>>;

/**
 * What there is over a table, for the rules to go by: it is out of doors where it shows a sky, or where the
 * weather laid on it is one there is only under the sky, and in a storm where the weather laid on it is one. Of the weather there is
 * nothing to tell where that is laid on it more thinly than it is of itself. A dungeon as it is made has none of these,
 * till the master of the game puts one on its table.
 */
export function skyOfTable({
  skyKind,
  weatherKind,
  weatherDensity = DEFAULT_AMBIENCE_DENSITY,
}: Skied): Pick<BattleGround, 'outdoors' | 'stormy' | 'weather'> {
  if (!UNDER_THE_SKY.has(weatherKind) && tableSkyKindOf(skyKind) !== 'clock') return {};
  const weather =
    Object.hasOwn(FOUL, weatherKind) && weatherDensity >= DEFAULT_AMBIENCE_DENSITY ? FOUL[weatherKind] : null;
  return { outdoors: true, ...(weatherKind === 'storm' ? { stormy: true } : {}), ...(weather ? { weather } : {}) };
}
