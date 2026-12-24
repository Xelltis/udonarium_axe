import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { FRESH_LARDER } from '@axe/domain/rules5e/fare';
import {
  COUNTRIES,
  FINDING_THE_WAY,
  findWay,
  forage,
  FORAGING,
  gallop,
  gallopOf,
  isAtHomeIn,
  isJourney,
  type Journey,
  milesIn,
  paceOver,
} from '@axe/domain/rules5e/journeys';
import { restLong, restShort } from '@axe/domain/rules5e/resting';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { paceKept, type TravelPace } from '@axe/domain/rules5e/travel-pace';
import { heroOf } from '@axe/testing/rules5e-adventurers';
import { battleOf, dummy, rolls } from '@axe/testing/rules5e-fights';

const ROAMER: Partial<Creature> = { traits: [{ name: 'Natural Explorer', text: '', roams: ['forest'] }] };

function party(edition: RulesEdition, ...are: Partial<Creature>[]): { battle: Battle; all: readonly Fighter[] } {
  const creatures = are.length > 0 ? are : [{}];
  const battle = battleOf(
    creatures.map((is, nth) => [`p${nth}`, dummy(is), nth * 2, 0] as const),
    { edition }
  );
  return { battle, all: battle.fighters };
}

const over = (country: Journey['country'], more: Partial<Journey> = {}): Journey => ({ country, hours: 8, ...more });

describe('how fast a party travels', () => {
  const pace = (
    edition: RulesEdition,
    chosen: TravelPace,
    journey: Journey,
    ...are: Partial<Creature>[]
  ): TravelPace => {
    const { battle, all } = party(edition, ...are);
    return paceOver(battle, all, chosen, journey);
  };

  it('is no longer the flight of a party of which nobody flies', () => {
    expect(pace('5.2.1', 'fast', over('swamp'), {})).toBe('slow');
    expect(pace('5.2.1', 'fast', over('swamp'), { speed: { walk: 30, fly: 60 } })).toBe('fast');
  });

  it('is no faster than the country allows by the newer rules', () => {
    expect(COUNTRIES.map((country) => pace('5.2.1', 'fast', over(country)))).toEqual([
      'fast',
      'plain',
      'plain',
      'slow',
      'slow',
      'plain',
      'plain',
      'plain',
      'plain',
      'plain',
    ]);
    expect(pace('5.2.1', 'slow', over('grassland'))).toBe('slow');
    expect(pace('5.1', 'fast', over('mountain'))).toBe('fast');
  });

  it('is a step faster on a good road', () => {
    expect(pace('5.2.1', 'fast', over('mountain', { road: true }))).toBe('plain');
    expect(pace('5.2.1', 'fast', over('forest', { road: true }))).toBe('fast');
  });

  it('is whatever a party that flies chooses, all of it', () => {
    const flier = { speed: { walk: 30, fly: 60 } };
    expect(pace('5.2.1', 'fast', over('swamp'), flier, flier)).toBe('fast');
    expect(pace('5.2.1', 'fast', over('swamp'), flier, {})).toBe('slow');
  });
});

describe('how far a party gets', () => {
  const miles = (edition: RulesEdition, at: TravelPace, journey: Journey, ...are: Partial<Creature>[]): number => {
    const { battle, all } = party(edition, ...are);
    return milesIn(battle, all, at, journey);
  };

  it('is so many miles in a day, and so many in each hour of less or of more', () => {
    expect((['slow', 'plain', 'fast'] as const).map((at) => miles('5.2.1', at, over('grassland')))).toEqual([
      18, 24, 30,
    ]);
    expect(miles('5.2.1', 'plain', over('grassland', { hours: 3 }))).toBe(9);
    expect(miles('5.2.1', 'fast', over('grassland', { hours: 10 }))).toBe(38);
  });

  it.each(['5.1', '5.2.1'] as const)(
    'is hardly any by %s with more to carry than they can, however they go',
    (edition) => {
      const { battle, all } = party(edition, { speed: { walk: 30, fly: 60 } });
      const far = [1, 8, 16].map((hours) => milesIn(battle, all, 'fast', over('swamp', { hours }), true));
      expect(far).toEqual([0.5, 4.5, 9]);
    }
  );

  it('is half as many over hard ground by the older rules, but on a road', () => {
    expect(miles('5.1', 'plain', over('swamp'))).toBe(12);
    expect(miles('5.1', 'plain', over('swamp', { road: true }))).toBe(24);
    expect(miles('5.1', 'plain', over('hill'))).toBe(24);
    expect(miles('5.2.1', 'slow', over('swamp'))).toBe(18);
  });

  it('is as many as ever where one of them knows the country well', () => {
    expect(miles('5.1', 'plain', over('forest'), {}, ROAMER)).toBe(24);
    expect(miles('5.1', 'plain', over('mountain'), {}, ROAMER)).toBe(12);
  });

  it('goes by the slowest wing of a party that flies, by the newer rules', () => {
    const [quick, slow] = [60, 40].map((fly) => ({ speed: { walk: 30, fly } }));
    expect(miles('5.2.1', 'plain', over('swamp'), quick, slow)).toBe(32);
    expect(miles('5.2.1', 'fast', over('swamp'), quick, slow)).toBe(42);
    expect(miles('5.2.1', 'slow', over('swamp'), quick, slow)).toBe(21);
    expect(miles('5.1', 'plain', over('hill'), quick, slow)).toBe(24);
  });
});

