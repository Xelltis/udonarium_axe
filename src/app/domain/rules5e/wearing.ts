import type { Corroded, Corrodible, Fighter } from '@axe/domain/rules5e/battle';
import { acIn, ARMOUR_ASKS, ARMOURS, BARE_AC, type Clothes, SHIELD_AC } from '@axe/domain/rules5e/gear-armour';
import { blowNamed, IDLE_SHIELD, isKnownAs, MITHRAL, STURDY } from '@axe/domain/rules5e/gear-kit';
import {
  ABILITIES,
  type ArmourName,
  type AttackAction,
  type Creature,
  type MadeOf,
  modifierOf,
} from '@axe/domain/rules5e/rules-data';

/** What the fighting style that goes by armour adds to the armour class of one who wears any. */
const DEFENSE = { trait: 'Defense', ac: 1 } as const;

/** What the armour class of a creature gains by its style of fighting while it wears armour. */
export function defenseOf({ traits }: Creature): number {
  return traits?.some(({ name }) => name === DEFENSE.trait) ? DEFENSE.ac : 0;
}

/** What the shield a creature holds adds to its armour class: nothing where it does nothing for whoever holds it. */
export function shieldOf({ tags }: Creature): number {
  return tags?.includes('shield') && !tags.includes(IDLE_SHIELD) ? SHIELD_AC : 0;
}

/** The armour class of a creature without armour or shield, by its own way of going without where it has one. */
export function bareAcOf({ scores, guard, tags }: Creature): number {
  const dex = modifierOf(scores[1]);
  const isKept = guard !== undefined && !(guard.noShield && tags?.includes('shield'));
  if (!isKept) return BARE_AC + dex;
  return guard.base + dex + guard.by.reduce((sum, ability) => sum + modifierOf(scores[ABILITIES.indexOf(ability)]), 0);
}

/** How much the worse a weapon has to be to be ruined. */
export const WEAPON_RUINED = 5;

/** The weapons that are all of wood, but for what holds them together. */
const WOODEN: readonly string[] = [
  'club',
  'greatclub',
  'quarterstaff',
  'staff',
  'longbow',
  'shortbow',
  'bow',
  'blowgun',
];

/** The weapons that are neither of metal nor of wood. */
const OF_NEITHER: readonly string[] = ['whip', 'sling', 'net', 'bone club', 'bone bow'];

/** The weapons that only shoot what strikes, and touch nobody themselves. */
const SHOOTING: readonly string[] = ['bow', 'longbow', 'shortbow', 'crossbow', 'sling', 'blowgun', 'musket', 'pistol'];

/** Whether what a creature wears somewhere is magic (see `GearPlace`), if only stilled for now. */
function hasMagicOn({ magicOn, enchanted }: Creature, place: string): boolean {
  return (magicOn ?? enchanted?.magicOn)?.includes(place) === true;
}

/** The armour a creature wears that no magic is in; nothing for one that wears none, or magic armour. */
export function armourOn(creature: Creature): ArmourName | undefined {
  return hasMagicOn(creature, 'armour') ? undefined : creature.wears;
}

/** What a creature has on against blows, whatever magic there is in it. */
export function clothesOf({ wears, tags }: Creature): Clothes {
  return {
    ...(wears ? { armour: wears } : {}),
    ...(tags?.includes('shield') ? { shield: true } : {}),
  };
}

/** Whether a creature goes in armour that makes a noise as it moves, where it is not made so as to make none. */
export function isLoud({ creature, corroded }: Pick<Fighter, 'creature' | 'corroded'>): boolean {
  const { wears } = creature;
  const isNoisy = wears !== undefined && ARMOUR_ASKS[wears]?.loud === true && !isKnownAs(creature, MITHRAL);
  return isNoisy && !isArmourRuined({ creature, corroded });
}

/** How many feet slower one goes in armour that takes more strength than it has. */
const DRAGS_FT = 10;

