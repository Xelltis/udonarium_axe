import { bareAcBy, dexIn } from '@axe/domain/rules5e/gear-armour';
import type { StoresHeld } from '@axe/domain/rules5e/item-stores';
import { addsNone } from '@axe/domain/rules5e/off-hand';
import {
  ABILITIES,
  type Ability,
  type ArmourName,
  type AttackAction,
  type BoonGiven,
  type Creature,
  type CreatureAction,
  type CreatureTrait,
  DAMAGE_KINDS,
  type DamageKind,
  type DamageRoll,
  modifierOf,
  type MultiAction,
  type RulesEdition,
  type SpellsAction,
  type TraitName,
  type WebWay,
} from '@axe/domain/rules5e/rules-data';
import { moreDice } from '@axe/domain/rules5e/rules-dice';
import { heldAs, isStruckWith } from '@axe/domain/rules5e/weapons';

/** How hard something magic is to come by, the commonest first. */
export const RARITIES = ['common', 'uncommon', 'rare', 'veryRare', 'legendary'] as const;
export type Rarity = (typeof RARITIES)[number];

/** The kinds of harm a potion or a ring may be proof against. */
export const WARDED_KINDS: readonly DamageKind[] = DAMAGE_KINDS.filter(
  (kind) => !['bludgeoning', 'piercing', 'slashing'].includes(kind)
);

/** The kind of harm the scales of each kind of dragon are proof against. */
export const DRAGON_SCALES = {
  black: 'acid',
  blue: 'lightning',
  brass: 'fire',
  bronze: 'lightning',
  copper: 'acid',
  gold: 'fire',
  green: 'poison',
  red: 'fire',
  silver: 'cold',
  white: 'cold',
} as const satisfies Readonly<Record<string, DamageKind>>;
export type DragonKind = keyof typeof DRAGON_SCALES;
export const DRAGONS_TOLD = Object.keys(DRAGON_SCALES) as DragonKind[];

/** The kinds of dragon something told by what its scales are proof against, as it once was, is taken to be of. */
const DRAGONS_ONCE_TOLD = ['black', 'blue', 'green', 'red', 'white'] as const;

/** The kind of dragon something is told by, by the name of that or by what its scales are proof against. */
export function dragonTold(told: string): DragonKind | undefined {
  return DRAGONS_TOLD.find((one) => one === told) ?? DRAGONS_ONCE_TOLD.find((one) => DRAGON_SCALES[one] === told);
}

/**
 * What tells one thing of a name from another of it: a kind of harm, a blow it is struck by, a spell, a kind of
 * ammunition, with the kind of creature it slays, a kind of dragon, or an ability.
 */
export type ToldBy = 'harm' | 'blow' | 'spell' | 'ammo' | 'dragon' | 'beads' | 'ability';

/** What the books tell of something magic, whatever sort of thing it is. */
export interface ItemBook {
  /** The English name of it. */
  readonly name: string;
  /** How hard it is to come by, or what each bonus of it is, from +1 on. */
  readonly rarity: readonly Rarity[];
  /** The same in the older edition where that has it otherwise, nothing at all where it has none of it. */
  readonly older?: readonly Rarity[];
  readonly of?: ToldBy;
  /** The kinds of harm it may be against, where they are not {@link WARDED_KINDS}. */
  readonly kinds?: readonly DamageKind[];
  /** How many of it are found together, as dice, where that is more than one. */
  readonly found?: string;
  /**
   * What it is taken for by whoever learns what it is by any way but what it does to them, by what that goes by: for
   * something cursed that passes for something else.
   */
  readonly guise?: string;
  /** Whether even a spell that tells what something is takes it for that. */
  readonly foolsSpells?: true;
}

/** What the curse of something magic does, and how it takes hold and lets go. */
export interface CurseBook {
  /** Whether it takes hold of whoever has it on, and not only of whoever is attuned to it. */
  readonly byWearing?: true;
  /** Whether whoever it has hold of cannot take it off, nor put it away. */
  readonly clings?: true;
  /** Whether a spell that tells what something is tells of it too, which most do not. */
  readonly tellsItself?: true;
  /** What it does to whoever it has hold of, whether they have it on or not, as an edition has it. */
  readonly does?: (creature: Creature, plus: number, of: string, edition: RulesEdition) => Creature;
}

