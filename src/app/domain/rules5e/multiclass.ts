import type { AdventurerRole } from '@axe/domain/rules5e/adventurer-features';
import { CHA, DEX, INT, STR, WIS } from '@axe/domain/rules5e/adventurer-kit';
import type { ArmourTraining, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { type CasterRole, fullSlotsAt, slotsOf } from '@axe/domain/rules5e/spell-learning';
import type { WeaponSheet } from '@axe/domain/rules5e/weapons';

/** What the calling somebody goes on in at a level is chosen as, at the level it comes to of them all (see `idAtLevel`). */
export const CALLING = 'calling';

/** The least score that lets one take up a calling, or leave one for another. */
const LEAST_SCORE = 13;

/** The scores each calling asks for: all of those of any one of these. */
const ASKED: Readonly<Record<AdventurerRole, readonly (readonly number[])[]>> = {
  barbarian: [[STR]],
  bard: [[CHA]],
  cleric: [[WIS]],
  druid: [[WIS]],
  fighter: [[STR], [DEX]],
  monk: [[DEX, WIS]],
  paladin: [[STR, CHA]],
  ranger: [[DEX, WIS]],
  rogue: [[DEX]],
  sorcerer: [[CHA]],
  warlock: [[CHA]],
  wizard: [[INT]],
};

/** Whether somebody of some scores has the gift for a calling, for it to be one of several of theirs. */
function isGiftedFor(calling: AdventurerRole, scores: readonly number[]): boolean {
  return ASKED[calling].some((all) => all.every((ability) => scores[ability] >= LEAST_SCORE));
}

/**
 * The callings somebody may go on in at a new level: those it follows, the one it went on in last first; and any other
 * whose scores it has, where it has those of all it follows as well.
 */
export function callingsOpen(
  all: readonly AdventurerRole[],
  followed: readonly AdventurerRole[],
  scores: readonly number[]
): AdventurerRole[] {
  const had = [...new Set([...followed].reverse())];
  if (!had.every((one) => isGiftedFor(one, scores))) return had;
  return [...had, ...all.filter((one) => !had.includes(one) && isGiftedFor(one, scores))];
}

/** What of its armour a calling trains those in who take it up beside another. */
const TRAINS_LATER: Readonly<Record<AdventurerRole, ArmourTraining>> = {
  barbarian: { shield: true },
  bard: { armour: 'light' },
  cleric: { armour: 'medium', shield: true },
  druid: { armour: 'medium', shield: true },
  fighter: { armour: 'medium', shield: true },
  monk: {},
  paladin: { armour: 'medium', shield: true },
  ranger: { armour: 'medium', shield: true },
  rogue: { armour: 'light' },
  sorcerer: {},
  warlock: { armour: 'light' },
  wizard: {},
};

/**
 * What armour somebody comes to be trained in who takes up a calling beside another, by an edition of the rules: a
 * cleric of the older has the heavy one of its domain, and a druid of those wears no metal.
 */
export function trainingLaterOf(calling: AdventurerRole, edition: RulesEdition): ArmourTraining {
  const isOlder = edition === '5.1';
  if (calling === 'druid') return isOlder ? { ...TRAINS_LATER.druid, noMetal: true } : IN_LIGHT_WITH_SHIELD;
  if (calling === 'cleric' && isOlder) return { ...TRAINS_LATER.cleric, armour: 'heavy' };
  return TRAINS_LATER[calling];
}

const IN_LIGHT_WITH_SHIELD: ArmourTraining = { armour: 'light', shield: true };

/** What weapons somebody comes to be trained with who takes up a calling beside another, by the older rules. */
const ARMS_LATER_OLDER: Partial<Record<AdventurerRole, 'all' | ((one: WeaponSheet) => boolean)>> = {
  barbarian: 'all',
  fighter: 'all',
  monk: ({ id, group }) => group === 'simple' || id === 'shortsword',
  paladin: 'all',
  ranger: 'all',
  warlock: ({ group }) => group === 'simple',
};
/** The same by the newer, by which everybody knows the simple ones. */
const WARRIORS: readonly AdventurerRole[] = ['barbarian', 'fighter', 'paladin', 'ranger'];

/** What weapons a calling trains those with who take it up beside another: all there are, some, or none. */
export function armsLaterOf(
  calling: AdventurerRole,
  edition: RulesEdition
): 'all' | ((one: WeaponSheet) => boolean) | undefined {
  if (edition === '5.1') return ARMS_LATER_OLDER[calling];
  return WARRIORS.includes(calling) ? 'all' : ({ group }) => group === 'simple';
}

/** Those who cast with half their might. */
const HALF: readonly CasterRole[] = ['paladin', 'ranger'];

/** One of the callings somebody follows that casts spells, and the level it has in it. */
export interface CastingLevel {
  readonly role: CasterRole;
  readonly level: number;
}

/** The spell slots of somebody who follows several callings. */
export interface SlotsTogether {
  /** Those all of its callings but that of a warlock give it together. */
  readonly own: Record<string, number>;
  /** Those of the pact of a warlock, which are counted apart. */
  readonly pact: Record<string, number>;
}

/**
 * The spell slots of somebody by all the callings it casts by: those of the one where there is but one that has slots of
 * its own at its level; and of several what one who casts with all their might has at all their levels together, those of
 * a paladin and a ranger counting for half, rounded up by the newer rules and down by the older. What the pact of a
 * warlock gives stands beside that.
 */
export function slotsTogether(casting: readonly CastingLevel[], edition: RulesEdition): SlotsTogether {
  const bound = casting.find(({ role }) => role === 'warlock');
  const others = casting.filter((one) => {
    return one.role !== 'warlock' && Object.keys(slotsOf(one.role, one.level, edition)).length > 0;
  });
  const [only, ...more] = others;
  const round = edition === '5.1' ? Math.floor : Math.ceil;
  const together = others.reduce((sum, { role, level }) => sum + (HALF.includes(role) ? round(level / 2) : level), 0);
  return {
    own: !only ? {} : more.length < 1 ? slotsOf(only.role, only.level, edition) : fullSlotsAt(together),
    pact: bound ? slotsOf('warlock', bound.level, edition) : {},
  };
}
