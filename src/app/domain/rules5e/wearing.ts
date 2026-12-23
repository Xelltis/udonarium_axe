import type { Corroded, Corrodible, Fighter } from '@axe/domain/rules5e/battle';
import { ARMOURED, blowNamed, IN_CHAIN, IN_PLATE, IN_SCALE, IN_STUDDED } from '@axe/domain/rules5e/gear-kit';
import {
  type ArmourName,
  type AttackAction,
  CLANKING,
  type Creature,
  type MadeOf,
  METAL_CLAD,
  modifierOf,
} from '@axe/domain/rules5e/rules-data';

/** An armour of the books: the armour class it gives, the most dexterity adds to that, and whether it is of metal. */
interface ArmourBook {
  readonly ac: number;
  readonly most: number;
  readonly metal?: true;
}

/** The armours of the books, the same in both. */
export const ARMOURS: Readonly<Record<ArmourName, ArmourBook>> = {
  padded: { ac: 11, most: Infinity },
  leather: { ac: 11, most: Infinity },
  'studded-leather': { ac: 12, most: Infinity },
  hide: { ac: 12, most: 2 },
  'chain-shirt': { ac: 13, most: 2, metal: true },
  'scale-mail': { ac: 14, most: 2, metal: true },
  breastplate: { ac: 14, most: 2, metal: true },
  'half-plate': { ac: 15, most: 2, metal: true },
  'ring-mail': { ac: 14, most: 0, metal: true },
  'chain-mail': { ac: 16, most: 0, metal: true },
  splint: { ac: 17, most: 0, metal: true },
  plate: { ac: 18, most: 0, metal: true },
};

/** How heavy some armour is, which tells who wears it well, and how long it takes to put on and off. */
export type ArmourWeight = 'light' | 'medium' | 'heavy';

export const WEIGHT_OF: Readonly<Record<ArmourName, ArmourWeight>> = {
  padded: 'light',
  leather: 'light',
  'studded-leather': 'light',
  hide: 'medium',
  'chain-shirt': 'medium',
  'scale-mail': 'medium',
  breastplate: 'medium',
  'half-plate': 'medium',
  'ring-mail': 'heavy',
  'chain-mail': 'heavy',
  splint: 'heavy',
  plate: 'heavy',
};

/** The armour class of one without armour, before its dexterity: armour that gives no more is ruined. */
const BARE = 10;

/** What a shield adds to the armour class of whoever holds it. */
const SHIELD_AC = 2;

/** What the fighting style that goes by armour adds to the armour class of one who wears any. */
const DEFENSE = { trait: 'Defense', ac: 1 } as const;

/** How much the worse a weapon has to be to be ruined. */
export const WEAPON_RUINED = 5;

/** The tags an adventurer has of the armour it wears, by the armour each tells. */
const TOLD_BY_TAG: readonly (readonly [string, ArmourName])[] = [
  [IN_PLATE, 'plate'],
  [IN_CHAIN, 'chain-mail'],
  [IN_SCALE, 'scale-mail'],
  [IN_STUDDED, 'studded-leather'],
];

/** The tags that go with the armour one wears. */
const OF_ARMOUR: ReadonlySet<string> = new Set([ARMOURED, CLANKING, METAL_CLAD, ...TOLD_BY_TAG.map(([tag]) => tag)]);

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
  const { wears, tags = [] } = creature;
  if (hasMagicOn(creature, 'armour')) return undefined;
  if (wears || !tags.includes(ARMOURED)) return wears;
  const told = TOLD_BY_TAG.find(([tag]) => tags.includes(tag));
  return told?.[1] ?? (tags.includes(METAL_CLAD) ? 'splint' : 'leather');
}

/** The armour a creature wears, magic or not; nothing for one that wears none. */
export function armourWorn(creature: Creature): ArmourName | undefined {
  return creature.wears ?? armourOn({ ...creature, magicOn: undefined, enchanted: undefined });
}

/** A creature in the armour of another, by its own dexterity, over whatever shield it holds. */
export function inArmourOf(creature: Creature, { tags = [], ...own }: Creature): Creature {
  const wears = armourWorn({ tags, ...own });
  if (!wears) return creature;
  const { ac, most } = ARMOURS[wears];
  const dex = most > 0 ? Math.min(most, modifierOf(creature.scores[1])) : 0;
  const shield = creature.tags?.includes('shield') ? SHIELD_AC : 0;
  const worn = tags.filter((tag) => OF_ARMOUR.has(tag));
  return { ...creature, wears, ac: ac + dex + shield, tags: [...new Set([...(creature.tags ?? []), ...worn])] };
}

