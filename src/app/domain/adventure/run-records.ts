import { BAND_MOODS, type BandMood } from '@axe/domain/adventure/band-moods';
import { listOf, parsed, recordOf, strings, whole } from '@axe/domain/adventure/run-text';
import type { DroppedWeapon, Fighter, StandingSpell, StandingWall, WallSection } from '@axe/domain/rules5e/battle';
import { ENCOUNTER_GRADES, type EncounterGrade } from '@axe/domain/rules5e/encounter-grades';
import { fixtureOfId } from '@axe/domain/rules5e/fixture-ids';
import type { WallForm } from '@axe/domain/rules5e/rules-data';
import type { Market } from '@axe/domain/rules5e/wares';

/** How quickly what moves by itself is shown. */
export const RUN_PACES = ['plain', 'quick', 'instant'] as const;
export type RunPace = (typeof RUN_PACES)[number];

/** How much treasure a floor holds. */
export const RUN_TREASURES = ['little', 'plain', 'much'] as const;
export type RunTreasure = (typeof RUN_TREASURES)[number];

/** How warm it is where an adventure goes on: as its place is of itself, or as the seat that set it out had it. */
export const RUN_CLIMATES = ['place', 'mild', 'cold', 'heat'] as const;
export type RunClimate = (typeof RUN_CLIMATES)[number];

/** How high up it goes on: no higher than anybody lives, ten thousand feet up, or twenty thousand. */
export const RUN_ALTITUDES = ['low', 'high', 'highest'] as const;
export type RunAltitude = (typeof RUN_ALTITUDES)[number];

/** What the foes of an adventure are drawn as: each as the creature it is, or as the coin of its kind. */
export const FOE_LOOKS = ['pictures', 'coins'] as const;
export type FoeLook = (typeof FOE_LOOKS)[number];

/** How large the place is where the party buys and sells what is magic by the newer book, from no such trade at all. */
export const MARKETS = ['none', 'town', 'city', 'wondrous'] as const satisfies readonly Market[];

/** What is chosen for an adventure besides its place and its party. */
export interface RunOptions {
  /** Whether the game master's seat sees no more than the party does. */
  readonly masterExplores: boolean;
  /** How many rooms a floor has. */
  readonly rooms: number;
  readonly traps: number;
  readonly treasure: RunTreasure;
  readonly pace: RunPace;
  /** Whether the rest of the party goes along with the one who is moved. */
  readonly marchesTogether: boolean;
  /** Whether a piece is stopped where somebody first notices it. */
  readonly stopsAtNotice: boolean;
  /** Whether those who were not noticed catch the others off their guard. */
  readonly surprise: boolean;
  /** Whether a foe strikes at one who is down while others still stand. */
  readonly strikesTheFallen: boolean;
  /** Whether the floors gone through are kept. */
  readonly keepsFloors: boolean;
  /** Whether a floor may have sicknesses to catch about it, and demons without a body. */
  readonly ailments: boolean;
  /** Whether what drives the mind mad does so by the tables of the older book, where it may. */
  readonly madness: boolean;
  /** Whether there is what terrifies and what frays the mind about, as the newer book lets there be. */
  readonly dreads: boolean;
  /** Whether a druid of the older rules turns into ordinary beasts and those it has met alone, or into any there is. */
  readonly beastsMet: boolean;
  /** Whether the party needs something to eat and to drink every day, as both books have it. */
  readonly supplies: boolean;
  /** Whether there is no water in the place to fill a skin with, but what stands or runs there to be seen. */
  readonly dry: boolean;
  /** How warm it is there, and how high up it lies (see `climeOf`). */
  readonly climate: RunClimate;
  readonly altitude: RunAltitude;
  /**
   * Whether those of the highest level gain a feat for all they live through beyond it, as the newer book lets it be.
   */
  readonly featsBeyond: boolean;
  readonly foeLook: FoeLook;
  readonly market: Market;
}

export const DEFAULT_RUN_OPTIONS: RunOptions = {
  masterExplores: true,
  rooms: 16,
  traps: 4,
  treasure: 'plain',
  pace: 'plain',
  marchesTogether: true,
  stopsAtNotice: true,
  surprise: true,
  strikesTheFallen: false,
  keepsFloors: false,
  ailments: true,
  madness: false,
  dreads: false,
  beastsMet: true,
  supplies: true,
  dry: false,
  climate: 'place',
  altitude: 'low',
  featsBeyond: false,
  foeLook: 'pictures',
  market: 'town',
};

