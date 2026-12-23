import {
  begunKey,
  daysTillDone,
  type Dweller,
  helpsWith,
  readBegun,
  readLiving,
  readWorks,
  stayFor,
  type Work,
  workKey,
  workShelfOf,
  worksOf,
} from '@axe/domain/adventure/downtime';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { battleOf, dummy } from '@axe/testing/rules5e-fights';

const MAIL: Work = {
  kind: 'make',
  what: 'chain-mail',
  days: 8,
  cost: 3750,
  daily: 0,
  making: { id: 'chain-mail', as: 'good', count: 1, days: 8, cost: 3750 },
};
const TONGUE: Work = { kind: 'learn', what: 'draconic', days: 250, cost: 0, daily: 100 };
const TRADE: Work = { kind: 'trade', what: '', days: 1, cost: 0, daily: 0 };

const at = (mark: string, work?: Work, skills = {}): Dweller => ({ mark, creature: dummy({ skills }), work });

describe('what the party gives whole days to', () => {
  const kindsOf = (edition: RulesEdition): string[] => {
    const battle = battleOf([['me', dummy({ tools: { 'smiths-tools': 2 }, tongues: ['common'] }), 0, 0]], { edition });
    battle.goods = { 'smiths-tools': 1 };
    return [...new Set(worksOf(battle, battle.fighters[0]).map(({ kind }) => kind))];
  };

  it('is making things by either book, and a trade, lessons and asking about by the older alone', () => {
    expect(kindsOf('5.2.1')).toEqual(['make']);
    expect(kindsOf('5.1')).toEqual(['make', 'trade', 'learn', 'ask']);
  });

  it('takes the days and the coin the books have for each of them', () => {
    const battle = battleOf([['me', dummy({ tools: { 'smiths-tools': 2 } }), 0, 0]], { edition: '5.1' });
    const [me] = battle.fighters;
    me.effects = [{ name: 'Chill Touch', from: 'x', boon: { unhealed: true } }];
    const works = new Map(worksOf(battle, me).map((one) => [workKey(one), one]));
    const row = (key: string): unknown[] => [works.get(key)?.days, works.get(key)?.cost, works.get(key)?.daily];
    expect(row('make/chain-mail')).toEqual([15, 3750, 0]);
    expect(row('trade')).toEqual([1, 0, 0]);
    expect(row('mend/vigour')).toEqual([3, 0, 0]);
    expect(row('learn/draconic')).toEqual([250, 0, 100]);
    expect(row('ask')).toEqual([1, 0, 100]);
  });

  it('is no lesson in what somebody knows', () => {
    const battle = battleOf([['me', dummy({ tools: { 'smiths-tools': 2 }, tongues: ['common', 'elvish'] }), 0, 0]], {
      edition: '5.1',
    });
    const taught = worksOf(battle, battle.fighters[0]).flatMap(({ kind, what }) => (kind === 'learn' ? [what] : []));
    expect(taught).toEqual(expect.arrayContaining(['dwarvish', 'thieves-tools']));
    expect(taught.filter((one) => ['common', 'elvish', 'smiths-tools'].includes(one))).toEqual([]);
  });

  it('is getting well for one that has something to get well of', () => {
    const battle = battleOf([['me', dummy(), 0, 0]], { edition: '5.1' });
    const [me] = battle.fighters;
    me.effects = [{ name: 'Chill Touch', from: 'x', boon: { unhealed: true } }];
    const mends = worksOf(battle, me).filter(({ kind }) => kind === 'mend');
    expect(mends.map((one) => [workKey(one), one.days])).toEqual([['mend/vigour', 3]]);
  });

  it('goes by its kind and by what it is about', () => {
    expect([MAIL, TRADE, TONGUE].map(workKey)).toEqual(['make/chain-mail', 'trade', 'learn/draconic']);
    expect([MAIL, TRADE, TONGUE].map(workShelfOf)).toEqual(['good', '', 'learn']);
    expect([MAIL, TONGUE].map((one) => begunKey('a', one))).toEqual(['make/chain-mail', 'a:learn/draconic']);
  });
});