/** A creature with a shield, where it had none. */
export function withShield(creature: Creature): Creature {
  const { tags = [], ac } = creature;
  return tags.includes('shield') ? creature : { ...creature, ac: ac + SHIELD_AC, tags: [...tags, 'shield'] };
}

/** A creature that no magic is on without its armour and its shield, left with its own hide. */
export function outOfArmour(creature: Creature): Creature {
  const { wears: _, tags, ...rest } = creature;
  const isClad = armourOn(creature) !== undefined || tags?.includes(ARMOURED) === true;
  const kept = tags?.filter((tag) => tag !== 'shield' && !OF_ARMOUR.has(tag));
  return {
    ...rest,
    ac: isClad ? BARE + modifierOf(creature.scores[1]) : creature.ac - (holdsPlainShield(creature) ? SHIELD_AC : 0),
    ...(kept?.length ? { tags: kept } : {}),
  };
}

/** What of what somebody wears may be off them alone: their armour, or their shield. */
export type WornApart = 'armour' | 'shield';

/** A creature that no magic is on without its armour, its shield or both, the rest of it as it was. */
export function lessWorn(creature: Creature, off: readonly WornApart[]): Creature {
  const holds = creature.tags?.includes('shield') === true;
  if (off.includes('armour')) {
    const bare = outOfArmour(creature);
    return holds && !off.includes('shield') ? withShield(bare) : bare;
  }
  if (!holds || !off.includes('shield')) return creature;
  return { ...creature, ac: creature.ac - SHIELD_AC, tags: creature.tags?.filter((tag) => tag !== 'shield') };
}

/** The tags of a creature that tell of nothing it wears. */
export function tagsUnworn({ tags = [] }: Creature): string[] {
  return tags.filter((tag) => tag !== 'shield' && !OF_ARMOUR.has(tag));
}

/** Whether a fighter wears armour, with magic in it or none, that is not ruined; its own hide is none. */
export function wearsArmour(fighter: Pick<Fighter, 'creature' | 'corroded'>): boolean {
  const { creature } = fighter;
  const isClad = creature.wears !== undefined || creature.tags?.includes(ARMOURED) || hasMagicOn(creature, 'armour');
  return isClad === true && !isArmourRuined(fighter);
}

/**
 * What goes with any base of the armour class of a fighter without armour: what its shield gives it, as corroded as
 * that is, and what else it wears that is magic.
 */
export function acBesideBase({ creature, corroded }: Pick<Fighter, 'creature' | 'corroded'>): number {
  const worn = holdsPlainShield(creature) ? Math.min(SHIELD_AC, corroded?.shield ?? 0) : 0;
  const shield = creature.tags?.includes('shield') ? SHIELD_AC - worn : 0;
  return shield + (creature.acMore ?? 0);
}

/** Whether a creature holds a shield that no magic is in. */
export function holdsPlainShield(creature: Creature): boolean {
  return creature.tags?.includes('shield') === true && !hasMagicOn(creature, 'shield');
}

/** Whether a creature has its armour or its shield be made of something: a shield is of metal beside metal armour alone. */
export function isWornOf({ tags, ...creature }: Creature, made: MadeOf, what: 'armour' | 'shield'): boolean {
  const armour = armourOn({ tags, ...creature });
  const isMetal = (armour !== undefined && ARMOURS[armour].metal === true) || tags?.includes(METAL_CLAD) === true;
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
  return armour !== undefined && ARMOURS[armour.of].ac - armour.less <= BARE;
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
  const shield = holdsPlainShield(creature) ? Math.min(SHIELD_AC, corroded.shield ?? 0) : 0;
  const armour = armourOn(creature);
  if (!armour || !isArmourRuined(fighter)) return shield + armourWearOf(fighter);
  const { ac, most } = ARMOURS[armour];
  const dex = modifierOf(creature.scores[1]);
  const style = creature.traits?.some(({ name }) => name === DEFENSE.trait) ? DEFENSE.ac : 0;
  return shield + ac + (most > 0 ? Math.min(most, dex) : 0) + style - (BARE + dex);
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

/** Whether a tag of a creature's goes with armour or a shield of its that is ruined. */
export function isTagRuined(fighter: Pick<Fighter, 'creature' | 'corroded'>, tag: string): boolean {
  if (!fighter.corroded) return false;
  return tag === 'shield' ? isShieldRuined(fighter) : OF_ARMOUR.has(tag) && isArmourRuined(fighter);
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
