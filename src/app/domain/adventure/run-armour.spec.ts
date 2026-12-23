import {
  armourPutOn,
  armourTakenOff,
  armourWornBy,
  isPractisedWith,
  mayChangeArmour,
  wouldWear,
} from '@axe/domain/adventure/run-armour';
import type { Pack } from '@axe/domain/rules5e/arming';
import type { ArmourTraining } from '@axe/domain/rules5e/rules-data';
import { dummy } from '@axe/testing/rules5e-fights';

const ALONE = { edition: '5.2.1', isHelped: false } as const;
const HELPED = { edition: '5.1', isHelped: true } as const;
const BARE: Pack = { weapons: [{ of: 'club', count: 1 }] };
const PLATED: Pack = { ...BARE, armour: 'plate', shield: true };

describe('armour put on out of the goods of a party', () => {
  it('is among them no more, and what was worn in its place is there again', () => {
    expect(armourPutOn(PLATED, { 'chain-shirt': 2, rope: 1 }, 'chain-shirt', ALONE)).toEqual({
      pack: { ...PLATED, armour: 'chain-shirt' },
      goods: { 'chain-shirt': 1, rope: 1, plate: 1 },
      seconds: 300 + 300,
    });
    expect(armourPutOn(BARE, { leather: 1 }, 'leather', ALONE)).toEqual({
      pack: { ...BARE, armour: 'leather' },
      goods: {},
      seconds: 60,
    });
  });

  it('is on in less time by the older rules with somebody to help one out of what one has on', () => {
    expect(armourPutOn(PLATED, { leather: 1 }, 'leather', HELPED)?.seconds).toBe(150 + 60);
  });

  it('leaves a shield where it is, as taking up a shield does the armour', () => {
    const { armour: _, ...shielded } = PLATED;
    expect(armourPutOn({ ...BARE, armour: 'plate' }, { shield: 1 }, 'shield', ALONE)).toEqual({
      pack: PLATED,
      goods: {},
      seconds: 6,
    });
    expect(armourPutOn(shielded, { plate: 1 }, 'plate', ALONE)?.pack).toEqual(PLATED);
  });

  it('is nothing where the party has none, or one has it on already', () => {
    expect(armourPutOn(BARE, { leather: 1 }, 'plate', ALONE)).toBeNull();
    expect(armourPutOn(PLATED, { plate: 1 }, 'plate', ALONE)).toBeNull();
    expect(armourPutOn(PLATED, { shield: 1 }, 'shield', ALONE)).toBeNull();
  });
});

describe('armour taken off', () => {
  it('is among the goods again, whatever else one has on staying on', () => {
    const { armour, shield, ...others } = PLATED;
    expect(armourTakenOff(PLATED, { plate: 1 }, 'plate', ALONE)).toEqual({
      pack: { ...others, shield },
      goods: { plate: 2 },
      seconds: 300,
    });
    expect(armourTakenOff(PLATED, {}, 'shield', HELPED)).toEqual({
      pack: { ...others, armour },
      goods: { shield: 1 },
      seconds: 6,
    });
  });

  it('is nothing one has not on', () => {
    expect([armourTakenOff(BARE, {}, 'shield', ALONE), armourTakenOff(PLATED, {}, 'leather', ALONE)]).toEqual([
      null,
      null,
    ]);
  });
});

describe('who wears what', () => {
  it('is told by what they carry', () => {
    expect([armourWornBy(PLATED), armourWornBy(BARE)]).toEqual([['plate', 'shield'], []]);
  });

  it('is known by what they have been trained in, and what they will not have on', () => {
    const druid: ArmourTraining = { armour: 'medium', noMetal: true };
    const one = dummy({ trainedIn: druid });
    expect((['hide', 'plate', 'shield'] as const).map((id) => isPractisedWith(one, id))).toEqual([true, false, false]);
    expect((['hide', 'chain-shirt', 'shield'] as const).map((id) => wouldWear(one, id))).toEqual([true, false, true]);
  });

  it('may change with them in their own shape and their own body, with all they wear on them', () => {
    expect(mayChangeArmour({})).toBe(true);
    expect([{ unclad: 6 }, { unshaped: dummy() }, { outside: { left: 'x' } }].map(mayChangeArmour)).toEqual([
      ...[false, false],
      false,
    ]);
  });
});