describe('what somebody may help with', () => {
  const WAND: Work = {
    ...MAIL,
    what: 'wand-of-web',
    making: { id: 'wand-of-web', as: 'item', count: 1, days: 10, cost: 20_000, hands: 2, chance: 25 },
  };
  const helped = (skills: Readonly<Record<string, number>>, own: readonly Work[], others: readonly Work[]): Work[] => {
    const battle = battleOf([['me', dummy({ skills, tools: { 'woodcarvers-tools': 2 } }), 0, 0]], { edition: '5.2.1' });
    battle.goods = { 'woodcarvers-tools': 1 };
    return helpsWith(battle, battle.fighters[0], own, others);
  };

  it('is what another has chosen to make that takes the lore and the tools it has, once however many chose it', () => {
    expect(helped({ arcana: 4 }, [], [WAND, WAND, MAIL, TONGUE])).toEqual([{ ...WAND, helps: true }]);
    expect(helped({ arcana: 4 }, [], [WAND]).map(workShelfOf)).toEqual(['help']);
    expect(helped({}, [], [WAND])).toEqual([]);
  });

  it('is nothing it could make itself', () => {
    expect(helped({ arcana: 4 }, [WAND], [WAND])).toEqual([]);
  });
});

describe('what a stay of some days comes to', () => {
  const stay = (edition: RulesEdition, days: number, dwellers: readonly Dweller[], begun = {}) =>
    stayFor(edition, dwellers, { days, living: 'modest', begun });

  it('is a living for each of them, and what is made with its materials paid for as it is begun', () => {
    expect(stay('5.2.1', 8, [at('a', MAIL), at('b')])).toEqual({
      cost: 2 * 8 * 100 + 3750,
      done: [{ work: MAIL, by: ['a'], count: 1 }],
      begun: {},
      missed: [],
      waits: {},
    });
  });

  it('is what is left to do of a thing for the next, which costs nothing more then', () => {
    const first = stay('5.2.1', 5, [at('a', MAIL)]);
    expect(first).toMatchObject({ cost: 500 + 3750, done: [], begun: { 'make/chain-mail': 5 } });
    const next = stay('5.2.1', 3, [at('a', MAIL)], first.begun);
    expect(next).toMatchObject({ cost: 300, done: [{ work: MAIL, by: ['a'], count: 1 }] });
    expect(next.begun).toEqual({});
  });

  it('is paid for once however little of it was done before', () => {
    const { cost, done, begun } = stay('5.2.1', 7, [at('a', MAIL)], { 'make/chain-mail': 1 });
    expect([cost, done, begun]).toEqual([700, [{ work: MAIL, by: ['a'], count: 1 }], {}]);
  });

  it('is one thing after another where there are days for it', () => {
    const { cost, done, begun } = stay('5.2.1', 20, [at('a', MAIL)]);
    expect([cost, done[0].count, begun]).toEqual([2000 + 3 * 3750, 2, { 'make/chain-mail': 4 }]);
  });

  it('is done the sooner by several at the same thing, each of them alone at a lesson of its own', () => {
    expect(stay('5.2.1', 4, [at('a', MAIL), at('b', MAIL)]).done).toEqual([{ work: MAIL, by: ['a', 'b'], count: 1 }]);
    const lessons = stay('5.1', 100, [at('a', TONGUE), at('b', TONGUE)]);
    expect(lessons.begun).toEqual({ 'a:learn/draconic': 100, 'b:learn/draconic': 100 });
    expect(lessons.cost).toBe(2 * 100 * 100 + 2 * 100 * 100);
  });

  it('is one lesson learnt once, however long', () => {
    const { done, begun } = stay('5.1', 300, [at('a', TONGUE)], { 'a:learn/draconic': 249 });
    expect([done[0].count, begun]).toEqual([1, {}]);
  });

  it('is a living for nothing to whoever plies a trade by the older rules, and a wealthy one to a performer', () => {
    const cost = (living: 'modest' | 'wealthy', one: Dweller, edition: RulesEdition = '5.1'): number =>
      stayFor(edition, [one], { days: 10, living, begun: {} }).cost;
    expect(cost('modest', at('a', TRADE))).toBe(0);
    expect(cost('modest', at('a', TRADE), '5.2.1')).toBe(1000);
    expect(cost('wealthy', at('a', TRADE))).toBe(4000);
    expect(cost('wealthy', at('a', TRADE, { performance: 3 }))).toBe(0);
  });

  it('is so many days yet till all of it is done once, for so many at it', () => {
    expect(daysTillDone([at('a', MAIL)], {})).toBe(8);
    expect(daysTillDone([at('a', MAIL), at('b', MAIL)], { 'make/chain-mail': 3 })).toBe(3);
    expect(daysTillDone([at('a', TONGUE), at('b', TRADE)], { 'a:learn/draconic': 240 })).toBe(10);
    expect(daysTillDone([at('a')], {})).toBe(0);
  });
});

