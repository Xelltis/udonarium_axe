import type { Fighter } from '@axe/domain/rules5e/battle';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { heal } from '@axe/domain/rules5e/harm';
import { healableTo, seal, sealedOf, unseal } from '@axe/domain/rules5e/kept-wounds';
import { LAY_ON_HANDS_POOL } from '@axe/domain/rules5e/roles/paladin';
import { singFor } from '@axe/domain/rules5e/song-of-rest';
import { heroOf } from '@axe/testing/rules5e-adventurers';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const cut = (): Fighter => {
  const one = fighterIn(battleOf([['me', dummy({ hp: 50 }), 5, 5]]), 'me');
  one.hp = 20;
  one.effects.push({ name: 'bless', from: 'friend', boon: { rolls: '+1d4' } });
  return one;
};
const sealed = ({ effects }: Fighter): (number | undefined)[] => effects.map(({ boon }) => boon?.sealed);

describe('wounds that only a rest closes', () => {
  it('add up for each weapon in each hand, and are none where nothing was dealt', () => {
    const one = cut();
    seal(one, 0, { name: 'cuts', by: 'foe' });
    expect(sealed(one)).toEqual([undefined]);
    seal(one, 4, { name: 'cuts', by: 'foe' });
    seal(one, 3, { name: 'cuts', by: 'foe' });
    seal(one, 2, { name: 'cuts', by: 'foe-2' });
    seal(one, 1, { name: 'bites', by: 'foe' });
    expect(sealed(one)).toEqual([undefined, 7, 2, 1]);
    expect([sealedOf(one), healableTo(one)]).toEqual([10, 40]);
  });

  it('are given back one after another by as many hit points as are regained, and nothing else with them', () => {
    const one = cut();
    seal(one, 4, { name: 'cuts', by: 'foe' });
    seal(one, 5, { name: 'cuts', by: 'foe-2' });
    unseal(one, 6);
    expect(sealed(one)).toEqual([undefined, 3]);
    unseal(one, 3);
    expect(one.effects.map(({ name }) => name)).toEqual(['bless']);
  });

  it('take nothing from one who has all the hit points it may have by now', () => {
    const battle = battleOf([['me', dummy({ hp: 20 }), 5, 5]]);
    const one = fighterIn(battle, 'me');
    seal(one, 5, { name: 'cuts', by: 'foe' });
    heal(battle, one, 5, 'heal');
    expect(one.hp).toBe(20);
  });

  it('are given back by the song of one they rest with', () => {
    const battle = battleOf(
      [
        ['me', heroOf('bard', 2, '5.1', {}), 5, 5],
        ['friend', dummy({ hp: 50 }), 6, 5],
      ],
      { edition: '5.1' }
    );
    const friend = fighterIn(battle, 'friend');
    friend.hp = 30;
    seal(friend, 9, { name: 'cuts', by: 'foe' });
    expect(singFor(battle, battle.fighters, friend, rolls([5, 6]))).not.toBeNull();
    expect([friend.hp, sealedOf(friend)]).toEqual([35, 4]);
  });

  it('are left out of what is given by the laying on of hands where nobody says how much', () => {
    const paladin = heroOf('paladin', 5, '5.2.1', { people: 'dwarf' });
    const battle = battleOf([
      ['me', paladin, 5, 5],
      ['friend', dummy({ hp: 50 }), 6, 5],
    ]);
    const [me, friend] = ['me', 'friend'].map((id) => fighterIn(battle, id));
    friend.hp = 40;
    seal(friend, 4, { name: 'cuts', by: 'foe' });
    const use = handUsesOf(battle, me).find(({ name }) => name === 'Lay on Hands')!;
    doByHand(battle, me, { key: use.key, targets: ['friend'] }, rolls());
    expect([friend.hp, me.used[LAY_ON_HANDS_POOL]]).toEqual([46, 6]);
  });
});
