import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { hurt } from '@axe/domain/rules5e/harm';
import { namesIn, namesKeptBy, writeName } from '@axe/domain/rules5e/protectors';
import type { Creature } from '@axe/domain/rules5e/rules-data';
import { warlockWith } from '@axe/testing/rules5e-adventurers';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const NAME = 'Gift of the Protectors';

/** A warlock with room in its book for as many names, some friends of so many hit points, and a foe. */
function kept(most: number, friends: readonly number[]): { battle: Battle; me: Fighter } {
  const warlock = warlockWith(NAME, 9);
  const traits = warlock.traits!.map((one) => (one.name === NAME ? { ...one, keepsNamed: most } : one));
  const me: Creature = { ...warlock, hp: 500, traits };
  const battle = battleOf([
    ['me', me, 0, 0],
    ...friends.map((hp, at) => [`friend-${at}`, dummy({ hp }), at + 1, 0] as [string, Creature, number, number]),
    ['foe', dummy({ hp: 5 }), 0, 5],
  ]);
  return { battle, me: fighterIn(battle, 'me') };
}

const fells = (battle: Battle, id: string, amount: number): number => {
  const one = fighterIn(battle, id);
  hurt(battle, one, [{ amount, type: 'fire' }], { by: 'foe', name: 'Fire' }, rolls());
  return one.hp;
};

describe('Gift of the Protectors', () => {
  it('has room for as many names as the charisma modifier of the warlock', () => {
    const { creature } = fighterIn(battleOf([['me', warlockWith(NAME, 9), 0, 0]]), 'me');
    expect(namesKeptBy(fighterIn(battleOf([['me', creature, 0, 0]]), 'me'))!.most).toBe(
      Math.floor((creature.scores[5] - 10) / 2)
    );
    expect(namesKeptBy(fighterIn(battleOf([['me', dummy(), 0, 0]]), 'me'))).toBeUndefined();
  });

  it('holds those of the party that take the least to bring down till it is said whom it holds', () => {
    const { battle, me } = kept(2, [30, 10, 20]);
    expect(namesIn(battle, me)).toEqual(['friend-1', 'friend-2']);
    expect(writeName(battle, me, 'friend-0')).toBe(false);
    expect(writeName(battle, me, 'friend-1')).toBe(true);
    expect(writeName(battle, me, 'friend-0')).toBe(true);
    expect(namesIn(battle, me)).toEqual(['friend-2', 'friend-0']);
    expect(writeName(battle, me, 'friend-2')).toBe(true);
    expect(writeName(battle, me, 'foe')).toBe(false);
    expect(namesIn(battle, me)).toEqual(['friend-0']);
  });

  it('keeps one of those in it on their feet with a hit point, once between two long rests', () => {
    const { battle, me } = kept(2, [30, 10, 20]);
    expect(fells(battle, 'friend-1', 12)).toBe(1);
    expect(me.used[NAME]).toBe(1);
    expect(fells(battle, 'friend-2', 22)).toBe(0);
  });

  it('does nothing for one whose name is not in it, one killed outright, or by one who is dead', () => {
    const { battle, me } = kept(1, [30, 10]);
    expect(fells(battle, 'friend-0', 35)).toBe(0);
    expect(fells(battle, 'friend-1', 20)).toBe(0);
    expect(me.used[NAME]).toBeUndefined();
    const other = kept(1, [30, 10]);
    other.me.dead = true;
    expect(fells(other.battle, 'friend-1', 12)).toBe(0);
  });
});