describe('who works at one thing together', () => {
  const PAIRED: Work = { ...MAIL, making: { ...MAIL.making!, hands: 2 } };
  const ALONE: Work = { ...MAIL, making: { ...MAIL.making!, hands: 1 } };
  const HELP: Work = { ...PAIRED, helps: true };
  const stay = (days: number, dwellers: readonly Dweller[], begun = {}) =>
    stayFor('5.2.1', dwellers, { days, living: 'wretched', begun });

  it('is no more of them than may, the others making one of their own beside them', () => {
    const three = [at('a', PAIRED), at('b', PAIRED), at('c', PAIRED)];
    expect(stay(4, three)).toMatchObject({
      cost: 2 * 3750,
      done: [{ by: ['a', 'b'], count: 1 }],
      begun: { 'make/chain-mail#2': 4 },
    });
    expect(stay(4, [at('a', ALONE), at('b', ALONE)])).toMatchObject({
      done: [],
      begun: { 'make/chain-mail': 4, 'make/chain-mail#2': 4 },
    });
    expect(daysTillDone(three, {})).toBe(8);
  });

  it('goes on with what has come the furthest before anything new', () => {
    const begun = { 'make/chain-mail#2': 5, 'make/chain-mail#3': 6 };
    expect(stay(2, [at('a', PAIRED)], begun)).toMatchObject({ cost: 0, done: [{ count: 1 }] });
    expect(stay(2, [at('a', PAIRED)], begun).begun).toEqual({ 'make/chain-mail#2': 5 });
    expect(daysTillDone([at('a', PAIRED)], begun)).toBe(2);
  });

  it('has who helps be with one that could make it alone, and none of them with nobody to help', () => {
    const { done, begun } = stay(4, [at('a', HELP), at('b', HELP), at('c', PAIRED), at('d', PAIRED)]);
    expect(done).toEqual([
      { work: PAIRED, by: ['c', 'a'], count: 1 },
      { work: PAIRED, by: ['d', 'b'], count: 1 },
    ]);
    expect(begun).toEqual({});
    expect(stay(4, [at('a', HELP)])).toMatchObject({ cost: 0, done: [], begun: {} });
    expect(stay(8, [at('a', HELP), at('b', HELP), at('c', PAIRED)]).done).toMatchObject([{ by: ['c', 'a'], count: 2 }]);
  });
});