describe('finding the way', () => {
  const lost = (face: number, journey: Journey, edition: RulesEdition = '5.2.1', guided = true, is = {}) => {
    const { battle, all } = party(edition, is);
    return findWay(battle, all, guided ? all[0] : undefined, 'plain', journey, rolls([face, 20]));
  };

  it('takes a check as hard as the country has it, and one that fails goes astray', () => {
    expect(lost(15, over('forest'))).toMatchObject({
      isLost: false,
      beats: [{ is: 'travels', who: 'p0', name: FINDING_THE_WAY, dc: 15, made: true }],
    });
    expect(lost(14, over('forest'))).toMatchObject({ isLost: true, beats: [{ made: false }] });
    expect(lost(5, over('grassland')).isLost).toBe(false);
  });

  it('is nobody’s to do on a road, where nobody sees to it, or with one along who knows the country well', () => {
    expect(lost(1, over('forest', { road: true }))).toEqual({ isLost: false, beats: [] });
    expect(lost(1, over('forest'), '5.2.1', false)).toEqual({ isLost: false, beats: [] });
    expect(lost(1, over('forest'), '5.1', true, ROAMER)).toEqual({ isLost: false, beats: [] });
    expect(lost(1, over('swamp'), '5.1', true, ROAMER).isLost).toBe(true);
  });

  it('is harder in a hurry and easier for those who take their time, by the newer rules', () => {
    const { battle, all } = party('5.2.1');
    const at = (pace: TravelPace) => findWay(battle, all, all[0], pace, over('forest'), rolls([18, 20], [4, 20]));
    expect(at('fast').isLost).toBe(true);
    expect(at('slow').isLost).toBe(false);
  });
});

describe('finding something to eat', () => {
  const found = (face: number, is: Partial<Creature> = {}, country: Journey['country'] = 'forest') => {
    const { battle, all } = party('5.1', is);
    Object.assign(battle, { goods: { waterskin: 1 }, larder: { ...FRESH_LARDER, water: 0 }, clime: { dry: true } });
    const beats = forage(battle, all[0], 'plain', over(country), rolls([face, 20]));
    return { beats, food: battle.goods?.['rations'] ?? 0, drank: all[0].fare?.drank ?? 0 };
  };

  it('is a day’s worth for one of them, and water, where the check comes to what the country asks for', () => {
    expect(found(10)).toMatchObject({
      beats: [{ is: 'travels', name: FORAGING, dc: 10, made: true, food: 1 }],
      food: 1,
      drank: 1,
    });
    expect(found(9)).toMatchObject({ beats: [{ made: false }], food: 0, drank: 0 });
    expect(found(19, {}, 'desert').food).toBe(0);
  });

  it('is twice as much for one who knows the country well, who adds twice what it is proficient by', () => {
    expect(found(10, ROAMER).food).toBe(2);
    const ranger = heroOf('ranger', 1, '5.1', { 'skills.1': 'survival' });
    expect(isAtHomeIn({ creature: ranger }, 'forest')).toBe(true);
    expect(isAtHomeIn({ creature: ranger }, 'swamp')).toBe(false);
  });
});

