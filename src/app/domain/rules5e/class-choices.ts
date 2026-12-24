import type { AdventurerRole } from '@axe/domain/rules5e/adventurer-features';
import type { Ability, RulesEdition } from '@axe/domain/rules5e/rules-data';

/**
 * What there is to choose from is, where it goes by ids that are something else elsewhere: a shield to carry is no
 * spell of that name. Tools are among the skills. The arts are what a calling is taught a few of, such as the invocations
 * of a warlock, each written with what it was taken for where that is asked for too (see `artOf`).
 */
export type ChoiceKind =
  | 'spells'
  | 'creatures'
  | 'callings'
  | 'feats'
  | 'skills'
  | 'abilities'
  | 'arts'
  | 'tongues'
  | 'trades'
  | 'raises'
  | 'scores'
  | 'sizes';

/** Something an adventurer chooses by its calling: one of several, by names of their own. */
export interface ChoiceSheet {
  id: string;
  /** What those it is chosen from are, where they are not told by names of their own. */
  are?: ChoiceKind;
  /** The level it is chosen at. */
  from: number;
  edition: RulesEdition;
  /** What there is to choose from: the first of them is what one who has said nothing has. */
  of: readonly string[];
  /** Whether one of a level that chose this so far may choose something of it, where not all of it is open to everybody. */
  isOpen?: (option: string, level: number, picks: ClassPicks) => boolean;
  /** The rest at whose end it may be chosen anew: a long one alone, or a short one as well. */
  again?: 'longRest' | 'shortRest';
  /** What it is one of several choices of, of which no more than one is chosen anew at a time. */
  group?: string;
}

/** What one of several choices of a thing is while it is left to what suits, which more than one of them may be. */
export const UNSETTLED = 'as-carried';

/** What a chance to change something chosen before comes to where it is let be. */
export const KEEP = 'keep';

/** The highest level there is, and the most feats past it that are kept count of. */
export const LAST_LEVEL = 20;
export const MOST_BEYOND = 20;
/** What an adventurer takes at a level that lets it take a feat or raise its abilities (see `leveling.ts`). */
export const GROWS = 'grows';

/** What an adventurer chose, by the names of the choices. */
export type ClassPicks = Readonly<Record<string, string>>;

/** Something an adventurer is asked to choose as it is put together, by whatever puts it together. */
export interface ChoiceAsked {
  readonly id: string;
  /** The level it comes to it at. */
  readonly from: number;
  /** What is open to it, by all it has chosen before. */
  readonly of: readonly string[];
  /** The same with what others of its sort came to before it, where that is not open to it. */
  readonly pool?: readonly string[];
  /** What those are, where they are not told by names of their own. */
  readonly are?: ChoiceKind;
  /** What it has where nobody chose for it: the first of what is open, where that is not told or not open. */
  readonly drawn?: string;
  readonly again?: ChoiceSheet['again'];
  /** What it is one of several choices of, no two of which come to the same (see `UNSETTLED`). */
  readonly group?: string;
  /** The wider sort nothing of which it has twice, whichever of the choices of that it comes to it by. */
  readonly among?: string;
  /** Which of several of one thing it is, from the first. */
  readonly nth?: number;
  /** The calling whose list it is about, for one feat that gives spells to be told from another. */
  readonly about?: AdventurerRole;
  /** The calling it comes with, for one who has taken up more than one of them. */
  readonly calling?: AdventurerRole;
  /** The score it lays out over an ability, and the ability it is about, where it is one of either. */
  readonly worth?: number;
  readonly ability?: Ability;
  /** What of it nobody takes back once it is chosen, as a die that is rolled. */
  readonly settled?: readonly string[];
  /** Whether it is a change of something chosen before, which there is no more than the chance to make at its level. */
  readonly isTrade?: true;
  /** Whether that change may be for more than was open to it before, so that one who sets out at a higher level is told. */
  readonly lifts?: true;
  /** Whether what it comes to is given up, for others of its sort to come to again. */
  readonly frees?: true;
  /** Whether it is no choice, but something written down with them, such as how many of a thing it has by now. */
  readonly isKept?: true;
}

