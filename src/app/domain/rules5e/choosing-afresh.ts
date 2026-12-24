import type { Afresh, Battle, Fighter } from '@axe/domain/rules5e/battle';
import { type ChoiceKind, type ChoiceMade, type ClassPicks, openTo } from '@axe/domain/rules5e/class-choices';
import { COUNTRIES, type Journey } from '@axe/domain/rules5e/journeys';
import { withSeeming } from '@axe/domain/rules5e/kin';
import { withLearnt } from '@axe/domain/rules5e/learnt';
import { withPact } from '@axe/domain/rules5e/pact-arms';
import { readyForGood, withReadied } from '@axe/domain/rules5e/readying';
import {
  type Creature,
  type Spell,
  SPELL_CHANGERS,
  type SpellChange,
  type SpellChanger,
  type SpellKnown,
  type SpellsAction,
} from '@axe/domain/rules5e/rules-data';
import { withScribed } from '@axe/domain/rules5e/scribing';

/** By what of its calling somebody changes a spell for another, and which calling, for one who follows several. */
export interface ChangedBy {
  readonly by: SpellChanger;
  readonly calling?: string;
}

/**
 * Something somebody has chosen anew, or done about its book, as a seat asks for it; or some days it has the party stay
 * somewhere, or a journey it has that go on.
 */
export type AfreshAsked =
  | { readonly is: 'pick'; readonly id: string; readonly option: string }
  | { readonly is: 'settle' }
  | ({ readonly is: 'spell'; readonly gone: string; readonly come: string } & ChangedBy)
  | { readonly is: 'name'; readonly who: string }
  | { readonly is: 'copy'; readonly spell: string }
  | { readonly is: 'stay'; readonly days: number }
  | (Journey & { readonly is: 'travel' });

/** What stands between the parts of what a seat asks for, which is in none of the names of them but the last. */
const PART = '/';
/** What is written of a journey on a good road, and of one the mounts gallop at the start of. */
const ON_ROAD = 'road';
const AT_GALLOP = 'gallop';

/** What stands between by what a spell is changed and the calling that is of. */
const OF = '~';

/** Writes down by what somebody changes a spell, which tells one row of such changes from another as well. */
export function writeChangedBy({ by, calling }: ChangedBy): string {
  return calling === undefined ? by : `${by}${OF}${calling}`;
}

function readChangedBy(written: string): ChangedBy | undefined {
  const [named, calling] = written.split(OF);
  const by = SPELL_CHANGERS.find((each) => each === named);
  return by && { by, ...(calling ? { calling } : {}) };
}

/** Writes down what somebody chooses anew, for the seat that is to see to it. */
export function writeAfresh(asked: AfreshAsked): string {
  switch (asked.is) {
    case 'pick':
      return [asked.is, asked.id, asked.option].join(PART);
    case 'settle':
      return asked.is;
    case 'spell':
      return [asked.is, writeChangedBy(asked), asked.gone, asked.come].join(PART);
    case 'name':
      return [asked.is, asked.who].join(PART);
    case 'copy':
      return [asked.is, asked.spell].join(PART);
    case 'stay':
      return [asked.is, asked.days].join(PART);
    case 'travel':
      return [
        asked.is,
        asked.country,
        asked.hours,
        ...(asked.road ? [ON_ROAD] : []),
        ...(asked.gallop ? [AT_GALLOP] : []),
      ].join(PART);
  }
}

/** Reads what somebody chooses anew, or null for anything else. */
export function readAfresh(written: string): AfreshAsked | null {
  const [is, one = '', two = '', three = '', ...more] = written.split(PART);
  const by = readChangedBy(one);
  if (is === 'pick' && one && two) return { is, id: one, option: written.slice([is, one, ''].join(PART).length) };
  if (is === 'settle' && one === '') return { is };
  if (is === 'spell' && by && two && three) return { is, ...by, gone: two, come: three };
  if (is === 'name' && one) return { is, who: written.slice(is.length + PART.length) };
  if (is === 'copy' && one) return { is, spell: one };
  if (is === 'stay' && isCount(one)) return { is, days: Number(one) };
  const country = COUNTRIES.find((each) => each === one);
  if (is === 'travel' && country && isCount(two)) {
    const said = [three, ...more];
    return {
      is,
      country,
      hours: Number(two),
      ...(said.includes(ON_ROAD) ? { road: true } : {}),
      ...(said.includes(AT_GALLOP) ? { gallop: true } : {}),
    };
  }
  return null;
}

function isCount(written: string): boolean {
  return /^[1-9]\d{0,3}$/.test(written);
}

/** The seconds each level of each spell it prepares takes one who studies or prays to have it ready. */
const PREPARED_S = 60;

