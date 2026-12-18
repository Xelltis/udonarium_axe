import type { CreatureTrait, RulesEdition, TraitName } from '@axe/domain/rules5e/rules-data';

/** The four who go down into a dungeon when nobody brings a character of their own. */
export const ADVENTURER_ROLES = ['fighter', 'cleric', 'rogue', 'wizard'] as const;
export type AdventurerRole = (typeof ADVENTURER_ROLES)[number];

/** Something an adventurer has about it from a level on. */
interface Feature {
  from: number;
  trait: CreatureTrait;
}

function has(name: string, text: string, does?: TraitName, from = 1): Feature {
  return { from, trait: { name, text, ...(does ? { does } : {}) } };
}

const FIGHTS_GUARDED = has('Defense', '+1 to armor class while it wears armor. Already counted in.');
const STRIKES_KEENLY = has(
  'Improved Critical',
  'Its weapon attacks are critical hits on a roll of 19 or 20.',
  'sharpCrit',
  3
);
const ACTS_EARLY = has(
  'Alert',
  'Adds its proficiency bonus to initiative, already counted in. Right after initiative is rolled it can swap its place with a willing ally, which is ruled by hand.'
);
const TOUGH = has('Dwarven Toughness', 'Its hit point maximum is 1 higher for each level. Already counted in.');
const HEALS_WELL =
  'A spell cast with a slot that restores hit points restores 2 more, and as many again as the level of the slot.';
const BRAVE = has('Brave', 'Advantage on saving throws against being frightened.', 'brave');
const NIMBLE = has(
  'Halfling Nimbleness',
  'Can move through the space of any creature that is larger than it, but not stop there.',
  'halflingNimbleness'
);
const QUIET = has(
  'Naturally Stealthy',
  'Can hide behind nothing more than a creature larger than it.',
  'naturallyStealthy'
);
const LUCK = 'Rolls again when the d20 of an attack, a check or a saving throw comes up 1, and uses the new roll.';
const EXPERT = has('Expertise', 'Twice its proficiency bonus for stealth and sleight of hand. Already counted in.');
const QUICK_HANDS = has(
  'Fast Hands',
  'As a bonus action it can pick a lock, disarm a trap, pick a pocket or use an object. Ruled by hand.',
  undefined,
  3
);
const DODGES = has(
  'Uncanny Dodge',
  'When an attacker it can see hits it, it can use its reaction to halve the damage.',
  'uncannyDodge',
  5
);
const RECOVERS = has(
  'Arcane Recovery',
  'Once a day, at the end of a short rest, it gets back spell slots whose levels come to no more than half its own level, rounded up.'
);

