import type { RulesEdition, SpellKnown, SpellsAction } from '@axe/domain/rules5e/rules-data';

/** The adventurers who cast spells for a living. */
export type CasterRole = 'cleric' | 'wizard';

/** A spell an adventurer has at hand. */
export interface SpellReady {
  spell: string;
  /** The level it is written at, nought for a cantrip. */
  level: number;
  /** Whether it is there without taking the place of another, for its calling, its people or its past. */
  isExtra?: boolean;
  /** Whether it may be cast once between two long rests without a slot. */
  isFree?: boolean;
  /** Whether it is cast ahead, before anybody goes down. */
  isAhead?: boolean;
}

/** A spell, its level, the levels of adventurer it is at hand from and to, and how. */
type Row = readonly [spell: string, level: number, from?: number, to?: number, how?: Partial<SpellReady>];

const EXTRA = { isExtra: true };
const FREE = { isExtra: true, isFree: true };
const AHEAD = { isAhead: true };
const ALWAYS = 99;

const BOOKS: Readonly<Record<CasterRole, Record<RulesEdition, readonly Row[]>>> = {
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

/** The spells an adventurer of a level has at hand. */
export function spellsReadyOf(role: CasterRole, level: number, edition: RulesEdition): SpellReady[] {
  return BOOKS[role][edition]
    .filter(([, , from = 1, to = ALWAYS]) => level >= from && level <= to)
    .map(([spell, at, , , how]) => ({ spell, level: at, ...how }));
}

/** Spell slots of one who casts for a living, by level and then by level of slot. */
const SLOTS: readonly Record<string, number>[] = [
  { '1': 2 },
  { '1': 3 },
  { '1': 4, '2': 2 },
  { '1': 4, '2': 3 },
  { '1': 4, '2': 3, '3': 2 },
];

/**
 * The spells of an adventurer as something it does, but for those cast ahead: the slot one of those took,
 * where it took one, is gone from those it has.
 */
export function castingOfRole(
  role: CasterRole,
  { level, edition, mod, skill }: { level: number; edition: RulesEdition; mod: readonly number[]; skill: number }
): SpellsAction {
  const ready = spellsReadyOf(role, level, edition);
  const slots = { ...SLOTS[level - 1] };
  for (const { isAhead, isExtra, level: at } of ready) if (isAhead && !isExtra) slots[at]--;
  const ability = role === 'wizard' ? 'int' : 'wis';
  const bonus = skill + mod[ability === 'int' ? 3 : 4];
  return {
    kind: 'spells',
    name: 'Spellcasting',
    text: '',
    ability,
    dc: 8 + bonus,
    bonus,
    spells: ready
      .filter(({ isAhead }) => !isAhead)
      .flatMap(({ spell, level: at, isFree }): SpellKnown[] => [
        ...(isFree ? [{ spell, perDay: 1 }] : []),
        at > 0 ? { spell, slot: at } : { spell },
      ]),
    slots,
  };
}
