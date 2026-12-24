import {
  DEX,
  type Numbers,
  plus,
  PUSH,
  SAP,
  SLOW,
  STR,
  TOPPLE_NAME,
  VEX,
  weapon,
} from '@axe/domain/rules5e/adventurer-kit';
import type {
  ArmourName,
  AttackAction,
  HitEffect,
  Mastery,
  Metal,
  MultiAction,
  RulesEdition,
} from '@axe/domain/rules5e/rules-data';
import { DAMAGE_KINDS } from '@axe/domain/rules5e/rules-data';
import { averageOf, type LowsAs } from '@axe/domain/rules5e/rules-dice';
import {
  type AmmoKind,
  type Flight,
  OFF_HAND,
  type WeaponId,
  weaponNamed,
  weaponOf,
  WEAPONS,
  type WeaponSheet,
} from '@axe/domain/rules5e/weapons';

/** So many weapons of a kind somebody carries, and what they are plated with or made of where that is told. */
export interface CarriedWeapon {
  readonly of: WeaponId;
  readonly count: number;
  readonly metal?: Metal;
  /** What its blows go by, for something magic that is told from the plain ones of its kind (see `blowOfItem`). */
  readonly as?: string;
}

/** What somebody has to shoot, by the kinds of it. */
export type Quiver = Readonly<Partial<Record<AmmoKind, number>>>;

/** All somebody carries to fight with: weapons, what they shoot, plain and silvered, armour and a shield. */
export interface Pack {
  readonly weapons: readonly CarriedWeapon[];
  readonly ammo?: Quiver;
  readonly silvered?: Quiver;
  /** The armour it wears, by the kind of that. */
  readonly armour?: ArmourName;
  readonly shield?: true;
}

/** What somebody casts by without a hand to spare for that: what is on its shield, or some of what it wields. */
interface CastsBy {
  readonly shield?: true;
  readonly held?: readonly string[];
}

/** What an adventurer makes its blows out of, as its calling, its level and what it carries have them. */
export interface Arming {
  /** What its strength and its dexterity add, and its proficiency bonus. */
  readonly str: number;
  readonly dex: number;
  readonly skill: number;
  /** The weapons it is trained with: all of them, or some. */
  readonly trained: 'all' | readonly WeaponId[];
  /** The weapons whose mastery it uses, by the newer rules. */
  readonly masters?: MasteredArms;
  /** The masteries it may use in place of that of a weapon it has mastered. */
  readonly swaps?: readonly Mastery[];
  /** What a style of fighting adds to its rolls with ranged weapons. */
  readonly aims?: number;
  /** What a style adds to the harm of a weapon in one hand, with no other weapon in the other. */
  readonly duels?: number;
  /** What a style has the low dice of a weapon in both hands count as. */
  readonly lows?: LowsAs;
  /** Whether it adds its ability to the harm of the blow of its other hand. */
  readonly twofold?: true;
  /** The sides of the die of a monk, who strikes with it and by dexterity with the weapons of those. */
  readonly monk?: number;
  /** How many attacks its Attack action comes to, where that is more than one. */
  readonly times?: number;
  /** What it casts by without a hand to spare for that: the holy symbol on its shield, or some of what it wields. */
  readonly focus?: CastsBy;
  /** The same by each of its callings, whose own spells alone it is for, where it follows several. */
  readonly focusOf?: Readonly<Partial<Record<string, CastsBy>>>;
  readonly pack: Pack;
  /** That it has a weapon by a pact, by the rules of an edition, and what the blows with that go by (see `withPact`). */
  readonly pact?: { readonly edition: RulesEdition; readonly name?: string };
  /** The weapon it has made out of nothing, which is none of its pack. */
  readonly made?: CarriedWeapon;
}

/** The kinds of weapon somebody has mastered: those it chose, and so many more out of what it carries, of some kinds. */
export interface MasteredArms {
  readonly chosen: readonly WeaponId[];
  readonly carried: number;
  readonly among: readonly WeaponId[];
}

