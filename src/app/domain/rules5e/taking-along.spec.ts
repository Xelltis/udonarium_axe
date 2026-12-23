import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import type { Creature } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { walk } from '@axe/domain/rules5e/walking';
import { facing, handDoes, heroOf } from '@axe/testing/rules5e-adventurers';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { fighterIn, rolls } from '@axe/testing/rules5e-fights';

const WIND = 'Step of the Wind (Focus)';

/** A monk between a foe that strikes at whoever leaves it and a friend of its own, at the start of its turn. */
function fight(level = 10, friend: Partial<Creature> = {}): Battle {
  const { battle, me } = facing(heroOf('monk', level), '5.2.1', {}, friend);
  fighterIn(battle, 'friend').at = me.at + 21;
  beginTurn(battle, me, rolls());
  return battle;
}

const winds = (battle: Battle, draws: Draw): Beat[] => handDoes(battle, fighterIn(battle, 'me'), WIND, {}, draws);

/** Uses Step of the Wind for a point with the answers given, and has the monk go five spaces off. */
function goes(picks: string[], make: () => Battle = fight): { battle: Battle; beats: Beat[]; asked: number } {
  const { battle, asked } = askedThrough(make, winds, rolls(), picks);
  const me = fighterIn(battle, 'me');
  battle.asking = undefined;
  const way = [0, 1, 2, 3, 4, 5].map((step) => me.at - step);
  return { battle, beats: walk(battle, me, way, 60, rolls()), asked: asked.length };
}

const apart = (battle: Battle): number =>
  feetBetween(battle.ground.grid, fighterIn(battle, 'me'), fighterIn(battle, 'friend'));

describe('taking a friend along with Step of the Wind', () => {
  it('has the one picked go wherever the monk goes, and draws no blow for it', () => {
    const { battle, beats } = goes(['friend']);
    expect(apart(battle)).toBe(5);
    expect(beats.some((one) => one.is === 'attack')).toBe(false);
  });

  it('leaves that one where it is when the monk goes alone', () => {
    const { battle, asked } = goes(['pass']);
    expect(asked).toBeGreaterThan(0);
    expect(apart(battle)).toBeGreaterThan(20);
  });

  it('is over as the turn ends', () => {
    const { battle } = goes(['friend']);
    const friend: Fighter = fighterIn(battle, 'friend');
    endTurn(battle, fighterIn(battle, 'me'), rolls());
    expect(friend.effects.some(({ carried }) => carried)).toBe(false);
  });

  it('takes nobody larger than large, and nobody before level 10', () => {
    expect(goes([], () => fight(10, { size: 'huge' })).asked).toBe(0);
    expect(goes([], () => fight(9)).asked).toBe(0);
  });

  it('takes one that is badly hurt and hard pressed by itself, and nobody else', () => {
    const taken = (hp: number): boolean => {
      const battle = fight(10, { hp: 40 });
      const friend = fighterIn(battle, 'friend');
      friend.hp = hp;
      const foe = fighterIn(battle, 'foe');
      battle.fighters.push({ ...foe, id: 'foe2', at: friend.at + 1, effects: [], used: {} });
      winds(battle, rolls());
      return friend.effects.some(({ carried }) => carried);
    };
    expect([taken(10), taken(40)]).toEqual([true, false]);
  });
});