/** The fewest and the most rooms a floor may be asked for, and the most traps. */
export const RUN_ROOMS = { least: 5, most: 20 } as const;
export const MOST_RUN_TRAPS = 8;

/** How an adventure comes to an end by itself: its last foe beaten, or the whole party down. */
export const RUN_ENDS = ['won', 'lost'] as const;
export type RunEnd = (typeof RUN_ENDS)[number];

/** A band of foes of the floor, as the run keeps it. */
export interface RunBand {
  readonly id: string;
  /** The room it was set out in, by its place among the rooms of the floor. */
  readonly room: number;
  readonly mood: BandMood;
  readonly boss: boolean;
  /** Its foes, by their marks. */
  readonly pieces: readonly string[];
  /** Those of them that another of them has split off, which are worth nothing beside what that is worth itself. */
  readonly halves?: readonly string[];
  /** Whether it has been roused, and fights. */
  readonly roused: boolean;
  /** Whether it has come to harm with no fight on, and is about to come at the party for it. */
  readonly stung?: boolean;
  /** Whether those of it got away from a fight as they were brought down, and are not beaten yet (see `partFled`). */
  readonly fled?: boolean;
  /** Those of it alive after the fight that beat it, knocked out or talked out of it (see `partWoken`). */
  readonly spared?: readonly string[];
  /** Whether those of it were beaten once already and have come round since, being worth nothing any more. */
  readonly woken?: boolean;
}

/** The fight going on. */
export interface RunFight {
  /** The bands in it. */
  readonly bands: readonly string[];
  /** Those in it, by their marks and in the order they act in. */
  readonly order: readonly string[];
  readonly standing: readonly StandingSpell[];
  /** Whose turn is being played, or nothing before the first, and the round it is in, so that none is played twice. */
  readonly who: string;
  readonly round: number;
  /**
   * How many things have been done in it, which tells what a hand asks for now from what it asked for before the last.
   */
  readonly nth: number;
  /** Whether the last thing done is still being shown, for which the next one waits. */
  readonly busy: boolean;
  /** Whether the party struck first, at foes who had not noticed them. */
  readonly ambush: boolean;
  /** Whether it was the other way about, with foes lying in wait springing out at a party who had not seen them. */
  readonly sprung: boolean;
  /** The weapons pulled out of the hands of those in it, lying where they were put; none where nothing is written. */
  readonly dropped?: readonly DroppedWeapon[];
  /**
   * Those who may still change places with an ally in the order before the first turn is given (see `swapInitiative`),
   * by their marks, none of them where it is only to be settled who acts first of those who rolled the same (see
   * `settleTie`); nothing where there is neither, or once that turn has been given.
   */
  readonly swaps?: readonly string[];
  /** Those who have a second turn in the first round still to come, by their marks (see `twiceIn`). */
  readonly again?: readonly string[];
  /**
   * Whether the turn being played is somebody's second of the round, or is to be, once it has begun (`'due'`), or
   * whether they are to have another right after it, time standing still for everybody else (`'still'`).
   */
  readonly second?: 'due' | 'on' | 'still';
}

/** What is kept of a fighter besides what its piece and its sheet say. */
export type FighterKept = Partial<Omit<Fighter, 'id' | 'side' | 'creature' | 'at' | 'span' | 'hp' | 'maxHp'>>;

/** The settings of the room an adventure changes for as long as it goes on, as they were before it. */
export interface RoomBefore {
  readonly sortTag: string;
  readonly sortOrder: string;
  readonly sortTag2nd: string;
  readonly sortOrder2nd: string;
  readonly sortMore: string;
  readonly dataTag: string;
  readonly turnOrderMode: string;
  /**
   * The room's clock as `writeGameClock` wrote it, which the adventure moves as its own; empty where it was not taken
   * over.
   */
  readonly gameClock: string;
}

/** The seat running an adventure, by its peer id, and which of the claims on it this is. */
export interface RunClaim {
  readonly seat: string;
  readonly count: number;
}

