import {
  CHA,
  CON,
  DEX,
  has,
  type Made,
  type Numbers,
  type RoleSheet,
  SAP,
  SLOW,
  stepsAt,
  STR,
  until,
  weapon,
  WIS,
} from '@axe/domain/rules5e/adventurer-kit';
import { ARMOURED, IN_CHAIN, IN_PLATE, SHIELD_TRAINED } from '@axe/domain/rules5e/gear-kit';
import { ACTS_EARLY, FIGHTS_GUARDED, HEROIC, SAVAGE } from '@axe/domain/rules5e/roles/shared-features';
import type { CreatureAction, SmallAction } from '@axe/domain/rules5e/rules-data';
import { CLANKING } from '@axe/domain/rules5e/rules-data';

const KEEN = has('Improved Critical', 'Its weapon attacks are critical hits on a roll of 19 or 20.', 'sharpCrit', 3);
const KEENER = has(
  'Superior Critical',
  'Its weapon attacks are critical hits on a roll of 18 to 20.',
  'sharpCrit',
  15,
  {
    crit: 18,
  }
);
const SURVIVOR_TEXT =
  'At the start of each of its turns, while it has no more than half of its hit points but at least one, it regains 5 + its constitution modifier.';

export const FIGHTER: RoleSheet = {
  name: 'Fighter',
  die: 10,
  saves: [STR, CON],
  main: [STR, CON, DEX, WIS],
  moreGrowth: [6, 14],
  born: {
    '5.2.1': { origin: 'Human Soldier', scores: [17, 13, 15, 8, 12, 10], grows: [1, 0, 1, 0, 0, 0], isAlert: true },
    '5.1': { origin: 'Human', scores: [16, 14, 15, 9, 13, 11], grows: [2, 0, 0, 0, 0, 0] },
  },
  features: {
    '5.2.1': [
      HEROIC,
      SAVAGE,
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
      until(KEEN, 14),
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
      has(
        'Additional Fighting Style',
        'It takes another fighting style: Archery, +2 to attack rolls with ranged weapons. Ruled by hand.',
        undefined,
        7
      ),
      has(
        'Indomitable',
        'When it fails a saving throw, it can roll it again with a bonus of its fighter level, and must use the new roll.',
        'indomitable',
        9,
        { scale: (level) => ({ perDay: stepsAt(level, [9, 13, 17]), bonus: level }) }
      ),
      has(
        'Tactical Master',
        'When it attacks with a weapon whose mastery it has, it can push, sap or slow with it in place of its own mastery. Ruled by hand.',
        undefined,
        9
      ),
      has(
        'Heroic Warrior',
        'At the start of each of its turns in a fight it gains Heroic Inspiration if it has none. Ruled by hand.',
        undefined,
        10
      ),
      has(
        'Studied Attacks',
        'When it misses a creature with an attack, it has advantage on its next attack against that creature before the end of its next turn. Ruled by hand.',
        undefined,
        13
      ),
      KEENER,
      has('Survivor', `Advantage on death saving throws. ${SURVIVOR_TEXT}`, 'survivor', 18),
    ],
    '5.1': [
      FIGHTS_GUARDED,
      until(KEEN, 14),
      has(
        'Remarkable Athlete',
        'Adds half its proficiency bonus, rounded up, to strength, dexterity and constitution checks it is not proficient in. Ruled by hand.',
        undefined,
        7
      ),
      has(
        'Additional Fighting Style',
        'It takes another fighting style: Protection, imposing disadvantage with its shield on an attack against an ally within 5 feet. Ruled by hand.',
        undefined,
        10
      ),
      has(
        'Indomitable',
        'When it fails a saving throw, it can roll it again, and must use the new roll.',
        'indomitable',
        9,
        {
          scale: (level) => ({ perDay: stepsAt(level, [9, 13, 17]) }),
        }
      ),
      KEENER,
      has('Survivor', SURVIVOR_TEXT, 'survivor', 18),
    ],
  },
  make: fighter,
};

function fighter({ level, edition, mod, skill }: Numbers): Made {
  const newer = edition === '5.2.1';
  const strong = { mod: mod[STR], skill, by: 'str' as const };
  const longsword = weapon('Longsword', ['1d8', 'slashing'], strong, { reach: 5 }, newer ? { effect: SAP } : {});
  const javelin = weapon(
    'Javelin',
    ['1d6', 'piercing'],
    strong,
    { reach: 5, range: [30, 120] },
    newer ? { effect: SLOW } : {}
  );
  const times = 1 + stepsAt(level, [5, 11, 20]);
  const many: CreatureAction = {
    kind: 'multi',
    name: ['', '', 'Extra Attack', 'Two Extra Attacks', 'Three Extra Attacks'][times],
    text: [
      '',
      '',
      'It attacks twice with one action.',
      'It attacks three times with one action.',
      'It attacks four times with one action.',
    ][times],
    steps: [{ times, of: [longsword.name, javelin.name] }],
  };
  const wind: SmallAction = {
    kind: 'heal',
    name: 'Second Wind',
    text: 'It gets back some of its own hit points as a bonus action.',
    dice: `1d10+${level}`,
    on: 'self',
    perDay: newer ? 2 + stepsAt(level, [4, 10]) : 1,
    shortRest: newer ? 'one' : 'all',
  };
  const surge: SmallAction = {
    kind: 'surge',
    name: 'Action Surge',
    text: newer
      ? 'It takes one more action in its turn, other than to cast a spell.'
      : 'It takes one more action in its turn.',
    perDay: level >= 17 ? 2 : 1,
    shortRest: 'all',
    free: true,
  };
  return {
    ac: 19 + stepsAt(level, [5, 11]),
    tags: ['shield', SHIELD_TRAINED, ARMOURED, CLANKING, ...(level >= 11 ? [IN_PLATE] : level >= 5 ? [] : [IN_CHAIN])],
    skills: {
      athletics: mod[STR] + skill,
      intimidation: mod[CHA] + skill,
      perception: mod[WIS] + skill,
      survival: mod[WIS] + skill,
      ...(newer ? { acrobatics: mod[DEX] + skill } : {}),
    },
    actions: [...(times > 1 ? [many] : []), longsword, javelin],
    bonus: [wind, ...(level >= 2 ? [surge] : [])],
  };
}
