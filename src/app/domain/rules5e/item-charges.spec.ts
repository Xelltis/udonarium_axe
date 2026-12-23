import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import {
  breakItem,
  dawnsIn,
  drawMinutes,
  gearOn,
  isNightAt,
  outlastingRest,
  refill,
  rollForLast,
  spareCharges,
  spentOf,
  stateAfter,
  stateGiven,
  stateTaken,
  storeAfter,
  type StoreState,
  tillDusk,
  turnsLeftIn,
} from '@axe/domain/rules5e/item-charges';
import type { ItemStore } from '@axe/domain/rules5e/item-stores';
import { storeNamed, withGear } from '@axe/domain/rules5e/magic-items';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { usesOf } from '@axe/domain/rules5e/uses';
import { handDoes, heroOf, offered } from '@axe/testing/rules5e-adventurers';
import { battleOf, dummy, rolls } from '@axe/testing/rules5e-fights';

const HOUR = 3600;
const DAY = 24 * HOUR;
const NEVER_ROLLS: Draw = () => {
  throw new Error('nothing is to be rolled');
};

/** Somebody with one magic thing on, and a foe beside them. */
function wearing(id: string, edition: RulesEdition = '5.2.1'): { battle: Battle; me: Fighter } {
  const battle = battleOf(
    [
      ['me', withGear(heroOf('wizard', 9, edition), [id], edition), 4, 5],
      ['foe', dummy({ hp: 300 }), 5, 5],
    ],
    { edition }
  );
  return { battle, me: battle.fighters[0] };
}

const span = (from: number, hours: number) => ({ from, to: from + hours * HOUR });

describe('the hours of the day things fill by', () => {
  it('are six in the morning and six at night', () => {
    expect([0, 5.99, 6, 17.99, 18, 24, 30].map((hour) => isNightAt(hour * HOUR))).toEqual([
      true,
      true,
      false,
      false,
      true,
      true,
      false,
    ]);
    expect([0, 12, 18, 23].map((hour) => tillDusk(hour * HOUR) / HOUR)).toEqual([18, 6, 24, 19]);
  });

  it('come round once each day, that one ends at among them and that one begins at not', () => {
    const cases: [from: number, hours: number, dawns: number][] = [
      [0, 5, 0],
      [0, 6, 1],
      [6, 23, 0],
      [6, 24, 1],
      [7, 100, 4],
      [7, 0, 0],
    ];
    for (const [from, hours, dawns] of cases) expect(dawnsIn(span(from * HOUR, hours)), `${from}+${hours}`).toBe(dawns);
  });
});

