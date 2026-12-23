import { weapon } from '@axe/domain/rules5e/adventurer-kit';
import { type Arming, armsMade, blowWithWeapon, bothHandsOf, type Pack, WITH_BOTH } from '@axe/domain/rules5e/arming';
import { isWeaponBlow } from '@axe/domain/rules5e/dropped-weapons';
import { abilityOfSkill, ROPED, SHIELD_TRAINED } from '@axe/domain/rules5e/gear-kit';
import { asOnlyWeapon } from '@axe/domain/rules5e/item-stores';
import { isAttuned, isCurse, withGear } from '@axe/domain/rules5e/magic-items';
import {
  ABILITIES,
  type Ability,
  abilityOfBlow,
  type ArmourName,
  type AttackAction,
  type BoonGiven,
  type Creature,
  type CreatureAction,
  type CreatureTrait,
  modifierOf,
  proficiencyOf,
  type RulesEdition,
  type SaveAction,
  type SmallAction,
} from '@axe/domain/rules5e/rules-data';
import { HOSTS } from '@axe/domain/rules5e/slot-keys';
import { itemOfBlow, weaponNamed } from '@axe/domain/rules5e/weapons';
import {
  type ArmourWeight,
  armourWorn,
  inArmourOf,
  lessWorn,
  tagsUnworn,
  WEIGHT_OF,
  withShield,
  type WornApart,
} from '@axe/domain/rules5e/wearing';

/** How far a soul goes out of the container it is in, and how near that has to be for it to go back, in feet. */
export const SOUL_FEET = 100;

/** What a soul in a container does to go into the body of another, by its name. */
export const POSSESS = 'Possess a Humanoid';
/** What a soul in a container does to be in its own body again, by its name. */
export const GO_HOME = 'Return to Your Body';
/** What a soul in the body of another does to be in the container again, by its name. */
export const GO_BACK = 'Return to the Container';
/** What a soul does in the body of another to have it rid of the armour, or of the shield alone, that hampers it. */
export const DOFF = 'Doff Armor';
export const DOFF_SHIELD = 'Doff Shield';
/** What armour cast on somebody ahead is told by among what they have about them: it lies on the body they had then. */
const MAGE_ARMOR = 'Mage Armor';
/** What wearing armour one has not been trained in gives, by its name. */
const UNTRAINED = 'Untrained Armor';

/** Where the scores of the mind begin among those of a creature: intelligence, wisdom and charisma. */
const MIND = ABILITIES.indexOf('int');

/** What a shield adds to the armour class of whoever holds it. */
const SHIELD_AC = 2;

/** The seconds it takes to get out of some armour, by its weight, and to put a shield down. */
const DOFF_S: Readonly<Record<ArmourWeight, number>> = { light: 60, medium: 60, heavy: 300 };
const DOFF_SHIELD_S = 6;
const WEIGHTS: readonly ArmourWeight[] = ['light', 'medium', 'heavy'];

/** What a calling is trained in: the heaviest armour, and whether a shield; whoever is of none, in all of it. */
interface Trained {
  readonly armour?: ArmourWeight;
  readonly shield?: true;
}

const TRAINED: Readonly<Record<string, Trained>> = {
  barbarian: { armour: 'medium', shield: true },
  bard: { armour: 'light' },
  cleric: { armour: 'medium', shield: true },
  druid: { armour: 'medium', shield: true },
  fighter: { armour: 'heavy', shield: true },
  monk: {},
  paladin: { armour: 'heavy', shield: true },
  ranger: { armour: 'medium', shield: true },
  rogue: { armour: 'light' },
  sorcerer: {},
  warlock: { armour: 'light' },
  wizard: {},
};

/** What a calling is trained in by the newer rules where that is not what it is by the older. */
const TRAINED_NEWER: Readonly<Record<string, Trained>> = { druid: { armour: 'light', shield: true } };

/** Whether somebody does as an adventurer does, by a calling it has learnt, and not as the books have a creature do. */
export function hasCalling({ origin, traits = [] }: Creature): boolean {
  return origin !== undefined || traits.some(({ of }) => of !== undefined);
}

function trainingOf({ id }: Creature, edition: RulesEdition): Trained | undefined {
  return (edition === '5.2.1' ? TRAINED_NEWER[id] : undefined) ?? TRAINED[id];
}

