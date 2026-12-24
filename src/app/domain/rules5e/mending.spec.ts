import type { Battle, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import type { Creature, SmallAction } from '@axe/domain/rules5e/rules-data';
import { usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const HEALS: SmallAction = { kind: 'heal', name: 'Mend', text: '', dice: '10' };
const GIVES: SmallAction = { kind: 'gives', name: 'Hearten', text: '', range: 30, gives: { ac: 2 } };

interface Told {
  readonly battle: Battle;
  readonly me: Fighter;
  readonly friend: Fighter;
}

/** Somebody that has the one action given, with a friend so many cells off; both have 10 hit points of 100. */
function withFriend(action: SmallAction, away = 1, friend: Partial<Creature> = {}): Told {
  const battle = battleOf([
    ['me', dummy({ hp: 100, actions: [action], speed: { walk: 0 } }), 5, 5],
    ['friend', dummy({ hp: 100, ...friend }), 5 + away, 5],
    ['foe', dummy(), 5, 8],
  ]);
  const [me, other] = ['me', 'friend'].map((id) => fighterIn(battle, id));
  me.hp = other.hp = 10;
  return { battle, me, friend: other };
}

const lay = (condition: 'blinded' | 'deafened' | 'invisible'): EffectOn => ({ name: 'x', from: 'foe', condition });

/** Whom the action is given to by hand, of the two; and whom the one that acts by itself gives it to, both at 10. */
function givenTo({ battle, me }: Told): { byHand: string[]; byItself: string | undefined } {
  const byHand = ['me', 'friend'].filter((id) => {
    const key = handUsesOf(battle, me).find(({ name }) => name === me.creature.actions![0].name)!.key;
    const done = doByHand(battle, me, { key, targets: [id] }, rolls());
    me.spent.action = false;
    for (const one of battle.fighters) one.effects = one.effects.filter(({ name }) => name === 'x');
    if (done) for (const one of battle.fighters.slice(0, 2)) one.hp = 10;
    return done !== null;
  });
  return { byHand, byItself: byItself({ battle, me }) };
}

/** Whom the one that acts by itself gives the action to, the two hurt as they are. */
function byItself({ battle, me }: Pick<Told, 'battle' | 'me'>): string | undefined {
  return bestAim(battle, me, usesOf(battle, me, 'action')[0], temperOf(me)).aim.targets?.[0];
}

describe('whom a healing is for', () => {
  it('is anybody a touch reaches, itself among them, where nothing more is told', () => {
    const told = withFriend(HEALS);
    expect(givenTo(told).byHand).toEqual(['me', 'friend']);
    expect(givenTo(withFriend(HEALS, 2)).byHand).toEqual(['me']);
    expect(givenTo(withFriend({ ...HEALS, range: 10 }, 2)).byHand).toEqual(['me', 'friend']);
  });

  it('is somebody else alone, for a touch that heals others', () => {
    expect(givenTo(withFriend({ ...HEALS, on: 'others' }))).toEqual({ byHand: ['friend'], byItself: 'friend' });
    expect(givenTo(withFriend({ ...HEALS, on: 'others' }, 2))).toEqual({ byHand: [], byItself: undefined });
  });

  it('is itself alone, for what heals only the one that does it', () => {
    const told = withFriend({ ...HEALS, on: 'self' });
    told.me.hp = 60;
    expect(byItself(told)).toBeUndefined();
    told.me.hp = 40;
    expect(byItself(told)).toBe('me');
  });

  it('is nobody of a kind it does nothing for', () => {
    const told = withFriend({ ...HEALS, spares: ['undead'], on: 'others' }, 1, { type: 'undead' });
    expect(givenTo(told)).toEqual({ byHand: [], byItself: undefined });
  });

  it('is somebody it sees, where it has to see whom it heals', () => {
    const told = withFriend({ ...HEALS, sighted: true, on: 'others' });
    expect(givenTo(told)).toEqual({ byHand: ['friend'], byItself: 'friend' });
    told.friend.effects.push(lay('invisible'));
    expect(givenTo(told)).toEqual({ byHand: [], byItself: undefined });
  });

  it('divides so much among those of its side it is for, and turns on nobody who has half already', () => {
    const shared = (type: Creature['type'], hp = 10): number[] | null => {
      const { battle, me, friend } = withFriend(
        { ...HEALS, dice: '60', range: 30, upToHalf: true, shared: true, spares: ['undead'] },
        3,
        { type }
      );
      friend.hp = hp;
      const { key } = handUsesOf(battle, me).find(({ name }) => name === HEALS.name)!;
      return doByHand(battle, me, { key, targets: ['me', 'friend'] }, rolls()) && [me.hp, friend.hp];
    };
    expect([shared('humanoid'), shared('undead'), shared('humanoid', 50)]).toEqual([[50, 30], null, null]);
  });
});

describe('whom a gift is for', () => {
  it('is anybody in its range that heeds it as it has to', () => {
    const told = withFriend({ ...GIVES, heeds: 'hear', on: 'others' }, 3);
    expect(givenTo(told).byHand).toEqual(['friend']);
    told.friend.effects.push(lay('deafened'));
    expect(givenTo(told)).toEqual({ byHand: [], byItself: undefined });
  });
});
