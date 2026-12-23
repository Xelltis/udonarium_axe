import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { easeExhaustion } from '@axe/domain/rules5e/conditions';
import {
  closeDay,
  dineMeanwhile,
  drinkOf,
  feast,
  fillSkins,
  foodIn,
  FRESH_LARDER,
  hasWaterBy,
  haveMeal,
  isEasedByRest,
  makeFare,
  needsOf,
  oweNothing,
  restFed,
  skinsHold,
  sustain,
  waterIn,
} from '@axe/domain/rules5e/fare';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { exhaustionOf } from '@axe/domain/rules5e/weariness';
import { battleOf, dummy, rolls } from '@axe/testing/rules5e-fights';

type Die = readonly [face: number, sides: number];
const ONE: Die = [1, 20];
const TWENTY: Die = [20, 20];
const DAY_S = 86400;

interface Table {
  readonly battle: Battle;
  readonly eaters: readonly Fighter[];
}

interface Told extends Partial<Battle> {
  readonly water?: number;
  readonly many?: number;
  readonly is?: Partial<Creature>;
}

/** A party of so many with something to eat and to drink, in a place with no water about it unless that is told. */
function camp(edition: RulesEdition, { goods = {}, water = 0, many = 1, is = {}, ...over }: Told): Table {
  const battle = battleOf(
    Array.from({ length: many }, (_, nth) => [`p${nth}`, dummy(is), nth * 2, 0] as const),
    { edition }
  );
  Object.assign(battle, { goods, larder: { opened: 0, water }, clime: { dry: true }, ...over });
  return { battle, eaters: battle.fighters };
}

const levels = ({ eaters }: Table): number[] => eaters.map(exhaustionOf);
/** So many days gone by one after another with no dice thrown in them. */
const days = (at: Table, many: number): void => {
  for (let day = 0; day < many; day++) closeDay(at.battle, rolls());
};

describe('what somebody needs in a day', () => {
  it('goes by its size by the newer rules, and by none by the older', () => {
    const needs = (edition: RulesEdition, size: Creature['size']) => {
      const { battle, eaters } = camp(edition, { is: { size } });
      return needsOf(battle, eaters[0]);
    };
    expect(needs('5.2.1', 'medium')).toEqual({ food: 1, water: 8 });
    expect(needs('5.2.1', 'tiny')).toEqual({ food: 0.25, water: 2 });
    expect(needs('5.2.1', 'large')).toEqual({ food: 4, water: 32 });
    expect(needs('5.1', 'large')).toEqual({ food: 1, water: 8 });
  });

  it('is twice the water where it is hot by the older rules alone', () => {
    const water = (edition: RulesEdition) => {
      const { battle, eaters } = camp(edition, { clime: { heat: true } });
      return needsOf(battle, eaters[0]).water;
    };
    expect([water('5.1'), water('5.2.1')]).toEqual([16, 8]);
  });

  it('is nothing for a foe, one called up, one with no flesh to feed, one of stone and one that needs none', () => {
    const { battle, eaters } = camp('5.1', {});
    const [one] = eaters;
    const none = { food: 0, water: 0 };
    expect(needsOf(battle, { ...one, side: 'foes' })).toEqual(none);
    expect(needsOf(battle, { ...one, calledBy: 'b' })).toEqual(none);
    expect(needsOf(battle, { ...one, dead: true })).toEqual(none);
    expect(needsOf(battle, { ...one, creature: dummy({ type: 'construct' }) })).toEqual(none);
    const stone = { ...one, effects: [{ name: 'x', from: 'b', condition: 'petrified' as const }] };
    expect(needsOf(battle, stone)).toEqual(none);
    const ageless = dummy({ traits: [{ name: 'Timeless Body', text: '', sustained: true }] });
    expect(needsOf(battle, { ...one, creature: ageless })).toEqual(none);
  });
});

