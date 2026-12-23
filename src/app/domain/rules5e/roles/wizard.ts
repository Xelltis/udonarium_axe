import {
  CHA,
  CON,
  DEX,
  has,
  INT,
  type Made,
  type Numbers,
  type RoleSheet,
  STR,
  until,
  WIS,
} from '@axe/domain/rules5e/adventurer-kit';
import { armedWith } from '@axe/domain/rules5e/arming';
import { armsChoices, kitOf, trainedOf } from '@axe/domain/rules5e/kits';
import { skillsOf } from '@axe/domain/rules5e/proficiencies';
import { RECOVERS } from '@axe/domain/rules5e/roles/shared-features';
import { castingOf } from '@axe/domain/rules5e/roles/spells-action';
import type { CreatureTrait } from '@axe/domain/rules5e/rules-data';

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
/** Having a spell deal the most it can: one cast with a slot by the newer rules, and any by the older ones. */
const overchannel = (by: NonNullable<CreatureTrait['overchannels']>) =>
  has(
    'Overchannel',
    by === 'slot'
      ? 'When it casts a wizard spell that deals damage with a slot of level 1 to 5, it can deal the most damage its dice allow on that turn. Each time it does so again before a long rest wears it out: 2d12 necrotic damage for each level of the slot, and 1d12 more for each time after that.'
      : 'When it casts a wizard spell of level 1 to 5 that deals damage, it can deal the most damage its dice allow. Each time it does so again before a long rest wears it out: 2d12 necrotic damage for each level of the spell, and 1d12 more for each time after that.',
    undefined,
    14,
    { overchannels: by }
  );
const MASTERY = (text: string) => has('Spell Mastery', text, undefined, 18);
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
      people: 'high-elf',
      past: 'sage',
      spread: [INT, DEX, CON, WIS, CHA, STR],
      grows: [0, 0, 1, 1, 0, 0],
    },
    '5.1': {
      people: 'high-elf',
      past: 'own',
      spread: [INT, DEX, CON, WIS, CHA, STR],
      firsts: { 'past-skills': ['arcana', 'history'] },
      grows: [0, 0, 0, 2, 0, 0],
    },
  },
  choices: armsChoices('Wizard'),
  features: {
    '5.2.1': [
      has('Ritual Adept', 'Casts any ritual spell of its book as a ritual without having it ready.'),
      RECOVERS['5.2.1'],
      has('Scholar', 'Twice its proficiency bonus for a skill of learning it chose. Already counted in.', undefined, 2),
      has(
        'Evocation Savant',
        'Writes two wizard evocations into its book for nothing, and one more at each level it gains a level of spell slot. Already counted in.',
        undefined,
        3
      ),
      { ...POTENT, from: 3 },
      has(
        'Memorize Spell',
        'As it finishes a short rest it can change one spell it has ready for another of its book.',
        undefined,
        5
      ),
      { ...SCULPT, from: 6 },
      EMPOWERED,
      overchannel('slot'),
      MASTERY(
        'It has one level 1 and one level 2 spell that take an action always ready, and casts them at their lowest level without a slot, as often as it likes.'
      ),
      SIGNATURE,
    ],
    '5.1': [
      has('Ritual Casting', 'Casts any ritual spell of its book as a ritual without having it ready.'),
      RECOVERS['5.1'],
      { ...SCULPT, from: 2 },
      until(
        has(
          'Evocation Savant',
          'The gold and time it spends to copy an evocation into its book are halved.',
          undefined,
          2
        ),
        20
      ),
      { ...POTENT, from: 6 },
      EMPOWERED,
      overchannel('spell'),
      MASTERY(
        'It casts one level 1 and one level 2 spell it has ready at their lowest level without a slot, as often as it likes.'
      ),
      SIGNATURE,
    ],
  },
  casting: { role: 'wizard', ability: INT },
  make: wizard,
};

function wizard(numbers: Numbers): Made {
  const { edition, mod, ready } = numbers;
  const armed = armedWith(numbers, {
    trained: trainedOf('Wizard', numbers),
    ...(edition === '5.2.1' ? { focus: { held: ['Quarterstaff'] } } : {}),
    pack: kitOf('Wizard', numbers),
  });
  const armoured = ready.some(({ spell, isAhead }) => spell === 'mage-armor' && isAhead);
  return {
    ac: (armoured ? 13 : 10) + mod[DEX],
    skills: skillsOf(numbers),
    arms: armed.arms,
    actions: [...armed.blows, castingOf(numbers, INT)],
    ...(armed.other.length > 0 ? { bonus: armed.other } : {}),
    ...(armoured ? { traits: [MAGE_ARMOR_WORN] } : {}),
  };
}
