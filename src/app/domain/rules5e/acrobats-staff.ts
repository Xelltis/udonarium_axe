import { partOf, wholeOfPart } from '@axe/domain/rules5e/item-stores';
import {
  type AttackAction,
  type Creature,
  type CreatureTrait,
  ROUNDS_WITHOUT_END,
  type Spell,
} from '@axe/domain/rules5e/rules-data';
import { blowOfItem } from '@axe/domain/rules5e/weapons';

/** The staff made for acrobats, and what of it changes its form (see `partOf`). */
export const ACROBATS_STAFF = 'quarterstaff-of-the-acrobat';
const FORM = 'form';
/** What it turns an attack aside by, which it does once between two rests. */
export const DEFLECTION = 'deflection';

/** How far the staff is thrown. */
const THROWN = [30, 120] as const;

/**
 * What the staff of an acrobat is cast as to turn it into a rod of six inches or a pole of ten feet, or back, by what
 * that part of it goes by: for good, whoever lets go of it. Nothing for anything else.
 */
export function staffFormOf(name: string): Spell | undefined {
  const { id, part } = wholeOfPart(name);
  if (part !== FORM || !id.startsWith(`${ACROBATS_STAFF}/`)) return undefined;
  const filled = { with: [blowOfItem(id)], stays: true } as const;
  return {
    id: name,
    name,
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
      { id: 'staff', toggles: true, imbues: { ...filled, form: 'own' } },
      { id: 'pole', imbues: { ...filled, form: 'pole' } },
      { id: 'rod', imbues: { ...filled, form: 'rod' } },
    ],
    notSpell: true,
    item: true,
    text: '',
  };
}

/** The blow of the staff, which is struck and thrown in its own form alone, and flies back to the hand. */
export function asAcrobats(blow: AttackAction): AttackAction {
  return { ...blow, to: 'either', range: blow.range ?? [...THROWN], returns: true, inForms: ['own'] };
}

/**
 * What the staff does for whoever holds it, by its name and that of its blows: it changes its form; it has them the
 * better at acrobatics, but as a rod; and as a staff they turn an attack that hit aside with it.
 */
export function acrobatic(creature: Creature, holding: string, id: string): Creature {
  const { bonus = [], reactions = [], traits = [] } = creature;
  const changes = partOf(id, FORM);
  const assist: CreatureTrait = {
    name: id,
    text: '',
    holding,
    inForms: ['own', 'pole'],
    boon: { checksWellAt: ['acrobatics'] },
  };
  return {
    ...creature,
    bonus: [...bonus, { kind: 'spells', name: changes, text: '', spells: [{ spell: changes }] }],
    reactions: [
      ...reactions,
      { kind: 'parry', name: partOf(id, DEFLECTION), text: '', ac: 5, range: THROWN[1], holding, inForms: ['own'] },
    ],
    traits: [...traits, assist],
  };
}
