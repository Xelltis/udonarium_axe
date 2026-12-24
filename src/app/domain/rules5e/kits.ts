import type { Numbers } from '@axe/domain/rules5e/adventurer-kit';
import { type Arming, type CarriedWeapon, type Pack, type Quiver, together } from '@axe/domain/rules5e/arming';
import { armourAsTrained, armourTrainingOf, type Calling } from '@axe/domain/rules5e/armour-laid-out';
import { type ChoiceSheet, type ClassPicks, UNSETTLED } from '@axe/domain/rules5e/class-choices';
import { isArmourName } from '@axe/domain/rules5e/gear-armour';
import { armsLaterOf } from '@axe/domain/rules5e/multiclass';
import { PAST, PEOPLE, type People } from '@axe/domain/rules5e/origins/origin-kit';
import { PEOPLES_OLDER } from '@axe/domain/rules5e/origins/peoples-older';
import type { ArmourName } from '@axe/domain/rules5e/rules-data';
import { ARMS, FOR_GOLD, LIGHTER, PACK, packChoiceOf, PAST_GEAR } from '@axe/domain/rules5e/starting-packs';
import {
  type AmmoKind,
  isWeaponId,
  type WeaponId,
  weaponOf,
  type WeaponSheet,
  weaponsWith,
} from '@axe/domain/rules5e/weapons';

/** How much of what is shot goes into one case of it, as the books sell it. */
export const CASEFUL: Readonly<Record<AmmoKind, number>> = { arrow: 20, bolt: 20, stone: 20, needle: 50, bullet: 10 };

/** What somebody has who has said nothing of what it sets out with: what those of its calling here always had. */
export const AS_TRAINED = 'as-trained';
/** The weapons somebody sets out with as the newer book lays them out for its calling, or the other of two such. */
export const BY_THE_BOOK = 'by-the-book';
export const BY_THE_BOOK_OTHER = LIGHTER;
/** What the older book lays out together: two handaxes, two shortswords, five javelins, and a bow with leather armour. */
const TWO_HANDAXES = 'two-handaxes';
const TWO_SHORTSWORDS = 'two-shortswords';
const FIVE_JAVELINS = 'five-javelins';
export const LEATHER_AND_LONGBOW = 'leather-longbow';
export const CHAIN_MAIL = 'chain-mail';
const SHIELD = 'shield';

/** What a calling chooses of what it sets out with, by the names of those choices, in the order of the older book. */
export const FIRST_ARMS = ARMS;
export const SECOND_ARMS = 'second-arms';
export const THIRD_ARMS = 'third-arms';
export const CLAD_IN = 'clad-in';
const KIT_CHOICES: readonly string[] = [FIRST_ARMS, SECOND_ARMS, THIRD_ARMS, CLAD_IN, PACK, PAST_GEAR];

/** The weapons those of the callings that are trained with neither all of a kind nor none have the use of besides. */
const TRAINED_OLDER: Partial<Record<Calling, readonly WeaponId[]>> = {
  Bard: ['hand-crossbow', 'longsword', 'rapier', 'shortsword'],
  Monk: ['shortsword'],
  Rogue: ['hand-crossbow', 'longsword', 'rapier', 'shortsword'],
  Warlock: [],
};
/** The weapons of those trained with no more than a few by the older rules. */
const FEW: readonly WeaponId[] = ['dagger', 'dart', 'sling', 'quarterstaff', 'light-crossbow'];
const TRAINED_WITH_FEW: Partial<Record<Calling, readonly WeaponId[]>> = {
  Druid: ['club', 'dagger', 'dart', 'javelin', 'mace', 'quarterstaff', 'scimitar', 'sickle', 'sling', 'spear'],
  Sorcerer: FEW,
  Wizard: FEW,
};
/** The callings trained with every weapon by both books. */
const WARRIORS: readonly Calling[] = ['Barbarian', 'Fighter', 'Paladin', 'Ranger'];

/**
 * The weapons one of a calling is trained with, by that and by its people, one trained with martial ones told of; by a
 * calling taken up beside another, no more than that brings to such.
 */
