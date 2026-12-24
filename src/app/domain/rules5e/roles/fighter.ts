import {
  CHA,
  CON,
  DEX,
  type Feature,
  has,
  INT,
  type Made,
  type Numbers,
  type RoleSheet,
  stepsAt,
  STR,
  until,
  VEX,
  WIS,
} from '@axe/domain/rules5e/adventurer-kit';
import { armourTrainingOf } from '@axe/domain/rules5e/armour-laid-out';
import { armsChoices } from '@axe/domain/rules5e/kits';
import { skillsOf } from '@axe/domain/rules5e/proficiencies';
import {
  armsOf,
  secondStyleChoice,
  styleChoice,
  STYLES,
  styleTraits,
  swapStyle,
} from '@axe/domain/rules5e/roles/fighting-styles';
import { HEROIC, MASTERS_WEAPONS } from '@axe/domain/rules5e/roles/shared-features';
import type { CreatureAction, Mastery, RulesEdition, SmallAction } from '@axe/domain/rules5e/rules-data';

/** What a champion strikes critical hits with, by the edition. */
const KEEN_BLOWS: Readonly<Record<RulesEdition, string>> = {
  '5.2.1': 'attacks with weapons and its unarmed strikes',
  '5.1': 'weapon attacks',
};
const keen = (edition: RulesEdition): Feature =>
  has('Improved Critical', `Its ${KEEN_BLOWS[edition]} are critical hits on a roll of 19 or 20.`, 'sharpCrit', 3);
const KEEN: Readonly<Record<RulesEdition, Feature>> = { '5.2.1': keen('5.2.1'), '5.1': keen('5.1') };
const keener = (edition: RulesEdition): Feature =>
  has('Superior Critical', `Its ${KEEN_BLOWS[edition]} are critical hits on a roll of 18 to 20.`, 'sharpCrit', 15, {
    crit: 18,
  });
const KEENER: Readonly<Record<RulesEdition, Feature>> = { '5.2.1': keener('5.2.1'), '5.1': keener('5.1') };
/** The level from which a fighter has Heroic Inspiration back as each of its turns begins. */
const HEROIC_WARRIOR = 10;
const SURVIVOR_TEXT =
  'At the start of each of its turns, while it has no more than half of its hit points but at least one, it regains 5 + its constitution modifier.';

/** The level from which a fighter may strike with another mastery in place of that of its weapon. */
const TACTICAL_MASTER = 9;

const MASTERS_ALL: readonly Mastery[] = ['push', 'sap', 'slow'];

const HALF_AWAY: Pick<SmallAction, 'kind' | 'free' | 'opened' | 'goes'> = {
  kind: 'goes',
  free: true,
  opened: true,
  goes: { move: 0.5, slips: true },
};
/** The move a critical hit gives a champion. */
const SPRINT: SmallAction = {
  ...HALF_AWAY,
  name: 'Remarkable Athlete',
  text: 'Right after a critical hit it moves up to half its speed without opportunity attacks.',
};
/** The move that getting its breath back gives a fighter. */
const SHIFT: SmallAction = {
  ...HALF_AWAY,
  name: 'Tactical Shift',
  text: 'Right after Second Wind it moves up to half its speed without opportunity attacks.',
};