/**
 * Where something is worn. There is room for one thing in each place, for two rings, and for any number of
 * the things that are only carried or that circle the head of whoever has them.
 */
export type GearPlace =
  | 'weapon'
  | 'armour'
  | 'shield'
  | 'cloak'
  | 'ring'
  | 'arms'
  | 'neck'
  | 'feet'
  | 'hooves'
  | 'hand'
  | 'hands'
  | 'head'
  | 'eyes'
  | 'belt'
  | 'body'
  | 'bag';

/** What the books tell of something worn or held. */
export interface GearBook extends ItemBook {
  readonly where: GearPlace;
  /**
   * The kinds of armour it may be, by the edition, for a suit of armour: which of them it is stands at the end of what it
   * goes by (see `MagicItem.suit`).
   */
  readonly made?: Readonly<Record<RulesEdition, readonly ArmourName[]>>;
  /** Whether it takes no strength to go as fast as ever in it and makes no noise, for a suit of armour. */
  readonly light?: true;
  /** Whether nobody has to be trained in it to wear it well, for a suit of armour. */
  readonly untrained?: true;
  /** The editions it has to be attuned to in, which nobody may be to more than a few things. */
  readonly attuned?: readonly RulesEdition[];
  /** What the name of a blow has to have in it, where it is not any weapon at all. */
  readonly blow?: RegExp;
  /** The same in the older edition, where that is choosier. */
  readonly olderBlow?: RegExp;
  /**
   * How a staff is as a quarterstaff, by the edition: so much the better to strike with for its magic, or `plain`, as one
   * no magic is in; none where the book does not have it be struck with.
   */
  readonly strikes?: Partial<Readonly<Record<RulesEdition, number | 'plain'>>>;
  /** The weapons it is struck with as, being none of the tables by its own name, the one it is at first before the rest. */
  readonly strikesAs?: readonly string[];
  /** Whether it is any good to somebody, as an edition has it. */
  readonly suits: (creature: Creature, of: string, edition: RulesEdition) => boolean;
  /**
   * Whom the books let be attuned to it, where they ask something of whoever would be, with all they are `attuned` to
   * already: with that lost, it is over. Anybody where it says none.
   */
  readonly attunes?: (creature: Creature, of: string, edition: RulesEdition, attuned: readonly string[]) => boolean;
  /** What it does only so often, and when it can again (see `ItemStore`). */
  readonly holds?: StoresHeld | ((edition: RulesEdition) => StoresHeld | undefined);
  /** The same for something whose stores hang on what tells it from others of the name. */
  readonly holdsBy?: (of: string) => StoresHeld;
  /** The curse on it. */
  readonly curse?: CurseBook;
  /** What a weapon does for one who is not attuned to it, by the blows with it, where it is no plain one even so. */
  readonly loosely?: (creature: Creature, blow: string, edition: RulesEdition) => Creature | undefined;
  /**
   * The armour class it gives one who wears no armour, before their dexterity and all that goes beside a base (see
   * `Creature.acMore`): the best base there is counts, and no two of them.
   */
  readonly base?: number;
  /**
   * When it is put on among all somebody wears, where that is not as it comes: before all the rest, for what works out
   * how practised its wearer is from their own numbers (`'first'`); or after it, for what adds to what another may have
   * set (`'last'`).
   */
  readonly puts?: 'first' | 'last';
  /**
   * Somebody with it on, as an edition has it: a weapon by what the blows with it go by (see `blowOfItem`), and any thing
   * by what it goes by itself, which what it does is named by for its store to be found (see `stamped`); with all that
   * is `worn` with it that does anything for them.
   */
  readonly does: (
    creature: Creature,
    plus: number,
    of: string,
    edition: RulesEdition,
    blow: string,
    id: string,
    worn: readonly string[]
  ) => Creature;
}

/** The tag of one who goes without a sound. */
export const SOFT_FOOTED = 'soft-footed';
/** The tag of one whose armour is of mithral, which makes no noise and takes no strength. */
export const MITHRAL = 'mithral';
/** The tag of one no armour is too heavy for to go as fast as ever in it. */
export const STURDY = 'sturdy';
/** The tag of one whose shield does nothing for it, for want of training in the use of one. */
export const IDLE_SHIELD = 'idle-shield';