export function trainedOf(
  calling: Calling,
  { edition, trained, isTakenUp }: Pick<Numbers, 'edition' | 'trained' | 'isTakenUp'>,
  isOfWar = false
): Arming['trained'] {
  if (isTakenUp && !isOfWar) {
    const later = armsLaterOf(calling.toLowerCase() as Lowercase<Calling>, edition);
    return later === 'all' ? later : [...new Set([...(later ? weaponsWith(edition, later) : []), ...trained])];
  }
  if (WARRIORS.includes(calling)) return 'all';
  if (edition === '5.1') {
    const few = TRAINED_WITH_FEW[calling] ?? [...weaponsWith(edition, isSimple), ...(TRAINED_OLDER[calling] ?? [])];
    return [...new Set([...few, ...trained])];
  }
  if (isOfWar) return 'all';
  const isLight = ({ light }: WeaponSheet): boolean => light === true;
  const isTrained: Partial<Record<Calling, (one: WeaponSheet) => boolean>> = {
    Monk: isLight,
    Rogue: (one) => one.finesse === true || isLight(one),
  };
  return weaponsWith(edition, (one) => isSimple(one) || isTrained[calling]?.(one) === true);
}

/** What the kinds of weapon somebody has mastered are chosen as, several of one group. */
export const MASTERED = 'mastered';

/** Whether a choice is of what somebody sets out with, or of the weapons it has mastered. */
export function isOfArms({ id, group }: Pick<ChoiceSheet, 'id' | 'group'>): boolean {
  return group === MASTERED || KIT_CHOICES.includes(id);
}

const isSimple = ({ group }: WeaponSheet): boolean => group === 'simple';
const isMartial = ({ group }: WeaponSheet): boolean => group === 'martial';
const isNear = ({ kind }: WeaponSheet): boolean => kind === 'melee';

/** The weapons of the older book of some kind, those named first at the head of them. */
function anyOf(isWanted: (one: WeaponSheet) => boolean, ...first: readonly string[]): string[] {
  return [...new Set([...first, ...weaponsWith('5.1', isWanted)])];
}

const SIMPLE = (...first: readonly string[]): string[] => anyOf(isSimple, ...first);
const SIMPLE_NEAR = (...first: readonly string[]): string[] => anyOf((one) => isSimple(one) && isNear(one), ...first);
const MARTIAL = (...first: readonly string[]): string[] => anyOf(isMartial, ...first);

/** One of the choices of the older book of what a calling sets out with. */
function older(id: string, of: readonly string[]): ChoiceSheet {
  return { id, from: 1, edition: '5.1', of };
}

/** The hammer of a cleric of the older book, which only one trained with it by its people sets out with. */
const HAMMER = 'warhammer';
const HAMMER_OR_MACE: ChoiceSheet = {
  ...older(FIRST_ARMS, [HAMMER, 'mace']),
  isOpen: (option, _, picks) => {
    const people = Object.entries<People>(PEOPLES_OLDER).find(([id]) => id === picks[PEOPLE]);
    return option !== HAMMER || people?.[1].trained?.includes(HAMMER) === true;
  },
};

/**
 * The choice of the newer book between what those of a calling had here, what it lays out for them, and gold for it.
 */
function newer(...more: readonly string[]): ChoiceSheet {
  return { id: FIRST_ARMS, from: 1, edition: '5.2.1', of: [AS_TRAINED, ...more, FOR_GOLD] };
}

