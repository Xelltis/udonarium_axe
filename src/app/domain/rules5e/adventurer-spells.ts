import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { SpellReady } from '@axe/domain/rules5e/spell-learning';

/** The adventurers who had the same spells at each level before any of them drew theirs by chance. */
export type BookCaster = 'cleric' | 'wizard';

/** A spell, its level, the levels of adventurer it is at hand from and to, and how. */
type Row = readonly [spell: string, level: number, from?: number, to?: number, how?: Partial<SpellReady>];

const EXTRA = { isExtra: true };
const FREE = { isExtra: true, isFree: true };
const AHEAD = { isAhead: true };
const ALWAYS = 99;

/**
 * The spells the cleric and the wizard had at the first five levels before any adventurer drew its spells
 * by chance, kept for those made then, who have no seed to draw by.
 */
const BOOKS: Readonly<Record<BookCaster, Record<RulesEdition, readonly Row[]>>> = {
  cleric: {
    '5.2.1': [
      ['sacred-flame', 0],
      ['spare-the-dying', 0],
      ['guidance', 0],
      ['light', 0, 1, ALWAYS, EXTRA],
      ['thaumaturgy', 0, 1, ALWAYS, EXTRA],
      ['resistance', 0, 4],
      ['healing-word', 1, 1, ALWAYS, FREE],
      ['bless', 1, 1, 2],
      ['bless', 1, 3, ALWAYS, EXTRA],
      ['cure-wounds', 1, 1, 2],
      ['cure-wounds', 1, 3, ALWAYS, EXTRA],
      ['guiding-bolt', 1],
      ['shield-of-faith', 1],
      ['command', 1, 2],
      ['inflict-wounds', 1, 3],
      ['aid', 2, 3, ALWAYS, EXTRA],
      ['lesser-restoration', 2, 3, ALWAYS, EXTRA],
      ['spiritual-weapon', 2, 3],
      ['hold-person', 2, 3],
      ['blindness-deafness', 2, 4],
      ['mass-healing-word', 3, 5, ALWAYS, EXTRA],
      ['revivify', 3, 5, ALWAYS, EXTRA],
      ['spirit-guardians', 3, 5],
      ['dispel-magic', 3, 5],
    ],
    '5.1': [
      ['sacred-flame', 0],
      ['spare-the-dying', 0],
      ['guidance', 0],
      ['light', 0, 4],
      ['bless', 1, 1, ALWAYS, EXTRA],
      ['cure-wounds', 1, 1, ALWAYS, EXTRA],
      ['healing-word', 1],
      ['guiding-bolt', 1],
      ['shield-of-faith', 1],
      ['sanctuary', 1, 1, 4],
      ['command', 1, 2, 2],
      ['inflict-wounds', 1, 4],
      ['lesser-restoration', 2, 3, ALWAYS, EXTRA],
      ['spiritual-weapon', 2, 3, ALWAYS, EXTRA],
      ['aid', 2, 3],
      ['hold-person', 2, 3],
      ['blindness-deafness', 2, 4, 4],
      ['beacon-of-hope', 3, 5, ALWAYS, EXTRA],
      ['revivify', 3, 5, ALWAYS, EXTRA],
      ['mass-healing-word', 3, 5],
      ['spirit-guardians', 3, 5],
      ['dispel-magic', 3, 5],
    ],
  },
  wizard: {
    '5.2.1': [
      ['fire-bolt', 0],
      ['ray-of-frost', 0],
      ['shocking-grasp', 0],
      ['light', 0, 1, ALWAYS, EXTRA],
      ['mage-hand', 0, 1, ALWAYS, EXTRA],
      ['prestidigitation', 0, 1, ALWAYS, EXTRA],
      ['minor-illusion', 0, 4],
      ['mage-armor', 1, 1, ALWAYS, { ...EXTRA, ...AHEAD }],
      ['magic-missile', 1],
      ['burning-hands', 1],
      ['sleep', 1],
      ['shield', 1],
      ['thunderwave', 1, 2, 2],
      ['scorching-ray', 2, 3],
      ['misty-step', 2, 3, 4],
      ['misty-step', 2, 5, ALWAYS, FREE],
      ['shatter', 2, 4],
      ['web', 2, 5],
      ['fireball', 3, 5],
      ['counterspell', 3, 5],
    ],
    '5.1': [
      ['fire-bolt', 0],
      ['ray-of-frost', 0],
      ['shocking-grasp', 0],
      ['light', 0, 1, ALWAYS, EXTRA],
      ['mage-hand', 0, 4],
      ['mage-armor', 1, 1, ALWAYS, AHEAD],
      ['magic-missile', 1],
      ['sleep', 1],
      ['shield', 1],
      ['burning-hands', 1, 2, 4],
      ['scorching-ray', 2, 3],
      ['misty-step', 2, 4],
      ['shatter', 2, 4],
      ['fireball', 3, 5],
      ['counterspell', 3, 5],
    ],
  },
};

/** The spells an adventurer of a level, made before spells were drawn by chance, has at hand. */
export function spellsReadyOf(role: BookCaster, level: number, edition: RulesEdition): SpellReady[] {
  return BOOKS[role][edition]
    .filter(([, , from = 1, to = ALWAYS]) => level >= from && level <= to)
    .map(([spell, at, , , how]) => ({ spell, level: at, ...how }));
}
