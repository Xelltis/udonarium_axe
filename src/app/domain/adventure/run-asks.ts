import { NO_FIGHT_NTH, type PartyDoing } from '@axe/core/event/domain-events';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { isRestDeed, type RestDeed } from '@axe/domain/adventure/rest-stages';
import { readRunFight } from '@axe/domain/adventure/run-records';
import { listOf, parsed, recordOf } from '@axe/domain/adventure/run-text';
import type { TimeSpent } from '@axe/domain/adventure/run-time';
import { isStayDeed, type StayDeed } from '@axe/domain/adventure/stay-stages';
import type { Answer, AskAbout, Asked, AskOption } from '@axe/domain/rules5e/asking';
import type { BattleSide, Beat } from '@axe/domain/rules5e/battle';
import { PLACE_DREADS, type PlaceDread } from '@axe/domain/rules5e/dread';
import type { HandOrder } from '@axe/domain/rules5e/hand';
import { isJourney, type Journey } from '@axe/domain/rules5e/journeys';

/**
 * What was being done in a fight as somebody had to be asked: what a hand asked for, the next thing somebody does by
 * itself, the turn coming round to somebody, or somebody changing places in the order before the first one, or it being
 * settled in which order those act who rolled the same; and whose turn it is, or is about to be, or who changes places,
 * or the first of those who rolled the same, by the mark of their piece.
 */
export type AskedDoing =
  | { readonly is: 'order'; readonly who: string; readonly order: HandOrder }
  | { readonly is: 'step'; readonly who: string }
  | { readonly is: 'open'; readonly who: string }
  | { readonly is: 'swap'; readonly who: string }
  | { readonly is: 'tie'; readonly who: string };

/** The bands of a floor something is about, by their names. */
interface OfBands {
  readonly bands: readonly string[];
}

/**
 * Something of a floor that terrifies some of the party, or frays their minds: what does (see `dread.ts`), where, by what
 * that is written down as, and whom of them, by their marks.
 */
export interface DreadDeed {
  readonly is: 'dread';
  readonly of: PlaceDread;
  readonly thing: string;
  readonly whom: readonly string[];
}

/**
 * One thing done in an adventure outside the turns of a fight, told by all it takes to be begun anew: a fight that
 * begins, or that more bands come into; one a side has won, and the party waiting after it till any of them can do
 * something; bands that came to harm with no fight on; the party having walked from where each of them stood, by their
 * marks; so many seconds going by; the fallen seen to, with the times those known of come round; the traps about them,
 * and those held fast in one; what was broken; those who act by themselves seeing to one another, with how often each
 * has, what came of that so far, and what is done next; something cast; whatever else the party is had to do; something
 * of the place that terrifies them; a journey of the party over land; or a rest of the party, or a stay of it somewhere
 * for some days, as far as either has come (see `RestDeed` and `StayDeed`).
 */
export type RunDeed =
  | (OfBands & {
      readonly is: 'begin';
      readonly ambush?: boolean;
      readonly sprung?: boolean;
      readonly asleep?: readonly string[];
      readonly stung?: boolean;
    })
  | (OfBands & { readonly is: 'join'; readonly struckAt?: boolean })
  | (OfBands & { readonly is: 'harmed' })
  | { readonly is: 'finish'; readonly winner: BattleSide }
  | { readonly is: 'able' }
  | { readonly is: 'walk'; readonly from: Readonly<Record<string, number>> }
  | (TimeSpent & { readonly is: 'pass'; readonly seconds: number })
  | { readonly is: 'fallen'; readonly known?: Readonly<Record<string, number>> }
  | { readonly is: 'look' }
  | { readonly is: 'struggle' }
  | { readonly is: 'broken' }
  | {
      readonly is: 'tend';
      readonly times?: Readonly<Record<string, number>>;
      readonly beats?: readonly Beat[];
      readonly next?: { readonly who: string; readonly order: HandOrder };
    }
  | { readonly is: 'cast'; readonly who: string; readonly order: HandOrder }
  | DreadDeed
  | RestDeed
  | StayDeed
  | (Journey & { readonly is: 'journey' })
  | { readonly is: 'party'; readonly doing: PartyDoing; readonly who?: string; readonly what?: string };

/**
 * Somebody asked what they do in the middle of something, which nothing has come of yet: it is worked out all over once
 * they have answered, from the same draws (see `AskedNow`).
 */
