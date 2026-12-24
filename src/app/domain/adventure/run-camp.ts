import { type Begun, readBegun, readLiving, readWorks } from '@axe/domain/adventure/downtime';
import { type March, readMarch } from '@axe/domain/adventure/forced-march';
import { parsed, recordOf } from '@axe/domain/adventure/run-text';
import { readWatches, type WatchesChosen } from '@axe/domain/adventure/watches';
import type { Larder } from '@axe/domain/rules5e/fare';
import { type Errand, ERRANDS } from '@axe/domain/rules5e/journeys';
import { isLampId, type Lamp, type LampId, type Lights, type LyingLamp } from '@axe/domain/rules5e/lamps';
import type { Living } from '@axe/domain/rules5e/living';
import { TRAVEL_PACES, type TravelPace } from '@axe/domain/rules5e/travel-pace';

/** How the party of an adventure goes about it with no fight on: what it settled on, and what comes of the days gone by. */
export interface RunCamp {
  /** Which watch of a night each of them has chosen to stand, by their marks (see `watchesOf`). */
  readonly watches: WatchesChosen;
  /**
   * What the party has to eat and to drink besides whole rations. An adventure begun before anybody counted that has
   * none, and nobody goes hungry in it.
   */
  readonly larder?: Larder;
  /**
   * The lights it left burning on the floor it is on, and those it has begun. In an adventure begun before anybody
   * counted that there is nothing here, and whoever has a light on its piece goes about with it for good.
   */
  readonly lights?: Lights;
  /** How fast the party has chosen to go about; at a plain pace where it has not. */
  readonly pace?: TravelPace;
  /** Whether its lights are out while it rests, to be lit again after; they burn on where nothing is said. */
  readonly dark?: true;
  /** What each of them sees to while they travel, besides keeping an eye out, by their marks. */
  readonly errands?: Readonly<Record<string, Errand>>;
  /** How it lives while it stays somewhere between adventures; modestly where nothing is said. */
  readonly living?: Living;
  /** What each of them gives the days of such a stay to, by their marks (see `workKey`). */
  readonly works?: Readonly<Record<string, string>>;
  /** How far what they began in one has come. */
  readonly begun?: Begun;
  /** From what time on it may ask again after the materials of what those were not to be had for, by what that is. */
  readonly sought?: Readonly<Record<string, number>>;
  /** How long it has been on its feet since its day began. */
  readonly march?: March;
  /** How much the thin ice of a floor bears that somebody has trodden on already (see `Battle.iceBears`). */
  readonly ice?: { readonly floor: number; readonly bears: Readonly<Record<string, number>> };
}

/** Reads how the party goes about an adventure, as one that has settled on nothing where nothing is written. */
export function readRunCamp(raw: unknown): RunCamp {
  const read = recordOf(parsed(raw));
  const larder = readLarder(read['larder']);
  const lights = readLights(read['lights']);
  const ice = readIce(read['ice']);
  const pace = TRAVEL_PACES.find((one) => one === read['pace']);
  const march = readMarch(read['march']);
  const living = readLiving(read['living']);
  const works = readWorks(read['works']);
  const errands = readErrands(read['errands']);
  const begun = readBegun(read['begun']);
  const sought = readBegun(read['sought']);
  return {
    watches: readWatches(read['watches']),
    ...(larder ? { larder } : {}),
    ...(lights ? { lights } : {}),
    ...(ice ? { ice } : {}),
    ...(pace ? { pace } : {}),
    ...(march ? { march } : {}),
    ...(read['dark'] === true ? { dark: true as const } : {}),
    ...(living ? { living } : {}),
    ...(Object.keys(errands).length > 0 ? { errands } : {}),
    ...(Object.keys(works).length > 0 ? { works } : {}),
    ...(Object.keys(begun).length > 0 ? { begun } : {}),
    ...(Object.keys(sought).length > 0 ? { sought } : {}),
  };
}

/** Writes how the party goes about an adventure. */
export function writeRunCamp(camp: RunCamp): string {
  return JSON.stringify(camp);
}

function readErrands(raw: unknown): Record<string, Errand> {
  return Object.fromEntries(
    Object.entries(recordOf(raw)).flatMap(([mark, said]) => {
      const errand = ERRANDS.find((one) => one === said);
      return errand ? [[mark, errand] as const] : [];
    })
  );
}

function readLarder(raw: unknown): Larder | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const { opened, water, fresh } = recordOf(raw);
  const { food, left } = recordOf(fresh);
  const made = { food: amount(food), left: amount(left) };
  return {
    opened: Math.min(1, amount(opened)),
    ...(typeof water === 'number' ? { water: amount(water) } : {}),
    ...(made.food > 0 && made.left > 0 ? { fresh: made } : {}),
  };
}

function readLights(raw: unknown): Lights | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const { lying, begun } = recordOf(raw);
  const left = Object.entries(recordOf(begun)).flatMap(([id, some]): [LampId, number[]][] => {
    const rounds = Array.isArray(some) ? some.map(amount).filter((one) => one > 0) : [];
    return isLampId(id) && rounds.length > 0 ? [[id, rounds]] : [];
  });
  return { lying: Array.isArray(lying) ? lying.flatMap(readLying) : [], begun: Object.fromEntries(left) };
}

function readLying(raw: unknown): LyingLamp[] {
  const read = recordOf(raw);
  const { at, by, seat } = read;
  const lamp = readLamp(read);
  if (!lamp || typeof at !== 'number' || !Number.isInteger(at) || at < 0 || typeof by !== 'string') return [];
  return [{ ...lamp, at, by, ...(typeof seat === 'string' && seat ? { seat } : {}) }];
}

function readIce(raw: unknown): RunCamp['ice'] {
  const { floor, bears } = recordOf(raw);
  const known = Object.entries(recordOf(bears)).filter((one): one is [string, number] => amount(one[1]) > 0);
  return amount(floor) > 0 && known.length > 0 ? { floor: amount(floor), bears: Object.fromEntries(known) } : undefined;
}

/** Reads a light that burns, or null where there is none. */
export function readLamp(raw: unknown): Lamp | null {
  const { id, left, low, way, braved } = recordOf(raw);
  if (!isLampId(id) || amount(left) <= 0) return null;
  const { x, y } = recordOf(way);
  return {
    id,
    left: amount(left),
    ...(low === true ? { low } : {}),
    ...(typeof x === 'number' && typeof y === 'number' ? { way: { x, y } } : {}),
    ...(typeof braved === 'string' ? { braved } : {}),
  };
}

/** So much of something, none of it for anything that is no such number. */
function amount(raw: unknown): number {
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? raw : 0;
}