describe('the country a ranger of the older book knows well', () => {
  it('is one it chooses at the first level, and one more at levels 6 and 10', () => {
    const roams = (level: number, picks = {}): readonly string[] =>
      heroOf('ranger', level, '5.1', picks).traits?.flatMap((one) => one.roams ?? []) ?? [];
    expect([1, 6, 10].map((level) => roams(level))).toEqual([
      ['forest'],
      ['forest', 'mountain'],
      ['forest', 'mountain', 'swamp'],
    ]);
    expect(roams(1, { 'favored-terrain': 'arctic' })).toEqual(['arctic']);
    expect(heroOf('ranger', 10, '5.2.1').traits?.some((one) => one.roams)).toBe(false);
  });
});

describe('how hard each country is on those who travel it', () => {
  it.each([
    ['grassland', 5, 15],
    ['forest', 15, 10],
    ['hill', 10, 15],
    ['mountain', 15, 20],
    ['swamp', 15, 10],
    ['desert', 10, 20],
    ['coast', 5, 10],
    ['arctic', 10, 20],
    ['underdark', 10, 20],
    ['urban', 15, 20],
  ] as const)('is as the book has it: %s, %d to find the way and %d to find food', (country, navigate, food) => {
    const { battle, all } = party('5.2.1');
    const way = findWay(battle, all, all[0], 'plain', over(country), rolls([10, 20]));
    expect(way.beats).toMatchObject([{ dc: navigate }]);
    expect(forage(battle, all[0], 'plain', over(country), rolls([10, 20]))).toMatchObject([{ dc: food }]);
  });
});

describe('what is read of a journey', () => {
  it('is one over a country there is, for some hours', () => {
    expect(
      [over('hill'), { country: 'moon', hours: 3 }, { country: 'hill', hours: 0 }, {}].map((one) =>
        isJourney({ ...one })
      )
    ).toEqual([true, false, false, false]);
  });
});

