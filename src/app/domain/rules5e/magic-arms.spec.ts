import type { AdventurerRole } from '@axe/domain/rules5e/adventurers';
import { disarm, weaponsHeldBy } from '@axe/domain/rules5e/dropped-weapons';
import { countCarried, countLeft, gripOf, isInHand, weaponsOwned } from '@axe/domain/rules5e/grips';
import { doByHand } from '@axe/domain/rules5e/hand';
import { asOnlyWeapon } from '@axe/domain/rules5e/item-stores';
import { mayTakeUp, takenUp } from '@axe/domain/rules5e/magic-arms';
import { withGear } from '@axe/domain/rules5e/magic-items';
import type { AttackAction, Creature, MultiAction, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { blowOfItem, heldAs, itemOfBlow, weaponNamed } from '@axe/domain/rules5e/weapons';
import { dummy, rolls } from '@axe/testing/rules5e-fights';
import { armedHero, blowOf, dueling } from '@axe/testing/rules5e-weapons';
import { describe, expect, it } from 'vitest';

const KEEN = 'weapon-1/Longsword';
const KEEN_BLOW = 'weapon-1 Longsword';

function blowsOf({ actions = [] }: Creature): string[] {
  return actions.flatMap((one) => (one.kind === 'attack' ? [one.name] : []));
}

function otherBlowsOf({ bonus = [] }: Creature): string[] {
  return bonus.flatMap((one) => (one.kind === 'attack' ? [one.name] : []));
}

function severalOf({ actions = [] }: Creature): MultiAction[] {
  return actions.filter((one): one is MultiAction => one.kind === 'multi');
}

function fighter(edition: RulesEdition = '5.2.1', role: AdventurerRole = 'fighter'): Creature {
  return armedHero(
    role,
    edition,
    [
      { of: 'longsword', count: 1 },
      { of: 'javelin', count: 5 },
    ],
    { level: 5 }
  );
}

describe('what the blows with something magic go by', () => {
  it('is told from the thing and back, in whichever hand it is, and is none of a plain weapon', () => {
    expect(blowOfItem(KEEN)).toBe(KEEN_BLOW);
    expect(itemOfBlow(KEEN_BLOW)).toBe(KEEN);
    expect(itemOfBlow(`Off-Hand ${KEEN_BLOW}`)).toBe(KEEN);
    expect(itemOfBlow('flame-tongue Silvered Longsword')).toBe('flame-tongue/Silvered Longsword');
    expect(itemOfBlow('?flame-tongue Longsword')).toBe('?flame-tongue/Longsword');
    for (const plain of ['Longsword', 'Silvered Longsword', 'Off-Hand Shortsword', 'pact blade']) {
      expect(itemOfBlow(plain)).toBeUndefined();
    }
    expect(weaponNamed('5.1', KEEN_BLOW)?.id).toBe('longsword');
  });
});

describe('one who has a magic weapon', () => {
  it.each(['5.1', '5.2.1'] as const)('has it besides the plain ones of its kind, by %s', (edition) => {
    const plain = fighter(edition);
    const armed = withGear(plain, ['weapon-1/Javelin'], edition);
    expect(blowOf(armed, 'weapon-1 Javelin').bonus).toBe(blowOf(plain, 'Javelin').bonus + 1);
    expect(blowOf(armed, 'weapon-1 Javelin').magical).toBe(true);
    expect(blowOf(armed, 'Javelin')).toEqual(blowOf(plain, 'Javelin'));
    const { battle, me } = dueling(armed, edition);
    expect(countCarried(battle, me, 'weapon-1 Javelin')).toBe(1);
    expect(countCarried(battle, me, 'Javelin')).toBe(5);
  });

  it('strikes with it as often as with any other, and has it before the plain one of its kind', () => {
    const armed = withGear(fighter(), [KEEN]);
    expect(blowsOf(armed)).toEqual([KEEN_BLOW, 'Longsword', 'Javelin']);
    expect(severalOf(armed)[0].steps[0].of).toEqual([KEEN_BLOW, 'Longsword', 'Javelin']);
    const { battle, me } = dueling(armed, '5.2.1');
    expect(gripOf(battle, me)).toEqual([KEEN_BLOW]);
  });

  it('strikes with one of a kind it had none of, with its proficiency only where it is trained with that', () => {
    const wizard = armedHero('wizard', '5.2.1', [{ of: 'quarterstaff', count: 1 }]);
    const armed = withGear(wizard, ['weapon-1/Greatsword', 'weapon-2/Dagger']);
    const str = blowOf(wizard, 'Quarterstaff').bonus - 2;
    expect(blowOf(armed, 'weapon-1 Greatsword').bonus).toBe(str + 1);
    expect(blowOf(armed, 'weapon-2 Dagger').bonus).toBeGreaterThan(str + 2);
    expect(blowsOf(armed)[0]).toBe('Quarterstaff');
  });

  it('has a light one in its other hand with another light weapon, by the bonus of that hand', () => {
    const rogue = armedHero('rogue', '5.2.1', [{ of: 'shortsword', count: 1 }]);
    expect(otherBlowsOf(rogue)).toEqual([]);
    const armed = withGear(rogue, ['weapon-2/Shortsword']);
    expect(otherBlowsOf(armed)).toEqual(['Off-Hand weapon-2 Shortsword', 'Off-Hand Shortsword']);
    expect(blowOf(armed, 'Off-Hand weapon-2 Shortsword').bonus).toBe(blowOf(rogue, 'Shortsword').bonus + 2);
    expect(blowOf(armed, 'Off-Hand Shortsword').magical).toBeUndefined();
  });

  it('has two alike in its two hands, and one of them left as the other is dropped', () => {
    const rogue = armedHero('rogue', '5.2.1', [{ of: 'quarterstaff', count: 1 }]);
    const [id, blow] = ['weapon-1/Shortsword', 'weapon-1 Shortsword'];
    const one = withGear(rogue, [id]);
    expect(otherBlowsOf(one).filter((name) => heldAs(name) === blow)).toEqual([]);
    const both = withGear(rogue, [id, id]);
    expect(blowsOf(both).filter((name) => name === blow)).toHaveLength(1);
    expect(otherBlowsOf(both).filter((name) => heldAs(name) === blow)).toEqual([`Off-Hand ${blow}`]);
    expect(blowOf(both, `Off-Hand ${blow}`).bonus).toBe(blowOf(both, blow).bonus);
    const { battle, me } = dueling(both, '5.2.1');
    me.grip = [blow, blow];
    expect(countLeft(battle, me, blow)).toBe(2);
    disarm(battle, me, me, 0, 0, { at: me.at, item: blow });
    expect(countLeft(battle, me, blow)).toBe(1);
    expect(me.grip).toEqual([blow]);
    expect(weaponsHeldBy(battle, me)).toContain(blow);
  });

  it('keeps the rest of what it does in its place, with the blow of the other hand among it once', () => {
    const rogue = armedHero('rogue', '5.2.1', [{ of: 'shortsword', count: 2 }], { level: 3 });
    const armed = withGear(rogue, ['weapon-2/Shortsword']);
    const others = ({ bonus = [] }: Creature): string[] =>
      bonus.filter((one) => !heldAs(one.name).endsWith('Shortsword')).map(({ name }) => name);
    expect(others(armed)).toEqual(others(rogue));
    expect(new Set((armed.bonus ?? []).map(({ name }) => name)).size).toBe(armed.bonus?.length);
  });

  it('strikes with both hands in one action where one of them nicks, whichever of its light weapons that is', () => {
    const rogue = armedHero('rogue', '5.2.1', [{ of: 'dagger', count: 1 }], { picks: { 'mastery.1': 'dagger' } });
    expect(severalOf(rogue)).toEqual([]);
    const [both] = severalOf(withGear(rogue, ['weapon-1/Dagger']));
    expect(both.steps.map(({ of }) => of)).toEqual([
      ['weapon-1 Dagger', 'Dagger'],
      ['Off-Hand weapon-1 Dagger', 'Off-Hand Dagger'],
    ]);
  });

  it('is what it was once more without it, and the same once it is taken up twice', () => {
    const plain = fighter();
    const armed = withGear(plain, [KEEN]);
    expect(armed.bare).toBe(plain);
    const { unenchanted } = armed;
    expect(unenchanted && blowOf(unenchanted, KEEN_BLOW)).toMatchObject({ bonus: blowOf(plain, 'Longsword').bonus });
    expect(unenchanted && blowOf(unenchanted, KEEN_BLOW).magical).toBeUndefined();
    const once = takenUp(plain, { name: KEEN_BLOW, of: 'Longsword', count: 1 }, '5.2.1');
    expect(takenUp(once, { name: KEEN_BLOW, of: 'Longsword', count: 1 }, '5.2.1')).toBe(once);
  });

  it('strikes with it as with a plain one while nobody is attuned to it, and does nothing else by it', () => {
    const plain = fighter();
    const armed = withGear(plain, [asOnlyWeapon('frost-brand/Longsword')]);
    const { name: _, ...like } = blowOf(plain, 'Longsword');
    expect(blowOf(armed, 'frost-brand Longsword')).toMatchObject(like);
    expect(armed.resists).toEqual(plain.resists);
    expect(armed.gear ?? []).toEqual([]);
  });
});

describe('one with no weapon of their own', () => {
  it.each(['5.1', '5.2.1'] as const)(
    'strikes as often with bare hands or a magic one it takes up, by %s',
    (edition) => {
      const strikes = (role: AdventurerRole, worn: string[], name: string): number => {
        const { battle, me } = dueling(withGear(armedHero(role, edition, [], { level: 5 }), worn, edition), edition);
        const order = { key: `action/blow/${name}`, targets: ['foe'] };
        let times = 0;
        while (times < 5 && doByHand(battle, me, order, rolls([15, 20]))) times++;
        return times;
      };
      expect(strikes('fighter', [], 'Unarmed Strike')).toBe(2);
      expect(strikes('fighter', [KEEN], KEEN_BLOW)).toBe(2);
      expect(strikes('monk', [KEEN], KEEN_BLOW)).toBe(2);
    }
  );

  it('strikes with none it takes up where it may attack so often with one certain weapon alone', () => {
    const pact: MultiAction = {
      ...{ kind: 'multi', name: 'Extra Attack', text: '', attackAction: true },
      steps: [{ times: 2, of: ['Pact Blade'] }],
    };
    const bound = { ...armedHero('fighter', '5.2.1', []), actions: [pact] };
    expect(severalOf(withGear(bound, [KEEN], '5.2.1'))).toEqual([pact]);
  });
});

describe('one of a stat block that has a magic weapon', () => {
  const knight = (): Creature =>
    dummy({
      actions: [
        { kind: 'multi', name: 'Multiattack', text: '', steps: [{ times: 2, of: ['Club'] }] },
        ...(dummy().actions ?? []),
      ],
    });

  it('strikes with it as with the one it has of its kind, as often, and with none it has none of', () => {
    const armed = withGear(knight(), ['weapon-2/Club', 'weapon-2/Longsword']);
    expect(blowsOf(armed)).toEqual(['weapon-2 Club', 'Club']);
    expect(blowOf(armed, 'weapon-2 Club').bonus).toBe(blowOf(knight(), 'Club').bonus + 2);
    expect(severalOf(armed)[0].steps[0].of).toEqual(['Club', 'weapon-2 Club']);
    expect(mayTakeUp(knight(), 'Longsword', '5.1')).toBe(false);
    expect(mayTakeUp(fighter(), 'Greataxe', '5.1')).toBe(true);
  });

  it('takes up what shoots only where what makes it magic does not have it strike from near', () => {
    const [club] = dummy().actions as AttackAction[];
    const archer = dummy({ actions: [{ ...club, name: 'Longbow', to: 'ranged' }] });
    const takes = [fighter(), archer].map((one) =>
      [false, true].map((isHandToHand) => mayTakeUp(one, 'Longbow', '5.1', isHandToHand))
    );
    expect(takes).toEqual([
      [true, false],
      [true, false],
    ]);
  });
});

describe('what somebody has in hand', () => {
  it('is told by the weapon it is ready with, till it has something else there', () => {
    const { battle, me } = dueling(withGear(fighter(), [KEEN]), '5.2.1');
    expect(weaponsOwned(battle, me)).toEqual([KEEN_BLOW, 'Longsword', 'Javelin']);
    expect(isInHand(me, KEEN_BLOW)).toBe(true);
    expect(isInHand(me, 'Longsword')).toBe(false);
    me.grip = ['Javelin'];
    expect(isInHand(me, KEEN_BLOW)).toBe(false);
    me.grip = undefined;
    me.ready = ['Longsword'];
    expect(isInHand(me, KEEN_BLOW)).toBe(false);
  });

  it('is all of it for one whose hands are not counted', () => {
    const { me } = dueling(withGear(dummy(), ['weapon-1/Club']), '5.1');
    expect(isInHand(me, 'weapon-1 Club')).toBe(true);
    expect((me.creature.actions?.[0] as AttackAction).name).toBe('weapon-1 Club');
  });
});
