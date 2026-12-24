import { recordOf } from '@axe/domain/adventure/run-text';
import type { Fighter } from '@axe/domain/rules5e/battle';
import { MEND_DAYS, mendsFor } from '@axe/domain/rules5e/convalescing';
import { type Making, makingsOf, mayHelpMake, type Workshop } from '@axe/domain/rules5e/crafting';
import { type KeptBy, type Living, livingCost, LIVINGS } from '@axe/domain/rules5e/living';
import { toolsOf } from '@axe/domain/rules5e/proficiencies';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { RARE_TONGUES, STANDARD_TONGUES } from '@axe/domain/rules5e/tongues';

/**
 * What the party does with whole days between adventures, by both books: each of them something of its own, or several
 * at the same thing together, and all of them living somewhere for it.
 */

/** What somebody may give its days to: to `make` something, ply its `trade`, `mend`, `learn` something, or `ask` about. */
export const WORK_KINDS = ['make', 'trade', 'mend', 'learn', 'ask'] as const;
export type WorkKind = (typeof WORK_KINDS)[number];

/** One of them, and what it is about; what is made and learnt goes by its name. */
export interface Work {
  readonly kind: WorkKind;
  readonly what: string;
  /** How many days it takes one alone, and what it costs as it is begun and each day, in copper pieces. */
  readonly days: number;
  readonly cost: number;
  readonly daily: number;
  readonly making?: Making;
  /** Whether it is but helping another with what that one makes. */
  readonly helps?: true;
}

/** What somebody chose who gives its days to nothing. */
export const NO_WORK = 'none';

const GP = 100;
const PART = '/';
const LEARN_DAYS = 250;
const PERFORMS = 'performance';

/** What the kinds of it are laid out under, those that are under nothing first. */
export const WORK_SHELVES = ['', 'good', 'arms', 'item', 'help', 'learn'] as const;
export type WorkShelf = (typeof WORK_SHELVES)[number];

/** What something to give days to is laid out under. */
export function workShelfOf({ kind, making, helps }: Work): WorkShelf {
  if (helps) return 'help';
  return making ? making.as : kind === 'learn' ? kind : '';
}

/** What somebody chose to give its days to, as it is written down: what kind of thing, and which. */
export function workKey({ kind, what }: Pick<Work, 'kind' | 'what'>): string {
  return what ? `${kind}${PART}${what}` : kind;
}

/**
 * Everything somebody of the party may give days to as things stand. Making is in both books; plying a trade, getting
 * well, learning a language or a tool and asking about for what is known is in the older alone.
 */
export function worksOf(shop: Workshop, fighter: Fighter): Work[] {
  const { creature } = fighter;
  const { edition } = shop;
  const made = makingsOf(shop, creature).map((making): Work => ({
    kind: 'make',
    what: making.id,
    days: making.days,
    cost: making.cost,
    daily: 0,
    making,
  }));
  if (edition !== '5.1') return made;
  const each = (kind: WorkKind, what: string, days: number, daily: number): Work => ({
    kind,
    what,
    days,
    cost: 0,
    daily,
  });
  return [
    ...made,
    each('trade', '', 1, 0),
    ...mendsFor(fighter).map((way) => each('mend', way, MEND_DAYS, 0)),
    ...learntBy(edition, creature).map((what) => each('learn', what, LEARN_DAYS, GP)),
    each('ask', '', 1, GP),
  ];
}

/**
 * What somebody may help with of what others of the party have chosen to make, that it could not make itself: with
 * nothing of a kind that is among its own.
 */
export function helpsWith(
  shop: Workshop,
  { creature }: Fighter,
  own: readonly Work[],
  others: readonly Work[]
): Work[] {
  const known = new Set(own.map(workKey));
  const left = new Map(others.filter((one) => !known.has(workKey(one))).map((one) => [workKey(one), one]));
  return [...left.values()].flatMap((one): Work[] =>
    one.making && mayHelpMake(shop, creature, one.making) ? [{ ...one, helps: true }] : []
  );
}

/** The languages and the tools somebody does not know yet and may be taught. */
function learntBy(edition: RulesEdition, { tongues = [], tools = {} }: Creature): string[] {
  const all = [...STANDARD_TONGUES[edition], ...RARE_TONGUES[edition]];
  return [
    ...all.filter((one) => !tongues.includes(one)),
    ...toolsOf(edition).filter((one) => !Object.hasOwn(tools, one)),
  ];
}

/** One of the party in a stay of some days: what it is, and what it gives them to, where it does to anything. */
export interface Dweller {
  readonly mark: string;
  readonly creature: Creature;
  readonly work?: Work;
}

/** How far what the party has begun has come, in the days of one alone, by what it is, and by whose it is (see `begunKey`). */
export type Begun = Readonly<Record<string, number>>;

