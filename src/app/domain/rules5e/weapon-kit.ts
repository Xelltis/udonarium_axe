import { blowNamed, type GearBook, type Rarity, withAction, withArm } from '@axe/domain/rules5e/gear-kit';
import type { ItemStore } from '@axe/domain/rules5e/item-stores';
import { lightOf } from '@axe/domain/rules5e/kindled-weapons';
import { mayTakeUp } from '@axe/domain/rules5e/magic-arms';
import {
  type AttackAction,
  type BoonGiven,
  type Creature,
  type CreatureTrait,
  type DamageRoll,
  RULES_EDITIONS,
  type RulesEdition,
  type SaveAsked,
  type SpellKnown,
} from '@axe/domain/rules5e/rules-data';

const BOTH = RULES_EDITIONS;

/** What the older edition calls any sword. */
export const ANY_SWORD = /sword|scimitar|rapier/i;
/** The swords and the like the newer edition makes most of its blades as. */
export const BLADES = /glaive|greatsword|longsword|rapier|scimitar|shortsword/i;
/** The blades that cut, of either edition. */
export const CUTTING = /glaive|greatsword|longsword|scimitar/i;

export type Change = (blow: AttackAction, edition: RulesEdition, id: string, worn: readonly string[]) => AttackAction;

export interface WeaponSheet {
  name: string;
  rarity: readonly Rarity[];
  older?: readonly Rarity[];
  attuned?: boolean;
  /** What the name of its blow has to have in it, in the newer edition and in the older. */
  blow?: RegExp;
  olderBlow?: RegExp;
  /** Whether it is struck hand to hand only. */
  melee?: boolean;
  /** Who else it is no good to. */
  suits?: (creature: Creature) => boolean;
  /** Whom alone it lets be attuned to it, where the books ask something of them (see `GearBook.attunes`). */
  attunes?: GearBook['attunes'];
  /** What it does only so often, and when it can again (see `ItemStore`). */
  holds?: GearBook['holds'];
  /** The curse on it (see `CurseBook`). */
  curse?: GearBook['curse'];
  /** When it does what it does among all that is worn (see `GearBook.puts`). */
  puts?: GearBook['puts'];
  /** Its blow for one who is not attuned to it, where that is no plain one. */
  loosely?: (blow: AttackAction, edition: RulesEdition) => AttackAction;
  /** Its blow, changed, with all that is `worn` with it. */
  change: Change;
  /** What else it does for whoever holds it. */
  also?: (
    creature: Creature,
    blow: AttackAction,
    id: string,
    edition: RulesEdition,
    worn: readonly string[]
  ) => Creature;
}

/** A weapon by what it does to the blow it is struck as, and to whoever holds it besides. */
export function weapon(base: string, sheet: WeaponSheet): [string, GearBook] {
  const { name, rarity, older, attuned, blow, olderBlow, melee, suits, change, also, loosely } = sheet;
  const { attunes, holds, curse, puts } = sheet;
  return [
    base,
    {
      name,
      rarity,
      ...(older ? { older } : {}),
      of: 'blow',
      where: 'weapon',
      ...(attuned ? { attuned: BOTH } : {}),
      ...(blow ? { blow } : {}),
      ...(olderBlow ? { olderBlow } : {}),
      ...(attunes ? { attunes } : {}),
      ...(holds ? { holds } : {}),
      ...(curse ? { curse } : {}),
      ...(puts ? { puts } : {}),
      ...(loosely
        ? { loosely: (creature, held, edition) => withArm(creature, held, (one) => loosely(one, edition)) }
        : {}),
      suits: (creature, of, edition) => mayTakeUp(creature, of, edition, melee) && (suits?.(creature) ?? true),
      does: (creature, _, of, edition, called, __, worn) => {
        const id = `${base}/${of}`;
        const armed = withArm(creature, called, (struck) => change(struck, edition, id, worn));
        const struck = blowNamed(armed, called);
        return also && struck ? also(armed, struck, id, edition, worn) : armed;
      },
    },
  ];
}

/** A blow whose own dice deal another kind of harm. */
export function dealing(blow: AttackAction, type: DamageRoll['type']): AttackAction {
  const [first, ...rest] = blow.hit?.damage ?? [];
  return first ? { ...blow, magical: true, hit: { ...blow.hit, damage: [{ ...first, type }, ...rest] } } : blow;
}

/** A blow whose magic asks a save of whoever it hits, besides any the blow asks by itself. */
export function asking(blow: AttackAction, then: SaveAsked): AttackAction {
  return { ...blow, magical: true, asks: [...(blow.asks ?? []), { ...then, byMagic: true }] };
}

/** A creature given something for as long as it has a weapon of its in hand, by the name of the blows with that. */
export function whileHeld(
  creature: Creature,
  { name: holding }: AttackAction,
  id: string,
  boon: BoonGiven,
  more: Pick<CreatureTrait, 'lends' | 'douses'> = {}
): Creature {
  const trait: CreatureTrait = { name: id, text: '', holding, boon, ...more };
  return { ...creature, traits: [...(creature.traits ?? []), trait] };
}

/** A creature that may light a weapon of its and put it out again (see `kindledWeaponOf`). */
export function litBy(creature: Creature, id: string, ahead?: SpellKnown['ahead']): Creature {
  const light = lightOf(id);
  return withAction(creature, {
    kind: 'spells',
    name: light,
    text: '',
    spells: [{ spell: light, ...(ahead ? { ahead } : {}) }],
  });
}

/** What is done once, and again from the next dawn on. */
export const ONCE: ItemStore = { most: 1, back: 'dawn' };