/** Reads what was chosen for an adventure, each that is missing or makes no sense as it comes. */
export function readRunOptions(raw: unknown): RunOptions {
  const read = recordOf(parsed(raw));
  const flag = (key: keyof RunOptions): boolean =>
    typeof read[key] === 'boolean' ? (read[key] as boolean) : (DEFAULT_RUN_OPTIONS[key] as boolean);
  return {
    masterExplores: flag('masterExplores'),
    rooms: whole(read['rooms'], RUN_ROOMS.least, RUN_ROOMS.most, DEFAULT_RUN_OPTIONS.rooms),
    traps: whole(read['traps'], 0, MOST_RUN_TRAPS, DEFAULT_RUN_OPTIONS.traps),
    treasure: RUN_TREASURES.find((one) => one === read['treasure']) ?? DEFAULT_RUN_OPTIONS.treasure,
    pace: RUN_PACES.find((one) => one === read['pace']) ?? DEFAULT_RUN_OPTIONS.pace,
    marchesTogether: flag('marchesTogether'),
    stopsAtNotice: flag('stopsAtNotice'),
    surprise: flag('surprise'),
    strikesTheFallen: flag('strikesTheFallen'),
    keepsFloors: flag('keepsFloors'),
    ailments: flag('ailments'),
    madness: flag('madness'),
    dreads: flag('dreads'),
    beastsMet: flag('beastsMet'),
    supplies: flag('supplies'),
    dry: flag('dry'),
    climate: RUN_CLIMATES.find((one) => one === read['climate']) ?? DEFAULT_RUN_OPTIONS.climate,
    altitude: RUN_ALTITUDES.find((one) => one === read['altitude']) ?? DEFAULT_RUN_OPTIONS.altitude,
    featsBeyond: flag('featsBeyond'),
    foeLook: FOE_LOOKS.find((one) => one === read['foeLook']) ?? DEFAULT_RUN_OPTIONS.foeLook,
    market: MARKETS.find((one) => one === read['market']) ?? DEFAULT_RUN_OPTIONS.market,
  };
}

/** What was chosen for an adventure with some of it changed, keeping what a later version wrote beside it. */
export function changeRunOptions(raw: unknown, change: Partial<RunOptions>): string {
  return JSON.stringify({ ...recordOf(parsed(raw)), ...readRunOptions(raw), ...change });
}

/** How hard an adventure is, the middle one for one that says nothing. */
export function readRunGrade(raw: unknown): EncounterGrade {
  return ENCOUNTER_GRADES.find((grade) => grade === raw) ?? 'moderate';
}

/** Reads how an adventure ended, or null for one that goes on. */
export function readRunEnd(raw: unknown): RunEnd | null {
  return RUN_ENDS.find((end) => end === raw) ?? null;
}

/** What a piece was drawn as and how many cells it took before it took another shape. */
export interface ShapedFrom {
  readonly picture: string;
  readonly model: string;
  readonly size: number;
  /**
   * Where it only looks like somebody else (see `BoonGiven.disguised`), whether its name was hidden before that: it is
   * till whoever it is up against sees through that.
   */
  readonly masked?: { readonly hidden: boolean };
}

/**
 * Reads what those in another shape were drawn as in their own, by their marks; one that says too little is left out.
 */
export function readShaped(raw: unknown): Record<string, ShapedFrom> {
  const shaped: Record<string, ShapedFrom> = {};
  for (const [mark, one] of Object.entries(recordOf(parsed(raw)))) {
    const { picture, model, size, masked } = recordOf(one);
    if (typeof picture !== 'string' || typeof size !== 'number' || !(size > 0)) continue;
    const hidden = masked === undefined ? {} : { masked: { hidden: recordOf(masked)['hidden'] === true } };
    shaped[mark] = { picture, model: typeof model === 'string' ? model : '', size, ...hidden };
  }
  return shaped;
}

/** Reads a list of the marks pieces go by. */
export function readMarks(raw: unknown): string[] {
  return strings(parsed(raw));
}

/** Reads the bands of a floor, one that names no pieces left out. */
export function readRunBands(raw: unknown): RunBand[] {
  return listOf(parsed(raw)).flatMap((one) => {
    const read = recordOf(one);
    const pieces = strings(read['pieces']);
    const halves = strings(read['halves']);
    const spared = strings(read['spared']);
    if (typeof read['id'] !== 'string' || pieces.length < 1) return [];
    return [
      {
        id: read['id'],
        room: whole(read['room'], 0, 999, 0),
        mood: BAND_MOODS.find((mood) => mood === read['mood']) ?? 'guard',
        boss: read['boss'] === true,
        pieces,
        roused: read['roused'] === true,
        ...(read['stung'] === true && { stung: true }),
        ...(read['fled'] === true && { fled: true }),
        ...(halves.length > 0 && { halves }),
        ...(spared.length > 0 && { spared }),
        ...(read['woken'] === true && { woken: true }),
      },
    ];
  });
}