/** Whether somebody has been trained in the armour of another. */
function isTrainedIn(own: Creature, armour: ArmourName, edition: RulesEdition): boolean {
  const trained = trainingOf(own, edition);
  if (!trained) return true;
  return trained.armour !== undefined && WEIGHTS.indexOf(WEIGHT_OF[armour]) <= WEIGHTS.indexOf(trained.armour);
}

/** Whether somebody has been trained in the use of a shield. */
function isTrainedWithShield(own: Creature, edition: RulesEdition): boolean {
  const trained = trainingOf(own, edition);
  return !trained || trained.shield === true;
}

/**
 * What a body wears that hampers one whose own it is not, for want of training in it: its armour, and by the older
 * rules its shield as well. By those a body that has learnt no calling wears what it does as it always did.
 */
export function hamperedBy(host: Creature, own: Creature, edition: RulesEdition): WornApart[] {
  if (edition === '5.1' && !hasCalling(host)) return [];
  const armour = armourWorn(host);
  return [
    ...(armour && !isTrainedIn(own, armour, edition) ? ['armour' as const] : []),
    ...(edition === '5.1' && holdsShield(host) && !isTrainedWithShield(own, edition) ? ['shield' as const] : []),
  ];
}

function holdsShield({ tags }: Creature): boolean {
  return tags?.includes('shield') === true;
}

/** How much more than its score alone a creature has to something of an ability. */
function moreThan({ scores }: Creature, ability: Ability, bonus: number): number {
  return bonus - modifierOf(scores[ABILITIES.indexOf(ability)]);
}

/** The skills of somebody by some scores, each with the most that one of some creatures adds to it by practice. */
function skillsBy(scores: readonly number[], of: readonly Creature[]): Record<string, number> {
  const all = [...new Set(of.flatMap(({ skills = {} }) => Object.keys(skills)))];
  return Object.fromEntries(
    all.map((skill) => {
      const ability = abilityOfSkill(skill);
      const more = of.flatMap((one) => {
        const bonus = one.skills?.[skill];
        return bonus === undefined ? [] : [moreThan(one, ability, bonus)];
      });
      return [skill, modifierOf(scores[ABILITIES.indexOf(ability)]) + Math.max(...more)];
    })
  );
}

function savesBy(scores: readonly number[], of: readonly Creature[]): number[] {
  return ABILITIES.map(
    (ability, at) => modifierOf(scores[at]) + Math.max(...of.map((one) => moreThan(one, ability, one.saves[at])))
  );
}

function noticesBy(scores: readonly number[], of: readonly Creature[]): number {
  const more = of.map((one) => moreThan(one, 'wis', one.passivePerception - 10));
  return 10 + modifierOf(scores[ABILITIES.indexOf('wis')]) + Math.max(...more);
}

/** What one strikes with in a body that is not its own: what it does with its action, with its other hand, and by what. */
interface ArmedIn {
  readonly actions: CreatureAction[];
  readonly bonus: AttackAction[];
  readonly arms?: Arming;
}

/** What a body goes about with that is of no table: nothing. */
const NOTHING: Pack = { weapons: [] };

/**
 * What one strikes with in a body that is not its own: the weapons that has, by its scores, as well as whoever strikes
 * is practised with those, and with all that one knows of using them.
 */
function armedIn(host: Creature, scores: readonly number[], own: Creature, edition: RulesEdition): ArmedIn {
  const arms: Arming = {
    trained: 'all',
    skill: proficiencyOf(own.cr),
    ...own.arms,
    str: modifierOf(scores[ABILITIES.indexOf('str')]),
    dex: modifierOf(scores[ABILITIES.indexOf('dex')]),
    pack: host.arms?.pack ?? NOTHING,
  };
  if (host.arms) {
    const made = armsMade(edition, arms);
    return { actions: [...bothHandsOf(made, arms.times ?? 1), ...made.blows], bonus: made.other, arms };
  }
  const blows = (host.actions ?? []).filter(
    (one): one is AttackAction => one.kind === 'attack' && !one.offHand && !one.spell && isWeaponBlow(edition, one.name)
  );
  return { actions: blows.map((one) => blowOf(host, one, arms, edition)), bonus: [] };
}

/**
 * The blow of somebody else with a weapon of a creature of the books, by what the books have that weapon do; one they
 * have in none of their tables is struck with the first dice the creature has with it, by the strength or the quickness
 * of whoever strikes.
 */