/** The same with what came of it, and whether that is what somebody said. */
export interface ChoiceMade extends ChoiceAsked {
  readonly value: string;
  readonly isSaid: boolean;
}

/**
 * What an adventurer chooses while it is put together. Whatever the books leave to a player is asked of this one, by
 * what builds the part of the adventurer it is about, and in the order the adventurer comes to it: what somebody said
 * holds as long as it is open, and what is drawn stands in for the rest. The list of all that was asked is what there
 * is to choose for the one it was built for.
 */
export class ChoicesMade {
  /** All that was asked so far, and as much of that as was read with what came of it. */
  private readonly came: { readonly asked: ChoiceAsked; readonly value: string; readonly isSaid: boolean }[] = [];
  private readonly told: ChoiceMade[] = [];
  private readonly by: Record<string, string> = {};
  /** What of that no calling it took up alone had it choose (see {@link ChoicesOfCalling}). */
  private readonly shared: Record<string, string> = {};
  /** All that somebody said, each with the sort of choice it was said of. */
  private readonly bySort: readonly (readonly [sort: string, option: string])[];

  constructor(private readonly said: ClassPicks = {}) {
    this.bySort = Object.entries(said).map(([id, option]) => [sortOfChoice(id), option]);
  }

  /** Everything that was asked so far, in the order it was. */
  get all(): readonly ChoiceMade[] {
    for (const { asked, value, isSaid } of this.came.slice(this.told.length))
      this.told.push({ ...asked, value, isSaid });
    return this.told;
  }

  /** What all of it came to so far, by the names of the choices. */
  get picks(): ClassPicks {
    return this.by;
  }

  /** What somebody said of a choice, whether that is open to it or not. */
  saidOf(id: string): string | undefined {
    return this.said[id];
  }

  /** All that somebody said of the choices of some sorts (see `sortOfChoice`), whether any of it is open or not. */
  saidOfAny(sorts: readonly string[]): ReadonlySet<string> {
    return new Set(this.bySort.flatMap(([sort, option]) => (sorts.includes(sort) ? [option] : [])));
  }

  /** What all of that came to but what a calling alone had it choose. */
  get ownPicks(): ClassPicks {
    return this.shared;
  }

  /** What it has of something one of its callings alone has it choose (see {@link make}). */
  makeFor(asked: ChoiceAsked): string | undefined {
    const value = this.make(asked);
    delete this.shared[asked.id];
    return value;
  }

  /** What it has of something, or nothing where there is nothing open to choose from. */
  make(asked: ChoiceAsked): string | undefined {
    const { of, drawn } = asked;
    if (of.length < 1) return undefined;
    return this.settle(asked, drawn !== undefined && of.includes(drawn) ? drawn : of[0]);
  }

  /** What it has of something: what somebody said of it, where that is open, or else what is drawn. */
  protected settle(asked: ChoiceAsked, drawn: string): string {
    const said = this.said[asked.id];
    const isSaid = said !== undefined && asked.of.includes(said);
    const value = isSaid ? said : drawn;
    this.by[asked.id] = value;
    this.shared[asked.id] = value;
    this.came.push({ asked, value, isSaid });
    return value;
  }