/** Something somebody may choose as things stand: anew after a rest, or for the first time as it has grown. */
export interface PickOpen {
  readonly id: string;
  /** The level it came to it at. */
  readonly from: number;
  /** What it is one of several choices of, and which of them, where it is. */
  readonly group?: string;
  readonly nth?: number;
  /** What those there are to choose from are, where they are not told by names of their own. */
  readonly are?: ChoiceKind;
  /** The calling whose list it is about, where one feat is to be told from another. */
  readonly about?: ChoiceMade['about'];
  /** The calling it comes with, for one who follows several. */
  readonly calling?: ChoiceMade['calling'];
  /** What it has now, and all there is to choose from. */
  readonly value: string;
  readonly options: readonly string[];
  /** Whether it came with a level it has gained since it last settled on anything. */
  readonly isGrown?: true;
}

/** Some of its spells somebody may change for others as things stand. */
export interface SpellsOpen extends ChangedBy {
  /** Those it may change, by the ids of what it has ready now. */
  readonly gone: readonly string[];
  /** What may be ready in place of each, by the ids of those. */
  readonly comeFor: (gone: string) => readonly string[];
  /** The seconds the next change takes. */
  readonly seconds: number;
}

/** Whether what may be done as something ends may be as things stand. */
function isOpenAfter(after: SpellChange['after'], afresh: Afresh | undefined): boolean {
  if (after === 'study') return true;
  if (!afresh || afresh.after === 'study') return false;
  return after === 'rest' || after === afresh.after;
}

/**
 * What somebody may choose as things stand, out of all it was asked as it was put together (see `choicesMadeBy`): what
 * it came to by the levels it gained since it last settled on anything, but for what is settled as it is chosen; and
 * what its calling lets it choose anew after the rest it has just had. Of several choices of one thing no more than one
 * is chosen anew after a rest, so that once one of those is only that is left to think better of.
 */
export function picksOpen({ afresh, grownFrom }: Fighter, choices: readonly ChoiceMade[]): PickOpen[] {
  const isGrown = ({ from, isKept, settled = [], value }: ChoiceMade): boolean =>
    grownFrom !== undefined && from > grownFrom && !isKept && !settled.includes(value);
  const isRested = ({ again }: ChoiceMade): boolean =>
    afresh !== undefined && again !== undefined && (again === 'shortRest' || again === afresh.after);
  const isChanged = ({ id, value }: ChoiceMade): boolean => isOther(afresh?.picks, id, value);
  const hasRested = afresh !== undefined && afresh.after !== 'study';
  return choices.flatMap((one) => {
    const { id, from, group, nth, are, about, calling, value } = one;
    const rest = group ? choices.filter((each) => each !== one && each.group === group) : [];
    const isNew = isGrown(one);
    if (!isNew && !(hasRested && isRested(one) && !rest.some(isChanged))) return [];
    const options = openTo(one, choices, (other) => !isNew || other.isSaid || !isGrown(other));
    if (options.length < 2) return [];
    const place = {
      ...(group ? { group } : {}),
      ...(nth === undefined ? {} : { nth }),
      ...(are ? { are } : {}),
      ...(about ? { about } : {}),
      ...(calling ? { calling } : {}),
    };
    return [{ id, from, ...place, value, options, ...(isNew ? { isGrown: true as const } : {}) }];
  });
}

/** Whether something is other than it was as somebody ended its rest, where that was kept (see `Afresh`). */
function isOther(was: Readonly<Record<string, string>> | undefined, id: string, now: string | undefined): boolean {
  return was?.[id] !== undefined && was[id] !== now;
}

/** Has somebody choose one of the things it may: all that is chosen for it with that, or null where it may not. */
export function pickOne(
  fighter: Fighter,
  choices: readonly ChoiceMade[],
  said: ClassPicks,
  { id, option }: Pick<Extract<AfreshAsked, { is: 'pick' }>, 'id' | 'option'>
): ClassPicks | null {
  const open = picksOpen(fighter, choices).find((one) => one.id === id);
  if (!open || open.value === option || !open.options.includes(option)) return null;
  const { afresh } = fighter;
  if (afresh && !open.isGrown) fighter.afresh = { ...afresh, picks: { [id]: open.value, ...afresh.picks } };
  return { ...said, [id]: option };
}

/**
 * A creature with what somebody has written into its book, and has ready in place of what it had, among what it casts,
 * with what it has been taught (see `withLearnt`), and with the weapon its pact gives it now (see `withPact`),
 * taken for another kind by magic where that is on it (see `withSeeming`).
 */