function blowOf(host: Creature, one: AttackAction, arms: Arming, edition: RulesEdition): AttackAction {
  const { name, reach, range, magical, hit } = one;
  const sheet = weaponNamed(edition, name);
  const made = sheet && blowWithWeapon(edition, arms, { of: sheet.id });
  if (made) {
    const { arm: _, ...blow } = made;
    return { ...blow, name };
  }
  const by = abilityOfBlow(host, one, edition) === 'dex' ? 'dex' : 'str';
  const { dice, type } = hit?.damage?.[0] ?? { dice: '0', type: 'slashing' };
  const skill = arms.trained === 'all' ? arms.skill : 0;
  return weapon(
    name,
    [dice.replace(/[+-]\d+$/, ''), type],
    { mod: arms[by], skill, by },
    { ...(reach ? { reach } : {}), ...(range ? { range } : {}) },
    magical ? { magical } : {}
  );
}

/**
 * What a creature does with its action in a body that is not its own, but for its blows with a weapon: the attacks of
 * several it makes with its own it makes with what that body strikes by.
 */
function doneIn(mind: Creature, blows: readonly CreatureAction[], edition: RulesEdition): CreatureAction[] {
  const names = blows.flatMap(({ kind, name }) => (kind === 'attack' ? [name] : []));
  const isWeapon = (name: string): boolean => isWeaponBlow(edition, name);
  return (mind.actions ?? []).flatMap((one): CreatureAction[] => {
    if (one.kind === 'attack') return isWeapon(one.name) ? [] : [one];
    if (one.kind !== 'multi' || !one.attackAction) return [one];
    if (one.name === WITH_BOTH) return [];
    const steps = one.steps.map((step) => ({
      ...step,
      of: [...step.of.filter((name) => !isWeapon(name)), ...(step.of.some(isWeapon) ? names : [])],
    }));
    return [{ ...one, steps }];
  });
}

/** What wearing armour one is not trained in does to one. */
function untrained(edition: RulesEdition): CreatureTrait {
  const boon: BoonGiven = { testsBadly: ['str', 'dex'], noSpells: true };
  const text =
    edition === '5.1'
      ? 'If you wear armor that you lack proficiency with, you have disadvantage on any ability check, saving throw, or attack roll that involves Strength or Dexterity, and you can’t cast spells.'
      : 'If you wear Light, Medium, or Heavy armor and lack training with it, you have Disadvantage on any D20 Test that involves Strength or Dexterity, and you can’t cast spells.';
  return { name: UNTRAINED, text, boon };
}

/**
 * One in a body that is not its own wearing what that does: its armour, and its shield, which by the newer rules does
 * nothing for whoever has not learnt to use one.
 */
function wearingAs(host: Creature, one: Creature, own: Creature, edition: RulesEdition): Creature {
  const bare = { ...one, ac: 10 + modifierOf(one.scores[ABILITIES.indexOf('dex')]), tags: tagsUnworn(one) };
  const shielded = holdsShield(host) ? withShield(bare) : bare;
  const clad = inArmourOf(shielded, host);
  const isVain = holdsShield(host) && edition !== '5.1' && !isTrainedWithShield(own, edition);
  return isVain ? { ...clad, ac: clad.ac - SHIELD_AC } : clad;
}

/** The scores of a body with the mind of another. */
function scoresOf(host: Creature, own: Creature): number[] {
  return host.scores.map((score, at) => (at < MIND ? score : own.scores[at]));
}

/** What a body casts of its own, by the mind that is in it, its slots counted apart from those of whoever is in it. */
function castBy<T extends CreatureAction | CreatureTrait>(one: T, host: Creature, own: Creature): T {
  if (one.kind !== 'spells') return one;
  const { ability, dc, bonus, slots } = one as { ability?: Ability; dc?: number; bonus?: number; slots?: object };
  const at = ability === undefined ? -1 : ABILITIES.indexOf(ability);
  const more = at < MIND ? 0 : modifierOf(own.scores[at]) - modifierOf(host.scores[at]);
  return {
    ...one,
    ...(dc === undefined ? {} : { dc: dc + more }),
    ...(bonus === undefined ? {} : { bonus: bonus + more }),
    ...(slots ? { apart: HOSTS } : {}),
  };
}

/** What of the traits of a body comes of what it is, and not of a calling. */
function inborn(host: Creature): CreatureTrait[] {
  return (host.traits ?? []).filter((one) => !hasCalling(host) || one.of === 'people');
}