/** The skills each ability is added to. */
const SKILLS_OF: Readonly<Record<Ability, readonly string[]>> = {
  str: ['athletics'],
  dex: ['acrobatics', 'sleight-of-hand', 'stealth'],
  con: [],
  int: ['arcana', 'history', 'investigation', 'nature', 'religion'],
  wis: ['animal-handling', 'insight', 'medicine', 'perception', 'survival'],
  cha: ['deception', 'intimidation', 'performance', 'persuasion'],
};

/** The skills an ability is added to. */
export function skillsOf(ability: Ability): readonly string[] {
  return SKILLS_OF[ability];
}

/** The ability a skill is added to, wisdom for one no book has. */
export function abilityOfSkill(skill: string): Ability {
  return ABILITIES.find((ability) => SKILLS_OF[ability].includes(skill)) ?? 'wis';
}

/** Whether somebody is a character of a player's own, of whom only what their sheet tells is known. */
export function isOwn({ id }: Creature): boolean {
  return id === 'own';
}

/** The tag of an adventurer that carries a rope: one whose pack has one in it by the newer rules. */
export const ROPED = 'rope';

/** The tag of one whose rope goes where it is told, so that it needs nobody to let it down. */
export const ROPE_OF_ITS_OWN = 'rope-of-its-own';

/** Whether a creature has a tag, which nobody knows of a character of somebody's own: they are taken to have it. */
export function isTagged(creature: Creature, tag: string): boolean {
  return isOwn(creature) || creature.tags?.includes(tag) === true;
}

/** Whether a creature wears armour of one of some kinds, taken for granted of a character of somebody's own. */
export function isClad(creature: Creature, isOf: (armour: ArmourName) => boolean = () => true): boolean {
  return isOwn(creature) || (creature.wears !== undefined && isOf(creature.wears));
}

/** Whether a creature has a tag for certain, which a character of somebody's own never has. */
export function isKnownAs(creature: Creature, tag: string): boolean {
  return creature.tags?.includes(tag) === true;
}

/** The lists of spells a creature casts from, as its actions. */
export function castsOfOwn({ actions }: Creature): SpellsAction[] {
  return (actions ?? []).filter((action): action is SpellsAction => action.kind === 'spells');
}

/** Whether a creature casts spells at all. */
export function isCaster(creature: Creature): boolean {
  return castsOfOwn(creature).length > 0 || creature.traits?.some(({ kind }) => kind === 'spells') === true;
}

/** A blow of a creature by its name, among what it does with its action and its bonus action. */
export function blowNamed({ actions, bonus }: Creature, name: string): AttackAction | undefined {
  return [...(actions ?? []), ...(bonus ?? [])].find(
    (action): action is AttackAction => action.kind === 'attack' && action.name === name
  );
}

/** The blows a creature mostly strikes, by their names: none for one who does better with spells. */
export function ownBlowsOf(creature: Creature): string[] {
  const spells = Math.max(0, ...castsOfOwn(creature).map(({ bonus }) => bonus ?? 0));
  return (creature.actions ?? []).flatMap((action) =>
    action.kind === 'attack' && !action.offHand && action.bonus > spells ? [action.name] : []
  );
}

/** A creature with the blows of one weapon of its changed, by the name of those (see `isStruckWith`). */
export function withBlow(creature: Creature, name: string, change: (blow: AttackAction) => AttackAction): Creature {
  return withBlows(creature, (blow) => (isStruckWith(creature, blow, name) ? change(blow) : blow));
}

/** A creature with every blow with a weapon of its changed, in whichever hand and however many of it there are. */
export function withArm(creature: Creature, name: string, change: (blow: AttackAction) => AttackAction): Creature {
  return withBlows(creature, (blow) => (heldAs(blow.name) === name ? change(blow) : blow));
}

/** A creature with each of its blows changed. */
export function withBlows(creature: Creature, change: (blow: AttackAction) => AttackAction): Creature {
  const changed = (actions: CreatureAction[] | undefined): CreatureAction[] | undefined =>
    actions?.map((action) => (action.kind === 'attack' ? change(action) : action));
  const { actions, bonus } = creature;
  return {
    ...creature,
    ...(actions ? { actions: changed(actions) } : {}),
    ...(bonus ? { bonus: changed(bonus) } : {}),
  };
}

