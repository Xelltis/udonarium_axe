import { singFor } from '@axe/domain/rules5e/song-of-rest';
import { facing, handDoes, heroOf, offered } from '@axe/testing/rules5e-adventurers';
import { rolls } from '@axe/testing/rules5e-fights';

describe('Words of Creation', () => {
  it('cast on two within 10 feet of each other, and on no two farther apart', () => {
    const kill = (far: number): (boolean | undefined)[] => {
      const { battle, me, foe, friend } = facing(heroOf('bard', 20), '5.2.1', { hp: 80 }, { hp: 80 });
      friend.side = 'foes';
      friend.at = foe.at + far;
      const [{ most }] = offered(battle, me, 'power-word-kill');
      expect(most).toBe(2);
      handDoes(battle, me, 'power-word-kill', { targets: ['foe', 'friend'] }, rolls());
      return [foe.dead, friend.dead];
    };
    expect(kill(2)).toEqual([true, true]);
    expect(() => kill(3)).toThrow();
  });
});

describe('Song of Rest', () => {
  const resting = (level: number, edition: '5.1' | '5.2.1' = '5.1') => {
    const { battle, me, friend } = facing(heroOf('bard', level, edition), edition);
    friend.hp = friend.maxHp - 10;
    return { battle, me, friend, sings: () => singFor(battle, [me, friend], friend, () => 0.99) };
  };

  it.each([
    [1, 0],
    [2, 6],
    [8, 6],
    [9, 8],
    [13, 10],
    [17, 12],
  ])('gives back one die more to one who spent hit dice, at level %i a d%i', (level, die) => {
    const { friend, sings } = resting(level);
    const before = friend.hp;
    expect(sings()?.sides ?? 0).toBe(die);
    expect(friend.hp - before).toBe(Math.min(10, die));
  });

  it('is heard neither by the deaf nor from one who is down, and is no part of the newer rules', () => {
    const deaf = resting(2);
    deaf.friend.effects.push({ name: 'blindness-deafness', from: 'foe', condition: 'deafened' });
    const down = resting(2);
    down.me.hp = 0;
    expect([deaf.sings(), down.sings(), resting(2, '5.2.1').sings()]).toEqual([null, null, null]);
  });

  it('is the best of several alone, and does nothing for one who misses nothing', () => {
    const { battle, me, friend } = resting(2);
    const other = { ...me, id: 'other', creature: heroOf('bard', 9, '5.1') };
    expect(singFor(battle, [me, other, friend], friend, () => 0)).toEqual({ sides: 8, faces: [1], plus: 0 });
    friend.hp = friend.maxHp;
    expect(singFor(battle, [me], friend, () => 0)).toBeNull();
  });
});