/**
 * A body by the older rules without what its calling taught whoever's it is that is told of beside its traits and what
 * it does: how fast it goes, what it is proof against, how it sees what is hidden from others, the languages it was
 * taught, and what it is practised with.
 */
function untaught(host: Creature): Creature {
  if (!hasCalling(host)) return host;
  const { tools: _, withstands: __, immune: ___, conditionImmune: ____, ...rest } = host;
  const { darkSight: _____, trueForms: ______, ...senses } = host.senses ?? {};
  return {
    ...rest,
    speed: { ...host.speed, walk: host.bornWith?.walk ?? host.speed.walk },
    senses,
    tongues: [...(host.bornWith?.tongues ?? host.tongues ?? [])],
    tags: host.tags?.filter((tag) => tag !== SHIELD_TRAINED),
  };
}

/** What the calling of a mind has taught it of that (see `untaught`), on top of what the body it is in has itself. */
function taughtIn(body: Creature, mind: Creature): Partial<Creature> {
  if (!hasCalling(mind)) return {};
  const { darkSight, trueForms } = mind.senses ?? {};
  const born = mind.bornWith?.tongues ?? [];
  const both = <K extends 'withstands' | 'immune' | 'conditionImmune'>(key: K): Partial<Creature> =>
    body[key] || mind[key] ? { [key]: [...new Set<unknown>([...(body[key] ?? []), ...(mind[key] ?? [])])] } : {};
  return {
    ...(mind.tools ? { tools: mind.tools } : {}),
    ...both('withstands'),
    ...both('immune'),
    ...both('conditionImmune'),
    senses: { ...body.senses, ...(darkSight ? { darkSight } : {}), ...(trueForms ? { trueForms } : {}) },
    tongues: [...new Set([...(body.tongues ?? []), ...(mind.tongues ?? []).filter((one) => !born.includes(one))])],
    tags: [...(body.tags ?? []), ...(mind.tags ?? []).filter((tag) => tag === SHIELD_TRAINED)],
  };
}

/** The way back into the container, for one in the body of another. */
const BACK: SmallAction = { name: GO_BACK, text: '', kind: 'flits', flits: 'jar', magic: true };

/** Getting out of what the body one is in wears that hampers one: a shield alone by an action, armour in minutes. */
function doffing(host: Creature, off: readonly WornApart[]): SmallAction {
  const armour = off.includes('armour') ? armourWorn(host) : undefined;
  const plain: SmallAction = { name: DOFF, text: '', kind: 'flits', flits: 'doffs' };
  if (!armour) return { ...plain, name: DOFF_SHIELD };
  return { ...plain, seconds: DOFF_S[WEIGHT_OF[armour]] + (off.includes('shield') ? DOFF_SHIELD_S : 0) };
}

/** How somebody is in the body of another. */
export interface HousedHow {
  readonly edition: RulesEdition;
  /** Whether it has got out of what that wore that hampered it. */
  readonly isDoffed?: boolean;
  /**
   * What of the magic that body has on it does anything for it: untold, all that asks for no attunement, which is that of
   * whoever's body it is.
   */
  readonly gear?: readonly string[];
}

/** What of the magic a body has on it does something for one whose own that is not. */
function gearIn({ gear = [], arms }: Creature, edition: RulesEdition): string[] {
  const atWork = gear.filter((id) => !isCurse(id) && !isAttuned(id, edition));
  const weapons = arms?.pack.weapons.flatMap(({ as }) => (as ? (itemOfBlow(as) ?? []) : [])) ?? [];
  return [...atWork, ...weapons.map(asOnlyWeapon)];
}

/**
 * What somebody is while its soul is in the body of another (see `takeBody`).
 *
 * By the older rules it is what the body is, with its own alignment and the scores of its own mind, and what its
 * calling has taught it besides, which is what it is told by: what the calling of the body taught that is lost on it
 * (see `untaught`).
 * By the newer it is what it was, with the hit points and the hit dice of the body, how strong, quick and hardy that
 * is, how fast it goes and what it perceives by; and it strikes with what the body has in its hands, and wears what
 * that has on.
 */