export const FIGHTER: RoleSheet = {
  name: 'Fighter',
  die: 10,
  saves: [STR, CON],
  main: [STR, CON, DEX, WIS],
  moreGrowth: [6, 14],
  born: {
    '5.2.1': {
      people: 'human',
      past: 'soldier',
      spread: [STR, CON, DEX, WIS, CHA, INT],
      feat: 'alert',
      firsts: { skillful: ['acrobatics'] },
      grows: [1, 0, 1, 0, 0, 0],
    },
    '5.1': {
      people: 'human',
      past: 'own',
      spread: [STR, CON, DEX, WIS, CHA, INT],
      firsts: { 'past-skills': ['athletics', 'intimidation'] },
      grows: [2, 0, 0, 0, 0, 0],
    },
  },
  choices: [
    styleChoice(1, '5.2.1', STYLES['5.2.1']),
    secondStyleChoice('5.2.1', 'archery'),
    styleChoice(1, '5.1', STYLES['5.1']),
    secondStyleChoice('5.1', 'protection'),
    ...armsChoices('Fighter'),
  ],
  trades: swapStyle,
  features: {
    '5.2.1': [
      { from: HEROIC_WARRIOR, trait: { ...HEROIC.trait, renews: 'turn' } },
      MASTERS_WEAPONS,
      has(
        'Tactical Mind',
        'When it fails an ability check, it can use Second Wind to add 1d10 to the check, and does not use it up if that fails too.',
        undefined,
        2,
        { pool: 'Second Wind', mends: [{ tests: ['check'], how: 'add', dice: '1d10', keeps: true }] }
      ),
      until(KEEN['5.2.1'], 14),
      has(
        'Remarkable Athlete',
        'Advantage on initiative and on athletics checks. Right after a critical hit it can move up to half its speed without opportunity attacks.',
        'quickToAct',
        3,
        { boon: { checksWellAt: ['athletics'] }, onCrit: SPRINT.name }
      ),
      has(
        'Tactical Shift',
        'When it uses Second Wind it can move up to half its speed without opportunity attacks.',
        undefined,
        5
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
        'When it attacks with a weapon whose mastery it has, it can push, sap or slow with it in place of its own mastery.',
        undefined,
        TACTICAL_MASTER
      ),
      has(
        'Heroic Warrior',
        'At the start of each of its turns in a fight it gains Heroic Inspiration if it has none.',
        undefined,
        HEROIC_WARRIOR
      ),
      has(
        'Studied Attacks',
        'When it misses a creature with an attack, it has advantage on its next attack against that creature before the end of its next turn.',
        undefined,
        13,
        { onMiss: VEX.gives }
      ),
      KEENER['5.2.1'],
      has(
        'Survivor',
        `Advantage on death saving throws, an 18 or 19 on which does what a 20 does. ${SURVIVOR_TEXT}`,
        'survivor',
        18
      ),
    ],
    '5.1': [
      until(KEEN['5.1'], 14),
      has(
        'Remarkable Athlete',
        'Adds half its proficiency bonus, rounded up, to strength, dexterity and constitution checks it is not proficient in, initiative among them. It jumps as many feet further as its strength modifier with a run up.',
        undefined,
        7,
        { leaps: { plus: 'str' }, halfSkill: { round: 'up', abilities: ['str', 'dex', 'con'] } }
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
      KEENER['5.1'],
      has('Survivor', SURVIVOR_TEXT, 'survivor', 18),
    ],
  },
  make: fighter,
};

function fighter(numbers: Numbers): Made {
  const { level, edition } = numbers;
  const newer = edition === '5.2.1';
  const times = 1 + stepsAt(level, [5, 11, 20]);
  const swaps = newer && level >= TACTICAL_MASTER ? MASTERS_ALL : [];
  const arms = armsOf(numbers, 'Fighter', { times, swaps });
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
    steps: [{ times, of: arms.blows.map(({ name }) => name) }],
    attackAction: true,
  };
  const wind: SmallAction = {
    kind: 'heal',
    name: 'Second Wind',
    text: 'It gets back some of its own hit points as a bonus action.',
    dice: `1d10+${level}`,
    on: 'self',
    perDay: newer ? 2 + stepsAt(level, [4, 10]) : 1,
    shortRest: newer ? 'one' : 'all',
    ...(newer && level >= 5 ? { opens: SHIFT.name } : {}),
  };
  const surge: SmallAction = {
    kind: 'surge',
    name: 'Action Surge',
    text: newer
      ? 'It takes one more action in its turn, except the Magic action.'
      : 'It takes one more action in its turn.',
    perDay: level >= 17 ? 2 : 1,
    shortRest: 'all',
    free: true,
  };
  return {
    trainedIn: armourTrainingOf('Fighter', numbers),
    traits: styleTraits(numbers),
    skills: skillsOf(numbers),
    arms: arms.arms,
    actions: [...(times > 1 ? [many] : []), ...arms.both, ...arms.blows],
    bonus: [
      ...arms.other,
      wind,
      ...(level >= 2 ? [surge] : []),
      ...(newer && level >= 3 ? [SPRINT] : []),
      ...(newer && level >= 5 ? [SHIFT] : []),
    ],
  };
}
