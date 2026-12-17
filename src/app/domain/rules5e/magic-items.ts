import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import {
  type AttackAction,
  type BoonGiven,
  type Creature,
  type CreatureAction,
  DAMAGE_KINDS,
  type DamageKind,
  RULES_EDITIONS,
  type RulesEdition,
  type Spell,
  type SpellsAction,
} from '@axe/domain/rules5e/rules-data';
import { moreDice } from '@axe/domain/rules5e/rules-dice';

/** How hard something magic is to come by, the commonest first. */
export const RARITIES = ['common', 'uncommon', 'rare', 'veryRare', 'legendary'] as const;
export type Rarity = (typeof RARITIES)[number];

/** The kinds of harm a potion or a ring may be proof against. */
export const WARDED_KINDS: readonly DamageKind[] = DAMAGE_KINDS.filter(
  (kind) => !['bludgeoning', 'piercing', 'slashing'].includes(kind)
);

/** What tells one thing of a name from another of it: a kind of harm, a blow it is struck by, or a spell. */
type ToldBy = 'harm' | 'blow' | 'spell';

interface ItemBook {
  /** The English name of it. */
  readonly name: string;
  /** How hard it is to come by, or what each bonus of it is, from +1 on. */
  readonly rarity: readonly Rarity[];
  /** The same in the older edition where that has it otherwise, nothing at all where it has none of it. */
  readonly older?: readonly Rarity[];
  readonly of?: ToldBy;
}

/** What a potion does to whoever drinks it. */
interface PotionBook extends ItemBook {
  readonly heals?: string;
  readonly gives?: (of: string) => BoonGiven;
  /** How many rounds it lasts. */
  readonly lasts?: number;
}

/** Where something is worn, of which there is room for one, and for two rings. */
export type GearPlace = 'weapon' | 'armour' | 'shield' | 'cloak' | 'ring' | 'arms' | 'neck' | 'feet' | 'hand' | 'bag';

interface GearBook extends ItemBook {
  readonly where: GearPlace;
  /** The editions it has to be attuned to in, which nobody may be to more than {@link MOST_ATTUNED} things. */
  readonly attuned?: readonly RulesEdition[];
  /** What the name of a blow has to have in it in the older edition, where that is choosier. */
  readonly olderBlow?: RegExp;
  /** Whether it is any good to somebody. */
  readonly suits: (creature: Creature, of: string) => boolean;
  /** Somebody with it on. */
  readonly does: (creature: Creature, plus: number, of: string) => Creature;
}

const HOUR = 600;
const MINUTE = 10;

const POTIONS: Readonly<Record<string, PotionBook>> = {
  'potion-of-healing': { name: 'Potion of Healing', rarity: ['common'], heals: '2d4+2' },
  'potion-of-greater-healing': { name: 'Potion of Greater Healing', rarity: ['uncommon'], heals: '4d4+4' },
  'potion-of-superior-healing': { name: 'Potion of Superior Healing', rarity: ['rare'], heals: '8d4+8' },
  'potion-of-supreme-healing': { name: 'Potion of Supreme Healing', rarity: ['veryRare'], heals: '10d4+20' },
  'potion-of-heroism': {
    name: 'Potion of Heroism',
    rarity: ['rare'],
    gives: () => ({ tempHp: '10', rolls: '+1d4' }),
    lasts: HOUR,
  },
  'potion-of-invisibility': {
    name: 'Potion of Invisibility',
    rarity: ['rare'],
    older: ['veryRare'],
    gives: () => ({ conditions: ['invisible'], endsOnAct: true }),
    lasts: HOUR,
  },
  'potion-of-invulnerability': {
    name: 'Potion of Invulnerability',
    rarity: ['rare'],
    older: [],
    gives: () => ({ resists: [...DAMAGE_KINDS] }),
    lasts: MINUTE,
  },
  'potion-of-resistance': {
    name: 'Potion of Resistance',
    rarity: ['uncommon'],
    of: 'harm',
    gives: (of) => ({ resists: [of as DamageKind] }),
    lasts: HOUR,
  },
  'potion-of-speed': {
    name: 'Potion of Speed',
    rarity: ['veryRare'],
    gives: () => ({ ac: 2, speedTimes: 2, extraAttack: true }),
    lasts: MINUTE,
  },
};

