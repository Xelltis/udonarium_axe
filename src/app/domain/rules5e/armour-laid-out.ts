import type { Numbers } from '@axe/domain/rules5e/adventurer-kit';
import { acIn, ARMOUR_ASKS, ARMOURS } from '@axe/domain/rules5e/gear-armour';
import { trainingLaterOf } from '@axe/domain/rules5e/multiclass';
import { PEOPLE } from '@axe/domain/rules5e/origins/origin-kit';
import type { ArmourName, ArmourTraining, ArmourWeight } from '@axe/domain/rules5e/rules-data';

/** A calling whose arms and armour the books lay out, by the name of its sheet. */
export type Calling =
  | 'Barbarian'
  | 'Bard'
  | 'Cleric'
  | 'Druid'
  | 'Fighter'
  | 'Monk'
  | 'Paladin'
  | 'Ranger'
  | 'Rogue'
  | 'Sorcerer'
  | 'Warlock'
  | 'Wizard';

const IN_MEDIUM: ArmourTraining = { armour: 'medium', shield: true };
const IN_ALL: ArmourTraining = { armour: 'heavy', shield: true };
const IN_LIGHT: ArmourTraining = { armour: 'light' };

/** What each calling trains those of it to wear, by both books but for what {@link armourTrainingOf} tells besides. */
const TRAINED: Readonly<Record<Calling, ArmourTraining>> = {
  Barbarian: IN_MEDIUM,
  Bard: IN_LIGHT,
  Cleric: IN_MEDIUM,
  Druid: IN_MEDIUM,
  Fighter: IN_ALL,
  Monk: {},
  Paladin: IN_ALL,
  Ranger: IN_MEDIUM,
  Rogue: IN_LIGHT,
  Sorcerer: {},
  Warlock: IN_LIGHT,
  Wizard: {},
};

/**
 * What a calling trains those of it to wear, one that chose to be `better` trained by the newer rules told of: a cleric of
 * the older rules is so by the domain of life. A druid of those will wear nothing of metal, and one of the newer is
 * trained in light armour alone where it did not choose more. One taken up beside another trains in less (see
 * `trainingLaterOf`).
 */
export function armourTrainingOf(
  calling: Calling,
  { edition, isTakenUp }: Pick<Numbers, 'edition' | 'isTakenUp'>,
  isBetter = false
): ArmourTraining {
  if (isTakenUp && !isBetter) return trainingLaterOf(calling.toLowerCase() as Lowercase<Calling>, edition);
  if (calling === 'Cleric') return edition === '5.1' || isBetter ? IN_ALL : IN_MEDIUM;
  if (calling !== 'Druid') return TRAINED[calling];
  if (edition === '5.1') return { ...IN_MEDIUM, noMetal: true };
  return isBetter ? IN_MEDIUM : { ...IN_LIGHT, shield: true };
}

/** The armours one buys as it gains levels, by how heavy they are, each with the level it does at. */
const BOUGHT: Readonly<Record<ArmourWeight, readonly (readonly [from: number, armour: ArmourName])[]>> = {
  light: [
    [1, 'leather'],
    [3, 'studded-leather'],
  ],
  medium: [
    [3, 'scale-mail'],
    [11, 'half-plate'],
  ],
  heavy: [
    [1, 'chain-mail'],
    [5, 'splint'],
    [11, 'plate'],
  ],
};

/** What the books lay out for some at first besides, where they buy it later or not at all. */
const LAID_OUT: Partial<Record<Numbers['edition'], Partial<Record<Calling, ArmourName>>>> = {
  '5.1': { Cleric: 'scale-mail' },
  '5.2.1': { Cleric: 'chain-shirt', Ranger: 'studded-leather' },
};

/** How heavy the armour is that those of a calling go in, where they have the choice: some would rather be quick. */
function gladlyIn(calling: Calling, { armour }: ArmourTraining, isLight: boolean): readonly ArmourWeight[] {
  if (!armour || calling === 'Barbarian') return [];
  if (isLight || calling === 'Ranger' || armour === 'light') return ['light'];
  return armour === 'heavy' ? ['heavy', 'medium', 'light'] : ['medium', 'light'];
}

/**
 * The armour somebody of a calling goes in at its level who has not said, as it is trained: of what the book lays out for
 * it and what those of its level have bought, what guards it best without slowing it down, the heavier where two do so
 * alike. One that is to go lightly clad (`isLight`) has light armour, studded from the first where its book lays that
 * out for such.
 */
export function armourAsTrained(
  calling: Calling,
  numbers: Pick<Numbers, 'edition' | 'level' | 'whole' | 'picks' | 'scores' | 'mod'>,
  training: ArmourTraining,
  isLight = false
): ArmourName | undefined {
  const { edition, picks, scores, mod } = numbers;
  const level = numbers.whole ?? numbers.level;
  const first = isLight && edition === '5.2.1' ? 'studded-leather' : LAID_OUT[edition]?.[calling];
  const isSturdy = edition === '5.1' && picks[PEOPLE]?.includes('dwarf') === true;
  const mayWear = (one: ArmourName): boolean =>
    !(training.noMetal && ARMOURS[one].metal) && (isSturdy || scores[0] >= (ARMOUR_ASKS[one]?.strength ?? 0));
  const bought = gladlyIn(calling, training, isLight).flatMap((weight) =>
    BOUGHT[weight].filter(([from, one]) => level >= from && mayWear(one)).map(([, one]) => one)
  );
  const all = [...bought, ...(first ? [first] : [])];
  return all.reduce<ArmourName | undefined>(
    (best, one) => (best === undefined || acIn(one, mod[1]) > acIn(best, mod[1]) ? one : best),
    undefined
  );
}