const CHOICES: Readonly<Record<Calling, readonly ChoiceSheet[]>> = {
  Barbarian: [
    older(
      FIRST_ARMS,
      anyOf((one) => isMartial(one) && isNear(one), 'greataxe')
    ),
    older(SECOND_ARMS, SIMPLE(TWO_HANDAXES)),
    newer(),
  ],
  Bard: [older(FIRST_ARMS, SIMPLE('rapier', 'longsword')), newer(BY_THE_BOOK)],
  Cleric: [
    HAMMER_OR_MACE,
    older(SECOND_ARMS, SIMPLE('light-crossbow')),
    older(CLAD_IN, [AS_TRAINED, 'scale-mail', 'leather', CHAIN_MAIL]),
    newer(BY_THE_BOOK),
  ],
  Druid: [older(FIRST_ARMS, SIMPLE(SHIELD)), older(SECOND_ARMS, SIMPLE_NEAR('scimitar')), newer(BY_THE_BOOK)],
  Fighter: [
    older(FIRST_ARMS, MARTIAL(AS_TRAINED)),
    older(SECOND_ARMS, MARTIAL(AS_TRAINED, SHIELD)),
    older(THIRD_ARMS, [AS_TRAINED, 'light-crossbow', TWO_HANDAXES]),
    older(CLAD_IN, [AS_TRAINED, CHAIN_MAIL, LEATHER_AND_LONGBOW]),
    newer(BY_THE_BOOK, BY_THE_BOOK_OTHER),
  ],
  Monk: [older(FIRST_ARMS, SIMPLE('quarterstaff', 'shortsword')), newer(BY_THE_BOOK)],
  Paladin: [
    older(FIRST_ARMS, MARTIAL(AS_TRAINED)),
    older(SECOND_ARMS, MARTIAL(AS_TRAINED, SHIELD)),
    older(THIRD_ARMS, SIMPLE_NEAR(FIVE_JAVELINS)),
    newer(BY_THE_BOOK),
  ],
  Ranger: [
    older(FIRST_ARMS, SIMPLE_NEAR(TWO_SHORTSWORDS)),
    older(SECOND_ARMS, SIMPLE_NEAR()),
    older(CLAD_IN, [AS_TRAINED, 'scale-mail', 'leather']),
    newer(),
  ],
  Rogue: [older(FIRST_ARMS, ['shortsword', 'rapier']), older(SECOND_ARMS, ['shortbow', 'shortsword']), newer()],
  Sorcerer: [older(FIRST_ARMS, SIMPLE('light-crossbow')), newer(BY_THE_BOOK)],
  Warlock: [older(FIRST_ARMS, SIMPLE('light-crossbow')), older(SECOND_ARMS, SIMPLE('quarterstaff')), newer()],
  Wizard: [older(FIRST_ARMS, ['dagger', 'quarterstaff']), newer()],
};

/** The levels at which those of a calling master one kind of weapon more, by the newer rules, and which it may be. */
const MASTERS: Partial<Record<Calling, { at: readonly number[]; isOpen: (one: WeaponSheet) => boolean }>> = {
  Barbarian: { at: [1, 1, 4, 10], isOpen: isNear },
  Fighter: { at: [1, 1, 1, 4, 10, 16], isOpen: () => true },
  Paladin: { at: [1, 1], isOpen: () => true },
  Ranger: { at: [1, 1], isOpen: () => true },
  Rogue: { at: [1, 1], isOpen: (one) => isSimple(one) || one.finesse === true || one.light === true },
};

/** The kinds of weapon there are to master, one to each choice: one of what it carries where it has not said. */
function masteryChoices(calling: Calling): ChoiceSheet[] {
  const { at = [], isOpen = () => false } = MASTERS[calling] ?? {};
  const of = [UNSETTLED, ...weaponsWith('5.2.1', isOpen)];
  return at.map((from, nth) => ({
    id: `${MASTERED}-${nth + 1}`,
    from,
    edition: '5.2.1',
    of,
    again: 'longRest',
    group: MASTERED,
  }));
}

/**
 * What those of a calling choose of what they set out with and of their weapons: those, the pack the older book lays out
 * for them, and which kinds they have mastered.
 */
export function armsChoices(calling: Calling): readonly ChoiceSheet[] {
  const pack = packChoiceOf(calling.toLowerCase() as Lowercase<Calling>);
  return [...CHOICES[calling], ...(pack ? [pack] : []), ...masteryChoices(calling)];
}

/** The kinds of weapon somebody has mastered by what it chose, and how many more of what it carries. */
export function masteredBy(calling: Calling, picks: ClassPicks): Arming['masters'] {
  const said = Object.entries(picks).flatMap(([id, pick]) => (id.startsWith(`${MASTERED}-`) ? [pick] : []));
  if (said.length < 1) return undefined;
  const chosen = [...new Set(said.filter((one) => one !== UNSETTLED))] as WeaponId[];
  return {
    chosen,
    carried: said.length - chosen.length,
    among: weaponsWith('5.2.1', MASTERS[calling]?.isOpen ?? (() => false)),
  };
}

const has = (of: WeaponId, count = 1): CarriedWeapon => ({ of, count });

/** What one choice of the older book comes to: a weapon, with a case of what it shoots, or what is laid out together. */
function heldBy(option: string | undefined): Pack {
  switch (option) {
    case SHIELD:
      return { weapons: [], shield: true };
    case TWO_HANDAXES:
      return { weapons: [has('handaxe', 2)] };
    case TWO_SHORTSWORDS:
      return { weapons: [has('shortsword', 2)] };
    case FIVE_JAVELINS:
      return { weapons: [has('javelin', 5)] };
    case LEATHER_AND_LONGBOW:
      return packed([has('longbow')]);
    default:
      return option !== undefined && isWeaponId(option) ? packed([has(option)]) : { weapons: [] };
  }
}