describe('a store of something magic', () => {
  const after = (
    store: ItemStore,
    state: StoreState,
    hours: number,
    { from = 0, inUse = [], draw = NEVER_ROLLS }: { from?: number; inUse?: number[]; draw?: Draw } = {}
  ): StoreState =>
    storeAfter(
      store,
      state,
      span(from * HOUR, hours),
      inUse.map((one) => one * HOUR),
      draw
    );

  it.each([
    ['dawn', 6],
    ['dusk', 18],
    ['midnight', 24],
  ] as const)('that fills at %s does so then and not before, by its dice each time', (back, at) => {
    const store: ItemStore = { most: 7, back, dice: '1d6+1' };
    expect(after(store, { used: 5 }, at - 1, { from: 0 })).toEqual({ used: 5 });
    expect(after(store, { used: 5 }, 1, { from: at - 1, draw: rolls([2, 6]) })).toEqual({ used: 2 });
    expect(after(store, { used: 7 }, 25, { from: at - 1, draw: rolls([1, 6], [2, 6]) })).toEqual({ used: 2 });
    expect(after(store, { used: 2 }, 1, { from: at - 1, draw: rolls([6, 6]) })).toEqual({ used: 0 });
    expect(after({ most: 3, back }, { used: 3 }, 1, { from: at - 1 })).toEqual({ used: 0 });
    expect(after(store, { used: 0 }, 48)).toEqual({ used: 0 });
  });

  it('that fills hours after each use of it counts them for each by itself', () => {
    const store: ItemStore = { most: 3, back: 'hours', hours: '24' };
    const once = after(store, { used: 1 }, 10);
    expect(once).toEqual({ used: 1, waits: [14 * HOUR] });
    const twice = after(store, { ...once, used: 2 }, 13);
    expect(twice).toEqual({ used: 2, waits: [HOUR, 11 * HOUR] });
    expect(after(store, twice, 1)).toEqual({ used: 1, waits: [10 * HOUR] });
    expect(after(store, twice, 11)).toEqual({ used: 0 });
  });

  it('throws for those hours but once, as they begin to count', () => {
    const store: ItemStore = { most: 1, back: 'hours', hours: '1d12' };
    const begun = after(store, { used: 1 }, 2, { draw: rolls([5, 12]) });
    expect(begun).toEqual({ used: 1, waits: [3 * HOUR] });
    expect(after(store, begun, 3)).toEqual({ used: 0 });
  });

  it('counts them from when what came of it is over, where its book has it so', () => {
    const store: ItemStore = { most: 1, back: 'hours', hours: '2', from: 'end' };
    expect(after(store, { used: 1 }, 1, { inUse: [1] })).toEqual({ used: 1 });
    expect(after(store, { used: 1 }, 2, { inUse: [1] })).toEqual({ used: 1, waits: [HOUR] });
    expect(after(store, { used: 1 }, 3, { inUse: [1] })).toEqual({ used: 0 });
  });

  it('counts them for each of several uses from when that one is over, and not the last of them', () => {
    const store: ItemStore = { most: 2, back: 'hours', hours: '10', from: 'end' };
    expect(after(store, { used: 2 }, 2, { inUse: [5] })).toEqual({ used: 2, waits: [8 * HOUR] });
    expect(after(store, { used: 2 }, 6, { inUse: [5, 1] })).toEqual({ used: 2, waits: [5 * HOUR, 9 * HOUR] });
    expect(after(store, { used: 2, waits: [8 * HOUR] }, 8, { inUse: [3] })).toEqual({ used: 1, waits: [5 * HOUR] });
  });

  it('fills one at a time, those in between kept count of, for as long as any is left in it', () => {
    const store: ItemStore = { most: 20, back: 'steady', each: HOUR, hitPoints: true };
    expect(after(store, { used: 5 }, 2.5)).toEqual({ used: 3, unused: HOUR / 2 });
    expect(after(store, { used: 3, unused: HOUR / 2 }, 0.5)).toEqual({ used: 2, unused: 0 });
    expect(after(store, { used: 5 }, 9)).toEqual({ used: 0 });
    expect(after(store, { used: 20 }, 90)).toEqual({ used: 20 });
  });

  it('counts them for all of it at once, from when nothing is left in it, where its book has it so', () => {
    const store: ItemStore = { most: 3, back: 'hours', hours: '24', from: 'empty' };
    expect(after(store, { used: 2 }, 200)).toEqual({ used: 2 });
    expect(after(store, { used: 3 }, 23)).toEqual({ used: 3, waits: [HOUR] });
    expect(after(store, { used: 3, waits: [HOUR] }, 1)).toEqual({ used: 0 });
  });

  it('fills for each so many hours it lies idle, those in between kept count of', () => {
    const store: ItemStore = { most: 240, back: 'idle', hours: '12', dice: '120', minutes: true };
    const later = after(store, { used: 200 }, 10, { inUse: [2] });
    expect(later).toEqual({ used: 200, unused: 8 * HOUR });
    expect(after(store, later, 5)).toEqual({ used: 80, unused: HOUR });
    expect(after(store, later, 40)).toEqual({ used: 0 });
    expect(after(store, { used: 0 }, 40)).toEqual({ used: 0 });
  });

  it('is left to the rests of whoever wears it, or as it is, where no clock fills it', () => {
    for (const back of ['shortRest', 'longRest', 'never'] as const) {
      expect(after({ most: 1, back }, { used: 1 }, 900)).toEqual({ used: 1 });
    }
  });
});

describe('what somebody has on them filling as time goes by', () => {
  it('has the charges back it regains at dawn, and says how many', () => {
    const { battle, me } = wearing('wand-of-fireballs');
    me.used['wand-of-fireballs'] = 6;
    expect(refill(battle, span(0, 5), NEVER_ROLLS)).toEqual([]);
    expect(refill(battle, span(5 * HOUR, 1), rolls([3, 6]))).toEqual([
      { is: 'refills', who: 'me', name: 'wand-of-fireballs', of: 'charges', count: 4, left: 5 },
    ]);
    expect(me.used).toEqual({ 'wand-of-fireballs': 2 });
    refill(battle, span(5 * HOUR, 1), rolls([6, 6]));
    expect(Object.keys(me.used)).toEqual([]);
  });

  it('waits for as long as what came of it goes on, and keeps the hours that are left', () => {
    const { battle, me } = wearing('wings-of-flying');
    handDoes(battle, me, 'wings-of-flying');
    refill(battle, span(0, 1), NEVER_ROLLS);
    expect([me.used['wings-of-flying'], me.stores]).toEqual([1, undefined]);
    me.effects = [];
    refill(battle, span(0, 1), rolls([4, 12]));
    expect(me.stores).toEqual({ 'wings-of-flying': { waits: [3 * HOUR] } });
    refill(battle, span(0, 3), NEVER_ROLLS);
    expect([me.used['wings-of-flying'], me.stores]).toEqual([undefined, undefined]);
  });

  it('is counted for what they wear alone, or for what they are told to have on', () => {
    const { battle, me } = wearing('wand-of-web');
    me.used = { 'wand-of-web': 7, 'wand-of-fireballs': 7 };
    refill(battle, span(0, DAY / HOUR), rolls([6, 6], [6, 6]), () => ['wand-of-fireballs']);
    expect(me.used).toEqual({ 'wand-of-web': 7 });
    expect(gearOn(me)).toEqual(['wand-of-web']);
  });
});