export function asChosen(
  creature: Creature,
  {
    scribed,
    readied,
    learnt,
    pact,
    effects,
  }: Partial<Pick<Fighter, 'scribed' | 'readied' | 'learnt' | 'pact' | 'effects'>>,
  spellOf: Battle['spellOf']
): Creature {
  const taught = withLearnt(withReadied(withScribed(creature, scribed, spellOf), readied), learnt);
  return withSeeming(withPact(taught, pact), effects);
}

/** What somebody has ready now where it had a spell by its calling before it changed any. */
function nowOf({ readied = [] }: Fighter, first: string, calling?: string): string {
  const changed = readied.find((one) => one.instead.spell === first && one.calling === calling);
  return changed?.spell.spell ?? first;
}

type Changing = SpellsAction & Required<Pick<SpellsAction, 'changes'>>;

/** What somebody casts its spells by that it may change any of, by each of its callings. */
function changingOf({ creature }: Fighter): Changing[] {
  return (creature.actions ?? []).filter((one): one is Changing => one.kind === 'spells' && !!one.changes);
}

/** What a spell somebody first had by a calling is written down as, once it has changed it. */
function firstKey(spell: string, calling?: string): string {
  return calling === undefined ? spell : `${spell}${OF}${calling}`;
}

/**
 * How somebody may change its spells for others as things stand, one at a time: as many of them as each of its ways
 * lets it, those it has changed already since its rest among them for it to think better of. One in the shape of
 * another creature changes none.
 */
export function spellsAfresh({ spellOf }: Pick<Battle, 'spellOf'>, fighter: Fighter): SpellsOpen[] {
  const levelOf = (id: string): number => spellOf(id)?.level ?? 0;
  if (fighter.unshaped) return [];
  return changingOf(fighter).flatMap((casting) =>
    changesOf(fighter, casting, levelOf, (id) => spellOf(id) !== undefined)
  );
}

/** The changes one of the callings of somebody lets it make of its spells as things stand. */
function changesOf(
  fighter: Fighter,
  { spells, changes, calling }: Changing,
  levelOf: (id: string) => number,
  isKnown: (id: string) => boolean
): SpellsOpen[] {
  const { afresh } = fighter;
  const has = new Set(spells.map(({ spell }) => spell));
  const now = (id: string): string => nowOf(fighter, id, calling);
  return changes.flatMap(({ by, gone, come, after, most = Infinity, sameLevel, studies, seconds = 0 }) => {
    if (!isOpenAfter(after, afresh)) return [];
    const changed = gone.filter((id) => isOther(afresh?.spells, firstKey(id, calling), now(id)));
    const open = (changed.length >= most ? changed : gone).map(now).filter((id) => has.has(id));
    const fresh = come.filter((id) => !has.has(id) && isKnown(id));
    if (open.length < 1 || fresh.length < 1) return [];
    const comeFor = (one: string): readonly string[] =>
      sameLevel ? fresh.filter((id) => levelOf(id) === levelOf(one)) : fresh;
    const isStudied = afresh?.studied?.includes(writeChangedBy({ by, calling })) === true;
    const prayed = open.reduce((sum, id) => sum + levelOf(id), 0) * PREPARED_S;
    const wait = isStudied ? 0 : studies ? prayed : seconds;
    return [{ by, ...(calling === undefined ? {} : { calling }), gone: open, comeFor, seconds: wait }];
  });
}

/** A spell as it stands among those somebody has at hand, by its level alone. */
function atHand({ id, level }: Spell): SpellKnown {
  return { spell: id, ...(level > 0 ? { slot: level } : {}) };
}

/** Has somebody change one of its spells for another: the seconds that takes, or null where it may not. */
export function changeSpell(
  battle: Pick<Battle, 'spellOf'>,
  fighter: Fighter,
  { by, calling }: ChangedBy,
  gone: string,
  come: string
): number | null {
  const open = spellsAfresh(battle, fighter).find((one) => one.by === by && one.calling === calling);
  const spell = battle.spellOf(come);
  if (!open?.gone.includes(gone) || !spell || !open.comeFor(gone).includes(come)) return null;
  const had = fighter.readied?.find((one) => one.spell.spell === gone && one.calling === calling);
  const first = firstKey(had?.instead.spell ?? gone, calling);
  const afresh: Afresh = fighter.afresh ?? { after: 'study' };
  fighter.afresh = {
    ...afresh,
    spells: { [first]: gone, ...afresh.spells },
    ...(open.seconds > 0 ? { studied: [...(afresh.studied ?? []), writeChangedBy({ by, calling })] } : {}),
  };
  readyForGood(fighter, gone, atHand(spell), calling);
  return open.seconds;
}
