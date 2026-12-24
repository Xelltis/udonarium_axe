import { type Answer, type Asked, AskedNow, askingWith, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn, isHere } from '@axe/domain/rules5e/battle';
import { asideUsesOf, doAside, isOnAnotherPlane } from '@axe/domain/rules5e/casting-aside';
import { HAND_WALK, handUsesOf } from '@axe/domain/rules5e/hand';
import { comeHomeInTurn } from '@axe/domain/rules5e/homecoming';
import { withGear } from '@axe/domain/rules5e/magic-items';
import { type Creature, RULES_EDITIONS, type RulesEdition } from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { handDoes, heroOf, offered } from '@axe/testing/rules5e-adventurers';
import { battleOf, casterOf, dummy, rolls } from '@axe/testing/rules5e-fights';

const ROBE = 'robe-of-stars';
const COLS = 20;

/** Somebody with a robe of stars on, a friend and a foe beside them. */
function starred(edition: RulesEdition = '5.2.1', me: Creature = heroOf('wizard', 5, edition)) {
  const battle = battleOf(
    [
      ['me', withGear(me, [ROBE], edition), 4, 5],
      ['friend', dummy(), 3, 5],
      ['foe', dummy({ hp: 300 }), 5, 5],
    ],
    { edition }
  );
  const [one, friend, foe] = battle.fighters;
  battle.turn = one.id;
  return { battle, me: one, friend, foe };
}

const goes = (battle: Battle, me: Fighter): Beat[] =>
  handDoes(battle, me, ROBE, {}, rolls(), ({ way }) => way === 'astral');

describe('a robe of stars', () => {
  it.each(RULES_EDITIONS)('takes its wearer alone off to the Astral Plane with an action, by %s', (edition) => {
    const { battle, me, friend, foe } = starred(edition);
    expect(offered(battle, me, ROBE).map(({ way, isReady, left }) => [way, isReady, left])).toEqual([
      ['astral', true, undefined],
    ]);
    const beats = goes(battle, me);
    expect(beats).toContainEqual({ is: 'works', who: 'me', name: ROBE, wrought: { is: 'left', many: 0 } });
    expect([isHere(me), isOnAnotherPlane(me), me.spent.action]).toEqual([false, true, true]);
    expect([isHere(friend), isHere(foe)]).toEqual([true, true]);
    expect(me.used[ROBE]).toBeUndefined();
  });

  it('brings them back at the cost of an action as a turn of theirs begins, to the space they left', () => {
    const { battle, me, foe } = starred();
    goes(battle, me);
    endTurn(battle, me, rolls());
    foe.at = me.at;
    const beats = beginTurn(battle, me, rolls());
    expect(beats).toContainEqual({ is: 'works', who: 'me', name: ROBE, wrought: { is: 'returned' } });
    expect([isHere(me), me.spent.action, me.at === foe.at]).toEqual([true, true, false]);
    expect(handUsesOf(battle, me).find(({ key }) => key === HAND_WALK)?.isReady).not.toBe(false);
  });

  it('asks whoever goes by hand, who may stay there', () => {
    /** What they are asked, and where they are with that answered. */
    const settled = (answers: Answer[]): Asked | boolean => {
      const { battle, me } = starred();
      goes(battle, me);
      me.spent = freshTurn();
      battle.asking = askingWith(() => false, answers);
      try {
        comeHomeInTurn(battle, me, rolls());
        return isHere(me);
      } catch (thrown) {
        if (thrown instanceof AskedNow) return thrown.asked;
        throw thrown;
      }
    };
    const asked = settled([]) as Asked;
    expect(asked.about).toEqual({ is: 'comesHome', who: 'me', name: ROBE });
    expect(asked.options.map(({ id }) => id)).toEqual(['home']);
    expect(['home', PASS].map((pick) => settled([{ key: asked.key, pick }]))).toEqual([true, false]);
  });

  it('is what brings back whom it took and nobody else, and brings them back with no fight on', () => {
    const { battle, me } = starred();
    me.gone = true;
    me.effects.push({ name: 'gone', from: 'foe' });
    expect(asideUsesOf(battle, me)).toEqual([]);
    expect(comeHomeInTurn(battle, me, rolls())).toEqual([]);

    const other = starred();
    goes(other.battle, other.me);
    const [back, ...more] = asideUsesOf(other.battle, other.me);
    expect([back.way, more]).toEqual(['from-astral', []]);
    doAside(other.battle, other.me, { key: back.key }, rolls());
    expect([isHere(other.me), other.me.at]).toEqual([true, 5 * COLS + 4]);
  });

  it('leaves the spell for it to whoever chooses to spend it, and one left to itself does not', () => {
    const mage = casterOf({ 'plane-shift': 7 }, { hp: 100 });
    const { battle, me } = starred('5.2.1', mage);
    me.gone = true;
    me.effects.push({ name: 'gone', from: 'foe' });
    expect(comeHomeInTurn(battle, me, rolls())).toEqual([]);
    battle.asking = askingWith(() => false, []);
    expect(() => comeHomeInTurn(battle, me, rolls())).toThrow(AskedNow);
  });

  it('is come back by before a spell that would do so as well, by one left to itself', () => {
    const { battle, me } = starred('5.2.1', casterOf({ 'plane-shift': 7 }, { hp: 100 }));
    goes(battle, me);
    me.spent = freshTurn();
    const used = { ...me.used };
    const beats = comeHomeInTurn(battle, me, rolls());
    expect(beats).toContainEqual({ is: 'works', who: 'me', name: ROBE, wrought: { is: 'returned' } });
    expect(me.used).toEqual(used);
  });
});

describe('a spell that brings somebody back from another plane', () => {
  it('is broken off by nobody of those it left, who have their reaction still', () => {
    const come = (answers: Answer[]): { asked?: Asked; me: Fighter; foe: Fighter } => {
      const mage = casterOf({ 'plane-shift': 7 }, { hp: 100 });
      const battle = battleOf([
        ['me', mage, 4, 5],
        ['foe', casterOf({ counterspell: 3 }, { hp: 100 }), 5, 5],
      ]);
      const [me, foe] = battle.fighters;
      battle.turn = 'me';
      me.gone = true;
      me.effects.push({ name: 'gone', from: 'foe' });
      battle.asking = askingWith(() => false, answers);
      try {
        comeHomeInTurn(battle, me, rolls());
        return { me, foe };
      } catch (thrown) {
        if (thrown instanceof AskedNow) return { asked: thrown.asked, me, foe };
        throw thrown;
      }
    };
    const { key } = come([]).asked!;
    const { asked, me, foe } = come([{ key, pick: 'home' }]);
    expect(asked).toBeUndefined();
    expect([isHere(me), me.spent.action, foe.reacted]).toEqual([true, true, undefined]);
  });
});