/** The weapons whose mastery somebody uses with what it carries now. */
export function mastersOf({ masters, pack }: Arming): readonly WeaponId[] {
  if (!masters) return [];
  const { chosen, carried, among } = masters;
  const open = [...new Set(pack.weapons.map(({ of }) => of))].filter(
    (id) => among.includes(id) && !chosen.includes(id)
  );
  return [...chosen, ...open.slice(0, carried)];
}

/** What strikes with the other hand is told by. */
const OTHER_HAND = 'Struck with the other hand, once it has attacked with a light weapon in the same turn.';
/** What goes before the name of a weapon that is no plain one. */
const METALS: Readonly<Record<Metal, string>> = { silvered: 'Silvered ', adamantine: 'Adamantine ' };
/** How far a blow reaches, in feet, and how far with a weapon that reaches further. */
const REACH_FT = 5;
const FAR_REACH_FT = 10;

/** What tells one weapon somebody carries from another, however many there are of it. */
export type WeaponKept = Omit<CarriedWeapon, 'count'>;

/** What the attacks made with a weapon somebody carries go by. */
export function nameOfCarried(edition: RulesEdition, { of, metal, as }: WeaponKept): string {
  return as ?? `${metal ? METALS[metal] : ''}${weaponOf(edition, of)?.name ?? of}`;
}

/** The plain weapon that goes by a name, and what that is plated with or made of (see {@link nameOfCarried}). */
export function carriedAs(edition: RulesEdition, name: string): WeaponKept | undefined {
  const [metal, said] = (Object.entries(METALS) as [Metal, string][]).find(([, one]) => name.startsWith(one)) ?? [];
  const plain = said ? name.slice(said.length) : name;
  const sheet = WEAPONS[edition].find((one) => one.name === plain);
  return sheet && { of: sheet.id, ...(metal ? { metal } : {}) };
}

/** Whether a weapon is one of those a monk strikes with as with its own body. */
export function isOfMonks(edition: RulesEdition, { id, group, kind, light, heavy, twoHanded }: WeaponSheet): boolean {
  if (kind !== 'melee') return false;
  if (edition === '5.2.1') return group === 'simple' || light === true;
  return id === 'shortsword' || (group === 'simple' && !heavy && !twoHanded);
}

/** Whether a weapon of the books is one of those, by its id, where there is one (see `isOfMonks`). */
export function isArmOfMonks(edition: RulesEdition, arm?: WeaponId): boolean {
  const sheet = arm && weaponOf(edition, arm);
  return sheet ? isOfMonks(edition, sheet) : false;
}

/** What a mastery adds to a blow, out of what its weapon adds to the roll without anything besides. */
function masteryOf(mastery: Mastery, dc: number): Partial<AttackAction> & { effect?: HitEffect } {
  switch (mastery) {
    case 'cleave':
      return { cleaves: true };
    case 'graze':
      return { grazes: true };
    case 'nick':
      return {};
    case 'push':
      return { effect: PUSH };
    case 'sap':
      return { effect: SAP };
    case 'slow':
      return { effect: SLOW };
    case 'topple':
      return { then: { save: 'con', dc, may: TOPPLE_NAME, fail: { conditions: [{ is: 'prone' }] } } };
    case 'vex':
      return { effect: VEX };
  }
}

/** The dice of a weapon, or those of the die of a monk where that is one of its weapons and they are no worse. */
function diceFor(dice: string, sides: number | undefined): string {
  return sides !== undefined && averageOf(`1d${sides}`) > averageOf(dice) ? `1d${sides}` : dice;
}

/** The two numbers of a range as a blow has them. */
function rangeOf(flight: Flight | undefined): { range?: [number, number] } {
  return flight ? { range: [flight[0], flight[1]] } : {};
}

