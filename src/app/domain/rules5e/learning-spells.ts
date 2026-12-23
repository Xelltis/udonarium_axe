import { ChoicesMade, idAtLevel, KEEP } from '@axe/domain/rules5e/class-choices';
import type { RulesEdition, Spell } from '@axe/domain/rules5e/rules-data';
import {
  bookCountOf,
  cantripsOf,
  type CasterRole,
  firstInOrder,
  highestSlotOf,
  type Ranking,
  rankingOf,
  readyCountOf,
  type SpellReady,
  spellsById,
  withLast,
} from '@axe/domain/rules5e/spell-learning';

/** What has to be known of a caster to choose its spells for it. */
export interface LearningAsked {
  role: CasterRole;
  level: number;
  edition: RulesEdition;
  /** The modifier of the ability it casts with, at each of its levels from the first. */
  mods: readonly number[];
  /** All the spells of the edition. */
  spells: readonly Spell[];
  /** What is drawn where nobody chose: the same seed draws the same spells. */
  seed: string;
  /** The spells it has without choosing them, for its calling, its people or its past. */
  given: readonly SpellReady[];
  /** The lists of the callings it may choose spells of at a level, beyond its own. */
  listsAt?: (level: number) => readonly string[];
  /** The spells of other lists it may choose as well as those of its own, as some patrons allow. */
  wider?: readonly string[];
  /** The levels at which so many of the spells it comes to know may be of any list, and cantrips as well. */
  secretsAt?: Readonly<Record<number, number>>;
  /**
   * The levels at which it learns so many spells or cantrips more than its number, always ready: of the lists named, or
   * of any list where none are.
   */
  extraAt?: Readonly<Record<number, ExtraLearnt>>;
}

/** So many spells one learns beside those its level has it know. */
export interface ExtraLearnt {
  /** What each of them is chosen as (see `ChoicesMade`). */
  readonly sort: string;
  readonly count: number;
  /** The lists of those open to it, or any where none are told. */
  readonly lists?: readonly string[];
  /** Whether they are cantrips alone. */
  readonly isCantrip?: true;
  /** Whether one of them may be put aside for another of the sort as it gains a level. */
  readonly isTraded?: true;
}

/** What a caster has learnt by its calling. */
export interface Learnt {
  /** The spells it has at hand by that. */
  readonly ready: readonly SpellReady[];
  /** What is in the book of a wizard, by the ids of the spells. */
  readonly book?: readonly string[];
  /** The level it first came to each of those at, and to each it has put aside since, by the ids of them. */
  readonly since: ReadonlyMap<string, number>;
}

/** What each spell one learns by its calling is chosen as, at the level it comes to it at (see `idAtLevel`). */
const CANTRIP = 'cantrip';
const SPELL = 'spell';
const SECRET = 'secret';
const ARCANUM = 'arcanum';
const BOOK = 'book';
const SAVANT = 'savant';
const PREPARED = 'prepared';
const SIGNATURE = 'signature';
const MASTERED: readonly string[] = ['mastery-first', 'mastery-second'];
/** What it puts aside of some of those as it gains a level, and what it puts in place of that. */
const GONE = '-out';
const COME = '-in';

/** What nothing is learnt twice of, in the head of somebody and in its book. */
const HEAD = 'spells';
const PAGES = 'pages';

/** The level of the spell a warlock learns at each level it learns one of the highest. */
const ARCANA: Readonly<Record<number, number>> = { 11: 6, 13: 7, 15: 8, 17: 9 };
/** The level an evoker of the newer rules writes two evocations into its book for nothing at. */
const SAVANT_AT = 3;
/** The levels a wizard masters two spells at, and has two others for its signature. */
const MASTERS_AT = 18;
const SIGNS_AT = 20;
const SIGNATURE_LEVEL = 3;

/** Who puts one of the spells it knows, and one of its cantrips, aside for another as it gains a level. */
const TRADES_SPELLS: Readonly<Record<RulesEdition, readonly CasterRole[]>> = {
  '5.1': ['bard', 'ranger', 'sorcerer', 'warlock'],
  '5.2.1': ['bard', 'sorcerer', 'warlock'],
};
const TRADES_CANTRIPS: Readonly<Record<RulesEdition, readonly CasterRole[]>> = {
  '5.1': [],
  '5.2.1': ['bard', 'cleric', 'druid', 'sorcerer', 'warlock'],
};

