import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { strike } from '@axe/domain/rules5e/blows';
import { cellsToPutAt } from '@axe/domain/rules5e/hand';
import type { AttackAction, SmallAction } from '@axe/domain/rules5e/rules-data';
import { doPlain } from '@axe/domain/rules5e/uses';
import { facing, handDoes, offered } from '@axe/testing/rules5e-adventurers';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const MAUL: AttackAction = {
  kind: 'attack',
  name: 'Maul',
  text: '',
  to: 'melee',
  bonus: 5,
  reach: 5,
  hit: { damage: [{ dice: '1', type: 'bludgeoning' }], push: 15 },
};
const AFTER: SmallAction = {
  kind: 'goes',
  name: 'After It',
  text: '',
  free: true,
  opened: true,
  goes: { move: 0.5, toward: 'struck' },
};
const BRUTE = dummy({
  actions: [MAUL],
  bonus: [AFTER],
  traits: [{ name: 'Brute', text: '', onCrit: AFTER.name }],
});

/** The brute strikes a foe in the turn of that, on whom its maul comes down with the face given. */
function strikesOffTurn(face: number, picks: readonly string[], hp = 10) {
  return askedThrough(
    () => {
      const { battle, me, foe } = facing(BRUTE);
      battle.turn = foe.id;
      me.hp = hp;
      return battle;
    },
    (battle, draw) => strike(battle, fighterIn(battle, 'me'), MAUL, fighterIn(battle, 'foe'), draw),
    rolls([face, 20]),
    picks
  );
}

describe('what may be done right after something else', () => {
  it('goes straight toward the one struck and nobody else', () => {
    const { battle, me, foe } = facing(BRUTE);
    strike(battle, me, MAUL, foe, rolls([20, 20]));
    const [use] = offered(battle, me, 'After It');
    expect(cellsToPutAt(battle, me, use.key)).toEqual([106, 107, 108]);
    handDoes(battle, me, 'After It', { at: 108 });
    expect([me.at, foe.at]).toEqual([108, 109]);
  });

  it('is asked for at once in the turn of another, and goes where it is picked to and no farther', () => {
    const went = strikesOffTurn(20, ['107']);
    expect(went.asked).toHaveLength(1);
    expect(went.asked[0].about).toEqual({ is: 'goesOff', who: 'me', name: 'After It' });
    expect(went.asked[0].options.map(({ cell }) => cell)).toEqual([106, 107, 108]);
    expect(fighterIn(went.battle, 'me')).toMatchObject({ at: 107, spent: { opened: undefined } });
    expect(went.done.map(({ is }) => is).slice(-2)).toEqual(['use', 'walk']);
    expect(strikesOffTurn(19, []).asked).toEqual([]);
    const stays = strikesOffTurn(20, []);
    expect(fighterIn(stays.battle, 'me').at).toBe(105);
    expect(fighterIn(stays.battle, 'me').spent.opened).toBeUndefined();
    expect(strikesOffTurn(20, [], 0).asked).toEqual([]);
    expect(stays.done.at(-1)?.is).not.toBe('use');
  });

  it('is nothing one left to itself does in the turn of another, but to get away', () => {
    const goes = (away: boolean): number => {
      const going = away ? { move: 0.5, away } : { move: 0.5 };
      const { battle, me, foe } = facing({ ...BRUTE, bonus: [{ ...AFTER, goes: going }] });
      battle.turn = foe.id;
      strike(battle, me, MAUL, foe, rolls([20, 20]));
      return feetBetween(battle.ground.grid, me, { at: 106, span: 1 });
    };
    expect(goes(false)).toBe(5);
    expect(goes(true)).toBe(20);
  });

  it('is there no more once anything else is done, by the rules for anybody too', () => {
    const { battle, me, foe } = facing(BRUTE);
    strike(battle, me, MAUL, foe, rolls([20, 20]));
    expect(offered(battle, me, 'After It')).toHaveLength(1);
    doPlain(battle, me, 'dash', 'action', rolls());
    expect(offered(battle, me, 'After It')).toEqual([]);
  });
});