  /**
   * So many of some things, no two of them the same, one choice to each: what each comes to is not open to those after
   * it, and what is drawn goes to them in its order as far as it is open still. What is told of one of them alone comes
   * from `each`.
   */
  makeSome(
    asked: Omit<ChoiceAsked, 'drawn' | 'nth'>,
    many: number,
    drawn: readonly string[] = [],
    each?: (nth: number) => Partial<Pick<ChoiceAsked, 'of' | 'pool' | 'worth'>>
  ): string[] {
    const ids = Array.from({ length: many }, (_, at) => idOfNth(asked.id, at + 1));
    const said = ids.map((id) => this.saidOf(id) ?? '');
    const group = asked.group ?? asked.id;
    const taken: string[] = [];
    for (let nth = 1; nth <= many; nth++) {
      const { of: all = asked.of, ...more } = each?.(nth) ?? {};
      const of = taken.length < 1 ? all : all.filter((one) => !taken.includes(one));
      if (of.length < 1) continue;
      const wanted = said.slice(nth);
      const first =
        drawn.find((one) => of.includes(one) && !wanted.includes(one)) ?? of.find((one) => !wanted.includes(one));
      const pool = more.pool ?? asked.pool ?? all;
      const one = { ...asked, ...more, id: ids[nth - 1], group, nth, of, pool, drawn: first };
      taken.push(this.settle(one, first ?? of[0]));
    }
    return taken;
  }
}

/** What stands between what a choice goes by and the calling that has it made, for one that is not the first of them. */
const OF = '~';
/** The wider sorts of things nobody has twice, whichever of their callings they come to them by. */
const FOR_ALL: readonly string[] = ['learnt', 'tongues'];

/** How one of several callings has an adventurer choose (see {@link ChoicesOfCalling}). */
export interface CallingView {
  readonly calling: AdventurerRole;
  /** Whether it is the one it set out in, whose choices go by the names they have where there is no other. */
  readonly isFirst: boolean;
  /** The level it was of altogether as it came to one in the calling. */
  readonly levelAt: (level: number) => number;
}

/**
 * What one of several callings has an adventurer choose, by the names the calling has for the choices and at the levels
 * it has in that alone: it is written with all the rest under names that tell the callings apart, and told of as coming
 * at the level the adventurer was of altogether.
 */
export class ChoicesOfCalling extends ChoicesMade {
  private readonly own: Record<string, string> = {};

  constructor(
    private readonly base: ChoicesMade,
    private readonly view: CallingView
  ) {
    super();
  }

  override get all(): readonly ChoiceMade[] {
    return this.base.all;
  }

  override get picks(): ClassPicks {
    return { ...this.base.ownPicks, ...this.own };
  }

  override saidOf(id: string): string | undefined {
    return this.base.saidOf(this.named(id));
  }

  override saidOfAny(sorts: readonly string[]): ReadonlySet<string> {
    return this.base.saidOfAny(sorts);
  }

  protected override settle(asked: ChoiceAsked, drawn: string): string {
    const { calling, levelAt } = this.view;
    const { id, group, among } = asked;
    const value = this.base.makeFor({
      ...asked,
      id: this.named(id),
      from: levelAt(asked.from),
      drawn,
      calling,
      ...(group === undefined ? {} : { group: this.named(group) }),
      ...(among === undefined || FOR_ALL.includes(among) ? {} : { among: this.named(among) }),
    })!;
    this.own[id] = value;
    return value;
  }

  private named(id: string): string {
    return this.view.isFirst ? id : `${id}${OF}${this.view.calling}`;
  }
}

/** What one of several choices of a thing goes by. */
export function idOfNth(id: string, nth: number): string {
  return `${id}.${nth}`;
}

/** What something chosen at a level goes by, where the same comes at more than one. */
export function idAtLevel(id: string, level: number): string {
  return `${id}@${level}`;
}

/** What a choice is of, whatever level it came at and whichever of several of its sort it is. */
export function sortOfChoice(id: string): string {
  return id.split(/[@.~]/)[0];
}

/** The choices an adventurer of a level has to make, out of all of its calling. */
export function choicesAt(choices: readonly ChoiceSheet[], level: number, edition: RulesEdition): ChoiceSheet[] {
  return choices.filter((one) => one.edition === edition && level >= one.from);
}

/** What of a choice one of a level may choose, by what it chose so far. */
export function optionsAt(
  { of, isOpen }: Pick<ChoiceSheet, 'of' | 'isOpen'>,
  level: number,
  picks: ClassPicks = {}
): readonly string[] {
  return isOpen ? of.filter((option) => isOpen(option, level, picks)) : of;
}

