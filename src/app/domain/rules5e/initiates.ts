import { type ChoicesMade, idAtLevel, KEEP } from '@axe/domain/rules5e/class-choices';
import type { Ability, Spell } from '@axe/domain/rules5e/rules-data';
import { type CasterRole, firstRanked, type Ranking, type SpellReady } from '@axe/domain/rules5e/spell-learning';

/** The lists the feat that makes an initiate of somebody lets it choose out of. */
export const INITIATE_LISTS: readonly CasterRole[] = ['cleric', 'druid', 'wizard'];
/** The abilities one casts what it chose by such a feat with, whichever of them it took. */
const CASTS_BY: readonly Ability[] = ['int', 'wis', 'cha'];

/** What the choices of such a feat go by, each at the level the feat was taken at. */
const LIST = 'initiate-list';
const BY = 'initiate-by';
const CANTRIPS = 'initiate-cantrip';
const SPELL = 'initiate-spell';
/** What it puts another in place of as it gains a level, and which one. */
const GONE = 'initiate-out';
const COME = 'initiate-in';
/** What stands between the level a feat was taken at and that something of it is changed at. */
const LATER = '~';

/** How many cantrips such a feat gives. */
const CANTRIPS_MANY = 2;

/** What an initiate chooses its spells by. */
export interface InitiateAsked {
  /** The level it comes to them at, and that it is of now. */
  readonly from: number;
  readonly level: number;
  /** What tells what it chooses from what it does by another such feat of the same level, where there may be one. */
  readonly tag?: string;
  /** The list, where its past settled that, and those it has had by the same feat, of which none is open again. */
  readonly list?: CasterRole;
  readonly before: readonly CasterRole[];
  readonly spells: readonly Spell[];
  /** What puts the spells in order where nobody chose. */
  readonly rank: Ranking;
  /** The ability it casts them with where nobody chose. */
  readonly by: Ability;
  /** What it casts by its callings, whose own cantrips these are where they are of the same list. */
  readonly roles?: readonly CasterRole[];
}

/** The list an initiate chose out of, and what it has by that. */
export interface Initiated {
  readonly list: CasterRole;
  readonly ready: readonly SpellReady[];
}

/** Two cantrips and a spell of the first level out of one list, with the changes made to them level by level since. */
export function initiated(made: ChoicesMade, asked: InitiateAsked): Initiated | undefined {
  const { from, level, spells, rank, roles = [], tag = '' } = asked;
  const idOf = (sort: string): string => idAtLevel(sort, from) + tag;
  const open = INITIATE_LISTS.filter((one) => !asked.before.includes(one));
  const list = (asked.list ??
    made.make({
      id: idOf(LIST),
      from,
      of: open,
      are: 'callings',
      drawn: firstRanked(open, rank, (id) => id),
    })) as CasterRole | undefined;
  if (!list) return undefined;
  const by = made.make({
    id: idOf(BY),
    from,
    of: CASTS_BY,
    are: 'abilities',
    about: list,
    drawn: asked.by,
  }) as Ability;
  const of = (at: number): string[] =>
    spells.filter((one) => one.level === at && one.classes?.includes(list)).map(({ id }) => id);
  const [cantrips, firsts] = [of(0), of(1)];
  const id = idOf(CANTRIPS);
  const known = made.makeSome(
    { id, from, of: cantrips, are: 'spells', about: list },
    CANTRIPS_MANY,
    inOrder(cantrips, rank)
  );
  const spell = made.make({
    id: idOf(SPELL),
    from,
    of: firsts,
    are: 'spells',
    about: list,
    drawn: inOrder(firsts, rank)[0],
  });
  const has = [...known, ...(spell === undefined ? [] : [spell])];
  for (let at = from + 1; at <= level && has.length > 0; at++) {
    const later = `${LATER}${at}`;
    const gone = made.make({
      id: idOf(GONE) + later,
      from: at,
      of: [KEEP, ...has],
      are: 'spells',
      about: list,
      isTrade: true,
    });
    if (gone === undefined || gone === KEEP) continue;
    const others = (firsts.includes(gone) ? firsts : cantrips).filter((one) => !has.includes(one));
    const come = made.make({
      id: idOf(COME) + later,
      from: at,
      of: others,
      are: 'spells',
      about: list,
      drawn: inOrder(others, rank)[0],
      isTrade: true,
    });
    if (come !== undefined) has[has.indexOf(gone)] = come;
  }
  const ready = has.map((one): SpellReady => {
    const isCantrip = !firsts.includes(one);
    return {
      spell: one,
      level: isCantrip ? 0 : 1,
      isExtra: true,
      by,
      ...(isCantrip ? (roles.includes(list) ? { of: list } : {}) : { isFree: true }),
    };
  });
  return { list, ready };
}

/** Some spells as somebody who leaves them to chance takes them, the first of them first. */
export function inOrder(spells: readonly string[], rank: Ranking): string[] {
  return [...spells].sort((a, b) => rank(a) - rank(b));
}

/** The cantrip somebody chooses out of a list by the people it is of, which it casts by the ability of theirs. */
export function cantripOfPeople(
  made: ChoicesMade,
  {
    list,
    by,
    spells,
    rank,
    roles = [],
  }: Pick<InitiateAsked, 'spells' | 'rank' | 'roles' | 'by'> & { readonly list: CasterRole }
): SpellReady[] {
  const open = spells.filter((one) => one.level === 0 && one.classes?.includes(list)).map(({ id }) => id);
  const one = made.make({ id: 'people-cantrip', from: 1, of: open, are: 'spells', drawn: inOrder(open, rank)[0] });
  if (one === undefined) return [];
  return [{ spell: one, level: 0, isExtra: true, by, ...(roles.includes(list) ? { of: list } : {}) }];
}
