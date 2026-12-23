import { DEX, type Feature, has, type Numbers, type RoleSheet, stepsAt, STR } from '@axe/domain/rules5e/adventurer-kit';
import { type Armed, armedWith, type Arming, type CarriedWeapon } from '@axe/domain/rules5e/arming';
import {
  type ChoiceSheet,
  type ChoicesMade,
  type ClassPicks,
  GROWS,
  idAtLevel,
  KEEP,
  LAST_LEVEL,
  MOST_BEYOND,
} from '@axe/domain/rules5e/class-choices';
import { ARMOURED, IN_CHAIN, IN_PLATE, IN_STUDDED, SHIELD_TRAINED } from '@axe/domain/rules5e/gear-kit';
import {
  BY_THE_BOOK,
  BY_THE_BOOK_OTHER,
  CHAIN_MAIL,
  CLAD_IN,
  FIRST_ARMS,
  kitOf,
  LEATHER_AND_LONGBOW,
  masteredBy,
  type StyleKit,
  trainedOf,
} from '@axe/domain/rules5e/kits';
import type { BornAs } from '@axe/domain/rules5e/origins/origin-kit';
import type { Feat } from '@axe/domain/rules5e/roles/feats';
import { FIGHTS_GUARDED } from '@axe/domain/rules5e/roles/shared-features';
import type { CreatureTrait, Mastery, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { CLANKING, METAL_CLAD } from '@axe/domain/rules5e/rules-data';

/** A style of fighting some callings have those of them take; two of them are two cantrips of another calling instead. */
export type FightingStyle =
  | 'defense'
  | 'archery'
  | 'dueling'
  | 'great-weapon'
  | 'protection'
  | 'two-weapon'
  | 'blessed-warrior'
  | 'druidic-warrior';
/** Those that say nothing of what the hands of one who took them hold. */
const EMPTY_HANDED: readonly FightingStyle[] = ['defense', 'blessed-warrior', 'druidic-warrior', 'archery'];

/** What the first style is chosen by, and the one a champion takes later. */
const STYLE = 'fighting-style';
const STYLE_MORE = 'second-fighting-style';
/** The level a champion takes that at by each edition. */
const MORE_FROM: Readonly<Record<RulesEdition, number>> = { '5.2.1': 7, '5.1': 10 };

/** The styles there are to take by an edition. */
export const STYLES: Readonly<Record<RulesEdition, readonly FightingStyle[]>> = {
  '5.2.1': ['defense', 'archery', 'great-weapon', 'two-weapon'],
  '5.1': ['defense', 'archery', 'dueling', 'great-weapon', 'protection', 'two-weapon'],
};

/** The choice of a style out of some, the first of them being what one who has said nothing has. */
export function styleChoice(from: number, edition: RulesEdition, of: readonly FightingStyle[]): ChoiceSheet {
  return { id: STYLE, from, edition, of };
}

/** The choice of a style besides the first out of all an edition has. */
export function secondStyleChoice(edition: RulesEdition, first: FightingStyle): ChoiceSheet {
  const of = [first, ...STYLES[edition].filter((one) => one !== first)];
  return { id: STYLE_MORE, from: MORE_FROM[edition], edition, of };
}

/** The style something chosen is, or nothing where it is none. */
function styleNamed(value: string | undefined): FightingStyle | undefined {
  return value !== undefined && Object.hasOwn(TRAITS, value) ? (value as FightingStyle) : undefined;
}

/** One more style beside some: the one chosen, or the first other where it has that already. */
function withStyle(styles: readonly FightingStyle[], more: FightingStyle, edition: RulesEdition): FightingStyle[] {
  const open = styles.includes(more) ? STYLES[edition].find((one) => !styles.includes(one)) : more;
  return open === undefined ? [...styles] : [...styles, open];
}

/** What somebody may come to a style by at each level from the first: in place of another, and as a feat. */
const COMES_BY = Array.from({ length: LAST_LEVEL + MOST_BEYOND }, (_, before) => ({
  at: before + 1,
  trade: idAtLevel(STYLE, before + 1),
  growth: idAtLevel(GROWS, before + 1),
}));

/**
 * The styles somebody has by now: the one its calling had it take, or the one it put in place of that as it gained a
 * level; the one a champion takes besides; and those it took as a feat. None of them twice, another taking the place
 * of one said twice.
 */
export function stylesOf(
  { picks, edition }: Pick<Numbers, 'picks' | 'edition'>,
  upTo = LAST_LEVEL + MOST_BEYOND
): FightingStyle[] {
  const first = styleNamed(picks[STYLE]);
  if (!first) return [];
  let styles = [first];
  for (const { at, trade, growth } of COMES_BY) {
    if (at > upTo) break;
    const traded = styleNamed(picks[trade]);
    if (traded && !styles.includes(traded)) styles = [traded, ...styles.slice(1)];
    const taken = styleNamed(picks[growth]);
    if (taken) styles = withStyle(styles, taken, edition);
    const more = at === MORE_FROM[edition] ? styleNamed(picks[STYLE_MORE]) : undefined;
    if (more) styles = withStyle(styles, more, edition);
  }
  return styles;
}

/**
 * Lets a fighter of the newer edition put another style in place of the one it chose, as it gains a level. What it set
 * out with stays what it is.
 */
export function swapStyle(made: ChoicesMade, edition: RulesEdition, level: number): void {
  if (edition === '5.1' || level < 2) return;
  const had = stylesOf({ picks: made.picks, edition }, level);
  made.make({
    id: idAtLevel(STYLE, level),
    from: level,
    of: [KEEP, ...STYLES[edition].filter((one) => !had.includes(one))],
    isTrade: true,
  });
}

/** The styles one set out for, by which it carries what it does: that of its calling, and the second of a champion. */
function setOutFor({ picks, edition }: Pick<Numbers, 'picks' | 'edition'>): FightingStyle[] {
  const first = styleNamed(picks[STYLE]);
  if (!first) return [];
  const second = styleNamed(picks[STYLE_MORE]);
  return second ? withStyle([first], second, edition) : [first];
}

const TRAITS: Readonly<Record<FightingStyle, Readonly<Record<RulesEdition, Feature>>>> = {
  defense: both(FIGHTS_GUARDED),
  archery: both(has('Archery', '+2 to attack rolls with ranged weapons. Already counted in.')),
  dueling: both(
    has('Dueling', '+2 to damage rolls with a melee weapon it wields in one hand with no other. Already counted in.')
  ),
  'great-weapon': {
    '5.2.1': has(
      'Great Weapon Fighting',
      'A 1 or 2 on a damage die of an attack with a melee weapon it holds with two hands counts as a 3.'
    ),
    '5.1': has(
      'Great Weapon Fighting',
      'A 1 or 2 on a damage die of an attack with a melee weapon it holds with two hands is rolled again, and the new roll counts.'
    ),
  },
  protection: both(
    has(
      'Protection',
      'When a creature it can see attacks somebody else within 5 feet of it, it can use its reaction to impose disadvantage on the attack roll, while it wields a shield.',
      'protects'
    )
  ),
  'two-weapon': both(
    has('Two-Weapon Fighting', 'Adds its ability modifier to the damage of the attack with its other hand too.')
  ),
  'blessed-warrior': both(has('Blessed Warrior', 'Knows two cleric cantrips, which it casts by its charisma.')),
  'druidic-warrior': both(has('Druidic Warrior', 'Knows two druid cantrips, which it casts by its wisdom.')),
};

/** The level each calling that teaches a style of fighting does so at, by the newer edition. */
const TAUGHT_AT: Readonly<Record<string, number>> = { fighter: 1, paladin: 2, ranger: 2 };

/** The styles as the feats the newer edition has them be, for those whose calling teaches any. */
export const STYLE_FEATS: readonly Feat[] = STYLES['5.2.1'].map((style) => ({
  id: style,
  kind: 'style',
  trait: TRAITS[style]['5.2.1'].trait,
  may: (_scores, _casts, { role, level, picks }) =>
    level >= (TAUGHT_AT[role] ?? Infinity) && !stylesOf({ picks, edition: '5.2.1' }, level).includes(style),
}));

function both(feature: Feature): Readonly<Record<RulesEdition, Feature>> {
  return { '5.2.1': feature, '5.1': feature };
}

/** What somebody has about it by its styles. */
export function styleTraits(numbers: Pick<Numbers, 'picks' | 'edition'>): CreatureTrait[] {
  return stylesOf(numbers).map((style) => TRAITS[style][numbers.edition].trait);
}

/**
 * A calling as one who has chosen its style is of it: a bowman of one that lives by its strength has that and its
 * dexterity the other way round.
 */
export function suitedTo(sheet: RoleSheet, picks: ClassPicks): RoleSheet {
  if (picks[STYLE] !== 'archery' || sheet.main[0] !== STR) return sheet;
  const across = (at: number): number => (at === STR ? DEX : at === DEX ? STR : at);
  const turned = ({ grows, ...born }: BornAs): BornAs => ({
    ...born,
    spread: born.spread.map(across),
    ...(grows ? { grows: grows.map((_, at) => grows[across(at)]) } : {}),
  });
  const { born } = sheet;
  return {
    ...sheet,
    main: sheet.main.map(across),
    born: { '5.2.1': turned(born['5.2.1']), '5.1': turned(born['5.1']) },
  };
}

/** What somebody fights with by its styles and what it chose to set out with, and what it wears for that. */
export interface Arms extends Armed {
  ac: number;
  tags: string[];
}

/** What the styles somebody has make of its blows, whatever it strikes them with. */
export function madeByStyles(
  numbers: Pick<Numbers, 'picks' | 'edition'>
): Pick<Arming, 'aims' | 'duels' | 'lows' | 'twofold'> {
  const styles = stylesOf(numbers);
  return {
    ...(styles.includes('archery') ? { aims: 2 } : {}),
    ...(styles.includes('dueling') ? { duels: 2 } : {}),
    ...(styles.includes('great-weapon') ? { lows: numbers.edition === '5.1' ? ('again' as const) : 3 } : {}),
    ...(styles.includes('two-weapon') ? { twofold: true as const } : {}),
  };
}

/** What they add to the armour class of one in armour. */
export function guardedBy(numbers: Pick<Numbers, 'picks' | 'edition'>): number {
  return stylesOf(numbers).includes('defense') ? 1 : 0;
}

/** The style that says what its hands hold: the first of them that has anything to do with them. */
function handledBy(styles: readonly FightingStyle[]): FightingStyle {
  if (styles[0] === 'archery') return 'archery';
  const telling = styles.find((one) => !EMPTY_HANDED.includes(one));
  return telling === undefined || telling === 'dueling' ? 'protection' : telling;
}

/**
 * What one who fights by some styles sets out with where it has not said: a longsword and a shield, unless the first of
 * them that says anything of its hands wants both; a bow for a bowman; and javelins to throw, with darts beside them for
 * one who shoots well besides.
 */
function kitOfStyles(styles: readonly FightingStyle[]): StyleKit {
  const isBowman = handledBy(styles) === 'archery';
  const shield = holdsShield(styles);
  const wieldsGreat = styles.includes('great-weapon') && !shield;
  const isTwofold = styles.includes('two-weapon') && !shield;
  const main: CarriedWeapon[] = [
    ...(isBowman ? [{ of: 'longbow', count: 1 } as const] : []),
    ...(shield ? [{ of: 'longsword', count: 1 } as const] : []),
    ...(wieldsGreat ? [{ of: 'greatsword', count: 1 } as const] : []),
    ...(isTwofold ? [{ of: 'shortsword', count: 2 } as const] : []),
    ...(isBowman && !wieldsGreat && !isTwofold ? [{ of: 'shortsword', count: 1 } as const] : []),
  ];
  const far: CarriedWeapon[] = [
    ...(isBowman ? [] : [{ of: 'javelin', count: 5 } as const]),
    ...(styles.includes('archery') && !isBowman ? [{ of: 'dart', count: 10 } as const] : []),
  ];
  return { main, shield, far };
}

function holdsShield(styles: readonly FightingStyle[]): boolean {
  return handledBy(styles) === 'protection';
}

/** The level from which those who set out in plain leather wear better of the kind. */
const BETTER_CLAD = 3;

/** What the older book and the newer have a warrior wear by what it chose, where it chose: light armour, or not. */
function isLightlyClad(
  { edition, picks }: Pick<Numbers, 'edition' | 'picks'>,
  styles: readonly FightingStyle[]
): boolean {
  const asked = edition === '5.1' ? picks[CLAD_IN] : picks[FIRST_ARMS];
  if (asked === LEATHER_AND_LONGBOW || asked === BY_THE_BOOK_OTHER) return true;
  if (asked === CHAIN_MAIL || asked === BY_THE_BOOK) return false;
  return handledBy(styles) === 'archery';
}

/**
 * What one trained with every weapon and armour takes up for the styles it has taken and what it chose to set out with,
 * so many blows to its Attack action, with the masteries of `swaps` to take the place of those of its weapons.
 */
export function armsOf(
  numbers: Numbers,
  calling: 'Fighter' | 'Paladin',
  { times = 1, swaps = [] }: { times?: number; swaps?: readonly Mastery[] } = {}
): Arms {
  const { mod, level, edition, picks } = numbers;
  const wanted = setOutFor(numbers);
  const pack = kitOf(calling, numbers, kitOfStyles(wanted));
  const isLight = isLightlyClad(numbers, wanted);
  const isInLeather = edition === '5.1' && picks[CLAD_IN] === LEATHER_AND_LONGBOW && level < BETTER_CLAD;
  const isOlder = edition === '5.1';
  const masters = isOlder ? undefined : masteredBy(calling, picks);
  return {
    ...armedWith(numbers, {
      trained: trainedOf(calling, numbers),
      ...(masters ? { masters } : {}),
      ...(swaps.length > 0 ? { swaps } : {}),
      ...madeByStyles(numbers),
      ...(calling === 'Paladin' ? { focus: { shield: true as const } } : {}),
      times,
      pack,
    }),
    ac:
      (isLight ? (isInLeather ? 11 : 12) + mod[DEX] : 16 + stepsAt(level, [5, 11])) +
      (pack.shield ? 2 : 0) +
      guardedBy(numbers),
    tags: [
      ...(pack.shield ? ['shield'] : []),
      SHIELD_TRAINED,
      ARMOURED,
      ...(isLight
        ? isInLeather
          ? []
          : [IN_STUDDED]
        : [CLANKING, METAL_CLAD, ...(level >= 11 ? [IN_PLATE] : level >= 5 ? [] : [IN_CHAIN])]),
    ],
  };
}