/** Whether two choices never come to the same: several of one thing, or of one wider sort. */
function areApart(one: ChoiceMade, other: ChoiceMade): boolean {
  if (one === other) return false;
  const isSame = (key: 'group' | 'among'): boolean => one[key] !== undefined && one[key] === other[key];
  return isSame('group') || isSame('among');
}

/**
 * What there is for one of the choices of an adventurer: of several choices of one thing, nothing another of them has
 * that stays as it is, unless that was given up by the level it comes at, while what is only drawn for one goes to
 * whoever asks for it.
 */
export function openTo(
  one: ChoiceMade,
  all: readonly ChoiceMade[],
  stays: (other: ChoiceMade) => boolean
): readonly string[] {
  if (one.frees) return one.of;
  const taken = new Set<string>();
  for (const other of all.filter((each) => areApart(one, each))) {
    if (!other.frees) {
      if (stays(other)) taken.add(other.value);
    } else if (other.from <= one.from) taken.delete(other.value);
  }
  return (one.pool ?? one.of).filter((option) => option === UNSETTLED || !taken.has(option));
}

/**
 * Has an adventurer of a level choose what its calling lays out for it, the first of each where nobody said: of several
 * choices of one thing, the first that none of the others comes to. What it has already by another of its callings, by
 * the choice of that, is not open to it again.
 */
export function chooseBySheet(
  made: ChoicesMade,
  choices: readonly ChoiceSheet[],
  level: number,
  edition: RulesEdition,
  had: Readonly<Record<string, readonly string[]>> = {}
): void {
  const open = choicesAt(choices, level, edition);
  for (const one of open) {
    const { id, from, again, are, group } = one;
    const of = optionsAt(one, level, made.picks).filter((option) => !had[id]?.includes(option));
    const alike = group === undefined ? [] : open.filter((each) => each.group === group);
    const others = alike.filter((each) => each !== one).map((each) => made.picks[each.id] ?? made.saidOf(each.id));
    made.make({
      id,
      from,
      of,
      drawn: of.find((option) => option === UNSETTLED || !others.includes(option)),
      ...(are ? { are } : {}),
      ...(again ? { again } : {}),
      ...(group === undefined ? {} : { group, nth: alike.indexOf(one) + 1 }),
    });
  }
}

/** What stands between two choices as they are written, and between what one goes by and what came of it. */
const BETWEEN = ';';
const IS = '=';
/** What a choice, and what is chosen of it, may go by. */
const ID = /^[a-z0-9][a-z0-9@.~-]{0,79}$/;
const OPTION = /^[a-z0-9][a-z0-9+.-]{0,79}$/;
/** The most choices one adventurer is taken to have made. */
const MOST_PICKS = 400;

/** Writes down what an adventurer chose, each by its name, in the order of those. */
export function writePicks(picks: ClassPicks): string {
  return Object.keys(picks)
    .sort()
    .map((id) => `${id}${IS}${picks[id]}`)
    .join(BETWEEN);
}

/** Reads what an adventurer chose as it was written, or null for what was written as nothing of the kind. */
export function readPicks(written: string): ClassPicks | null {
  const all = written.split(BETWEEN).map((one) => one.split(IS));
  if (all.length > MOST_PICKS || all.some((one) => one.length !== 2 || !isPick(one[0], one[1]))) return null;
  return Object.fromEntries(all);
}

/** What of something handed over is what an adventurer may have chosen, or undefined where nothing of it is. */
export function asPicks(raw: unknown): ClassPicks | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const kept = Object.entries(raw as Record<string, unknown>)
    .filter((one): one is [string, string] => typeof one[1] === 'string' && isPick(one[0], one[1]))
    .slice(0, MOST_PICKS);
  return kept.length > 0 ? Object.fromEntries(kept) : undefined;
}

function isPick(id: string, option: string): boolean {
  return ID.test(id) && OPTION.test(option);
}