/** A blow struck that much better and harder, with something magic. */
export function sharpened(blow: AttackAction, plus: number): AttackAction {
  return { ...harder(blow, plus), bonus: blow.bonus + plus, magical: true };
}

/** A blow that deals that much more with its first dice. */
export function harder(blow: AttackAction, plus: number): AttackAction {
  const damage = (blow.hit?.damage ?? []).map((roll, at) =>
    at === 0 || roll.instead === 'twoHands' ? { ...roll, dice: moreDice(roll.dice, `${plus}`) } : roll
  );
  return { ...blow, hit: { ...blow.hit, damage } };
}

/** A blow struck with the better of strength and dexterity, as one with finesse is, where it was struck with strength. */
export function finesse({ scores }: Creature, blow: AttackAction): AttackAction {
  const more = modifierOf(scores[1]) - modifierOf(scores[0]);
  if (blow.by !== 'str' || more <= 0) return blow;
  return { ...harder(blow, more), bonus: blow.bonus + more, plus: (blow.plus ?? 0) + more, by: 'dex' };
}

/** A blow that deals more dice besides its own, with something magic. */
export function withMore(blow: AttackAction, ...more: DamageRoll[]): AttackAction {
  return { ...blow, magical: true, hit: { ...blow.hit, damage: [...(blow.hit?.damage ?? []), ...more] } };
}

/** A creature with one thing more about it that the rules here do something for, called by what gives it. */
export function withTrait(
  creature: Creature,
  name: string,
  does: TraitName,
  more: Partial<CreatureTrait> = {}
): Creature {
  return { ...creature, traits: [...(creature.traits ?? []), { name, text: '', does, ...more }] };
}

/** A creature something it has makes webs something else to (see `CreatureTrait.webs`). */
export function withWebs(creature: Creature, name: string, way: WebWay): Creature {
  return { ...creature, traits: [...(creature.traits ?? []), { name, text: '', webs: [way] }] };
}

/** A creature something it has gives something for as long as it has that (see `CreatureTrait.boon`). */
export function withBoon(creature: Creature, name: string, boon: BoonGiven): Creature {
  return { ...creature, traits: [...(creature.traits ?? []), { name, text: '', boon }] };
}

/** A creature something it has gives something for as long as it has that in a hand (see `CreatureTrait.holding`). */
export function withBoonHeld(creature: Creature, id: string, boon: BoonGiven): Creature {
  return { ...creature, traits: [...(creature.traits ?? []), { name: id, text: '', boon, holding: id }] };
}

/**
 * A creature whose own spells, however it knows them, strike so much better and are so much harder to resist: what
 * something it wears casts has numbers of its own.
 */
export function withBetterSpells(
  creature: Creature,
  { hit = 0, dc = 0 }: { readonly hit?: number; readonly dc?: number }
): Creature {
  const better = <T extends { ability?: Ability; dc?: number; bonus?: number }>(one: T): T =>
    one.ability === undefined
      ? one
      : {
          ...one,
          ...(one.dc !== undefined ? { dc: one.dc + dc } : {}),
          ...(one.bonus !== undefined ? { bonus: one.bonus + hit } : {}),
        };
  return {
    ...creature,
    ...(creature.actions
      ? { actions: creature.actions.map((one) => (one.kind === 'spells' ? better(one) : one)) }
      : {}),
    ...(creature.traits ? { traits: creature.traits.map((one) => (one.kind === 'spells' ? better(one) : one)) } : {}),
  };
}

/**
 * A creature with one more thing to do with its action, or with its bonus action, by something magic it has: a save
 * that asks is against magic.
 */
export function withAction(creature: Creature, action: CreatureAction, as: 'actions' | 'bonus' = 'actions'): Creature {
  const done = action.kind === 'save' ? { ...action, byMagic: true } : action;
  return { ...creature, [as]: [...(creature[as] ?? []), done] };
}

/**
 * All somebody does with an action, with one thing more it may do in place of one of the attacks of its Attack action,
 * once in each: by one that attacks more than once with it as a part of that alone, and else by itself.
 */
export function inPlaceOfBlow(own: readonly CreatureAction[], deed: CreatureAction): CreatureAction[] {
  const isWhole = (one: CreatureAction): one is MultiAction => one.kind === 'multi' && one.attackAction === true;
  if (!own.some(isWhole)) return [...own, deed];
  const swapped = own.map((one) =>
    isWhole(one) ? { ...one, swap: { ...one.swap, of: [...(one.swap?.of ?? []), deed.name], each: true } } : one
  );
  return [...swapped, { ...deed, stepOnly: true }];
}