describe('what goes with a magic thing from hand to hand', () => {
  it('is how much is spent of it and how that comes back, but for what is of whoever wore it', () => {
    const { me } = wearing('wings-of-flying');
    me.used = { 'wings-of-flying': 1, other: 2 };
    me.stores = { 'wings-of-flying': { waits: [HOUR] } };
    const state = stateTaken(me, 'wings-of-flying', '5.2.1');
    expect(state).toEqual({ 'wings-of-flying': { used: 1, waits: [HOUR] } });
    expect([me.used, me.stores]).toEqual([{ other: 2 }, undefined]);
    expect(stateTaken(me, 'wings-of-flying', '5.2.1')).toBeUndefined();

    const { me: other } = wearing('wings-of-flying');
    stateGiven(other, 'wings-of-flying', '5.2.1', state);
    expect([other.used, other.stores]).toEqual([{ 'wings-of-flying': 1 }, { 'wings-of-flying': { waits: [HOUR] } }]);
    stateGiven(other, 'wings-of-flying', '5.2.1');
    expect([other.used, other.stores]).toEqual([{}, undefined]);

    me.used = { 'boots-of-speed': 4 };
    expect([stateTaken(me, 'boots-of-speed', '5.2.1'), me.used]).toEqual([undefined, { 'boots-of-speed': 4 }]);
    stateGiven(me, 'boots-of-speed', '5.2.1');
    expect(me.used).toEqual({ 'boots-of-speed': 4 });
  });

  it('fills in the pouch as well, till there is nothing to tell of it', () => {
    const state = { 'wand-of-web': { used: 7 }, gone: { used: 1 } };
    expect(stateAfter('wand-of-web', '5.2.1', state, span(0, 6), rolls([1, 6]))).toEqual({
      'wand-of-web': { used: 5 },
    });
    expect(stateAfter('wand-of-web', '5.2.1', state, span(0, 30), rolls([6, 6]))).toBeUndefined();
    expect([spentOf(undefined), spentOf({ a: { used: 2 }, b: { used: 3 } })]).toEqual([0, 5]);
  });

  it('is what a long rest does not give back', () => {
    const used = { 'wand-of-web': 3, 'boots-of-speed': 2, 'wings-of-flying': 1, rage: 2 };
    expect(outlastingRest(used, '5.2.1')).toEqual({ 'wand-of-web': 3, 'wings-of-flying': 1 });
  });
});

describe('what goes on for minutes out of a store', () => {
  it('takes them one by one, each begun counting as one', () => {
    const { me } = wearing('boots-of-speed');
    me.used['boots-of-speed'] = 1;
    expect(turnsLeftIn(me, 'boots-of-speed', '5.2.1')).toBe(100);
    drawMinutes(me, 'boots-of-speed', 100, '5.2.1');
    expect(me.used['boots-of-speed']).toBe(1);
    drawMinutes(me, 'boots-of-speed', 91, '5.2.1');
    expect(me.used['boots-of-speed']).toBe(1);
    drawMinutes(me, 'boots-of-speed', 90, '5.2.1');
    expect([me.used['boots-of-speed'], turnsLeftIn(me, 'boots-of-speed', '5.2.1')]).toEqual([2, 90]);
  });

  it('is asked of nothing that is not counted so', () => {
    const { me } = wearing('wings-of-flying');
    drawMinutes(me, 'wings-of-flying', 5, '5.2.1');
    expect([me.used, turnsLeftIn(me, 'wings-of-flying', '5.2.1')]).toEqual([{}, undefined]);
  });
});