/** What a stay comes to: what it costs, in copper pieces, what gets done in it and by whom, and how far the rest has come. */
export interface Stay {
  readonly cost: number;
  readonly done: readonly { readonly work: Work; readonly by: readonly string[]; readonly count: number }[];
  readonly begun: Begun;
  /** What there were no materials to be had for, how many times it was asked after in vain. */
  readonly missed: readonly { readonly work: Work; readonly times: number }[];
  /** In how many days that may be asked after again, by what it is. */
  readonly waits: Readonly<Record<string, number>>;
}

/** What is known of the materials that are not sure to be had, and how it is told whether they are. */
export interface Asking {
  /** In how many days those may be asked after again that were not there, by what is made of them (see `workKey`). */
  readonly waits: Readonly<Record<string, number>>;
  /** Tells whether something so likely in a hundred is there. */
  readonly isThere: (chance: number) => boolean;
}

/** How a stay goes at best: with everything there that is asked after. */
export const AT_BEST: Asking = { waits: {}, isThere: () => true };

/** How many days have to go by before what was not to be had may be asked after again. */
export const ASK_AGAIN_DAYS = 7;

/**
 * What the days given to something are counted under. Several who make the same do so together, as many as may; what
 * others make of it at the same time has a count of its own, the first of them being none.
 */
export function begunKey(mark: string, work: Pick<Work, 'kind' | 'what'>, nth = 0): string {
  const key = workKey(work);
  if (work.kind !== 'make') return `${mark}:${key}`;
  return nth > 0 ? `${key}#${nth + 1}` : key;
}

/** Some who are at one thing together, and what the days they give to it are counted under. */
interface Team {
  readonly key: string;
  readonly work: Work;
  readonly by: readonly string[];
}

/**
 * Who works together: at each thing no more than may, one of them somebody who could make it alone. Those who help are
 * with such first, and give their days to nothing where there is nobody left to help; what has been begun is gone on
 * with before anything new.
 */
function teamsOf(dwellers: readonly Dweller[], begun: Begun): Team[] {
  const groups = new Map<string, { work: Work; able: string[]; aids: string[] }>();
  for (const { mark, work } of dwellers) {
    if (!work) continue;
    const key = begunKey(mark, work);
    const group = groups.get(key) ?? { work, able: [], aids: [] };
    if (!work.helps) group.work = work;
    (work.helps ? group.aids : group.able).push(mark);
    groups.set(key, group);
  }
  return [...groups.values()].flatMap(({ work, able, aids }) => {
    const { hands = Infinity } = work.making ?? {};
    const teams: string[][] = [];
    for (let one = able.shift(); one !== undefined; one = able.shift()) {
      const by = [one];
      while (by.length < hands && aids.length + able.length > 0) by.push((aids.length > 0 ? aids : able).shift()!);
      teams.push(by);
    }
    const spare = Object.keys(begun).length;
    const keys = teams.length > 0 ? keysFor(teams[0][0], work, teams.length + spare, begun) : [];
    return teams.map((by, nth) => ({ key: keys[nth], work, by }));
  });
}

/** What the days of so many teams at one thing may be counted under, that which has come the furthest first. */
function keysFor(mark: string, work: Work, many: number, begun: Begun): string[] {
  const all = Array.from({ length: many }, (_, nth) => begunKey(mark, work, nth));
  return all.sort((a, b) => (begun[b] ?? 0) - (begun[a] ?? 0));
}

/**
 * What so many days of a stay come to for those who are in it, living as they chose to. Whatever is made is begun anew
 * as it is done, with its materials paid for each time, as long as there are days left; what is learnt is so once.
 * Where the materials of something are not sure to be had, nobody gets on with it till they are.
 */
export function stayFor(
  edition: RulesEdition,
  dwellers: readonly Dweller[],
  { days, living, begun }: { readonly days: number; readonly living: Living; readonly begun: Begun },
  asking = AT_BEST
): Stay {
  const lives = dwellers.reduce(
    (sum, { creature, work }) => sum + livingCost(edition, living, keptBy(creature, work)),
    0
  );
  let cost = lives * days;
  const left: Record<string, number> = { ...begun };
  const done: { work: Work; by: readonly string[]; count: number }[] = [];
  const market = new Materials(asking);
  for (const { key, work, by } of teamsOf(dwellers, begun)) {
    const before = left[key] ?? 0;
    const { count, starts, spare } = workedOut(work, { days, before, hands: by.length }, market);
    cost += work.cost * starts + work.daily * by.length * days;
    if (count > 0) done.push({ work, by, count });
    if (work.kind === 'make' || work.kind === 'learn') left[key] = spare;
    if (!left[key]) delete left[key];
  }
  return { cost, done, begun: left, missed: market.missed(), waits: market.waitsAfter(days) };
}