/** Who has whatever it likes of its list ready after each long rest by the older rules, and is asked for none before. */
const PRAYS: readonly CasterRole[] = ['cleric', 'druid', 'paladin'];

/** A spell somebody has learnt, by the id of it, what it was chosen as, and since when. */
interface Known {
  readonly spell: string;
  readonly sort: string;
  readonly since: number;
}

/** Some spells it chooses at a level: what as, how many, and which there are to choose from, as they are laid out. */
interface Wanted {
  readonly sort: string;
  readonly at: number;
  readonly many?: number;
  readonly of: readonly string[];
}

/** What one puts aside for another: any of some it has, and what may come in place of the one it does. */
interface TradeAsked {
  readonly sort: string;
  readonly at: number;
  readonly of: readonly Known[];
  readonly come: (gone: string) => readonly string[];
  /** Whether another may be better than any that was open to it before. */
  readonly lifts?: true;
}

/** Some spells somebody has, each once, as it chooses them one after another. */
class Shelf {
  /** Those it has now, and since when each it ever had, by the ids of them. */
  has: Known[] = [];
  readonly since = new Map<string, number>();

  constructor(
    private readonly made: ChoicesMade,
    /**
     * Which of them are drawn first where nobody chose, and last whatever is not while there is anything else, such as
     * what somebody said of another choice of the sort.
     */
    private readonly rank: Ranking,
    /** What nothing of is had twice, here and wherever else it goes by the same. */
    private readonly among: string,
    /** What it has without choosing it, which is not open to it. */
    private readonly given: ReadonlySet<string>
  ) {}

  /** Chooses some more, as many as are open at the most; without a word of it to anybody where it is not to be asked. */
  add({ sort, at, many = 1, of }: Wanted, isAsked = true): void {
    if (many < 1) return;
    const { pool, open } = this.openOf(of);
    const drawn = firstInOrder(open, this.rank, many);
    const more = { from: at, pool, are: 'spells', among: this.among } as const;
    const ids = isAsked ? this.made.makeSome({ id: idAtLevel(sort, at), of: open, ...more }, many, drawn) : drawn;
    this.has.push(...ids.map((id) => this.known(id, sort, at)));
  }

  /** Puts one of some of them aside for another, where somebody said so. */
  trade({ sort, at, of, come, lifts }: TradeAsked): void {
    if (of.length < 1) return;
    const more = { from: at, are: 'spells', among: this.among, isTrade: true, ...(lifts ? { lifts } : {}) } as const;
    const id = this.made.make({
      ...more,
      id: idAtLevel(sort + GONE, at),
      of: [KEEP, ...of.map(({ spell }) => spell)],
      frees: true,
    });
    const gone = of.find(({ spell }) => spell === id);
    if (!gone) return;
    const { pool, open } = this.openOf(come(gone.spell).filter((one) => one !== gone.spell));
    const spell = this.made.make({
      ...more,
      id: idAtLevel(sort + COME, at),
      of: open,
      pool,
      drawn: firstInOrder(open, this.rank, 1)[0],
    });
    if (spell === undefined) return;
    this.has = this.has.map((one) => (one === gone ? this.known(spell, gone.sort, at) : one));
  }

  private known(spell: string, sort: string, since: number): Known {
    if (!this.since.has(spell)) this.since.set(spell, since);
    return { spell, sort, since };
  }

  /** Those chosen as something. */
  as(...sorts: readonly string[]): Known[] {
    return this.has.filter(({ sort }) => sorts.includes(sort));
  }

  /** What of some spells it was not given, and what of those it does not have yet. */
  private openOf(of: readonly string[]): { readonly pool: string[]; readonly open: string[] } {
    const had = new Set(this.has.map(({ spell }) => spell));
    const pool = of.filter((id) => !this.given.has(id));
    return { pool, open: pool.filter((id) => !had.has(id)) };
  }
}

/** The lowest and the highest level some spells are of. */
type Levels = readonly [least: number, most: number];

/** The spells of a book as they are laid out to choose from, by what of them is (see {@link laidOutOf}). */
const LAID_OUT = new WeakMap<readonly Spell[], Map<string, readonly string[]>>();

