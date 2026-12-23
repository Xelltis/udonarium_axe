import { castsOf, slotsOfLevelLeft } from '@axe/domain/rules5e/blows';
import { restLong } from '@axe/domain/rules5e/resting';
import { worthOfTrade } from '@axe/domain/rules5e/trades';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { usesOf } from '@axe/domain/rules5e/uses';
import { facing, handDoes, heroOf, offered } from '@axe/testing/rules5e-adventurers';
import { rolls } from '@axe/testing/rules5e-fights';

const FONT = 'Font of Inspiration';
const TO_SHAPE = 'Wild Resurgence (Wild Shape)';
const TO_SLOT = 'Wild Resurgence (Spell Slot)';
const MAGICIAN = 'Nature Magician';

describe('trading what one has for something else', () => {
  it('gives a bard a use of its inspiration back for a slot of a level chosen, taking no action', () => {
    const { battle, me } = facing(heroOf('bard', 5));
    expect(offered(battle, me, FONT)).toEqual([]);
    me.used['Bardic Inspiration'] = 2;
    expect(offered(battle, me, FONT).map(({ slot }) => slot)).toEqual([1, 2, 3]);
    const third = slotsOfLevelLeft(me, 3);
    const beats = handDoes(battle, me, FONT, {}, rolls(), ({ slot }) => slot === 3);
    expect(beats).toContainEqual({ is: 'regains', who: 'me', name: FONT, pool: 'Bardic Inspiration', count: 1 });
    expect(me.used['Bardic Inspiration']).toBe(1);
    expect(slotsOfLevelLeft(me, 3)).toBe(third - 1);
    expect(me.spent.action || me.spent.bonus || me.spent.slot).toBeFalsy();
  });

  it('is not there for a bard of the older rules, nor below level 5', () => {
    for (const [level, edition] of [
      [4, '5.2.1'],
      [20, '5.1'],
    ] as const) {
      const { battle, me } = facing(heroOf('bard', level, edition), edition);
      me.used['Bardic Inspiration'] = 1;
      expect(offered(battle, me, FONT)).toEqual([]);
    }
  });

  it('gives a druid a wild shape for a slot only with none left, once on each of its turns', () => {
    const { battle, me } = facing(heroOf('druid', 5));
    me.used['Wild Shape'] = 1;
    expect(offered(battle, me, TO_SHAPE)).toEqual([]);
    me.used['Wild Shape'] = 2;
    handDoes(battle, me, TO_SHAPE);
    expect(me.used['Wild Shape']).toBe(1);
    me.used['Wild Shape'] = 2;
    expect(offered(battle, me, TO_SHAPE)).toEqual([]);
    beginTurn(battle, me, rolls());
    expect(offered(battle, me, TO_SHAPE).length).toBeGreaterThan(0);
  });

  it('gives a druid a level 1 slot more than its own for a wild shape, once till its long rest', () => {
    const { battle, me } = facing(heroOf('druid', 5));
    const own = slotsOfLevelLeft(me, 1);
    handDoes(battle, me, TO_SLOT);
    expect(slotsOfLevelLeft(me, 1)).toBe(own + 1);
    expect(me.used['Wild Shape']).toBe(1);
    expect(offered(battle, me, TO_SLOT).some(({ isReady }) => isReady)).toBe(false);
    me.used['slot:1'] = (me.used['slot:1'] ?? 0) + own;
    expect(castsOf(battle, me, 'action').some(({ cast }) => cast?.slot === 1)).toBe(true);
    restLong(me, '5.2.1');
    expect(slotsOfLevelLeft(me, 1)).toBe(own);
  });

  it('turns as many wild shapes as are chosen into one slot of twice the level, at level 20', () => {
    const { battle, me } = facing(heroOf('druid', 20));
    me.used['Wild Shape'] = 1;
    expect(offered(battle, me, MAGICIAN).flatMap(({ slot, isReady }) => (isReady ? [slot] : []))).toEqual([2, 4, 6]);
    const sixth = slotsOfLevelLeft(me, 6);
    handDoes(battle, me, MAGICIAN, {}, rolls(), ({ slot }) => slot === 6);
    expect(slotsOfLevelLeft(me, 6)).toBe(sixth + 1);
    expect(me.used['Wild Shape']).toBe(4);
    expect(offered(battle, me, MAGICIAN).some(({ isReady }) => isReady)).toBe(false);
  });

  it('is worth it to one left to itself only for what it has none left of, by a low slot it has more of', () => {
    const { battle, me } = facing(heroOf('bard', 9));
    const worths = (): number[] =>
      usesOf(battle, me, 'bonus').flatMap(({ trade }) => (trade ? [worthOfTrade(me, trade)] : []));
    me.used['Bardic Inspiration'] = 1;
    expect(Math.max(...worths())).toBe(0);
    me.used['Bardic Inspiration'] = me.creature.bonus?.[0].perDay ?? 0;
    expect(worths()).toEqual([1, 0.5, 0, 0, 0]);
    me.used['slot:1'] = 3;
    expect(worths()[0]).toBe(0);
  });
});