/** The strength the armour of a creature takes to go as fast as ever in it; nothing where it takes none. */
function strengthAskedOf(creature: Creature): number {
  const { wears } = creature;
  const isEasy = isKnownAs(creature, MITHRAL) || isKnownAs(creature, STURDY);
  return (wears && !isEasy && ARMOUR_ASKS[wears]?.strength) || 0;
}

/**
 * How many feet slower a creature goes for its armour, so strong as it is now: what the books say of how fast a monster
 * goes in armour of its own counts that already, as long as it is as strong as they have it be.
 */
export function armourDragOf(creature: Creature, strength = creature.scores[0]): number {
  const asked = strengthAskedOf(creature);
  if (strength >= asked) return 0;
  return creature.trainedIn || creature.scores[0] >= asked ? DRAGS_FT : 0;
}

/** How far a creature walks in a turn in what it wears, in feet. */
export function walkOf(creature: Creature): number {
  return Math.max(0, creature.speed.walk - armourDragOf(creature));
}

/** What of what somebody wears may be off them alone: their armour, or their shield. */
export type WornApart = 'armour' | 'shield';

/** Whether a fighter wears armour, with magic in it or none, that is not ruined; its own hide is none. */
export function wearsArmour(fighter: Pick<Fighter, 'creature' | 'corroded'>): boolean {
  const { creature } = fighter;
  const isClad = creature.wears !== undefined || hasMagicOn(creature, 'armour');
  return isClad && !isArmourRuined(fighter);
}

/**
 * What goes with any base of the armour class of a fighter without armour: what its shield gives it, as corroded as
 * that is, and what else it wears that is magic.
 */
export function acBesideBase({ creature, corroded }: Pick<Fighter, 'creature' | 'corroded'>): number {
  const worn = holdsPlainShield(creature) ? (corroded?.shield ?? 0) : 0;
  return Math.max(0, shieldOf(creature) - worn) + (creature.acMore ?? 0);
}

/** Whether a creature holds a shield that no magic is in. */
export function holdsPlainShield(creature: Creature): boolean {
  return creature.tags?.includes('shield') === true && !hasMagicOn(creature, 'shield');
}

/** Whether a creature has its armour or its shield be made of something: a shield is of metal beside metal armour alone. */
export function isWornOf(creature: Creature, made: MadeOf, what: 'armour' | 'shield'): boolean {
  const { wears } = creature;
  const isMetal = wears !== undefined && ARMOURS[wears].metal === true;
  return isMetal || (made === 'metalOrWood' && what === 'shield');
}

/** Whether a weapon is made of something, by the name of the blow struck with it. */
export function isWeaponOf(name: string, made: MadeOf): boolean {
  if (isAmong(OF_NEITHER, name)) return false;
  return made === 'metalOrWood' || !isAmong(WOODEN, name);
}

/** Whether a weapon strikes from afar by what it shoots, rather than by being thrown, by the name of the blow with it. */
export function isShooting(name: string): boolean {
  return isAmong(SHOOTING, name);
}

/** Whether a blow is struck with one of some weapons: its name is the name of one, or ends with it. */
function isAmong(weapons: readonly string[], name: string): boolean {
  const lower = name.toLowerCase();
  return weapons.some((weapon) => lower === weapon || lower.endsWith(` ${weapon}`));
}

/** How much less the armour a fighter wears gives it than it did, being corroded; nothing for one in other armour now. */
function armourWearOf({ creature, corroded }: Pick<Fighter, 'creature' | 'corroded'>): number {
  const armour = armourOn(creature);
  return armour !== undefined && corroded?.armour?.of === armour ? corroded.armour.less : 0;
}

/**
 * Whether something that has corroded is ruined: armour that gives no more than going without does, a shield that adds
 * nothing any more, or a weapon that is five the worse.
 */
export function isRuined({ armour, shield = 0, weapons }: Corroded, { what, item = '' }: Corrodible): boolean {
  if (what === 'weapon') return (weapons?.[item] ?? 0) >= WEAPON_RUINED;
  if (what === 'shield') return shield >= SHIELD_AC;
  return armour !== undefined && ARMOURS[armour.of].ac - armour.less <= BARE_AC;
}