/**
 * The spells of a book that are of some levels and on one of some lists, or on whatever where none are told, by their
 * ids as they are laid out to choose from: by their levels, and those of each by their names.
 */
function laidOutOf(spells: readonly Spell[], [least, most]: Levels, lists?: readonly string[]): readonly string[] {
  const all = LAID_OUT.get(spells) ?? new Map<string, readonly string[]>();
  LAID_OUT.set(spells, all);
  const which = `${least}-${most} ${lists ? lists.join() : '*'}`;
  const known = all.get(which);
  if (known) return known;
  const isOne = ({ level, classes = [] }: Spell): boolean =>
    level >= least && level <= most && (!lists || classes.some((one) => lists.includes(one)));
  const laid = spells
    .filter(isOne)
    .sort((a, b) => a.level - b.level || a.id.localeCompare(b.id))
    .map(({ id }) => id);
  all.set(which, laid);
  return laid;
}

/** The level cantrips are of. */
const SMALL: Levels = [0, 0];

/**
 * The spells an adventurer learns by its calling, one by one as it goes up from the first level: cantrips up to the
 * number it knows, then spells of the first level and up, of any level it has a slot for, up to the number it has
 * ready. A wizard writes them into its book and prepares some of those, masters two of them at the eighteenth level,
 * and has two at hand for its signature at the twentieth. A warlock learns one spell of each level from the sixth to
 * the ninth at the eleventh, thirteenth, fifteenth and seventeenth levels, cast once between two long rests. As they
 * gain a level those whose spells are learnt for good may each put one aside for another.
 *
 * What nobody chose is drawn in an order of its seed, so that it keeps what it has as it grows. The spells it has
 * without choosing them are not chosen again. Those who have whatever they like of their list, or of their book, ready
 * after each long rest by the older rules are asked nothing of it here.
 */
export function learntSpells(asked: LearningAsked, made: ChoicesMade = new ChoicesMade()): Learnt {
  return new Learner(asked, made).learn();
}

/** One who learns spells by its calling, level by level. */
class Learner {
  /** The spells of its book by their ids, and which of them are drawn first. */
  private readonly spellOf: (id: string) => Spell;
  private readonly rank: Ranking;
  /** The spells it has without choosing them, by their ids. */
  private readonly own: ReadonlySet<string>;
  /** What it knows by heart or has prepared, and what is in the book of a wizard. */
  private readonly head: Shelf;
  private readonly pages: Shelf;
  /** What is otherwise than usual of a spell a wizard has mastered or has for its signature, by the id of it. */
  private readonly marks = new Map<string, Partial<SpellReady>>();
  /** The highest level of spell it has a slot for, by its level. */
  private readonly tops: readonly number[];
  /** What it learns beside those its level has it know. */
  private readonly extras: readonly ExtraLearnt[];

  constructor(
    private readonly asked: LearningAsked,
    private readonly made: ChoicesMade
  ) {
    const { spells, seed, role, edition, given } = asked;
    const byId = spellsById(spells);
    this.spellOf = (id) => byId.get(id)!;
    this.rank = rankingOf(`${seed}/${role}/${edition}`);
    this.tops = Array.from({ length: asked.level + 1 }, (_, at) => (at < 1 ? 0 : highestSlotOf(role, at, edition)));
    this.own = new Set(given.map(({ spell }) => spell));
    this.extras = Object.values(asked.extraAt ?? {});
    const ofHead = [CANTRIP, SPELL, SECRET, ...this.extraSorts, ARCANUM].flatMap((sort) => [sort, sort + COME]);
    this.head = this.shelfOf(HEAD, this.own, made.saidOfAny([...ofHead, PREPARED]));
    this.pages = this.shelfOf(PAGES, new Set(), new Set([...made.saidOfAny([BOOK, SAVANT]), ...this.own]));
  }

  private get isWizard(): boolean {
    return this.asked.role === 'wizard';
  }

  private get extraSorts(): string[] {
    return this.extras.map(({ sort }) => sort);
  }

  private get isNewer(): boolean {
    return this.asked.edition === '5.2.1';
  }