describe('a meal', () => {
  it('is a ration and a gallon each, once a day, of what the party carries', () => {
    const at = camp('5.2.1', { goods: { rations: 5, waterskin: 5 }, water: 20, many: 2 });
    expect(haveMeal(at.battle)).toEqual([{ is: 'meal', who: 'p0', food: 2, water: 16, leftFood: 3, leftWater: 4 }]);
    expect(at.battle.goods).toEqual({ rations: 3, waterskin: 5 });
    expect(at.eaters.map(({ fare }) => fare)).toEqual(at.eaters.map(() => ({ ate: 1, drank: 1, fed: true })));
    expect(haveMeal(at.battle)).toEqual([]);
  });

  it('shares out alike what is too little, and says so', () => {
    const at = camp('5.2.1', { goods: { rations: 1, waterskin: 1 }, water: 4, many: 2 });
    expect(haveMeal(at.battle)).toMatchObject([{ food: 1, water: 4, leftFood: 0, leftWater: 0, short: true }]);
    expect(at.eaters.map(({ fare }) => [fare?.ate, fare?.drank])).toEqual([
      [0.5, 0.25],
      [0.5, 0.25],
    ]);
    expect(at.battle.goods).toEqual({ waterskin: 1 });
  });

  it('is short where there is too little of either', () => {
    const short = (rations: number, water: number) =>
      haveMeal(camp('5.2.1', { goods: { rations, waterskin: 2 }, water }).battle).some(
        (beat) => beat.is === 'meal' && beat.short
      );
    expect([short(1, 8), short(0, 8), short(1, 4), short(0, 0)]).toEqual([false, true, true, true]);
  });

  it('is no more than all somebody needs in a day, whatever it had of that before', () => {
    const at = camp('5.2.1', { goods: { rations: 2, waterskin: 2 }, water: 8 });
    at.eaters[0].fare = { ate: 0.75, drank: 0.5 };
    haveMeal(at.battle);
    expect(at.eaters[0].fare).toMatchObject({ ate: 1, drank: 1 });
    sustain(at.battle, at.eaters[0]);
    expect(at.eaters[0].fare).toMatchObject({ ate: 1, drank: 1 });
  });

  it('leaves a ration somebody ate half of for the next', () => {
    const at = camp('5.2.1', { goods: { rations: 2 }, clime: {} });
    at.eaters[0].fare = { ate: 0, drank: 0, takes: 'half' };
    haveMeal(at.battle);
    expect([at.battle.larder?.opened, at.battle.goods, foodIn(at.battle)]).toEqual([0.5, { rations: 1 }, 1.5]);
    closeDay(at.battle, rolls());
    haveMeal(at.battle);
    expect([at.battle.larder?.opened, at.battle.goods]).toEqual([0, { rations: 1 }]);
  });

  it('is no food at all for one content with none', () => {
    const at = camp('5.2.1', { goods: { rations: 2 }, clime: {} });
    at.eaters[0].fare = { ate: 0, drank: 0, takes: 'none' };
    haveMeal(at.battle);
    expect([at.battle.goods, at.eaters[0].fare]).toEqual([{ rations: 2 }, { ate: 0, drank: 1, takes: 'none' }]);
  });

  it('is had with all the water there is where there is some about, the skins filled after', () => {
    const at = camp('5.2.1', { goods: { rations: 2, waterskin: 2 }, clime: {} });
    expect(haveMeal(at.battle)).toMatchObject([{ water: 8, leftWater: 8, byWater: true }]);
    expect(skinsHold(at.battle.goods)).toBe(8);
  });

  it('begins with the skins full', () => {
    const at = camp('5.2.1', { goods: { rations: 2, waterskin: 3 }, larder: FRESH_LARDER });
    expect([waterIn(at.battle), foodIn(at.battle)]).toEqual([12, 2]);
    haveMeal(at.battle);
    expect(at.battle.larder).toEqual({ opened: 0, water: 4 });
  });

  it('is seen to nowhere there is no larder', () => {
    const at = camp('5.2.1', { goods: {} });
    at.battle.larder = undefined;
    days(at, 9);
    expect([haveMeal(at.battle), levels(at), at.eaters[0].fare]).toEqual([[], [0], undefined]);
  });
});

describe('water in a dry place', () => {
  it('is there for one beside some, who fills the skins', () => {
    const at = camp('5.1', { goods: { waterskin: 1 } });
    at.battle.ground.waters = new Map([[3, 5]]);
    expect(hasWaterBy(at.battle)).toBe(false);
    fillSkins(at.battle);
    expect(at.battle.larder?.water).toBe(0);
    at.eaters[0].at = 2;
    expect(hasWaterBy(at.battle)).toBe(true);
    fillSkins(at.battle);
    expect(at.battle.larder?.water).toBe(4);
  });

  it('is there where any of it is near one of the party, and not one who is dead, gone or a foe', () => {
    const at = camp('5.1', { goods: { waterskin: 1 }, many: 2 });
    const [one, other] = at.eaters;
    one.at = 10;
    at.battle.ground.waters = new Map([
      [3, 5],
      [17, 5],
    ]);
    expect(hasWaterBy(at.battle)).toBe(true);
    other.dead = true;
    expect(hasWaterBy(at.battle)).toBe(false);
    other.dead = undefined;
    other.gone = true;
    expect(hasWaterBy(at.battle)).toBe(false);
    other.gone = undefined;
    other.side = 'foes';
    expect(hasWaterBy(at.battle)).toBe(false);
  });

  it('goes into those who are thirsty before the skins, which hold no more than they do', () => {
    const at = camp('5.1', { goods: { waterskin: 1 }, water: 1 });
    drinkOf(at.battle, 10);
    expect([at.eaters[0].fare?.drank, at.battle.larder?.water]).toEqual([1, 3]);
    drinkOf(at.battle, 80);
    expect(at.battle.larder?.water).toBe(4);
  });
});