/** The tag of one in armour. */
export const ARMOURED = 'armoured';
/** The tag of one who goes without a sound. */
export const SOFT_FOOTED = 'soft-footed';

const SCROLL: ItemBook = { name: 'Spell Scroll', rarity: [], of: 'spell' };

const GEAR: Readonly<Record<string, GearBook>> = {
  weapon: {
    name: 'Weapon',
    rarity: ['uncommon', 'rare', 'veryRare'],
    of: 'blow',
    where: 'weapon',
    suits: (creature, of) => blowNamed(creature, of) !== undefined,
    does: (creature, plus, of) => withBlow(creature, of, (blow) => sharpened(blow, plus)),
  },
  'flame-tongue': {
    name: 'Flame Tongue',
    rarity: ['rare'],
    of: 'blow',
    where: 'weapon',
    attuned: RULES_EDITIONS,
    olderBlow: /sword/i,
    suits: (creature, of) => blowNamed(creature, of)?.to === 'melee',
    does: (creature, _, of) =>
      withBlow(creature, of, (blow) => ({
        ...blow,
        magical: true,
        hit: { ...blow.hit, damage: [...(blow.hit?.damage ?? []), { dice: '2d6', type: 'fire' }] },
      })),
  },
  armour: {
    name: 'Armor',
    rarity: ['rare', 'veryRare', 'legendary'],
    where: 'armour',
    suits: (creature) => isTagged(creature, ARMOURED),
    does: (creature, plus) => ({ ...creature, ac: creature.ac + plus }),
  },
  shield: {
    name: 'Shield',
    rarity: ['uncommon', 'rare', 'veryRare'],
    where: 'shield',
    suits: (creature) => isTagged(creature, 'shield'),
    does: (creature, plus) => ({ ...creature, ac: creature.ac + plus }),
  },
  'bracers-of-defense': {
    name: 'Bracers of Defense',
    rarity: ['rare'],
    where: 'arms',
    attuned: RULES_EDITIONS,
    suits: (creature) => isOwn(creature) || !(isTagged(creature, ARMOURED) || isTagged(creature, 'shield')),
    does: (creature) => ({ ...creature, ac: creature.ac + 2 }),
  },
  'cloak-of-protection': {
    name: 'Cloak of Protection',
    rarity: ['uncommon'],
    where: 'cloak',
    attuned: RULES_EDITIONS,
    suits: () => true,
    does: guarded,
  },
  'ring-of-protection': {
    name: 'Ring of Protection',
    rarity: ['rare'],
    where: 'ring',
    attuned: RULES_EDITIONS,
    suits: () => true,
    does: guarded,
  },
  'ring-of-resistance': {
    name: 'Ring of Resistance',
    rarity: ['rare'],
    of: 'harm',
    where: 'ring',
    attuned: ['5.1'],
    suits: (creature, of) => !creature.resists?.includes(of as DamageKind),
    does: (creature, _, of) => ({ ...creature, resists: [...(creature.resists ?? []), of as DamageKind] }),
  },
  'stone-of-good-luck': {
    name: 'Stone of Good Luck',
    rarity: ['uncommon'],
    where: 'bag',
    attuned: RULES_EDITIONS,
    suits: () => true,
    does: (creature) => ({
      ...creature,
      initiative: creature.initiative + 1,
      passivePerception: creature.passivePerception + 1,
      saves: creature.saves.map((save) => save + 1),
      skills: Object.fromEntries(Object.entries(creature.skills ?? {}).map(([skill, bonus]) => [skill, bonus + 1])),
    }),
  },
  'periapt-of-proof-against-poison': {
    name: 'Periapt of Proof against Poison',
    rarity: ['rare'],
    where: 'neck',
    attuned: ['5.2.1'],
    suits: (creature) => !creature.immune?.includes('poison'),
    does: (creature) => ({
      ...creature,
      immune: [...(creature.immune ?? []), 'poison'],
      conditionImmune: [...(creature.conditionImmune ?? []), 'poisoned'],
    }),
  },
  'boots-of-elvenkind': {
    name: 'Boots of Elvenkind',
    rarity: ['uncommon'],
    where: 'feet',
    suits: () => true,
    does: (creature) => ({ ...creature, tags: [...(creature.tags ?? []), SOFT_FOOTED] }),
  },
  'wand-of-the-war-mage': {
    name: 'Wand of the War Mage',
    rarity: ['uncommon', 'rare', 'veryRare'],
    where: 'hand',
    attuned: RULES_EDITIONS,
    suits: (creature) => castsOfOwn(creature).some(({ bonus }) => bonus !== undefined),
    does: (creature, plus) => ({
      ...creature,
      actions: creature.actions?.map((action) =>
        action.kind === 'spells' && action.bonus !== undefined ? { ...action, bonus: action.bonus + plus } : action
      ),
    }),
  },
};