/** Reads the fight going on, or null where there is none. */
export function readRunFight(raw: unknown): RunFight | null {
  const read = recordOf(parsed(raw));
  const order = strings(read['order']);
  if (order.length < 1) return null;
  const dropped = listOf(read['dropped']).flatMap(readDropped);
  return {
    bands: strings(read['bands']),
    order,
    standing: readAllStanding(read['standing']),
    who: typeof read['who'] === 'string' ? read['who'] : '',
    round: whole(read['round'], 0, Number.MAX_SAFE_INTEGER, 0),
    nth: whole(read['nth'], 0, Number.MAX_SAFE_INTEGER, 0),
    busy: read['busy'] === true,
    ambush: read['ambush'] === true,
    sprung: read['sprung'] === true,
    ...(dropped.length > 0 && { dropped }),
    ...(Array.isArray(read['swaps']) && { swaps: strings(read['swaps']) }),
    ...(Array.isArray(read['again']) && { again: strings(read['again']) }),
    ...((read['second'] === 'due' || read['second'] === 'on' || read['second'] === 'still') && {
      second: read['second'],
    }),
  };
}

/** Reads how many hit points what stands about the floor has lost, by the names of those; nothing for anything else. */
export function readRunWorn(raw: unknown): Record<string, number> {
  return Object.fromEntries(
    Object.entries(recordOf(parsed(raw))).filter(
      (one): one is [string, number] =>
        fixtureOfId(one[0]) !== undefined && Number.isInteger(one[1]) && Number(one[1]) > 0
    )
  );
}

/** Reads what spells have left on the floor with no fight going on. */
export function readRunStanding(raw: unknown): StandingSpell[] {
  return readAllStanding(parsed(raw));
}

function readAllStanding(raw: unknown): StandingSpell[] {
  return numbered(listOf(raw).flatMap(readStanding));
}

/** Reads a weapon lying on the board; one that does not say whose it is, what it is or where it lies is left out. */
function readDropped(raw: unknown): DroppedWeapon[] {
  const { who, name, at, own } = recordOf(raw);
  const isCell = typeof at === 'number' && Number.isInteger(at) && at >= 0;
  if (typeof who !== 'string' || typeof name !== 'string' || !isCell) return [];
  return [{ who, name, at, ...(own === true ? { own } : {}) }];
}

/**
 * Reads a spell left lying; one that names no spell is left out. Its wall is read as written, and one that says too
 * little of itself is left out, the spell lying as one with no wall.
 */
function readStanding(raw: unknown): StandingSpell[] {
  const read = recordOf(raw);
  if (typeof read['spell'] !== 'string') return [];
  const { wall, ...rest } = read;
  const kept = readStandingWall(wall);
  return [{ ...(rest as unknown as StandingSpell), ...(kept ? { wall: kept } : {}) }];
}

/**
 * Gives each wall read a number of its own among them, where it has none or one a wall before it has, so that the
 * sections of no two are taken for each other.
 */
function numbered(standing: StandingSpell[]): StandingSpell[] {
  const taken = new Set<number>();
  let next = Math.max(0, ...standing.map((one) => one.wall?.key ?? 0));
  return standing.map((one) => {
    if (!one.wall) return one;
    if (one.wall.key > 0 && !taken.has(one.wall.key)) {
      taken.add(one.wall.key);
      return one;
    }
    next += 1;
    return { ...one, wall: { ...one.wall, key: next } };
  });
}

const WALL_FORMS: readonly WallForm[] = ['straight', 'path', 'panels', 'ring', 'dome', 'globe'];

/**
 * Reads a wall a spell left: its cells and its shape, or nothing where those are not there. A section whose hit
 * points are not written is left out, so that its cells stand as they are, never read as broken, and the layers
 * broken of one written without them are none.
 */