describe('a day with too little water', () => {
  it('has one save by the older rules on half of it, and none on less', () => {
    const half = (die: Die) => {
      const at = camp('5.1', { goods: { rations: 9, waterskin: 1 }, water: 4 });
      closeDay(at.battle, rolls(die));
      return levels(at)[0];
    };
    expect([half(ONE), half(TWENTY)]).toEqual([1, 0]);
    const less = camp('5.1', { goods: { rations: 9, waterskin: 1 }, water: 3 });
    closeDay(less.battle, rolls());
    expect(levels(less)).toEqual([1]);
    closeDay(less.battle, rolls());
    expect(levels(less)).toEqual([3]);
  });

  it('is a level by the newer rules on less than half, and nothing on half', () => {
    const at = camp('5.2.1', { goods: { rations: 9, waterskin: 1 }, water: 4 });
    closeDay(at.battle, rolls());
    expect(levels(at)).toEqual([0]);
    days(at, 2);
    expect(levels(at)).toEqual([2]);
  });

  it('kills one that has none for long enough', () => {
    const at = camp('5.2.1', { goods: { rations: 9 } });
    days(at, 6);
    expect(at.eaters[0].dead).toBe(true);
  });
});

describe('days with too little food', () => {
  it('are three and the modifier of constitution by the older rules, then a level each, half of one on half of it', () => {
    const at = camp('5.1', { clime: {}, is: { scores: [10, 10, 14, 10, 10, 10] } });
    days(at, 5);
    expect(levels(at)).toEqual([0]);
    days(at, 2);
    expect(levels(at)).toEqual([2]);
    const half = camp('5.1', { clime: {}, goods: { rations: 20 }, is: { scores: [10, 10, 10, 10, 10, 10] } });
    half.eaters[0].fare = { ate: 0, drank: 0, takes: 'half' };
    days(half, 6);
    expect(levels(half)).toEqual([0]);
    days(half, 1);
    expect(levels(half)).toEqual([1]);
    const { takes: _, ...whole } = half.eaters[0].fare!;
    half.eaters[0].fare = whole;
    days(half, 1);
    expect(half.eaters[0].fare?.hungry).toBeUndefined();
  });

  it('are one at the least for a sickly one', () => {
    const at = camp('5.1', { clime: {}, is: { scores: [10, 10, 1, 10, 10, 10] } });
    days(at, 1);
    expect(levels(at)).toEqual([0]);
    days(at, 1);
    expect(levels(at)).toEqual([1]);
  });

  it('ask a save each by the newer rules of one that eats less than half, and after five of nothing none', () => {
    const little = camp('5.2.1', { clime: {}, goods: { rations: 1 }, many: 3 });
    closeDay(little.battle, rolls(ONE, TWENTY, ONE));
    expect(levels(little)).toEqual([1, 0, 1]);
    const half = camp('5.2.1', { clime: {}, goods: { rations: 1 }, many: 2 });
    expect(closeDay(half.battle, rolls()).map(({ is }) => is)).toEqual(['meal']);
    const none = camp('5.2.1', { clime: {} });
    days(none, 4);
    expect(levels(none)).toEqual([0]);
    days(none, 2);
    expect(levels(none)).toEqual([2]);
  });

  it('tire nobody that going without does not, whom it leaves hungry all the same', () => {
    const at = camp('5.2.1', { is: { traits: [{ name: 'Self-Restoration', text: '', fasts: true }] } });
    days(at, 9);
    expect([levels(at), at.eaters[0].fare?.hungry]).toEqual([[0], 9]);
  });
});

