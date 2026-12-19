import { BAND_MOODS, type BandMood } from '@axe/domain/adventure/band-moods';
import { listOf, parsed, recordOf, strings, whole } from '@axe/domain/adventure/run-text';
import type { Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { ENCOUNTER_GRADES, type EncounterGrade } from '@axe/domain/rules5e/encounter-grades';

/** How quickly what moves by itself is shown. */
export const RUN_PACES = ['plain', 'quick', 'instant'] as const;
export type RunPace = (typeof RUN_PACES)[number];

/** How much treasure a floor holds. */
export const RUN_TREASURES = ['little', 'plain', 'much'] as const;
export type RunTreasure = (typeof RUN_TREASURES)[number];

/** What the foes of an adventure are drawn as: each as the creature it is, or as the coin of its kind. */
export const FOE_LOOKS = ['pictures', 'coins'] as const;
export type FoeLook = (typeof FOE_LOOKS)[number];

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
  readonly foeLook: FoeLook;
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
  foeLook: 'pictures',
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
  /** Whether it has been roused, and fights. */
  readonly roused: boolean;
  /** Whether it has come to harm with no fight on, and is about to come at the party for it. */
  readonly stung?: boolean;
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
  /** How many things have been done in it, which tells what a hand asks for now from what it asked for before the last. */
  readonly nth: number;
  /** Whether the last thing done is still being shown, for which the next one waits. */
  readonly busy: boolean;
  /** Whether the party struck first, at foes who had not noticed them. */
  readonly ambush: boolean;
  /** Whether it was the other way about, with foes lying in wait springing out at a party who had not seen them. */
  readonly sprung: boolean;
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
  /** The room's clock as `writeGameClock` wrote it, which the adventure moves as its own; empty where it was not taken over. */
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
    foeLook: FOE_LOOKS.find((one) => one === read['foeLook']) ?? DEFAULT_RUN_OPTIONS.foeLook,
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
}

/** Reads what those in another shape were drawn as in their own, by their marks; one that says too little is left out. */
export function readShaped(raw: unknown): Record<string, ShapedFrom> {
  const shaped: Record<string, ShapedFrom> = {};
  for (const [mark, one] of Object.entries(recordOf(parsed(raw)))) {
    const { picture, model, size } = recordOf(one);
    if (typeof picture !== 'string' || typeof size !== 'number' || !(size > 0)) continue;
    shaped[mark] = { picture, model: typeof model === 'string' ? model : '', size };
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
      },
    ];
  });
}

/** Reads the fight going on, or null where there is none. */
export function readRunFight(raw: unknown): RunFight | null {
  const read = recordOf(parsed(raw));
  const order = strings(read['order']);
  if (order.length < 1) return null;
  return {
    bands: strings(read['bands']),
    order,
    standing: listOf(read['standing']).filter(
      (one): one is StandingSpell => typeof recordOf(one)['spell'] === 'string'
    ),
    who: typeof read['who'] === 'string' ? read['who'] : '',
    round: whole(read['round'], 0, Number.MAX_SAFE_INTEGER, 0),
    nth: whole(read['nth'], 0, Number.MAX_SAFE_INTEGER, 0),
    busy: read['busy'] === true,
    ambush: read['ambush'] === true,
    sprung: read['sprung'] === true,
  };
}

/** Reads what is kept of the fighters, by the marks of their pieces. */
export function readFightersKept(raw: unknown): Record<string, FighterKept> {
  const kept: Record<string, FighterKept> = {};
  for (const [id, one] of Object.entries(recordOf(parsed(raw)))) {
    if (one && typeof one === 'object' && !Array.isArray(one)) kept[id] = one as FighterKept;
  }
  return kept;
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