function readStandingWall(raw: unknown): StandingWall | undefined {
  const read = recordOf(raw);
  const cells = cellsIn(read['cells']);
  const form = WALL_FORMS.find((one) => one === read['form']);
  if (cells.length < 1 || !form) return undefined;
  const side = cellsIn(read['side']);
  const broken = whole(read['broken'], 0, 1000, 0);
  const built = cellsIn(read['built']);
  const up = whole(read['up'], 0, 1000, 0);
  const sections = listOf(read['sections']).flatMap((one): WallSection[] => {
    const section = recordOf(one);
    const at = cellsIn(section['cells']);
    const hp = section['hp'];
    return at.length > 0 && typeof hp === 'number' && Number.isFinite(hp) ? [{ cells: at, hp }] : [];
  });
  return {
    key: whole(read['key'], 0, Number.MAX_SAFE_INTEGER, 0),
    cells,
    form,
    high: whole(read['high'], 0, 1000, 0),
    ...(up > 0 ? { up } : {}),
    ...(side.length > 0 ? { side } : {}),
    ...(sections.length > 0 ? { sections } : {}),
    ...(built.length > 0 ? { built } : {}),
    ...(broken > 0 ? { broken } : {}),
    ...(read['flat'] === true ? { flat: true as const } : {}),
    ...slopesIn(read['slopes']),
    ...(Array.isArray(read['spares']) ? { spares: strings(read['spares']) } : {}),
  };
}

/** How a wall that is a ramp goes down, where that is written as it is. */
function slopesIn(value: unknown): Pick<StandingWall, 'slopes'> {
  const { each, from } = recordOf(value);
  const [cell] = cellsIn([from]);
  return (each === 1 || each === 2) && cell !== undefined ? { slopes: { each, from: cell } } : {};
}

/** The cells of a list, what is not one left out. */
function cellsIn(value: unknown): number[] {
  return listOf(value).filter((one): one is number => typeof one === 'number' && Number.isInteger(one) && one >= 0);
}

/** Reads what is kept of the fighters, by the marks of their pieces. */
export function readFightersKept(raw: unknown): Record<string, FighterKept> {
  const kept: Record<string, FighterKept> = {};
  for (const [id, one] of Object.entries(recordOf(parsed(raw)))) {
    if (one && typeof one === 'object' && !Array.isArray(one)) kept[id] = asFamiliar(withSapped(one as OlderKept));
  }
  return kept;
}

/** What an older room kept of a fighter: how many of its most hit points were taken, and not by what. */
type OlderKept = FighterKept & { readonly maxHpLost?: number };

function withSapped({ maxHpLost, ...kept }: OlderKept): FighterKept {
  if (kept.sapped || !maxHpLost) return kept;
  return { ...kept, sapped: [{ name: '', from: '', amount: maxHpLost, till: 'rest' }] };
}

/** What an older room kept of a familiar, as one that takes no turns, read as the familiar it is. */
function asFamiliar(kept: FighterKept): FighterKept {
  const { idle, ...own } = kept;
  const isOlder = idle && !kept.familiar && kept.effects?.some(({ binds, name }) => binds && name === 'find-familiar');
  return isOlder ? { ...own, familiar: true } : kept;
}

/** Reads the settings the room had before, or null where they were not taken down, as from an older seat. */
export function readRoomBefore(raw: unknown): RoomBefore | null {
  const read = recordOf(parsed(raw));
  if (Object.keys(read).length < 1) return null;
  const text = (key: keyof RoomBefore): string => (typeof read[key] === 'string' ? (read[key] as string) : '');
  return {
    sortTag: text('sortTag'),
    sortOrder: text('sortOrder'),
    sortTag2nd: text('sortTag2nd'),
    sortOrder2nd: text('sortOrder2nd'),
    sortMore: text('sortMore'),
    dataTag: text('dataTag'),
    turnOrderMode: text('turnOrderMode'),
    gameClock: text('gameClock'),
  };
}

/** Writes which seat runs an adventure, and which of the claims on it this is. */
export function writeRunClaim({ seat, count }: RunClaim): string {
  return `${count}:${seat}`;
}

/** Reads which seat runs an adventure, or null where none has claimed it. */
export function readRunClaim(raw: unknown): RunClaim | null {
  const found = /^(\d+):(.+)$/.exec(typeof raw === 'string' ? raw : '');
  return found ? { count: Number(found[1]), seat: found[2] } : null;
}
