import {
  CON,
  DEX,
  has,
  INT,
  type Made,
  type Numbers,
  type RoleSheet,
  until,
  weapon,
  WIS,
} from '@axe/domain/rules5e/adventurer-kit';
import { FEY, RECOVERS, TRANCE_NEWER } from '@axe/domain/rules5e/roles/shared-features';
import { castingOf } from '@axe/domain/rules5e/roles/spells-action';
import type { CreatureTrait, Spell } from '@axe/domain/rules5e/rules-data';
import { firstRanked, type Ranking, type SpellReady } from '@axe/domain/rules5e/spell-learning';

const SCULPT = has(
  'Sculpt Spells',
  'Of those in the area of an evocation, it can keep 1 + the level of the spell from all harm.',
  'sculptSpells'
);
const POTENT = has(
  'Potent Cantrip',
  'A creature one of its cantrips misses, or that makes its saving throw against one, takes half the damage.',
  'potentCantrip'
);
const EMPOWERED = has(
  'Empowered Evocation',
  'Adds its intelligence modifier to one damage roll of each wizard evocation it casts.',
  'empoweredEvocation',
  10
);
const OVERCHANNEL = has(
  'Overchannel',
  'When it casts a wizard spell of level 1 to 5 that deals damage, it can deal the most damage the dice allow, and is hurt itself the next times it does so before a long rest. Ruled by hand.',
  undefined,
  14
);
const MASTERY = has(
  'Spell Mastery',
  'It casts one level 1 and one level 2 spell it has ready at their lowest level without a slot, as often as it likes.',
  undefined,
  18
);
const SIGNATURE = has(
  'Signature Spells',
  'It always has two level 3 spells ready, and casts each once between two rests at level 3 without a slot.',
  undefined,
  20
);

/** What Mage Armor makes of a wizard who has cast it before the fight. */
export const MAGE_ARMOR_WORN: CreatureTrait = {
  name: 'Mage Armor',
  text: 'Cast after each long rest, it makes its armor class 13 + its dexterity modifier. Already counted in.',
};

export const WIZARD: RoleSheet = {
  name: 'Wizard',
  die: 6,
  saves: [INT, WIS],
  main: [INT, CON, DEX, WIS],
  unarmoured: true,
  born: {
    '5.2.1': {
      origin: 'High Elf Sage',
      scores: [8, 14, 14, 17, 12, 10],
      grows: [0, 0, 1, 1, 0, 0],
      shape: { senses: { darkvision: 60 } },
      initiate: 'wizard',
      spells: (level) => [
        { spell: 'prestidigitation' },
        ...(level >= 3 ? [{ spell: 'detect-magic', isFree: true }] : []),
        ...(level >= 5 ? [{ spell: 'misty-step', isFree: true }] : []),
      ],
    },
    '5.1': {
      origin: 'High Elf',
      scores: [8, 16, 13, 16, 12, 10],
      grows: [0, 0, 0, 2, 0, 0],
      shape: { senses: { darkvision: 60 } },
      cantripOf: 'wizard',
    },
  },
  features: {
    '5.2.1': [
      FEY,
      TRANCE_NEWER,
      has(
        'Elven Lineage',
        'Knows Prestidigitation. From level 3 it casts Detect Magic, and from level 5 Misty Step, once each between two long rests without a slot.'
      ),
      has(
        'Magic Initiate',
        'Knows two wizard cantrips more, and casts one level 1 wizard spell once between two long rests without a slot.'
      ),
      has('Ritual Adept', 'Casts any ritual spell of its book as a ritual without having it ready. Ruled by hand.'),
      RECOVERS,
      has('Scholar', 'Twice its proficiency bonus for arcana. Already counted in.', undefined, 2),
      has(
        'Evocation Savant',
        'Writes two wizard evocations into its book for nothing, and one more at each level it gains a level of spell slot. Ruled by hand.',
        undefined,
        3
      ),
      { ...POTENT, from: 3 },
      has(
        'Memorize Spell',
        'After a short rest it can trade one spell it has ready for another of its book. Ruled by hand.',
        undefined,
        5
      ),
      { ...SCULPT, from: 6 },
      EMPOWERED,
      OVERCHANNEL,
      MASTERY,
      SIGNATURE,
    ],
    '5.1': [
      has(
        'Fey Ancestry',
        'Advantage on saving throws against being charmed, and no magic puts it to sleep.',
        'feyAncestry'
      ),
      has('Trance', 'Does not sleep: 4 hours of meditation a day do for it. Ruled by hand.'),
      has('Cantrip', 'Knows one wizard cantrip more, of its people.'),
      RECOVERS,
      { ...SCULPT, from: 2 },
      until(
        has(
          'Evocation Savant',
          'The gold and time it spends to copy an evocation into its book are halved. Ruled by hand.',
          undefined,
          2
        ),
        20
      ),
      { ...POTENT, from: 6 },
      EMPOWERED,
      OVERCHANNEL,
      MASTERY,
      SIGNATURE,
    ],
  },
  casting: { role: 'wizard', ability: INT, after: mastered },
  make: wizard,
};

/**
 * The spells a wizard masters: from the eighteenth level one of level 1 and one of level 2 it has ready are
 * cast at will, and from the twentieth two of level 3 are always ready and cast once without a slot. It
 * takes those it has ready where it has some, and others of its list where it has too few.
 */
function mastered(ready: readonly SpellReady[], level: number, rank: Ranking, spells: readonly Spell[]): SpellReady[] {
  const out = ready.map((one) => ({ ...one }));
  const choose = (at: number, count: number, mark: (one: SpellReady) => void): void => {
    for (let n = 0; n < count; n++) {
      const own = out.filter((one) => one.level === at && !one.isAtWill && !one.isFree);
      const mine = firstRanked(own, rank, ({ spell }) => spell);
      if (mine) {
        mark(mine);
        continue;
      }
      const open = spells.filter(
        (one) => one.level === at && one.classes?.includes('wizard') && !out.some(({ spell }) => spell === one.id)
      );
      const other = firstRanked(open, rank, ({ id }) => id);
      if (!other) return;
      const one: SpellReady = { spell: other.id, level: at, isExtra: true };
      mark(one);
      out.push(one);
    }
  };
  if (level >= 18) {
    choose(1, 1, (one) => (one.isAtWill = true));
    choose(2, 1, (one) => (one.isAtWill = true));
  }
  if (level >= 20) choose(3, 2, (one) => (one.isFree = true));
  return out;
}

function wizard(numbers: Numbers): Made {
  const { level, edition, mod, skill, ready } = numbers;
  const isScholar = edition === '5.2.1' && level >= 2;
  const armoured = ready.some(({ spell, isAhead }) => spell === 'mage-armor' && isAhead);
  return {
    ac: (armoured ? 13 : 10) + mod[DEX],
    tags: ['elf'],
    skills: {
      arcana: mod[INT] + skill * (isScholar ? 2 : 1),
      history: mod[INT] + skill,
      insight: mod[WIS] + skill,
      investigation: mod[INT] + skill,
      perception: mod[WIS] + skill,
    },
    actions: [
      weapon('Dagger', ['1d4', 'piercing'], { mod: mod[DEX], skill, by: 'dex' }, { reach: 5, range: [20, 60] }),
      castingOf(numbers, INT),
    ],
    ...(armoured ? { traits: [MAGE_ARMOR_WORN] } : {}),
  };
}