/** Some weapons with a case of what each of them shoots, and a shield where one goes with them. */
export function packed(weapons: readonly CarriedWeapon[], shield = false): Pack {
  const ammo: Partial<Record<AmmoKind, number>> = {};
  for (const { of } of weapons) {
    const shot = (weaponOf('5.2.1', of) ?? weaponOf('5.1', of))?.shoots?.ammo;
    if (shot) ammo[shot] = CASEFUL[shot];
  }
  return {
    weapons,
    ...(Object.keys(ammo).length > 0 ? { ammo: ammo as Quiver } : {}),
    ...(shield ? { shield: true as const } : {}),
  };
}

/** What one who fights by a style of its own has of that, where it has not said, for `kitOf` to go by. */
export interface StyleKit {
  readonly main: readonly CarriedWeapon[];
  readonly shield: boolean;
  readonly far: readonly CarriedWeapon[];
  /** Whether it would rather go in light armour, for a warrior. */
  readonly isLight?: boolean;
  /** Whether it chose of its calling to be better trained in armour (see `armourTrainingOf`). */
  readonly isBetterTrained?: boolean;
}

/** What somebody of a calling goes by to be fitted out (see {@link kitOf}). */
type FittedOut = Pick<Numbers, 'edition' | 'level' | 'whole' | 'picks' | 'scores' | 'mod' | 'pack' | 'clothes'>;

/**
 * What somebody carries to fight with: what is told of it, or what its calling and what it chose of it set it out with;
 * in the clothes that are told of it, where any are.
 */
export function kitOf(calling: Calling, numbers: FittedOut, style?: StyleKit): Pack {
  const { pack = setOutWith(calling, numbers, style), clothes } = numbers;
  if (!clothes) return pack;
  const { armour: was, shield: had, ...others } = pack;
  const { armour = was, shield = had } = clothes;
  return { ...others, ...(armour ? { armour } : {}), ...(shield ? { shield: true } : {}) };
}

function setOutWith(calling: Calling, numbers: FittedOut, style?: StyleKit): Pack {
  const armour = armourSetOutIn(calling, numbers, style);
  return { ...armsSetOutWith(calling, numbers, style), ...(armour ? { armour } : {}) };
}

/** The armour the newer book lays out for each calling, besides the other of two such. */
const LAID_OUT_NEWER: Partial<Record<Calling, ArmourName>> = {
  Bard: 'leather',
  Cleric: 'chain-shirt',
  Druid: 'leather',
  Fighter: 'chain-mail',
  Paladin: 'chain-mail',
};

/**
 * The armour somebody sets out in: what the book lays out for what it chose, for as long as it likes; or what those of
 * its calling go in at its level, where it has not said; or none, where it took gold for that.
 */
function armourSetOutIn(calling: Calling, numbers: FittedOut, style: StyleKit = PLAIN): ArmourName | undefined {
  const { edition, picks } = numbers;
  const asked = picks[edition === '5.1' ? CLAD_IN : FIRST_ARMS] ?? AS_TRAINED;
  if (asked === FOR_GOLD) return undefined;
  if (asked === LEATHER_AND_LONGBOW) return 'leather';
  if (asked === BY_THE_BOOK) return LAID_OUT_NEWER[calling];
  if (asked === BY_THE_BOOK_OTHER) return 'studded-leather';
  if (isArmourName(asked)) return asked;
  const training = armourTrainingOf(calling, numbers, style.isBetterTrained);
  return armourAsTrained(calling, numbers, training, style.isLight);
}

/** What one goes by that has no style of its own. */
const PLAIN: StyleKit = { main: [], shield: false, far: [] };

function armsSetOutWith(calling: Calling, { edition, picks }: FittedOut, style?: StyleKit): Pack {
  const [first, second, third] = [FIRST_ARMS, SECOND_ARMS, THIRD_ARMS].map((id) => picks[id]);
  if (edition === '5.1') return kitOfOlder(calling, picks, style, [first, second, third]);
  const own = first === FOR_GOLD ? packed([]) : kitOfNewer(calling, first ?? AS_TRAINED, style);
  return picks[PAST_GEAR] === FOR_GOLD ? own : together(own, armsOfPast(picks[PAST]));
}