describe('the last charge of something', () => {
  const emptied = (id: string, face: number, ...more: [face: number, sides: number][]) => {
    const { battle, me } = wearing(id);
    me.used[id] = storeNamed(id, battle.edition)!.most;
    return { battle, me, beats: rollForLast(battle, me, id, rolls([face, 20], ...more)) };
  };

  it('has the wand crumble on a 1, with all it does, and nothing come of any other face', () => {
    const { battle, me, beats } = emptied('wand-of-fireballs', 1);
    expect(beats).toEqual([{ is: 'empties', who: 'me', name: 'wand-of-fireballs', face: 1, breaks: 'gone' }]);
    expect(battle.gearCame).toEqual([{ who: 'me', id: 'wand-of-fireballs', as: 'gone' }]);
    expect([gearOn(me), offered(battle, me, 'fireball').some(({ castWith }) => castWith)]).toEqual([[], false]);
    for (const face of [2, 20]) {
      const kept = emptied('wand-of-fireballs', face);
      expect([kept.beats, gearOn(kept.me)]).toEqual([
        [{ is: 'empties', who: 'me', name: 'wand-of-fireballs', face }],
        ['wand-of-fireballs'],
      ]);
    }
  });

  it('has the staff of power regain some of them on a 20, and be a staff that strikes well on a 1', () => {
    const { me, beats } = emptied('staff-of-power', 20, [5, 8]);
    expect(beats).toEqual([{ is: 'empties', who: 'me', name: 'staff-of-power', face: 20, count: 7 }]);
    expect(me.used['staff-of-power']).toBe(13);
    const plain = emptied('staff-of-power', 19);
    expect([plain.beats, plain.me.used['staff-of-power']]).toEqual([
      [{ is: 'empties', who: 'me', name: 'staff-of-power', face: 19 }],
      20,
    ]);
    const broken = emptied('staff-of-power', 1);
    expect(broken.battle.gearCame).toEqual([{ who: 'me', id: 'staff-of-power', as: 'weapon-2/Quarterstaff' }]);
  });

  it('is asked of nothing with any left in it, nor where the books ask nothing', () => {
    const { battle, me } = wearing('wand-of-fireballs');
    me.used['wand-of-fireballs'] = 6;
    expect(rollForLast(battle, me, 'wand-of-fireballs', NEVER_ROLLS)).toEqual([]);
    const eyes = wearing('eyes-of-charming');
    eyes.me.used['eyes-of-charming'] = 3;
    expect(rollForLast(eyes.battle, eyes.me, 'eyes-of-charming', NEVER_ROLLS)).toEqual([]);
  });

  it('is rolled for as a hand spends it', () => {
    const { battle, me } = wearing('wand-of-fireballs');
    me.used['wand-of-fireballs'] = 6;
    const beats = handDoes(
      battle,
      me,
      'fireball',
      { at: 5 * 20 + 12 },
      () => 0,
      (use) => use.castWith !== undefined
    );
    expect(beats).toContainEqual(expect.objectContaining({ is: 'empties', name: 'wand-of-fireballs', face: 1 }));
    expect(battle.gearCame).toEqual([{ who: 'me', id: 'wand-of-fireballs', as: 'gone' }]);
  });
});

describe('something magic breaking', () => {
  it('is told of, and leaves whoever had it as they are without', () => {
    const { battle, me } = wearing('cloak-of-invisibility');
    expect(breakItem(battle, me, 'cloak-of-invisibility', 'plain')).toEqual([
      { is: 'broken', who: 'me', name: 'cloak-of-invisibility', as: 'plain' },
    ]);
    expect([gearOn(me), offered(battle, me, 'cloak-of-invisibility')]).toEqual([[], []]);
    expect(breakItem(battle, me, 'cloak-of-invisibility', 'plain')).toEqual([]);
    expect(battle.gearCame).toHaveLength(1);
    const boots = wearing('boots-of-speed');
    breakItem(boots.battle, boots.me, 'boots-of-speed', 'gone');
    expect(usesOf(boots.battle, boots.me, 'bonus').map(({ action }) => action.name)).not.toContain('boots-of-speed');
  });
});

describe('charges kept by one that knows how magic items work', () => {
  it('are back in it on a six, by the newer rules, and are not asked of anybody else', () => {
    const thief = (edition: RulesEdition, level = 13): { battle: Battle; me: Fighter } => {
      const battle = battleOf([['me', heroOf('rogue', level, edition), 4, 5]], { edition });
      const [me] = battle.fighters;
      me.used['wand-of-web'] = 3;
      return { battle, me };
    };
    const kept = thief('5.2.1');
    expect(spareCharges(kept.battle, kept.me, 'wand-of-web', 2, rolls([6, 6]))).toEqual([
      { is: 'spares', who: 'me', name: 'wand-of-web', face: 6, isSpared: true },
    ]);
    expect(kept.me.used['wand-of-web']).toBe(1);
    const spent = thief('5.2.1');
    spareCharges(spent.battle, spent.me, 'wand-of-web', 2, rolls([5, 6]));
    expect(spent.me.used['wand-of-web']).toBe(3);
    for (const { battle, me } of [thief('5.1'), thief('5.2.1', 5)]) {
      expect(spareCharges(battle, me, 'wand-of-web', 2, NEVER_ROLLS)).toEqual([]);
    }
  });
});