/** How many of something get done in a stay, how many of them are begun in it, and how far the last has come. */
function workedOut(
  work: Work,
  { days, before, hands }: { readonly days: number; readonly before: number; readonly hands: number },
  market: Materials
): { readonly count: number; readonly starts: number; readonly spare: number } {
  const chance = work.making?.chance;
  if (chance !== undefined) return madeOfWhatIsThere(work, chance, { days, before, hands }, market);
  const reached = before + hands * days;
  const all = Math.floor(reached / work.days);
  const count = work.kind === 'learn' ? Math.min(1, all) : all;
  const spare = work.kind === 'learn' && count > 0 ? 0 : reached - count * work.days;
  return { count, starts: Math.ceil(reached / work.days) - (before > 0 ? 1 : 0), spare };
}

function madeOfWhatIsThere(
  work: Work,
  chance: number,
  { days, before, hands }: { readonly days: number; readonly before: number; readonly hands: number },
  market: Materials
): { readonly count: number; readonly starts: number; readonly spare: number } {
  let [count, starts, spare] = [0, 0, before];
  for (let day = 0; day < days;) {
    if (spare === 0) {
      const again = market.askFor(work, chance, day);
      if (again !== null) {
        day = again;
        continue;
      }
      starts++;
    }
    const given = Math.min(days - day, (work.days - spare) / hands);
    day += given;
    spare += given * hands;
    if (spare < work.days) continue;
    count++;
    spare = 0;
  }
  return { count, starts, spare };
}

/** What is asked after in a stay that is not sure to be there, by what is made of it. */
class Materials {
  private readonly vain = new Map<string, number[]>();
  private readonly works = new Map<string, { readonly work: Work; times: number }>();

  constructor(private readonly asking: Asking) {
    for (const [key, days] of Object.entries(asking.waits)) this.vain.set(key, [days - ASK_AGAIN_DAYS]);
  }

  /** Asks after what something is made of on some day: null where it is there, or the day on which to ask again. */
  askFor(work: Work, chance: number, day: number): number | null {
    const key = workKey(work);
    const vain = this.vain.get(key) ?? [];
    const last = vain.find((one) => one <= day && day < one + ASK_AGAIN_DAYS);
    if (last !== undefined) return last + ASK_AGAIN_DAYS;
    if (this.asking.isThere(chance)) return null;
    this.vain.set(key, [...vain, day]);
    const { times = 0 } = this.works.get(key) ?? {};
    this.works.set(key, { work, times: times + 1 });
    return day + ASK_AGAIN_DAYS;
  }

  missed(): Stay['missed'] {
    return [...this.works.values()];
  }

  /** In how many days after so many of them each may be asked after again that may not yet. */
  waitsAfter(days: number): Stay['waits'] {
    return Object.fromEntries(
      [...this.vain].flatMap(([key, vain]) => {
        const wait = Math.max(...vain) + ASK_AGAIN_DAYS - days;
        return wait > 0 ? [[key, wait]] : [];
      })
    );
  }
}

function keptBy({ skills = {} }: Creature, work: Work | undefined): KeptBy | undefined {
  if (work?.kind === 'make') return 'crafting';
  if (work?.kind !== 'trade') return undefined;
  return skills[PERFORMS] === undefined ? 'trade' : 'stage';
}

/**
 * How many days it is yet till everything the party gives its days to is done once, at best; none where nothing is.
 * What there were no materials to be had for waits till they may be asked after again.
 */
export function daysTillDone(dwellers: readonly Dweller[], begun: Begun, waits: Asking['waits'] = {}): number {
  const days = teamsOf(dwellers, begun).map(({ key, work, by }) => {
    const before = begun[key] ?? 0;
    const wait = before > 0 ? 0 : Math.max(0, waits[workKey(work)] ?? 0);
    return wait + Math.ceil((work.days - before) / by.length);
  });
  return Math.max(0, ...days);
}

/** Reads what each of the party chose to give days to, by their marks. */
export function readWorks(raw: unknown): Readonly<Record<string, string>> {
  return Object.fromEntries(
    Object.entries(recordOf(raw)).filter((one): one is [string, string] => typeof one[1] === 'string' && one[1] !== '')
  );
}

/** Reads how far what the party has begun has come. */
export function readBegun(raw: unknown): Begun {
  return Object.fromEntries(
    Object.entries(recordOf(raw)).filter(
      (one): one is [string, number] => typeof one[1] === 'number' && Number.isFinite(one[1]) && one[1] > 0
    )
  );
}

/** Reads how the party chose to live, or nothing where it has not. */
export function readLiving(raw: unknown): Living | undefined {
  return LIVINGS.find((one) => one === raw);
}