export function housedAs(host: Creature, own: Creature, how: HousedHow): Creature {
  const { edition, isDoffed = false, gear = gearIn(dressedOf(host), edition) } = how;
  const body = bareOf(host);
  const mind = bareOf(own);
  const hampers = hamperedBy(body, mind, edition);
  const one = isDoffed ? inBody(lessWorn(body, hampers), mind, [], edition) : inBody(body, mind, hampers, edition);
  return withGear(one, gear, edition);
}

/** A creature with the magic it wears at work, though that is stilled for now. */
function dressedOf(creature: Creature): Creature {
  return creature.enchanted ?? creature;
}

/** A creature without any of the magic it wears. */
export function bareOf(creature: Creature): Creature {
  const own = dressedOf(creature);
  return own.bare ?? own;
}

/** What somebody is in a body that is not its own and has no magic on it, some of what that wears hampering it. */
function inBody(host: Creature, mind: Creature, hampers: readonly WornApart[], edition: RulesEdition): Creature {
  const scores = scoresOf(host, mind);
  const common = {
    id: mind.id,
    alignment: mind.alignment,
    scores,
    hitDiceMany: Number(/^(\d+)d/.exec(host.hitDice)?.[1] ?? 1),
    cr: mind.cr,
    xp: host.xp,
    everySave: mind.everySave,
  };
  const more = hampers.length > 0 ? [untrained(edition)] : [];
  const leaving = [BACK, ...(hampers.length > 0 ? [doffing(host, hampers)] : [])];
  const known = (mind.traits ?? []).filter(({ name }) => name !== MAGE_ARMOR);
  const isOwn = edition === '5.1' && !hasCalling(host);
  const { actions, bonus, arms } = isOwn
    ? { actions: host.actions ?? [], bonus: host.bonus ?? [], arms: undefined }
    : armedIn(host, scores, mind, edition);
  const does = [...actions.map((one) => castBy(one, host, mind)), ...doneIn(mind, actions, edition), ...leaving];
  const aside = [...bonus, ...(mind.bonus ?? []).filter((one) => one.kind !== 'attack')];
  if (edition === '5.1') {
    const of = isOwn ? [host, mind] : [mind];
    const body = untaught(host);
    const one = {
      ...body,
      ...common,
      ...taughtIn(body, mind),
      arms,
      saves: savesBy(scores, of),
      skills: skillsBy(scores, of),
      passivePerception: noticesBy(scores, of),
      traits: [
        ...inborn(host).map((trait) => castBy(trait, host, mind)),
        ...known.filter(({ of }) => of !== 'people'),
        ...more,
      ],
      actions: does,
      bonus: aside,
      reactions: [...(isOwn ? (host.reactions ?? []) : []), ...(mind.reactions ?? [])],
      legendary: isOwn ? host.legendary : undefined,
    };
    return isOwn ? one : wearingAs(host, one, mind, edition);
  }
  const dex = ABILITIES.indexOf('dex');
  const { shifts: _, things: __, wears: ___, ...rest } = mind;
  const one = {
    ...rest,
    ...common,
    arms,
    size: host.size,
    hp: host.hp,
    hitDice: host.hitDice,
    speed: host.speed,
    senses: host.senses,
    tags: [...(mind.tags ?? []).filter((tag) => tag !== ROPED), ...(host.tags?.includes(ROPED) ? [ROPED] : [])],
    initiative: mind.initiative + modifierOf(scores[dex]) - modifierOf(mind.scores[dex]),
    saves: savesBy(scores, [mind]),
    skills: skillsBy(scores, [mind]),
    traits: [...known, ...more],
    actions: does,
    bonus: aside,
  };
  return wearingAs(host, one, mind, edition);
}

/**
 * What somebody is while its soul is in the container: it perceives as it does, stays where it is, and does nothing but
 * go out of there, into its own body or that of a humanoid it sees.
 */
export function soulOf(own: Creature, dc: number): Creature {
  const possess: SaveAction = {
    name: POSSESS,
    text: '',
    kind: 'save',
    save: 'cha',
    dc,
    range: SOUL_FEET,
    only: ['humanoid'],
    sighted: true,
    byMagic: true,
    inures: { after: 'made' },
    fail: { jars: true },
  };
  const home: SmallAction = { name: GO_HOME, text: '', kind: 'flits', flits: 'body' };
  const { shifts: _, things: __, arms: ___, ...rest } = bareOf(own);
  return {
    ...rest,
    speed: { walk: 0 },
    traits: [],
    actions: [possess, home],
    bonus: undefined,
    reactions: undefined,
    legendary: undefined,
  };
}