  learn(): Learnt {
    const { extraSorts, head } = this;
    for (let at = 1; at <= this.asked.level; at++) this.reach(at);
    if (this.isWizard) this.study();
    const readyAs = ({ spell, sort }: Known): SpellReady => ({
      spell,
      level: this.spellOf(spell).level,
      ...this.marks.get(spell),
      ...(extraSorts.includes(sort) ? { isExtra: true } : {}),
      ...(sort === ARCANUM ? { isFree: true, isOnlyFree: true } : {}),
    });
    const sorts = [CANTRIP, SPELL, SECRET, PREPARED, SIGNATURE, ...extraSorts, ARCANUM];
    return {
      ready: sorts.flatMap((sort) => head.as(sort).map(readyAs)),
      since: head.since,
      ...(this.isWizard ? { book: this.pages.has.map(({ spell }) => spell) } : {}),
    };
  }

  private shelfOf(among: string, given: ReadonlySet<string>, spared: ReadonlySet<string>): Shelf {
    return new Shelf(this.made, withLast(this.rank, spared), among, given);
  }

  /** What it learns as it comes to a level, after it has put aside what it would. */
  private reach(at: number): void {
    const { role, edition, extraAt, secretsAt } = this.asked;
    const { head, pages } = this;
    if (at > 1) this.tradeAt(at);
    head.add({ sort: CANTRIP, at, many: cantripsOf(role, at) - head.as(CANTRIP).length, of: this.laidOut(SMALL) });
    if (this.isWizard) {
      const penned = this.laidOut(this.castAt(at));
      pages.add({ sort: BOOK, at, many: bookCountOf(at) - pages.as(BOOK).length, of: penned });
      const many = this.isNewer ? savantsAt(at) : 0;
      if (many > 0) {
        const evoked = penned.filter((id) => this.spellOf(id).school === 'evocation');
        pages.add({ sort: SAVANT, at, many, of: evoked });
      }
      return;
    }
    const extra = extraAt?.[at];
    if (extra) head.add({ sort: extra.sort, at, many: extra.count, of: this.moreAt(at, extra) });
    const arcanum = role === 'warlock' ? ARCANA[at] : undefined;
    if (arcanum) head.add({ sort: ARCANUM, at, of: this.laidOut([arcanum, arcanum]) });
    const secrets = secretsAt?.[at];
    if (secrets) head.add({ sort: SECRET, at, many: secrets, of: this.moreAt(at, {}) });
    const isAsked = edition === '5.2.1' || !PRAYS.includes(role);
    const left = this.countAt(at) - head.as(SPELL, SECRET).length;
    head.add({ sort: SPELL, at, many: left, of: this.ownAt(at) }, isAsked);
  }

  /** Puts one of its spells, of its cantrips and of whatever else it may aside for another as it comes to a level. */
  private tradeAt(at: number): void {
    const { role, edition } = this.asked;
    const { head } = this;
    if (TRADES_CANTRIPS[edition].includes(role))
      head.trade({ sort: CANTRIP, at, of: head.as(CANTRIP), come: () => this.laidOut(SMALL) });
    if (TRADES_SPELLS[edition].includes(role)) {
      const alike = this.extras.filter(({ isTraded, isCantrip }) => !isTraded && !isCantrip).map(({ sort }) => sort);
      const of = head.as(SPELL, SECRET, ...alike);
      head.trade({ sort: SPELL, at, of, come: () => this.ownAt(at), lifts: true });
    }
    for (const extra of this.extras.filter(({ isTraded }) => isTraded)) {
      const { sort, isCantrip } = extra;
      const come = (): readonly string[] => this.moreAt(at, extra);
      head.trade({ sort, at, of: head.as(sort), come, ...(isCantrip ? {} : { lifts: true }) });
    }
    if (this.isNewer) {
      const alike = (gone: string): readonly string[] => {
        const { level } = this.spellOf(gone);
        return this.laidOut([level, level]);
      };
      head.trade({ sort: ARCANUM, at, of: head.as(ARCANUM), come: alike });
    }
  }