/** A creature with a tag more. */
export function withTag(creature: Creature, tag: string): Creature {
  return creature.tags?.includes(tag) ? creature : { ...creature, tags: [...(creature.tags ?? []), tag] };
}

/** A creature that takes half of some kinds of harm more. */
export function withResists(creature: Creature, ...kinds: NonNullable<Creature['resists']>): Creature {
  const more = kinds.filter((kind) => !creature.resists?.includes(kind));
  return more.length > 0 ? { ...creature, resists: [...(creature.resists ?? []), ...more] } : creature;
}

/** A creature with more to its armour class and to every save. */
export function guarded(creature: Creature, ac = 1, saves = 1): Creature {
  return {
    ...creature,
    ac: creature.ac + ac,
    saves: creature.saves.map((save) => save + saves),
    everySave: (creature.everySave ?? 0) + saves,
  };
}

/** What more of a score adds to the armour class of a creature in what it wears. */
function acGained({ wears, guard, tags, scores }: Creature, ability: Ability, after: number): number {
  const at = ABILITIES.indexOf(ability);
  if (wears !== undefined) {
    return ability === 'dex' ? dexIn(wears, modifierOf(after)) - dexIn(wears, modifierOf(scores[at])) : 0;
  }
  const hasShield = tags?.includes('shield') === true;
  const now = scores.map((score, index) => (index === at ? after : score));
  return bareAcBy(now, guard, hasShield) - bareAcBy(scores, guard, hasShield);
}

/**
 * A creature with one of its scores made another, and all that goes by it with it: the save and the skills
 * of it, the blows struck with it, the spells cast with it where their numbers are written out, who acts
 * first for dexterity, the hit points for constitution, what is noticed without looking for wisdom, and the armour class
 * as far as its armour, or its own way of going without any, has that go by it. A score that would be no higher is left as it was.
 */
export function withScore(creature: Creature, ability: Ability, becomes: (score: number) => number): Creature {
  const at = ABILITIES.indexOf(ability);
  const before = creature.scores[at];
  const after = becomes(before);
  if (after <= before) return creature;
  const scores = creature.scores.map((score, index) => (index === at ? after : score));
  const more = modifierOf(after) - modifierOf(before);
  if (more === 0) return { ...creature, scores };
  const skills = Object.fromEntries(
    Object.entries(creature.skills ?? {}).map(([skill, bonus]) => [
      skill,
      SKILLS_OF[ability].includes(skill) ? bonus + more : bonus,
    ])
  );
  const cast = <T extends { ability?: Ability; dc?: number; bonus?: number }>(one: T): T =>
    one.ability === ability
      ? {
          ...one,
          ...(one.dc !== undefined ? { dc: one.dc + more } : {}),
          ...(one.bonus !== undefined ? { bonus: one.bonus + more } : {}),
        }
      : one;
  const grown: Creature = {
    ...creature,
    scores,
    saves: creature.saves.map((save, index) => (index === at ? save + more : save)),
    ...(creature.skills ? { skills } : {}),
    ...(creature.traits
      ? { traits: creature.traits.map((trait) => (trait.kind === 'spells' ? cast(trait) : trait)) }
      : {}),
    ...(creature.actions
      ? { actions: creature.actions.map((action) => (action.kind === 'spells' ? cast(action) : action)) }
      : {}),
    ...(ability === 'dex' ? { initiative: creature.initiative + more } : {}),
    ac: creature.ac + acGained(creature, ability, after),
    ...(ability === 'con' ? { hp: creature.hp + more * Math.max(1, Math.floor(creature.cr)) } : {}),
    ...(ability === 'wis' ? { passivePerception: creature.passivePerception + more } : {}),
  };
  return withBlows(grown, (blow) =>
    blow.by === ability ? { ...(addsNone(blow) ? blow : harder(blow, more)), bonus: blow.bonus + more } : blow
  );
}

/** What somebody adds to a roll they are practised at, by their level or by how hard they are to beat. */
export function proficiencyOf({ cr }: Creature): number {
  return 2 + Math.floor(Math.max(0, Math.ceil(cr) - 1) / 4);
}