/** The weapons a past of the newer book sets one out with. */
function armsOfPast(past: string | undefined): Pack {
  switch (past) {
    case 'criminal':
      return packed([has('dagger', 2)]);
    case 'sage':
      return packed([has('quarterstaff')]);
    case 'soldier':
      return packed([has('spear'), has('shortbow')]);
    default:
      return packed([]);
  }
}

function kitOfOlder(
  calling: Calling,
  picks: ClassPicks,
  style: StyleKit | undefined,
  [first, second, third]: readonly (string | undefined)[]
): Pack {
  switch (calling) {
    case 'Barbarian':
      return together(heldBy(first), heldBy(second), { weapons: [has('javelin', 4)] });
    case 'Bard':
      return together(heldBy(first), heldBy('dagger'));
    case 'Cleric':
      return together(heldBy(first), heldBy(second), heldBy(SHIELD));
    case 'Druid':
      return together(heldBy(second), heldBy('sling'), heldBy(first));
    case 'Monk':
      return together(heldBy(first), { weapons: [has('dart', 10)] });
    case 'Fighter':
    case 'Paladin': {
      const isOwn = (option: string | undefined): boolean => option === undefined || option === AS_TRAINED;
      const main = isOwn(first) ? packed(style?.main ?? []) : heldBy(first);
      const other = isOwn(second) ? packed([], style?.shield) : heldBy(second);
      const far = isOwn(third) ? packed(style?.far ?? []) : heldBy(third);
      return together(
        ...(picks[CLAD_IN] === LEATHER_AND_LONGBOW ? [heldBy(LEATHER_AND_LONGBOW)] : []),
        main,
        other,
        far
      );
    }
    case 'Ranger':
      return together(heldBy('longbow'), heldBy(first), first === TWO_SHORTSWORDS ? { weapons: [] } : heldBy(second));
    case 'Rogue':
      return together(heldBy(first), { weapons: [has('dagger', 2)] }, heldBy(second));
    case 'Sorcerer':
      return together({ weapons: [has('dagger', 2)] }, heldBy(first));
    case 'Warlock':
      return together({ weapons: [has('dagger', 2)] }, heldBy(first), heldBy(second));
    case 'Wizard':
      return heldBy(first);
  }
}

function kitOfNewer(calling: Calling, pick: string, style?: StyleKit): Pack {
  const isLaidOut = pick !== AS_TRAINED;
  switch (calling) {
    case 'Barbarian':
      return packed([has('greataxe'), has('handaxe', 4)]);
    case 'Bard':
      return packed(isLaidOut ? [has('dagger', 2)] : [has('dagger', 2), has('shortbow')]);
    case 'Cleric':
      return packed(isLaidOut ? [has('mace')] : (style?.main ?? [has('warhammer')]), true);
    case 'Druid':
      return packed(isLaidOut ? [has('quarterstaff'), has('sickle')] : [has('scimitar'), has('sling')], true);
    case 'Fighter':
      if (pick === BY_THE_BOOK) return packed([has('greatsword'), has('flail'), has('javelin', 8)]);
      if (isLaidOut) return packed([has('longbow'), has('shortsword'), has('scimitar')]);
      return packed([...(style?.main ?? []), ...(style?.far ?? [])], style?.shield);
    case 'Monk':
      return packed(isLaidOut ? [has('spear'), has('dagger', 5)] : [has('quarterstaff'), has('dart', 10)]);
    case 'Paladin':
      if (isLaidOut) return packed([has('longsword'), has('javelin', 6)], true);
      return packed([...(style?.main ?? []), ...(style?.far ?? [])], style?.shield);
    case 'Ranger':
      return packed([has('longbow'), has('shortsword'), has('scimitar')]);
    case 'Rogue':
      return packed([has('shortsword'), has('dagger', 2), has('shortbow')]);
    case 'Sorcerer':
      return packed(isLaidOut ? [has('spear'), has('dagger', 2)] : [has('dagger', 2), has('light-crossbow')]);
    case 'Warlock':
      return packed([has('dagger', 2), has('sickle')]);
    case 'Wizard':
      return packed([has('dagger', 2), has('quarterstaff')]);
  }
}
