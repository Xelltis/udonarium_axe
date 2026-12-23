import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import {
  countLeft,
  gripOf,
  heldThingsOf,
  isHeldThing,
  isInHand,
  readyOf,
  waysReady,
  weaponsOwned,
} from '@axe/domain/rules5e/grips';
import { withGear } from '@axe/domain/rules5e/magic-items';
import type { AttackAction } from '@axe/domain/rules5e/rules-data';
import { dummy } from '@axe/testing/rules5e-fights';
import { armedHero, type ArmedHow, dueling } from '@axe/testing/rules5e-weapons';

const WARRIOR = [
  { of: 'longsword', count: 1 },
  { of: 'handaxe', count: 2 },
  { of: 'longbow', count: 1 },
] as const;

/** A fight of a fighter with a longsword, two handaxes and a longbow. */
const warring = (how: ArmedHow = {}) => dueling(armedHero('fighter', '5.2.1', WARRIOR, how), '5.2.1');

/** Has a weapon of somebody lie on the board, or hover by a spell that lets go of it. */
function lie(battle: Battle, { id: who, at }: Fighter, name: string): void {
  battle.dropped = [...(battle.dropped ?? []), { who, name, at }];
}

describe('what somebody goes about with', () => {
  it('is all in the hands of one whose hands are not counted', () => {
    const [club] = dummy().actions as AttackAction[];
    const { me } = dueling(
      dummy({ actions: [club, { ...club, name: 'Longsword' }, { ...club, name: 'Mace' }] }),
      '5.2.1'
    );
    expect(['Longsword', 'Mace'].map((name) => isInHand(me, name))).toEqual([true, true]);
  });

  it('is each weapon once, by the name of the blow with it', () => {
    const { battle, me } = warring();
    expect(weaponsOwned(battle, me)).toEqual(['Longsword', 'Handaxe', 'Longbow']);
    expect([countLeft(battle, me, 'Handaxe'), countLeft(battle, me, 'Off-Hand Handaxe')]).toEqual([2, 2]);
    lie(battle, me, 'Handaxe');
    expect(countLeft(battle, me, 'Handaxe')).toBe(1);
  });

  it('has magic things that are held among it', () => {
    const me = withGear(armedHero('wizard', '5.2.1', [{ of: 'dagger', count: 1 }]), [
      'wand-of-magic-missiles',
      'ring-of-protection',
    ]);
    const { me: fighter } = dueling(me, '5.2.1');
    expect(heldThingsOf(fighter)).toEqual(['wand-of-magic-missiles']);
    expect([isHeldThing(fighter, 'wand-of-magic-missiles'), isHeldThing(fighter, 'ring-of-protection')]).toEqual([
      true,
      false,
    ]);
  });
});

describe('what somebody goes into a fight with in its hands', () => {
  it('is its first weapon, the other hand free', () => {
    const { battle, me } = warring();
    expect(gripOf(battle, me)).toEqual(['Longsword']);
  });

  it('is what it said, where it has that yet', () => {
    const { battle, me } = warring();
    me.ready = ['Handaxe', 'Handaxe'];
    expect(gripOf(battle, me)).toEqual(['Handaxe', 'Handaxe']);
    lie(battle, me, 'Handaxe');
    expect(gripOf(battle, me)).toEqual(['Handaxe']);
    lie(battle, me, 'Handaxe');
    expect(gripOf(battle, me)).toEqual(['Longsword']);
    me.ready = [];
    expect(gripOf(battle, me)).toEqual([]);
  });

  it('is what it was last seen with, less what it has no more', () => {
    const { battle, me } = warring();
    me.grip = ['Handaxe', 'Longsword'];
    expect(gripOf(battle, me)).toEqual(['Handaxe', 'Longsword']);
    lie(battle, me, 'Longsword');
    expect(gripOf(battle, me)).toEqual(['Handaxe']);
  });

  it('is a magic thing for one who does better with its spells, and a weapon for a warrior with the same', () => {
    const wand = ['wand-of-magic-missiles'];
    const wizard = dueling(withGear(armedHero('wizard', '5.2.1', [{ of: 'dagger', count: 1 }]), wand), '5.2.1');
    const fighter = dueling(withGear(armedHero('fighter', '5.2.1', WARRIOR), wand), '5.2.1');
    expect(readyOf(wizard.battle, wizard.me)).toEqual(wand);
    expect(readyOf(fighter.battle, fighter.me)).toEqual(['Longsword']);
  });

  it('may be any weapon, two light ones, a magic thing or nothing at all', () => {
    const { battle, me } = warring();
    expect(waysReady(battle, me)).toEqual([['Longsword'], ['Handaxe'], ['Longbow'], ['Handaxe', 'Handaxe'], []]);
    const shielded = warring({ shield: true });
    expect(waysReady(shielded.battle, shielded.me)).toEqual([['Longsword'], ['Handaxe'], ['Longbow'], []]);
    const mixed = dueling(
      armedHero('fighter', '5.2.1', [
        { of: 'dagger', count: 1 },
        { of: 'handaxe', count: 1 },
      ]),
      '5.2.1'
    );
    expect(waysReady(mixed.battle, mixed.me)).toEqual([['Dagger'], ['Handaxe'], ['Dagger', 'Handaxe'], []]);
    const beast = dueling(dummy(), '5.2.1');
    expect(waysReady(beast.battle, beast.me)).toEqual([]);
  });
});