/** What each has about it for its people, its past and its calling, by the edition of the rules. */
const FEATURES: Readonly<Record<AdventurerRole, Record<RulesEdition, readonly Feature[]>>> = {
  fighter: {
    '5.2.1': [
      has(
        'Heroic Inspiration',
        'Once between two long rests it can roll a d20 again and use the new roll. It is spent on its own on an attack that missed, a death save or a saving throw with much at stake, where the next roll is likely enough to do.',
        'inspired'
      ),
      has(
        'Savage Attacker',
        'Once per turn, when it hits with a weapon, it rolls the damage dice twice and uses the better roll.',
        'savageAttacker'
      ),
      ACTS_EARLY,
      FIGHTS_GUARDED,
      has(
        'Weapon Mastery',
        'One hit with its longsword has disadvantage on its next attack before the start of the next turn of the fighter. One hit with its javelin is 10 feet slower for as long.'
      ),
      has(
        'Tactical Mind',
        'When it fails an ability check, it can use Second Wind to add 1d10 to the check, and does not use it up if that fails too. Ruled by hand.',
        undefined,
        2
      ),
      STRIKES_KEENLY,
      has(
        'Remarkable Athlete',
        'Advantage on initiative. Advantage on athletics checks, and a move of half its speed without opportunity attacks right after a critical hit, are ruled by hand.',
        'quickToAct',
        3
      ),
      has(
        'Tactical Shift',
        'When it uses Second Wind it can move up to half its speed without opportunity attacks. Ruled by hand.',
        undefined,
        5
      ),
    ],
    '5.1': [FIGHTS_GUARDED, STRIKES_KEENLY],
  },
  cleric: {
    '5.2.1': [
      has(
        'Dwarven Resilience',
        'Resistance to poison damage, and advantage on saving throws against being poisoned.',
        'dwarvenResilience'
      ),
      TOUGH,
      has(
        'Stonecunning',
        'As a bonus action on stone, it feels what moves within 60 feet for 10 minutes, as often between two long rests as its proficiency bonus. Ruled by hand.'
      ),
      has('Divine Order: Protector', 'Trained with martial weapons and heavy armor. Already counted in.'),
      has(
        'Magic Initiate',
        'Knows Light and Thaumaturgy, and casts Healing Word once between two long rests without a slot.'
      ),
      has('Disciple of Life', HEALS_WELL, 'discipleOfLife', 3),
      has(
        'Sear Undead',
        'Undead that fail their saving throw against Turn Undead take as many d8 of radiant damage as its wisdom modifier, and stay turned.',
        undefined,
        5
      ),
    ],
    '5.1': [
      has(
        'Dwarven Resilience',
        'Resistance to poison damage, and advantage on saving throws against poison.',
        'dwarvenResilience'
      ),
      TOUGH,
      has(
        'Stonecunning',
        'Twice its proficiency bonus for history checks about the origin of stonework. Ruled by hand.'
      ),
      has('Disciple of Life', HEALS_WELL, 'discipleOfLife'),
      has(
        'Destroy Undead',
        'Undead of challenge 1/2 or less that fail their saving throw against Turn Undead are destroyed.',
        undefined,
        5
      ),
    ],
  },
  rogue: {
    '5.2.1': [
      BRAVE,
      NIMBLE,
      has('Luck', LUCK, 'luck'),
      QUIET,
      ACTS_EARLY,
      EXPERT,
      has(
        'Weapon Mastery',
        'A hit with its shortsword gives it advantage on its next attack on the same target before the end of its next turn. The dagger in its other hand strikes with the same action.'
      ),
      QUICK_HANDS,
      has(
        'Second-Story Work',
        'Climbs at its full speed, and measures its jumps by dexterity. Ruled by hand.',
        undefined,
        3
      ),
      has(
        'Cunning Strike',
        'It can give up 1d6 of a sneak attack to poison the target (constitution save), to trip it if it is large or smaller (dexterity save), or to move half its speed without opportunity attacks. The difficulty is 8 + its proficiency bonus + its dexterity modifier. Ruled by hand.',
        undefined,
        5
      ),
      DODGES,
    ],
    '5.1': [
      BRAVE,
      NIMBLE,
      has('Lucky', LUCK, 'luck'),
      QUIET,
      EXPERT,
      QUICK_HANDS,
      has(
        'Second-Story Work',
        'Climbing costs it no extra movement, and it jumps as many feet further as its dexterity modifier. Ruled by hand.',
        undefined,
        3
      ),
      DODGES,
    ],
  },
  wizard: {
    '5.2.1': [
      has('Fey Ancestry', 'Advantage on saving throws against being charmed.', 'feyAncestry'),
      has(
        'Trance',
        'Does not sleep, and no magic puts it to sleep. 4 hours are a long rest to it, which is ruled by hand.'
      ),
      has(
        'Elven Lineage',
        'Knows Prestidigitation. From level 5 it casts Misty Step once between two long rests without a slot.'
      ),
      has(
        'Magic Initiate',
        'Knows Light and Mage Hand, and casts Mage Armor once between two long rests without a slot.'
      ),
      has(
        'Mage Armor',
        'Cast after each long rest, it makes its armor class 13 + its dexterity modifier. Already counted in.'
      ),
      RECOVERS,
      has('Scholar', 'Twice its proficiency bonus for arcana. Already counted in.', undefined, 2),
      has(
        'Potent Cantrip',
        'A creature one of its cantrips misses, or that makes its saving throw against one, takes half the damage.',
        'potentCantrip',
        3
      ),
    ],
    '5.1': [
      has(
        'Fey Ancestry',
        'Advantage on saving throws against being charmed, and no magic puts it to sleep.',
        'feyAncestry'
      ),
      has('Trance', 'Does not sleep: 4 hours of meditation a day do for it. Ruled by hand.'),
      has(
        'Mage Armor',
        'Cast after each long rest with a level 1 slot, it makes its armor class 13 + its dexterity modifier. Both are already counted in.'
      ),
      RECOVERS,
      has(
        'Sculpt Spells',
        'Of those in the area of an evocation, it can keep 1 + the level of the spell from all harm.',
        'sculptSpells',
        2
      ),
    ],
  },
};

/** What an adventurer of a level has about it, the sneak attack of a rogue with the dice it has come to. */
export function featuresOf(role: AdventurerRole, level: number, edition: RulesEdition): CreatureTrait[] {
  const sneak: CreatureTrait = {
    name: 'Sneak Attack',
    text: 'Once per turn, more damage on a hit with advantage, or on one without disadvantage while an ally is within 5 feet of the target.',
    does: 'sneakAttack',
    dice: `${Math.ceil(level / 2)}d6`,
  };
  const features = FEATURES[role][edition].filter(({ from }) => level >= from).map(({ trait }) => trait);
  return role === 'rogue' ? [sneak, ...features] : features;
}
