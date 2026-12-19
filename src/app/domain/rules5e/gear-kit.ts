import {
  ABILITIES,
  type Ability,
  type AttackAction,
  CLANKING,
  type Creature,
  type CreatureAction,
  type CreatureTrait,
  DAMAGE_KINDS,
  type DamageKind,
  type DamageRoll,
  modifierOf,
  type RulesEdition,
  type SpellsAction,
  type TraitName,
} from '@axe/domain/rules5e/rules-data';
import { moreDice } from '@axe/domain/rules5e/rules-dice';

/** How hard something magic is to come by, the commonest first. */
export const RARITIES = ['common', 'uncommon', 'rare', 'veryRare', 'legendary'] as const;
export type Rarity = (typeof RARITIES)[number];

/** The kinds of harm a potion or a ring may be proof against. */
export const WARDED_KINDS: readonly DamageKind[] = DAMAGE_KINDS.filter(
  (kind) => !['bludgeoning', 'piercing', 'slashing'].includes(kind)
);

/** The kinds of harm the scales of a dragon are proof against, one for each colour and metal there is. */
export const DRAGON_KINDS: readonly DamageKind[] = ['acid', 'cold', 'fire', 'lightning', 'poison'];

/** What tells one thing of a name from another of it: a kind of harm, a blow it is struck by, or a spell. */
export type ToldBy = 'harm' | 'blow' | 'spell';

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
  /** The editions it has to be attuned to in, which nobody may be to more than a few things. */
  readonly attuned?: readonly RulesEdition[];
  /** What the name of a blow has to have in it, where it is not any weapon at all. */
  readonly blow?: RegExp;
  /** The same in the older edition, where that is choosier. */
  readonly olderBlow?: RegExp;
  /** Whether it is any good to somebody, as an edition has it. */
  readonly suits: (creature: Creature, of: string, edition: RulesEdition) => boolean;
  /** Somebody with it on, as an edition has it. */
  readonly does: (creature: Creature, plus: number, of: string, edition: RulesEdition) => Creature;
}

/** The tag of one in armour. */
export const ARMOURED = 'armoured';
/** The tag of one who goes without a sound. */
export const SOFT_FOOTED = 'soft-footed';
/** The tags of the armours something magic has to be made as. */
export const IN_PLATE = 'plate';
export const IN_CHAIN = 'chain-mail';
export const IN_SCALE = 'scale-mail';
export const IN_STUDDED = 'studded-leather';
/** The tag of one who knows how to use a shield, with one on the arm or not. */
export const SHIELD_TRAINED = 'shield-trained';

/** The skills each ability is added to. */
const SKILLS_OF: Readonly<Record<Ability, readonly string[]>> = {
  str: ['athletics'],
  dex: ['acrobatics', 'sleight-of-hand', 'stealth'],
  con: [],
  int: ['arcana', 'history', 'investigation', 'nature', 'religion'],
  wis: ['animal-handling', 'insight', 'medicine', 'perception', 'survival'],
  cha: ['deception', 'intimidation', 'performance', 'persuasion'],
};

/** The ability a skill is added to, wisdom for one no book has. */
export function abilityOfSkill(skill: string): Ability {
  return ABILITIES.find((ability) => SKILLS_OF[ability].includes(skill)) ?? 'wis';
}

/** Whether somebody is a character of a player's own, of whom only what their sheet tells is known. */
export function isOwn({ id }: Creature): boolean {
  return id === 'own';
}

/** Whether a creature has a tag, which nobody knows of a character of somebody's own: they are taken to have it. */
export function isTagged(creature: Creature, tag: string): boolean {
  return isOwn(creature) || creature.tags?.includes(tag) === true;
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

/** A creature with one of its blows changed, wherever it strikes it. */
export function withBlow(creature: Creature, name: string, change: (blow: AttackAction) => AttackAction): Creature {
  return withBlows(creature, (blow) => (blow.name === name ? change(blow) : blow));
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
  const [first, ...rest] = blow.hit?.damage ?? [];
  const damage = first ? [{ ...first, dice: moreDice(first.dice, `${plus}`) }, ...rest] : rest;
  return { ...blow, hit: { ...blow.hit, damage } };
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

/** A creature with one more thing to do with its action, or with its bonus action. */
export function withAction(creature: Creature, action: CreatureAction, as: 'actions' | 'bonus' = 'actions'): Creature {
  return { ...creature, [as]: [...(creature[as] ?? []), action] };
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
  return { ...creature, ac: creature.ac + ac, saves: creature.saves.map((save) => save + saves) };
}

/**
 * A creature with one of its scores made another, and all that goes by it with it: the save and the skills
 * of it, the blows struck with it, the spells cast with it where their numbers are written out, who acts
 * first and the armour class of one in no heavy armour for dexterity, the hit points for constitution, and
 * what is noticed without looking for wisdom. A score that would be no higher is left as it was.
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
    ...(ability === 'dex'
      ? { initiative: creature.initiative + more, ac: creature.ac + (isKnownAs(creature, CLANKING) ? 0 : more) }
      : {}),
    ...(ability === 'con' ? { hp: creature.hp + more * Math.max(1, Math.floor(creature.cr)) } : {}),
    ...(ability === 'wis' ? { passivePerception: creature.passivePerception + more } : {}),
  };
  return withBlows(grown, (blow) =>
    blow.by === ability ? { ...(blow.offHand ? blow : harder(blow, more)), bonus: blow.bonus + more } : blow
  );
}

/** What somebody adds to a roll they are practised at, by their level or by how hard they are to beat. */
export function proficiencyOf({ cr }: Creature): number {
  return 2 + Math.floor(Math.max(0, Math.ceil(cr) - 1) / 4);
}