/** The blow somebody strikes with a weapon it carries, or that of its other hand with it. */
export function blowWithWeapon(
  edition: RulesEdition,
  arming: Arming,
  carried: WeaponKept,
  isOther = false
): AttackAction | undefined {
  const sheet = weaponOf(edition, carried.of);
  if (!sheet) return undefined;
  const { id, kind, damage, versatile, finesse, thrown, shoots, mastery, special } = sheet;
  const isMonks = arming.monk !== undefined && isOfMonks(edition, sheet);
  const isDeft = kind === 'ranged' || ((finesse || isMonks) && arming.dex > arming.str);
  const mod = isDeft && !(finesse && arming.str >= arming.dex) ? arming.dex : arming.str;
  const by = mod === arming.dex && isDeft ? 'dex' : 'str';
  const isByPact = arming.pact?.name !== undefined && arming.pact.name === nameOfCarried(edition, carried);
  const skill = arming.trained === 'all' || isByPact || arming.trained.includes(id) ? arming.skill : 0;
  const isMastered = mastery !== undefined && mastersOf(arming).includes(id);
  const others = (arming.swaps ?? []).filter((one) => one !== mastery);
  const { effect = {}, ...does } = isMastered ? masteryOf(mastery, 8 + mod + skill) : {};
  const { harms, isLow } = harmsOf(edition, arming, sheet, { mod, isMonks });
  const name = `${isOther ? OFF_HAND : ''}${nameOfCarried(edition, carried)}`;
  const flight = shoots?.range ?? thrown;
  const blow = weapon(
    name,
    damage ? [diceFor(damage[0], isMonks ? arming.monk : undefined), damage[1]] : ['0', 'slashing'],
    { mod, skill: skill + (kind === 'ranged' ? (arming.aims ?? 0) : 0), by },
    { ...(kind === 'melee' ? { reach: sheet.reach ? FAR_REACH_FT : REACH_FT } : {}), ...rangeOf(flight) },
    {
      effect,
      ...does,
      arm: id,
      ...(isByPact ? { magical: true as const } : {}),
      ...(isMastered && others.length > 0 ? { masteries: [mastery, ...others] } : {}),
      ...(isMastered && mastery === 'nick' ? { nicks: true as const } : {}),
      ...(carried.metal ? { metal: carried.metal } : {}),
      ...(isLow && arming.lows ? { lows: arming.lows } : {}),
      ...(isOther
        ? { offHand: true, text: OTHER_HAND, ...(arming.twofold ? { addsAbility: true as const } : {}) }
        : sheet.light
          ? { light: true }
          : {}),
    }
  );
  if (special === 'net') return { ...blow, hit: NETTED, maxSize: 'large', needs: ['formed'], creaturesOnly: true };
  if (versatile && blow.hit?.damage && !isOther) blow.hit.damage.push(...harms);
  else if (blow.hit?.damage) blow.hit.damage.push(...harms.filter(({ instead }) => instead === undefined));
  return blow;
}

/**
 * What a net does to whom it hits by the older rules, who is held till anybody within reach gets them out of it, or it is
 * cut through.
 */
const NETTED: HitEffect = {
  conditions: [
    {
      is: 'restrained',
      escape: 10,
      escapes: { by: 'str', skilled: false, others: 'reach' },
      thing: { ac: 10, hp: 5, immune: DAMAGE_KINDS.filter((kind) => kind !== 'slashing') },
    },
  ],
};

/** What a weapon deals besides its own dice, or in place of them as it is held, and whether a style mends its low ones. */
function harmsOf(
  edition: RulesEdition,
  arming: Arming,
  { kind, damage, versatile, twoHanded }: WeaponSheet,
  { mod, isMonks }: { mod: number; isMonks: boolean }
): { harms: NonNullable<HitEffect['damage']>; isLow: boolean } {
  if (!damage) return { harms: [], isLow: false };
  const [, type] = damage;
  const both = versatile && diceFor(versatile, isMonks ? arming.monk : undefined);
  const isMelee = kind === 'melee';
  return {
    harms: [
      ...(both ? [{ dice: `${both}${plus(mod)}`, type, instead: 'twoHands' as const }] : []),
      ...(isMelee && arming.duels && twoHanded === undefined
        ? [{ dice: `${arming.duels}`, type: 'same' as const, when: 'duels' as const }]
        : []),
    ],
    isLow: isMelee && (twoHanded !== undefined || versatile !== undefined),
  };
}

/** The blows of what somebody carries: those of its one hand, and those of its other after a light weapon has struck. */
export interface ArmsMade {
  readonly blows: AttackAction[];
  readonly other: AttackAction[];
}

/** What somebody makes of what it carries: its blows, those of both its hands in one action, and what they come of. */
export interface Armed extends ArmsMade {
  readonly both: MultiAction[];
  readonly arms: Arming;
}