describe('materials that are not sure to be there', () => {
  const WAND: Work = {
    kind: 'make',
    what: 'wand-of-web',
    days: 10,
    cost: 20_000,
    daily: 0,
    making: { id: 'wand-of-web', as: 'item', count: 1, days: 10, cost: 20_000, hands: 2, chance: 25 },
  };
  /** A stay of one who makes it, with the materials there or not as they are asked after, one time after the other. */
  function stay(days: number, there: boolean[], { begun = {}, waits = {}, by = ['a'] } = {}) {
    const asked: number[] = [];
    const left = [...there];
    const isThere = (chance: number): boolean => {
      asked.push(chance);
      return left.shift() ?? false;
    };
    const dwellers = by.map((mark) => at(mark, WAND));
    const come = stayFor('5.2.1', dwellers, { days, living: 'wretched', begun }, { waits, isThere });
    return { ...come, asked };
  }

  it('are asked after as each one is begun, and paid for where they are', () => {
    const { cost, done, begun, asked, missed, waits } = stay(25, [true, true, true]);
    expect([cost, done[0].count, begun, asked]).toEqual([60_000, 2, { 'make/wand-of-web': 5 }, [25, 25, 25]]);
    expect([missed, waits]).toEqual([[], {}]);
    expect(stay(20, [true, true]).asked).toHaveLength(2);
  });

  it('are asked after again after seven days, with nothing made nor paid for till then', () => {
    const { cost, done, begun, missed, waits } = stay(20, [false, true, true]);
    expect([cost, done[0].count, begun]).toEqual([40_000, 1, { 'make/wand-of-web': 3 }]);
    expect(missed).toEqual([{ work: WAND, times: 1 }]);
    expect(waits).toEqual({});
    const vain = stay(20, []);
    expect([vain.cost, vain.done, vain.begun, vain.asked.length]).toEqual([0, [], {}, 3]);
    expect(vain.missed).toMatchObject([{ times: 3 }]);
    expect(vain.waits).toEqual({ 'make/wand-of-web': 1 });
  });

  it('are not asked after sooner in a stay after that, however short that is', () => {
    const waits = { 'make/wand-of-web': 4 };
    expect(stay(3, [true], { waits })).toMatchObject({ asked: [], cost: 0, waits: { 'make/wand-of-web': 1 } });
    expect(stay(5, [true], { waits })).toMatchObject({ asked: [25], cost: 20_000, begun: { 'make/wand-of-web': 1 } });
  });

  it('are waited for by what is not begun, as the days till all is done are told', () => {
    const waits = { 'make/wand-of-web': 4 };
    expect(daysTillDone([at('a', WAND)], {}, waits)).toBe(14);
    expect(daysTillDone([at('a', WAND)], { 'make/wand-of-web': 3 }, waits)).toBe(7);
    expect(daysTillDone([at('a', WAND)], {}, { 'make/wand-of-web': -2 })).toBe(10);
  });

  it('are there for what has been begun already', () => {
    const { asked, cost, done } = stay(5, [], { begun: { 'make/wand-of-web': 5 } });
    expect([asked, cost, done]).toMatchObject([[], 0, [{ count: 1 }]]);
  });

  it('are no more to be had by one that asks beside another who has just asked in vain', () => {
    const { asked, begun } = stay(6, [false, true], { by: ['a', 'b', 'c'] });
    expect([asked.length, begun]).toEqual([1, {}]);
  });

  it('are asked after as whoever makes one together is done with it, whatever others were told on a later day', () => {
    const { done, begun, asked } = stay(6, [true, false, true], { by: ['a', 'b', 'c'] });
    expect(done).toMatchObject([{ by: ['a', 'b'], count: 1 }]);
    expect([asked.length, begun]).toEqual([3, { 'make/wand-of-web#2': 6 }]);
    expect(stay(6, [true, true], { by: ['a', 'b'] }).begun).toEqual({ 'make/wand-of-web': 2 });
  });

  it('are there whenever a stay is reckoned at its best', () => {
    const best = stayFor('5.2.1', [at('a', WAND)], { days: 10, living: 'wretched', begun: {} });
    expect(best).toMatchObject({ cost: 20_000, done: [{ count: 1 }], missed: [] });
  });
});

describe('what is written of it', () => {
  it('is read back, whatever makes no sense left out', () => {
    expect(readWorks({ a: 'trade', b: 3, c: '' })).toEqual({ a: 'trade' });
    expect(readBegun({ x: 4, y: -1, z: 'five', none: 0, one: 1 })).toEqual({ x: 4, one: 1 });
    expect(['modest', 'grand', undefined].map(readLiving)).toEqual(['modest', undefined, undefined]);
    expect([readWorks(undefined), readBegun(null)]).toEqual([{}, {}]);
  });
});