  /**
   * Has a wizard master two spells of its book and take two for its signature, which it always has ready, those it
   * mastered by the older rules only where it prepares them; and prepare as many others as its level lets it.
   */
  private study(): void {
    const { edition, seed, role, level } = this.asked;
    const { marks, pages, head, own } = this;
    const written = new Map(pages.has.map(({ spell, since }) => [spell, since]));
    const inBook = this.laidOut(this.castAt(level)).filter((id) => written.has(id));
    const alwaysReady = (id: string): boolean => marks.get(id)?.isExtra === true;
    const mark = (wanted: Wanted, as: Partial<SpellReady>): void => {
      const chosen = this.shelfOf(wanted.sort, own, this.made.saidOfAny([SIGNATURE, ...MASTERED]));
      chosen.add(wanted);
      for (const { spell, since } of chosen.has) {
        marks.set(spell, as);
        if (as.isExtra) head.has.push({ spell, sort: SIGNATURE, since });
      }
    };
    if (level >= MASTERS_AT) {
      const as = { isAtWill: true, ...(this.isNewer ? { isExtra: true } : {}) };
      MASTERED.forEach((sort, nth) => {
        const isMasterable = ({ level: of, cast }: Spell): boolean =>
          of === nth + 1 && (!this.isNewer || cast === 'action');
        mark({ sort, at: MASTERS_AT, of: inBook.filter((id) => isMasterable(this.spellOf(id))) }, as);
      });
    }
    if (level >= SIGNS_AT) {
      const of = inBook.filter((id) => this.spellOf(id).level === SIGNATURE_LEVEL);
      mark({ sort: SIGNATURE, at: SIGNS_AT, many: 2, of }, { isExtra: true, isFree: true, isShort: true });
    }
    if (this.isNewer) {
      const open = inBook.filter((id) => !alwaysReady(id));
      for (let at = 1; at <= level; at++) {
        const many = this.countAt(at) - head.as(PREPARED).length;
        head.add({ sort: PREPARED, at, many, of: open.filter((id) => written.get(id)! <= at) });
      }
      return;
    }
    const prepares = rankingOf(`${seed}/${role}/${edition}/prepared`);
    const place = ({ spell }: Known): number => (marks.has(spell) ? -1 : prepares(spell));
    const open = pages.has.filter(({ spell }) => !own.has(spell) && !alwaysReady(spell));
    const prepared = open.sort((a, b) => place(a) - place(b)).slice(0, this.countAt(level));
    head.has.push(...prepared.map((one) => ({ ...one, sort: PREPARED })));
  }

  /** How many spells of the first level and up its calling has it have ready at a level. */
  private countAt(at: number): number {
    const { role, edition, mods } = this.asked;
    return readyCountOf(role, at, edition, mods[at - 1] ?? 0);
  }

  /** The levels of the spells of the first level and up it has a slot for at a level. */
  private castAt(at: number): Levels {
    return [1, this.tops[at]];
  }

  /** The spells of some levels as they are laid out, those of its calling where no lists are told. */
  private laidOut(levels: Levels, lists: readonly string[] = [this.asked.role]): readonly string[] {
    return laidOutOf(this.asked.spells, levels, lists);
  }

  /** The spells of its calling it may learn at a level, with those of other lists its calling lets it. */
  private ownAt(at: number): readonly string[] {
    const { role, spells, listsAt, wider = [] } = this.asked;
    const own = this.laidOut(this.castAt(at), [role, ...(listsAt?.(at) ?? [])]);
    if (wider.length < 1) return own;
    const open = new Set([...own, ...wider]);
    return laidOutOf(spells, this.castAt(at)).filter((id) => open.has(id));
  }

  /** The spells and the cantrips, or those alone, it may learn beside the ones its level has it know. */
  private moreAt(at: number, { lists, isCantrip }: Pick<ExtraLearnt, 'lists' | 'isCantrip'>): readonly string[] {
    return laidOutOf(this.asked.spells, isCantrip ? SMALL : [0, this.tops[at]], lists);
  }
}

/**
 * How many evocations a wizard of the newer rules writes into its book for nothing as it comes to a level: two as it
 * becomes an evoker, and one more at each level that gives it a new level of slot.
 */
function savantsAt(at: number): number {
  if (at < SAVANT_AT) return 0;
  if (at === SAVANT_AT) return 2;
  return highestSlotOf('wizard', at, '5.2.1') > highestSlotOf('wizard', at - 1, '5.2.1') ? 1 : 0;
}
