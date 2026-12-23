import { AFTER_HIT } from '@axe/domain/rules5e/after-hit-spells';
import { type GearBook, sharpened, withAction, withBlows, withMore } from '@axe/domain/rules5e/gear-kit';
import { type ItemStore, partOf } from '@axe/domain/rules5e/item-stores';
import { mayTakeUp } from '@axe/domain/rules5e/magic-arms';
import {
  type AttackAction,
  type Creature,
  type CreatureTrait,
  ROUNDS_WITHOUT_END,
  RULES_EDITIONS,
  type RulesEdition,
  type SaveAction,
  type Spell,
  type SpellsAction,
  type WeaponForm,
} from '@axe/domain/rules5e/rules-data';
import { blowOfThing } from '@axe/domain/rules5e/weapons';

/** The rod of lordly might, and what of it changes its form and what it does besides. */
export const LORDLY_ROD = 'rod-of-lordly-might';
const FORM = partOf(LORDLY_ROD, 'form');
const DRAIN = partOf(LORDLY_ROD, 'drain');
const PARALYZE = partOf(LORDLY_ROD, 'paralyze');
const TERRIFY = partOf(LORDLY_ROD, 'terrify');

/** The weapon it is in its own form, and those its buttons make of it, by the form each of them is. */
const FORMS: Readonly<Record<string, WeaponForm>> = {
  Mace: 'own',
  Battleaxe: 'axe',
  Spear: 'spear',
  Longsword: 'blade',
  Shortsword: 'shortBlade',
};
const HELD = blowOfThing(LORDLY_ROD, 'Mace');

/** The forms it has in an edition: the older book has it be a flame tongue, which is any sword, as the newer does two. */
export const LORDLY_FORMS: readonly string[] = Object.keys(FORMS);

/** How much better it strikes than a plain weapon, but as the fiery blade, and how hard what it does is to resist. */
const PLUS = 3;
const DC = 17;

/** What the ram it makes adds to breaking a door down, and how far a blade of fire sheds light. */
const RAMS = 10;
const FLAMES = { bright: 40, dim: 40 } as const;

const ONCE: ItemStore = { most: 1, back: 'dawn' };

/** A deed of the rod done to whom a blow with it hit, at no action of its own. */
function afterHit(id: string, name: string, save: Spell['save'], fail: Spell['fail']): Spell {
  const follows = { by: 'melee', creature: true, with: [LORDLY_ROD] } as const;
  return { ...AFTER_HIT, id, name, school: 'necromancy', kind: 'save', save, afterHit: follows, fail };
}

/**
 * What the buttons of the rod are cast as, each a way of one thing: a weapon of another kind, a pole with rungs that is
 * put up at a wall, a ram, or the rod as it is, which points north; and what it does to whom it hits. Each lasts till
 * another is pressed. Nothing for anything else.
 */
export function lordlyDeedOf(name: string, edition: RulesEdition): Spell | undefined {
  if (name === DRAIN) {
    const damage = [{ dice: '4d6', type: 'necrotic' as const }];
    return afterHit(DRAIN, 'Drain Life', 'con', { damage, drain: 'half' });
  }
  if (name === PARALYZE) {
    const conditions = [{ is: 'paralyzed' as const, until: 'minute' as const, saveEnds: true }];
    return afterHit(PARALYZE, 'Paralyze', edition === '5.1' ? 'str' : 'con', { conditions });
  }
  if (name !== FORM) return undefined;
  const filled = { with: [HELD], stays: true } as const;
  const turns = (id: string, form: WeaponForm, more: Partial<Spell> = {}): NonNullable<Spell['ways']>[number] => ({
    id,
    imbues: { ...filled, form },
    ...more,
  });
  return {
    id: FORM,
    name: FORM,
    level: 0,
    school: 'transmutation',
    cast: 'bonus',
    range: 0,
    lasts: ROUNDS_WITHOUT_END,
    kind: 'gives',
    on: 'self',
    gives: {},
    imbues: filled,
    ways: [
      turns('north', 'own', { toggles: true }),
      turns('blade', 'blade', { gives: { sheds: FLAMES } }),
      turns('short-blade', 'shortBlade', { gives: { sheds: FLAMES } }),
      turns('axe', 'axe'),
      turns('spear', 'spear'),
      {
        id: 'pole',
        kind: 'zone',
        on: undefined,
        gives: undefined,
        imbues: undefined,
        range: 5,
        area: { shape: 'cube', size: 5 },
        ladders: true,
        stays: { as: 'zone' },
        planted: LORDLY_ROD,
      },
      turns('ram', 'ram'),
    ],
    notSpell: true,
    item: true,
    text: '',
  };
}

/** A blow with the rod in one of its forms, which is struck in no other. */
function inForm(blow: AttackAction): AttackAction {
  const kind = LORDLY_FORMS.find((one) => blow.name.endsWith(blowOfThing(LORDLY_ROD, one)));
  if (kind === undefined) return blow;
  const form = FORMS[kind];
  const isBlade = form === 'blade' || form === 'shortBlade';
  const struck = isBlade ? withMore(blow, { dice: '2d6', type: 'fire' }) : sharpened(blow, PLUS);
  return { ...struck, inForms: [form] };
}

function lordly(creature: Creature): Creature {
  const terrifies: SaveAction = {
    kind: 'save',
    name: TERRIFY,
    text: '',
    holding: HELD,
    save: 'wis',
    dc: DC,
    area: { shape: 'emanation', size: 30 },
    sighted: true,
    byMagic: true,
    fail: { conditions: [{ is: 'frightened', until: 'minute', saveEnds: true }] },
  };
  const rams: CreatureTrait = {
    name: partOf(LORDLY_ROD, 'ram'),
    text: '',
    holding: HELD,
    inForms: ['ram'],
    forces: { plus: RAMS },
  };
  const formed = withBlows(creature, inForm);
  const armed: Creature = { ...formed, traits: [...(formed.traits ?? []), rams] };
  const casting = (id: string): SpellsAction => ({
    kind: 'spells',
    name: id,
    text: '',
    dc: DC,
    bonus: DC - 8,
    holding: HELD,
    spells: [{ spell: id }],
  });
  const able = withAction(withAction(withAction(armed, casting(DRAIN)), casting(PARALYZE)), terrifies);
  return withAction(able, casting(FORM), 'bonus');
}

/** The rod of lordly might: a mace that its buttons make other weapons of, a pole, or a ram. */
export const LORDLY_MIGHT: GearBook = {
  name: 'Rod of Lordly Might',
  rarity: ['legendary'],
  where: 'hand',
  strikesAs: LORDLY_FORMS,
  attuned: RULES_EDITIONS,
  suits: (creature, _, edition) => mayTakeUp(creature, 'Mace', edition),
  holds: { drain: ONCE, paralyze: ONCE, terrify: ONCE },
  does: lordly,
};