/** How many things somebody may be attuned to at once. */
export const MOST_ATTUNED = 3;

/**
 * Something magic an adventure may turn up. It goes by a name that says all there is to it, as `armour-1`,
 * `weapon-2/Longsword`, `potion-of-resistance/fire` or `spell-scroll/fireball`, so that a list of such
 * names is all that has to be kept of a pouch.
 */
export interface MagicItem {
  readonly id: string;
  readonly sort: 'potion' | 'scroll' | 'gear';
  /** What it is, whatever its bonus and whatever tells it from others of the name. */
  readonly base: string;
  /** The English name of that. */
  readonly name: string;
  /** Its bonus, nothing for what has none. */
  readonly plus: number;
  /** The kind of harm, the blow or the spell that tells it from others of the name, or nothing. */
  readonly of: string;
  readonly toldBy?: ToldBy;
}

const ID = /^([a-z]+(?:-[a-z]+)*)(?:-([1-3]))?(?:\/(.+))?$/;

/** Reads the name of something magic, or null for one nothing here goes by. */
export function magicItemOf(id: string): MagicItem | null {
  const [, base = '', plus = '0', of = ''] = ID.exec(id) ?? [];
  const sort = Object.hasOwn(POTIONS, base) ? 'potion' : Object.hasOwn(GEAR, base) ? 'gear' : 'scroll';
  if (sort === 'scroll' && base !== SCROLL_ID) return null;
  const book = bookOf(sort, base);
  const isWhole = book.of === undefined ? of === '' : of !== '';
  const bonus = Number(plus);
  if (!isWhole || book.rarity.length > 1 !== bonus > 0) return null;
  if (book.of === 'harm' && !WARDED_KINDS.includes(of as DamageKind)) return null;
  return { id, sort, base, name: book.name, plus: bonus, of, ...(book.of ? { toldBy: book.of } : {}) };
}

const SCROLL_ID = 'spell-scroll';

/** What a scroll of a spell goes by. */
export function scrollOf(spell: Pick<Spell, 'id'>): string {
  return `${SCROLL_ID}/${spell.id}`;
}

function bookOf(sort: MagicItem['sort'], base: string): ItemBook {
  return sort === 'potion' ? POTIONS[base] : sort === 'gear' ? GEAR[base] : SCROLL;
}

/** How hard a scroll is to come by, by the level of its spell. */
export function rarityOfScroll({ level }: Pick<Spell, 'level'>): Rarity {
  return RARITIES[level <= 1 ? 0 : level <= 3 ? 1 : level <= 5 ? 2 : level <= 8 ? 3 : 4];
}

/** Every potion of an edition that is so hard to come by, one that may be against any kind of harm once for each. */
export function potionsOf(rarity: Rarity, edition: RulesEdition): string[] {
  return Object.entries(POTIONS)
    .filter(([, book]) => raritiesOf(book, edition).includes(rarity))
    .flatMap(([base, { of }]) => (of === 'harm' ? WARDED_KINDS.map((kind) => `${base}/${kind}`) : [base]));
}

/** Every potion that gives hit points back, the weakest first. */
export const HEALING_POTIONS: readonly string[] = Object.keys(POTIONS).filter((base) => POTIONS[base].heals);

