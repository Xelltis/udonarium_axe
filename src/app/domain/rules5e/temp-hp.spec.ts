import { PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import { grant } from '@axe/domain/rules5e/harm';
import type { BoonGiven } from '@axe/domain/rules5e/rules-data';
import { shield } from '@axe/domain/rules5e/temp-hp';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

/** Temporary hit points that go as the spell that gives them does. */
const HEARTENED: BoonGiven = { heartens: 5, tempHpLent: true, until: 'spell' };

/** One of the party with so many temporary hit points, lent by a spell or its own. */
function having(tempHp: number, isLent = false): Battle {
  const battle = battleOf([
    ['me', dummy({ hp: 40 }), 5, 5],
    ['foe', dummy({ hp: 40 }), 9, 5],
  ]);
  const me = fighterIn(battle, 'me');
  me.tempHp = tempHp;
  if (isLent) me.effects.push({ name: 'heroism', from: 'me', boon: HEARTENED, shielded: tempHp });
  return battle;
}

/** What one asked with the picks in turn ends up with, once it is given so many more. */
function given(make: () => Battle, amount: number, isLent: boolean, picks: readonly string[] = []) {
  const doing = (battle: Battle): Beat[] =>
    shield(battle, fighterIn(battle, 'me'), amount, { name: 'false-life', isLent });
  const { asked, battle } = askedThrough(make, doing, rolls(), picks);
  return { asked, me: fighterIn(battle, 'me'), battle };
}

describe('temporary hit points given to one that has some', () => {
  it('are never added to those, the more of the two being kept with nothing asked where they are alike', () => {
    expect([given(() => having(4), 9, false), given(() => having(9), 4, false)].map(({ me }) => me.tempHp)).toEqual([
      9, 9,
    ]);
    expect(given(() => having(4), 9, false).asked).toEqual([]);
    expect(given(() => having(0), 3, false).me.tempHp).toBe(3);
  });

  it('are asked about where those one has are lost with a spell and the new ones are not', () => {
    const lent = () => having(8, true);
    const { asked, me } = given(lent, 5, false, ['gains']);
    expect(asked.map(({ who, about }) => [who, about.is, about.total, about.left])).toEqual([['me', 'tempHp', 5, 8]]);
    expect(me.tempHp).toBe(5);
    dropEffects(me, ({ name }) => name === 'heroism');
    expect(me.tempHp).toBe(5);

    const kept = given(lent, 5, false, [PASS]).me;
    expect(kept.tempHp).toBe(8);
    dropEffects(kept, ({ name }) => name === 'heroism');
    expect(kept.tempHp).toBe(0);
  });

  it('are asked about where only the new ones are lost with a spell, more of them or not', () => {
    expect([given(() => having(4), 9, true, [PASS]), given(() => having(4), 9, true, ['gains'])]).toMatchObject([
      { asked: [{ about: { is: 'tempHp' } }], me: { tempHp: 4 } },
      { me: { tempHp: 9 } },
    ]);
  });

  it('are the more of the two for one left to itself, and those that stay of as many', () => {
    const alone = (tempHp: number, isLent: boolean, amount: number, isNewLent: boolean) => {
      const battle = having(tempHp, isLent);
      const beats = shield(battle, fighterIn(battle, 'me'), amount, { name: 'x', isLent: isNewLent });
      return beats.length > 0;
    };
    expect([alone(8, true, 5, false), alone(5, true, 8, false), alone(5, true, 5, false)]).toEqual([false, true, true]);
    expect([alone(5, false, 5, true), alone(5, false, 8, true)]).toEqual([false, true]);
  });

  it('come again from the same spell each turn with nothing asked, up to what it gives', () => {
    const { asked, battle } = askedThrough(
      () => having(2, true),
      (one, draw) => beginTurn(one, fighterIn(one, 'me'), draw),
      rolls()
    );
    expect(asked).toEqual([]);
    expect(fighterIn(battle, 'me')).toMatchObject({ tempHp: 5 });
    dropEffects(fighterIn(battle, 'me'), ({ name }) => name === 'heroism');
    expect(fighterIn(battle, 'me').tempHp).toBe(0);
  });

  it('are asked about as a spell gives them with what else it does', () => {
    const doing = (battle: Battle, draw: Parameters<typeof grant>[4]): Beat[] =>
      grant(battle, fighterIn(battle, 'me'), { tempHp: '1d4+4' }, { name: 'false-life', by: 'me', turns: 600 }, draw);
    const { asked, battle } = askedThrough(() => having(9, true), doing, rolls([1, 4]), ['gains']);
    expect(asked[0].about).toMatchObject({ is: 'tempHp', name: 'false-life', total: 5, left: 9 });
    expect(fighterIn(battle, 'me').tempHp).toBe(5);
  });

  it('are none for one that gains none', () => {
    const battle = having(0);
    const me = fighterIn(battle, 'me');
    me.effects.push({ name: 'x', from: 'foe', boon: { unshielded: true } });
    expect([shield(battle, me, 5, { name: 'x' }), me.tempHp]).toEqual([[], 0]);
  });
});