export interface RunAsk {
  readonly asked: Asked;
  readonly doing: AskedDoing | RunDeed;
  /** What is done after it, one thing after another, once it is. */
  readonly then?: readonly (AskedDoing | RunDeed)[];
  /** How many things had been done in the fight by then, and -1 with none on. */
  readonly nth: number;
  /** The draws it took so far, and what was answered in it before. */
  readonly tape: readonly number[];
  readonly answers: readonly Answer[];
}

/** Reads what somebody is being asked in an adventure, or null where nobody is, or nothing can be made of it. */
export function readRunAsk(raw: unknown): RunAsk | null {
  const read = recordOf(parsed(raw));
  const asked = readAsked(read['asked']);
  const doing = readDoing(read['doing']);
  const { nth } = read;
  if (!asked || !doing || typeof nth !== 'number') return null;
  const then = listOf(read['then']).flatMap((one) => readDoing(one) ?? []);
  return {
    asked,
    doing,
    ...(then.length > 0 ? { then } : {}),
    nth,
    tape: listOf(read['tape']).filter((one): one is number => typeof one === 'number' && one >= 0 && one < 1),
    answers: listOf(read['answers']).flatMap((one) => {
      const { key, pick } = recordOf(one);
      return typeof key === 'string' && typeof pick === 'string' ? [{ key, pick }] : [];
    }),
  };
}

/**
 * What somebody is asked in an adventure, in the fight going on or with none on, and null for one left over from
 * something done since.
 */
export function askGoingOn({ asks, fight }: Pick<DungeonRun, 'asks' | 'fight'>): RunAsk | null {
  const ask = asks ? readRunAsk(asks) : null;
  return ask && nthOf(fight) === ask.nth ? ask : null;
}

/** What an ask is numbered by as an adventure stands: how many things were done in the fight going on. */
export function nthOf(fight: string): number {
  return readRunFight(fight)?.nth ?? NO_FIGHT_NTH;
}

/** Whether something is done outside the turns of a fight, rather than in the turn of somebody. */
export function isRunDeed(doing: AskedDoing | RunDeed): doing is RunDeed {
  return !['order', 'step', 'open', 'swap', 'tie'].includes(doing.is);
}

function readAsked(value: unknown): Asked | null {
  const { key, who, about, options } = recordOf(value);
  const { is, who: roller } = recordOf(about);
  if (typeof key !== 'string' || typeof who !== 'string' || typeof is !== 'string' || typeof roller !== 'string')
    return null;
  const offered = listOf(options).filter((one): one is AskOption => {
    const { id, name } = recordOf(one);
    return typeof id === 'string' && typeof name === 'string';
  });
  return offered.length > 0 ? { key, who, about: about as AskAbout, options: offered } : null;
}

function readDoing(value: unknown): AskedDoing | RunDeed | null {
  const { is, who, order } = recordOf(value);
  const isOrder = typeof recordOf(order)['key'] === 'string';
  if (typeof who !== 'string') return isDeedAlone(recordOf(value)) ? (value as RunDeed) : null;
  if (is === 'step' || is === 'open' || is === 'swap' || is === 'tie') return { is, who };
  if (is === 'order' || is === 'cast') return isOrder ? { is, who, order: order as HandOrder } : null;
  return is === 'party' && isDeedAlone(recordOf(value)) ? (value as RunDeed) : null;
}

/**
 * Whether something read is a deed of the adventure's, or of the party as a whole, and has all that is needed for it.
 */
function isDeedAlone(read: Record<string, unknown>): boolean {
  const { is, bands, winner, from, seconds, doing } = read;
  switch (is) {
    case 'begin':
    case 'join':
    case 'harmed':
      return Array.isArray(bands) && bands.every((one) => typeof one === 'string');
    case 'finish':
      return typeof winner === 'string';
    case 'walk':
      return Object.values(recordOf(from)).some((one) => typeof one === 'number');
    case 'pass':
      return typeof seconds === 'number';
    case 'party':
      return typeof doing === 'string';
    case 'rest':
      return isRestDeed(read);
    case 'dread':
      return isDread(read);
    case 'journey':
      return isJourney(read);
    case 'stay':
      return isStayDeed(read);
    default:
      return is === 'able' || is === 'fallen' || is === 'look' || is === 'struggle' || is === 'broken' || is === 'tend';
  }
}

function isDread({ of, thing, whom }: Record<string, unknown>): boolean {
  return PLACE_DREADS.some((one) => one === of) && typeof thing === 'string' && Array.isArray(whom);
}