/** Everything to wear of an edition that is so hard to come by and any good to somebody of a party. */
export function gearOf(rarity: Rarity, edition: RulesEdition, party: readonly Creature[]): string[] {
  return Object.entries(GEAR).flatMap(([base, book]) =>
    raritiesOf(book, edition).flatMap((one, at, all) => {
      if (one !== rarity) return [];
      const bare = all.length > 1 ? `${base}-${at + 1}` : base;
      const kinds =
        book.of === 'harm' ? WARDED_KINDS : book.of === 'blow' ? [...new Set(party.flatMap(ownBlowsOf))] : [''];
      const { olderBlow } = book;
      return kinds
        .filter((of) => edition !== '5.1' || !olderBlow || olderBlow.test(of))
        .filter((of) => party.some((creature) => book.suits(creature, of)))
        .map((of) => (of === '' ? bare : `${bare}/${of}`));
    })
  );
}

function raritiesOf({ rarity, older }: ItemBook, edition: RulesEdition): readonly Rarity[] {
  return edition === '5.1' ? (older ?? rarity) : rarity;
}

/** Why somebody may not put something on: it is no good to them, they have it on, or they are attuned to all they may be. */
export type GearRefusal = 'unsuited' | 'worn' | 'attuned';

/** Why somebody may not put something on over what they have on, or null where they may. */
export function gearRefusal(
  creature: Creature,
  worn: readonly string[],
  id: string,
  edition: RulesEdition
): GearRefusal | null {
  const item = magicItemOf(id);
  if (item?.sort !== 'gear' || !GEAR[item.base].suits(creature, item.of)) return 'unsuited';
  if (worn.includes(id)) return 'worn';
  if (!isAttuned(id, edition)) return null;
  const off = takenOffFor(worn, id);
  const attuned = worn.filter((one) => !off.includes(one) && isAttuned(one, edition)).length;
  return attuned >= MOST_ATTUNED ? 'attuned' : null;
}

/**
 * What somebody takes off as they put something on: what they wear in the same place. Rings go by their
 * names, one of each of the two there are being as many as there are hands for.
 */
export function takenOffFor(worn: readonly string[], id: string): string[] {
  const item = magicItemOf(id);
  if (item?.sort !== 'gear') return [];
  const placeOf = ({ base, of }: MagicItem): string => {
    const { where } = GEAR[base];
    return where === 'weapon' ? `weapon/${of}` : where;
  };
  const there = worn.filter((one) => {
    const other = magicItemOf(one);
    return other?.sort === 'gear' && placeOf(other) === placeOf(item);
  });
  return placeOf(item) === 'ring' ? there.filter((one) => magicItemOf(one)?.base === item.base) : there;
}

/** Whether something has to be attuned to in an edition. */
export function isAttuned(id: string, edition: RulesEdition): boolean {
  const item = magicItemOf(id);
  return item?.sort === 'gear' && GEAR[item.base].attuned?.includes(edition) === true;
}

/** A creature with what it wears on it, whatever is no good to it left out. */
export function withGear(creature: Creature, worn: readonly string[] = []): Creature {
  return worn.reduce((dressed, id) => {
    const item = magicItemOf(id);
    if (item?.sort !== 'gear' || !GEAR[item.base].suits(creature, item.of)) return dressed;
    return GEAR[item.base].does(dressed, item.plus, item.of);
  }, creature);
}

/**
 * What a fighter may do out of the pouch its side shares: drink a potion or pour it into somebody beside
 * it, which takes an action by the older edition and a bonus action by the newer, and read a scroll of a
 * spell its calling knows of.
 */
export function pouchUsesOf(
  { pouch = {}, edition, spellOf }: Battle,
  { side, creature }: Pick<Fighter, 'side' | 'creature'>,
  as: 'action' | 'bonus'
): { action: CreatureAction; scroll?: Spell }[] {
  if (side !== 'party') return [];
  return Object.entries(pouch).flatMap(([id, count]) => {
    const item = count > 0 ? magicItemOf(id) : null;
    if (item?.sort === 'potion') return (as === 'bonus') === (edition !== '5.1') ? [{ action: potionOf(item) }] : [];
    if (item?.sort !== 'scroll') return [];
    const spell = spellOf(item.of);
    if (!spell || spell.cast !== as || !mayRead(creature, spell)) return [];
    return [{ action: scrollAction(item, spell), scroll: spell }];
  });
}