/** Arms somebody of some modifiers and a proficiency bonus with what it carries and what it knows of using it. */
export function armedWith(
  { edition, mod, skill }: Pick<Numbers, 'edition' | 'mod' | 'skill'>,
  more: Omit<Arming, 'str' | 'dex' | 'skill'>
): Armed {
  const arms = { ...more, str: mod[STR], dex: mod[DEX], skill };
  const made = armsMade(edition, arms);
  return { ...made, both: bothHandsOf(made, more.times ?? 1), arms };
}

/** Makes the blows of somebody out of what it carries, in the order it carries it. */
export function armsMade(edition: RulesEdition, arming: Arming): ArmsMade {
  const { shield } = arming.pack;
  const weapons = [...(arming.made ? [arming.made] : []), ...arming.pack.weapons];
  const blows = weapons.flatMap((one) => blowWithWeapon(edition, arming, one) ?? []);
  const lights = weapons.filter((one) => mayBeTwinned(edition, weaponOf(edition, one.of)));
  const many = lights.reduce((sum, { count }) => sum + count, 0);
  const isTwinned = many > 1 && !(shield && edition === '5.1');
  const other = isTwinned ? lights.flatMap((one) => blowWithWeapon(edition, arming, one, true) ?? []) : [];
  return { blows, other };
}

/** Whether a weapon is one there may be one of in each hand: a light one, by the older rules one to strike with. */
export function mayBeTwinned(edition: RulesEdition, sheet: WeaponSheet | undefined): boolean {
  return sheet?.light === true && (edition === '5.2.1' || sheet.kind === 'melee');
}

/** What an attack with a light weapon and the one of the other hand along with it goes by, by the newer rules. */
export const WITH_BOTH = 'Two-Weapon Fighting';

/**
 * The Attack action of one who strikes with its other hand as part of it, for having mastered a weapon that nicks: so
 * many blows with light weapons, and one more with such a weapon in the other hand. None where it has none.
 */
export function bothHandsOf({ blows, other }: ArmsMade, times: number): MultiAction[] {
  const mains = blows.filter(({ light }) => light).map(({ name }) => name);
  const nicks = other.filter((one) => one.nicks).map(({ name }) => name);
  if (mains.length < 1 || nicks.length < 1) return [];
  return [
    {
      kind: 'multi',
      name: WITH_BOTH,
      text: 'It attacks with a light weapon and then with the one in its other hand, with one action.',
      steps: [
        { times, of: mains },
        { times: 1, of: nicks },
      ],
      attackAction: true,
    },
  ];
}

/** What some packs come to together: as many more of what is in more than one of them, and the first armour there is. */
export function together(...packs: readonly Pack[]): Pack {
  const weapons: CarriedWeapon[] = [];
  const ammo: Partial<Record<AmmoKind, number>> = {};
  const silvered: Partial<Record<AmmoKind, number>> = {};
  const pour = (into: typeof ammo, from: Quiver = {}): void => {
    for (const [kind, count] of Object.entries(from) as [AmmoKind, number][]) into[kind] = (into[kind] ?? 0) + count;
  };
  for (const pack of packs) {
    for (const one of pack.weapons) {
      const at = weapons.findIndex(({ of, metal, as }) => of === one.of && metal === one.metal && as === one.as);
      if (at < 0) weapons.push(one);
      else weapons[at] = { ...one, count: weapons[at].count + one.count };
    }
    pour(ammo, pack.ammo);
    pour(silvered, pack.silvered);
  }
  const armour = packs.find((one) => one.armour)?.armour;
  return {
    weapons,
    ...(Object.keys(ammo).length > 0 ? { ammo } : {}),
    ...(Object.keys(silvered).length > 0 ? { silvered } : {}),
    ...(armour ? { armour } : {}),
    ...(packs.some(({ shield }) => shield) ? { shield: true as const } : {}),
  };
}

/** The weapon of the table a blow is struck with, for one who carries it. */
export function sheetOfBlow(
  edition: RulesEdition,
  { arm, name }: Pick<AttackAction, 'arm' | 'name'>
): WeaponSheet | undefined {
  return arm ? weaponOf(edition, arm) : weaponNamed(edition, name);
}