/** Whether the armour a fighter wears is ruined. */
export function isArmourRuined(fighter: Pick<Fighter, 'creature' | 'corroded'>): boolean {
  return armourWearOf(fighter) > 0 && isRuined(fighter.corroded!, { what: 'armour' });
}

/** Whether the shield a fighter holds is ruined. */
export function isShieldRuined({ creature, corroded = {} }: Pick<Fighter, 'creature' | 'corroded'>): boolean {
  return holdsPlainShield(creature) && isRuined(corroded, { what: 'shield' });
}

/**
 * How much lower the armour class of a fighter is for what has corroded of what it wears: by as much as its armour and
 * its shield are the worse for, and, once its armour is ruined, by all that this gave it over going without.
 */
export function armourLostBy(fighter: Pick<Fighter, 'creature' | 'corroded'>): number {
  const { creature, corroded } = fighter;
  if (!corroded) return 0;
  const shield = holdsPlainShield(creature) ? Math.min(shieldOf(creature), corroded.shield ?? 0) : 0;
  const armour = armourOn(creature);
  if (!armour || !isArmourRuined(fighter)) return shield + armourWearOf(fighter);
  return shield + acIn(armour, modifierOf(creature.scores[1])) + defenseOf(creature) - bareAcOf(creature);
}

/** A thing of somebody's that has corroded, how much the worse it is, and whether it is ruined. */
export interface CorrodedThing extends Corrodible {
  readonly less: number;
  readonly ruined: boolean;
}

/** All that has corroded of what a fighter wears and holds: its armour, its shield and its weapons, in that order. */
export function corrodedOf(fighter: Pick<Fighter, 'creature' | 'corroded'>): CorrodedThing[] {
  const { corroded, creature } = fighter;
  if (!corroded) return [];
  const { shield = 0, weapons = {} } = corroded;
  const armour = armourWearOf(fighter);
  const wearOf = (item: string): number => {
    const blow = blowNamed(creature, item);
    return blow ? weaponWearOf(fighter, blow) : 0;
  };
  const all: (Corrodible & { less: number })[] = [
    { what: 'armour', less: armour },
    { what: 'shield', less: holdsPlainShield(creature) ? shield : 0 },
    ...Object.keys(weapons).map((item) => ({ what: 'weapon' as const, item, less: wearOf(item) })),
  ];
  return all.filter(({ less }) => less > 0).map((one) => ({ ...one, ruined: isRuined(corroded, one) }));
}

/** Whether a tag of a creature's goes with a shield of its that is ruined. */
export function isTagRuined(fighter: Pick<Fighter, 'creature' | 'corroded'>, tag: string): boolean {
  if (!fighter.corroded) return false;
  return tag === 'shield' && isShieldRuined(fighter);
}

/** Whether a blow of a creature's is struck with a weapon no magic is in for good, if only stilled for now. */
export function isPlainWeapon({ enchanted }: Creature, { name, magical }: AttackAction): boolean {
  const all = [...(enchanted?.actions ?? []), ...(enchanted?.bonus ?? [])];
  return magical !== true && !all.some((one) => one.kind === 'attack' && one.name === name && one.magical === true);
}

/** Whether a weapon of a fighter's is ruined, by the blow struck with it. */
export function isWeaponRuined(fighter: Pick<Fighter, 'creature' | 'corroded'>, blow: AttackAction): boolean {
  return weaponWearOf(fighter, blow) >= WEAPON_RUINED;
}

/** How much the worse a weapon of a fighter's is for what it struck, by the blow struck with it. */
export function weaponWearOf(
  { creature, corroded }: Pick<Fighter, 'creature' | 'corroded'>,
  blow: AttackAction
): number {
  const less = corroded?.weapons?.[blow.struckWith ?? blow.name] ?? 0;
  return less > 0 && isPlainWeapon(creature, blow) ? less : 0;
}