describe('a level of exhaustion that is owed to hunger or thirst', () => {
  it('goes once all of what it is owed to is had by the newer rules, and all of both by the older', () => {
    const owing = (edition: RulesEdition) => {
      const at = camp(edition, { goods: { rations: 9 } });
      closeDay(at.battle, rolls());
      return at;
    };
    const newer = owing('5.2.1');
    expect([easeExhaustion(newer.eaters[0]), levels(newer)]).toEqual([[], [1]]);
    drinkOf(newer.battle, 8);
    easeExhaustion(newer.eaters[0]);
    expect(levels(newer)).toEqual([0]);

    const older = owing('5.1');
    drinkOf(older.battle, 8);
    easeExhaustion(older.eaters[0]);
    expect(levels(older)).toEqual([1]);
    sustain(older.battle, older.eaters[0]);
    easeExhaustion(older.eaters[0]);
    expect(levels(older)).toEqual([0]);
  });

  it('is owed to nothing where nobody counts either any more', () => {
    const at = camp('5.2.1', { goods: { rations: 9 } });
    closeDay(at.battle, rolls());
    oweNothing(at.eaters[0]);
    easeExhaustion(at.eaters[0]);
    expect(levels(at)).toEqual([0]);
  });
});

describe('a long rest', () => {
  it('eases somebody by the older rules that has had something of both since the last alone', () => {
    const at = camp('5.1', { goods: { rations: 1 }, water: 0 });
    const [one] = at.eaters;
    expect(isEasedByRest(at.battle, one)).toBe(false);
    haveMeal(at.battle);
    expect(isEasedByRest(at.battle, one)).toBe(false);
    drinkOf(at.battle, 1);
    expect(isEasedByRest(at.battle, one)).toBe(true);
    closeDay(at.battle, rolls());
    expect(isEasedByRest(at.battle, one)).toBe(true);
    expect(isEasedByRest({ ...at.battle, edition: '5.2.1' }, one)).toBe(true);
    expect(isEasedByRest({ ...at.battle, larder: undefined }, one)).toBe(true);
    expect(isEasedByRest(at.battle, { ...one, side: 'foes' })).toBe(true);
  });

  it('takes no exhaustion off one by the older rules that has had nothing since the last', () => {
    const at = camp('5.1', { goods: { rations: 3 }, clime: {} });
    const [one] = at.eaters;
    const tired = { name: 'Weariness', from: one.id, condition: 'exhaustion' as const };
    one.effects = [tired, { ...tired }];
    expect([restFed(at.battle, one), levels(at)]).toEqual([true, [2]]);
    haveMeal(at.battle);
    restFed(at.battle, one);
    expect([levels(at), one.fare?.fed]).toEqual([[1], undefined]);
    restFed(at.battle, one);
    expect(levels(at)).toEqual([1]);
    haveMeal(at.battle);
    one.hp = 0;
    expect([restFed(at.battle, one), one.fare]).toEqual([false, { ate: 1, drank: 1 }]);
  });
});

describe('food by magic', () => {
  it('feeds the party before what it carries, fills the skins, and is bad once its day is over', () => {
    const at = camp('5.1', { goods: { rations: 3, waterskin: 2 }, many: 2 });
    makeFare(at.battle, { food: 45, pints: 240, rounds: 14400 });
    expect(at.battle.larder).toMatchObject({ water: 8, fresh: { food: 45, left: 14400 } });
    expect(at.eaters.map(({ fare }) => fare?.drank)).toEqual([1, 1]);
    haveMeal(at.battle);
    expect([at.battle.larder?.fresh?.food, at.battle.goods?.['rations']]).toEqual([43, 3]);
    dineMeanwhile(at.battle, { from: 0, to: 3600 }, rolls());
    expect(at.battle.larder?.fresh?.left).toBe(13800);
    dineMeanwhile(at.battle, { from: 3600, to: DAY_S - 1 }, rolls());
    expect(at.battle.larder?.fresh).toBeDefined();
    dineMeanwhile(at.battle, { from: DAY_S - 1, to: DAY_S + 5 }, rolls());
    expect(at.battle.larder?.fresh).toBeUndefined();
    expect(at.battle.goods).toEqual({ rations: 3, waterskin: 2 });
  });

  it('is all of a day of it at a feast', () => {
    const at = camp('5.1', {});
    feast(at.battle, at.eaters);
    expect(at.eaters[0].fare).toEqual({ ate: 1, drank: 1, fed: true });
  });
});

describe('time going by', () => {
  it('ends a day at each midnight there is in it', () => {
    const at = camp('5.2.1', { goods: { rations: 9 }, clime: {} });
    dineMeanwhile(at.battle, { from: 100, to: DAY_S - 1 }, rolls());
    expect(at.battle.goods).toEqual({ rations: 9 });
    dineMeanwhile(at.battle, { from: DAY_S - 1, to: DAY_S }, rolls());
    expect(at.battle.goods).toEqual({ rations: 8 });
    dineMeanwhile(at.battle, { from: DAY_S, to: 3 * DAY_S + 7 }, rolls());
    expect(at.battle.goods).toEqual({ rations: 6 });
  });
});