describe('a party that rides', () => {
  const HORSES: Partial<Creature> = { id: 'riding-horse', type: 'beast', size: 'large', speed: { walk: 60 } };
  const RIDER = 0;

  /** Riders on mounts one after another, what each of those is by a list; one of a blank is on its own feet. */
  function riding(edition: RulesEdition, ...mounts: (Partial<Creature> | null)[]) {
    const battle = battleOf(
      mounts.flatMap((is, nth) => [
        [`r${nth}`, dummy(), nth * 4, RIDER] as const,
        ...(is ? [[`m${nth}`, dummy(is), nth * 4 + 1, RIDER] as const] : []),
      ]),
      { edition }
    );
    const riders = battle.fighters.filter(({ id }) => id.startsWith('r'));
    for (const one of riders) {
      const mount = battle.fighters.find(({ id }) => id === one.id.replace('r', 'm'));
      if (mount) one.riding = { on: mount.id, at: mount.at, leads: true };
    }
    return { battle, party: battle.fighters, riders };
  }

  it('goes for an hour at twice a fast pace by the older book, and at twice its own by the newer', () => {
    const miles = (edition: RulesEdition, pace: TravelPace, gallops: boolean, hours = 4) => {
      const { battle, party: all } = riding(edition, HORSES);
      return milesIn(battle, all, pace, over('grassland', { hours, gallop: gallops }));
    };
    expect([miles('5.1', 'plain', false), miles('5.1', 'plain', true), miles('5.1', 'slow', true, 1)]).toEqual([
      12, 17, 8,
    ]);
    expect([miles('5.2.1', 'plain', true), miles('5.2.1', 'fast', true), miles('5.2.1', 'slow', true, 1)]).toEqual([
      15, 20, 4,
    ]);
    expect(miles('5.2.1', 'plain', true, 8)).toBe(27);
  });

  it('is held to half of that by hard ground of the older book', () => {
    const { battle, party: all } = riding('5.1', HORSES);
    expect(milesIn(battle, all, 'fast', over('forest', { hours: 1, gallop: true }))).toBe(4);
  });

  it('may gallop where nobody goes on their own feet, a horse with nobody on it keeping up', () => {
    const may = (edition: RulesEdition, change: (all: Fighter[]) => void, ...mounts: (Partial<Creature> | null)[]) => {
      const { battle, party: all } = riding(edition, ...mounts);
      change(all);
      return gallopOf(battle, all);
    };
    const asIs = (): void => undefined;
    expect(may('5.1', asIs, HORSES, HORSES)).toBe('may');
    expect(may('5.1', asIs, HORSES, null)).toBeNull();
    expect(may('5.1', asIs, null)).toBeNull();
    const horsesAlone = (all: Fighter[]): void =>
      void all.splice(
        0,
        all.length,
        all.find(({ id }) => id === 'm0')!
      );
    const getsOff = (all: Fighter[]): void => {
      all.find(({ id }) => id === 'r0')!.riding = undefined;
      horsesAlone(all);
    };
    expect(may('5.1', getsOff, HORSES)).toBeNull();
    const getsDown = (all: Fighter[]): void => void (all.find(({ id }) => id === 'r1')!.riding = undefined);
    expect(may('5.1', getsDown, HORSES, HORSES)).toBeNull();
    const twoOnOne = (all: Fighter[]): void => void (all.find(({ id }) => id === 'r1')!.riding = { on: 'm0', at: 1 });
    expect(may('5.1', twoOnOne, HORSES, HORSES)).toBe('may');
    const flies: Partial<Creature> = { ...HORSES, id: 'pegasus', speed: { walk: 60, fly: 90 } };
    expect([may('5.2.1', asIs, flies), may('5.1', asIs, flies)]).toEqual([null, 'may']);
  });

  it('leaves its mounts tired of that till they have had a rest, and none of its riders', () => {
    const { battle, party: all, riders } = riding('5.2.1', HORSES, HORSES);
    expect(gallop(battle, all).map(({ id }) => id)).toEqual(['m0', 'm1']);
    expect(gallopOf(battle, all)).toBe('tired');
    expect(riders.every(({ effects }) => effects.length === 0)).toBe(true);
    const [first, second] = ['m0', 'm1'].map((mark) => all.find(({ id }) => id === mark)!);
    restShort(first, rolls());
    expect(gallopOf(battle, all)).toBe('tired');
    restLong(second, '5.2.1');
    expect(gallopOf(battle, all)).toBe('may');
  });

  it('flies as fast as its mounts do by the newer book, and goes no slower for a rider who can hardly walk', () => {
    const flies: Partial<Creature> = { ...HORSES, id: 'pegasus', speed: { walk: 60, fly: 90 } };
    const { battle, party: all, riders } = riding('5.2.1', flies);
    expect(milesIn(battle, all, 'plain', over('mountain', { hours: 2 }))).toBe(18);
    expect(paceOver(battle, all, 'fast', over('mountain'))).toBe('fast');
    const slowed = { name: 'slow', from: 'x', boon: { speedTimes: 0.5 } };
    riders[0].effects.push(slowed);
    expect(paceKept(battle, 'fast')).toBe('fast');
    all.find(({ id }) => id === 'm0')!.effects.push(slowed);
    expect(paceKept(battle, 'fast')).toBe('slow');
  });

  it('goes thirteen miles in the hour a steed of a spell lasts, ten by the older book but in a hurry', () => {
    const miles = (
      edition: RulesEdition,
      pace: TravelPace,
      turns: number,
      hours: number,
      others: Partial<Creature>[],
      isFading?: true
    ) => {
      const { battle, party: all } = riding(edition, HORSES, ...others);
      const steed = all.find(({ id }) => id === 'm0')!;
      steed.effects.push({ name: 'phantom-steed', from: 'r0', binds: true, turns, isFading });
      return milesIn(battle, all, pace, over('grassland', { hours, gallop: others.length > 0 }));
    };
    expect([miles('5.2.1', 'plain', 600, 1, []), miles('5.2.1', 'slow', 600, 1, [])]).toEqual([13, 13]);
    expect([miles('5.1', 'plain', 600, 1, []), miles('5.1', 'fast', 600, 1, [])]).toEqual([10, 13]);
    expect(miles('5.2.1', 'plain', 600, 3, [])).toBe(19);
    expect(miles('5.2.1', 'plain', 300, 1, [])).toBe(8);
    expect(miles('5.1', 'plain', 600, 1, [HORSES])).toBe(8);
    expect(miles('5.2.1', 'plain', 600, 1, [], true)).toBe(3);
  });

  it('is told how far it would get with nobody of it there yet', () => {
    expect(milesIn(battleOf([]), [], 'plain', over('grassland', { hours: 2, gallop: true }))).toBe(6);
  });

  it('has a steed of a spell be as fresh as ever after it', () => {
    const { battle, party: all } = riding('5.2.1', HORSES);
    all.find(({ id }) => id === 'm0')!.effects.push({ name: 'phantom-steed', from: 'r0', binds: true, turns: 600 });
    expect(gallop(battle, all)).toEqual([]);
    expect(gallopOf(battle, all)).toBe('may');
  });
});