/** Whether somebody can make a scroll of a spell out: it is of their calling, and something the rules here do. */
export function mayRead({ id }: Pick<Creature, 'id'>, { classes, kind, cast }: Spell): boolean {
  const isDone = kind !== 'text' && kind !== 'counter' && kind !== 'dispel';
  return isDone && (cast === 'action' || cast === 'bonus') && classes?.includes(id) === true;
}

/** What drinking a potion does, for one who drinks it themselves or has it poured into them. */
export function potionOf({ id, base, of }: MagicItem): CreatureAction {
  const { heals, gives, lasts } = POTIONS[base];
  const common = { name: id, text: '', range: 5, pouch: true } as const;
  return gives
    ? { kind: 'gives', ...common, gives: gives(of), lasts }
    : { kind: 'heal', ...common, dice: heals ?? '1' };
}

function scrollAction({ id, of }: MagicItem, { level }: Spell): SpellsAction {
  const strength = level <= 2 ? 0 : level <= 4 ? 1 : level <= 6 ? 2 : level <= 8 ? 3 : 4;
  return {
    kind: 'spells',
    name: id,
    text: '',
    pouch: true,
    dc: SCROLL_DCS[strength],
    bonus: SCROLL_DCS[strength] - 8,
    spells: [{ spell: of }],
  };
}

/** How hard the spell of a scroll is to resist, by how high its level is; what it adds to hit is eight less. */
const SCROLL_DCS = [13, 15, 17, 18, 19] as const;

/** Takes one of something out of the pouch a side shares, or answers that there is none in it. */
export function takeOutOfPouch(battle: Battle, id: string): boolean {
  const count = battle.pouch?.[id] ?? 0;
  if (!battle.pouch || count < 1) return false;
  if (count > 1) battle.pouch[id] = count - 1;
  else delete battle.pouch[id];
  return true;
}

function isOwn({ id }: Creature): boolean {
  return id === 'own';
}

/** Whether a creature has a tag, which nobody knows of a character of somebody's own: they are taken to have it. */
function isTagged(creature: Creature, tag: string): boolean {
  return isOwn(creature) || creature.tags?.includes(tag) === true;
}

function guarded(creature: Creature): Creature {
  return { ...creature, ac: creature.ac + 1, saves: creature.saves.map((save) => save + 1) };
}

function castsOfOwn({ actions }: Creature): SpellsAction[] {
  return (actions ?? []).filter((action): action is SpellsAction => action.kind === 'spells');
}

function blowNamed({ actions, bonus }: Creature, name: string): AttackAction | undefined {
  return [...(actions ?? []), ...(bonus ?? [])].find(
    (action): action is AttackAction => action.kind === 'attack' && action.name === name
  );
}

/** The blows a creature mostly strikes, by their names: none for one who does better with spells. */
function ownBlowsOf(creature: Creature): string[] {
  const spells = Math.max(0, ...castsOfOwn(creature).map(({ bonus }) => bonus ?? 0));
  return (creature.actions ?? []).flatMap((action) =>
    action.kind === 'attack' && !action.offHand && action.bonus > spells ? [action.name] : []
  );
}

function withBlow(creature: Creature, name: string, change: (blow: AttackAction) => AttackAction): Creature {
  const changed = (actions: CreatureAction[] | undefined): CreatureAction[] | undefined =>
    actions?.map((action) => (action.kind === 'attack' && action.name === name ? change(action) : action));
  const { actions, bonus } = creature;
  return {
    ...creature,
    ...(actions ? { actions: changed(actions) } : {}),
    ...(bonus ? { bonus: changed(bonus) } : {}),
  };
}

function sharpened(blow: AttackAction, plus: number): AttackAction {
  const [first, ...rest] = blow.hit?.damage ?? [];
  const damage = first ? [{ ...first, dice: moreDice(first.dice, `${plus}`) }, ...rest] : rest;
  return { ...blow, bonus: blow.bonus + plus, magical: true, hit: { ...blow.hit, damage } };
}
