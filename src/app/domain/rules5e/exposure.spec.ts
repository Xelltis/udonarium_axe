import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import type { Clime } from '@axe/domain/rules5e/climate';
import { type Away, bearPlace, isFreezing } from '@axe/domain/rules5e/exposure';
import { NO_LIGHTS } from '@axe/domain/rules5e/lamps';
import { ROUNDS_A_MINUTE, ROUNDS_AN_HOUR } from '@axe/domain/rules5e/rounds';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { exhaustionOf } from '@axe/domain/rules5e/weariness';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

type Die = readonly [face: number, sides: number];
const NINE: Die = [9, 20];
const TEN: Die = [10, 20];
const COLS = 20;

interface Told {
  readonly edition?: RulesEdition;
  readonly clime?: Clime;
  readonly is?: Partial<Creature>;
  readonly goods?: Record<string, number>;
  readonly depth?: number;
  readonly icy?: boolean;
  readonly id?: string;
}

/** Somebody in a place, on dry land or in water so many feet deep. */
function placed({ edition = '5.2.1', clime, is = {}, goods, depth, icy, id = 'me' }: Told): [Battle, Fighter] {
  const cells = Array.from({ length: COLS * COLS }, (_, cell) => cell);
  const ground = {
    ...openGround(COLS, COLS),
    ...(depth ? { waters: new Map(cells.map((cell) => [cell, depth])) } : {}),
    ...(icy ? { icy: new Set(cells) } : {}),
  };
  const battle = battleOf(
    [
      [id, dummy({ hp: 90, ...is }), 2, 2],
      ['pal', dummy(), 8, 8],
    ],
    { edition, ground }
  );
  Object.assign(battle, { clime, goods, lights: goods ? NO_LIGHTS : undefined });
  return [battle, fighterIn(battle, id)];
}

const resting = { isFighting: false, isResting: true };
const going = { isFighting: false };
/** So many rounds of it borne, and how worn out that leaves whoever does. */
function after([battle, me]: [Battle, Fighter], rounds: number, how: typeof going | typeof resting, ...dice: Die[]) {
  bearPlace(battle, me, rounds, rolls(...dice), how);
  return exhaustionOf(me);
}

describe('where it freezes', () => {
  it('is where it is bitterly cold, where it snows and where there is ice, and nowhere else', () => {
    const [battle] = placed({});
    const ground = battle.ground;
    const freezes = (is: Partial<Battle>): boolean => isFreezing({ ...battle, ...is });
    expect([freezes({}), freezes({ clime: { cold: true } }), freezes({ clime: { heat: true } })]).toEqual([
      false,
      true,
      false,
    ]);
    expect(freezes({ ground: { ...ground, weather: { falls: 'snow' } } })).toBe(true);
    expect(freezes({ ground: { ...ground, weather: { falls: 'rain' } } })).toBe(false);
    expect(freezes({ ground: { ...ground, ices: new Map([[3, { deep: 5 }]]) } })).toBe(true);
    expect(freezes({ ground: { ...ground, ices: new Map() } })).toBe(false);
  });
});

describe('extreme cold', () => {
  const clime = { cold: true } as const;

  it('wears out whoever fails a save against ten at the end of each hour in it', () => {
    const at = placed({ clime });
    expect(after(at, ROUNDS_AN_HOUR - 1, going, NINE)).toBe(0);
    expect(after(at, 1, going, NINE)).toBe(1);
    expect(after(at, ROUNDS_AN_HOUR, going, [12, 20])).toBe(1);
    expect(after(at, 2 * ROUNDS_AN_HOUR, going, NINE, NINE)).toBe(3);
  });

  it('is nothing to whoever takes little harm of cold, to those at home there, nor by the older rules', () => {
    expect(after(placed({ clime, is: { resists: ['cold'] } }), ROUNDS_AN_HOUR, going, NINE)).toBe(0);
    expect(after(placed({ clime, is: { immune: ['cold'] } }), ROUNDS_AN_HOUR, going, NINE)).toBe(0);
    expect(after(placed({ clime, is: { resists: ['fire'] } }), ROUNDS_AN_HOUR, going, NINE)).toBe(1);
    expect(after(placed({ clime, id: 'foe' }), ROUNDS_AN_HOUR, going, NINE)).toBe(0);
    expect(after(placed({ clime, edition: '5.1' }), ROUNDS_AN_HOUR, going, NINE)).toBe(0);
  });

  it('does nothing to one asleep in a bedroll, and is easier to bear in a blanket, each for one of the party', () => {
    expect(after(placed({ clime, goods: { bedroll: 1 } }), ROUNDS_AN_HOUR, resting, NINE)).toBe(0);
    expect(after(placed({ clime, goods: { bedroll: 1 } }), ROUNDS_AN_HOUR, going, NINE)).toBe(1);
    expect(after(placed({ clime, goods: { blanket: 1 } }), ROUNDS_AN_HOUR, going, NINE, TEN)).toBe(0);
    const [battle] = placed({ clime, goods: { bedroll: 1 } });
    expect(after([battle, fighterIn(battle, 'pal')], ROUNDS_AN_HOUR, resting, NINE)).toBe(1);
  });

  it('goes by the bedrolls the party has left, those of it who are dead or called up needing none', () => {
    const slept = (change: (battle: Battle) => void): number => {
      const [battle] = placed({ clime, goods: { bedroll: 1 } });
      battle.fighters.unshift({ ...battle.fighters[0], id: 'first', effects: [] });
      battle.fighters.splice(1, 1);
      change(battle);
      return after([battle, fighterIn(battle, 'pal')], ROUNDS_AN_HOUR, resting, NINE);
    };
    expect(slept(() => undefined)).toBe(1);
    expect(slept(({ fighters }) => (fighters[0].dead = true))).toBe(0);
    expect(slept(({ fighters }) => (fighters[0].called = { id: 'giant-owl' }))).toBe(0);
    expect(slept(({ fighters }) => (fighters[0].side = 'foes'))).toBe(0);
  });

  it('is nothing to a party lodged somewhere, and all it is to one abroad in it', () => {
    const under = (away: Away): number => {
      const [battle, me] = placed({ clime });
      bearPlace(battle, me, ROUNDS_AN_HOUR, rolls(NINE), { isFighting: false, away });
      return exhaustionOf(me);
    };
    expect([under('lodged'), under('abroad')]).toEqual([0, 1]);
  });

  it('is forgotten as soon as they are out of it', () => {
    const at = placed({ clime });
    after(at, ROUNDS_AN_HOUR - 1, going);
    at[0].clime = undefined;
    after(at, 1, going);
    expect(at[1].bears).toBeUndefined();
    at[0].clime = clime;
    expect(after(at, 1, going, NINE)).toBe(0);
  });
});

describe('extreme heat', () => {
  const clime = { heat: true, dry: true } as const;
  const parched = (over: Told = {}): [Battle, Fighter] => {
    const at = placed({ clime, ...over });
    at[0].larder = { opened: 0 };
    return at;
  };

  it('is harder to bear by one each hour, where there is nothing to drink', () => {
    const at = parched();
    expect(after(at, ROUNDS_AN_HOUR - 1, going)).toBe(0);
    expect(after(at, 1, going, [5, 20])).toBe(0);
    expect(after(at, ROUNDS_AN_HOUR, going, [5, 20])).toBe(1);
    expect(after(at, 2 * ROUNDS_AN_HOUR, going, [9, 20], [9, 20])).toBe(2);
  });

  it('does nothing to those with water in their skins, or about them', () => {
    const skins = parched({ goods: { waterskin: 1 } });
    skins[0].larder = { opened: 0, water: 1 };
    expect(after(skins, ROUNDS_AN_HOUR, going, [1, 20])).toBe(0);
    const spring = parched({ clime: { heat: true } });
    expect(after(spring, ROUNDS_AN_HOUR, going, [1, 20])).toBe(0);
    const uncounted = placed({ clime });
    expect(after(uncounted, ROUNDS_AN_HOUR, going, [1, 20])).toBe(0);
  });

  it('is harder to bear in medium or heavy armour, and nothing to whoever fire does little to', () => {
    expect(after(parched({ is: { wears: 'chain-mail' } }), ROUNDS_AN_HOUR, going, [20, 20], [4, 20])).toBe(1);
    expect(after(parched({ is: { wears: 'leather' } }), ROUNDS_AN_HOUR, going, [20, 20], [4, 20])).toBe(0);
    expect(after(parched({ is: { resists: ['fire'] } }), ROUNDS_AN_HOUR, going, [1, 20])).toBe(0);
  });
});

describe('water', () => {
  it('as cold as ice wears one out each minute, after as many as its constitution', () => {
    const at = placed({ depth: 10, icy: true, is: { scores: [10, 10, 3, 10, 10, 10] } });
    expect(after(at, 3 * ROUNDS_A_MINUTE, going, NINE)).toBe(0);
    expect(after(at, ROUNDS_A_MINUTE - 1, going, NINE)).toBe(0);
    expect(after(at, 1, going, NINE)).toBe(1);
    expect(after(at, 2 * ROUNDS_A_MINUTE, going, NINE, [14, 20])).toBe(2);
  });

  it('is about somebody large as soon as any of it is among ice', () => {
    const [battle, me] = placed({ depth: 10, is: { scores: [10, 10, 1, 10, 10, 10] } });
    me.span = 2;
    battle.ground = { ...battle.ground, icy: new Set([me.at + 1]) };
    expect(after([battle, me], 2 * ROUNDS_A_MINUTE, going, NINE)).toBe(1);
  });

  it('is not about those who are away from it', () => {
    const [battle, me] = placed({ clime: { cold: true }, icy: true, depth: 5 });
    bearPlace(battle, me, 30 * ROUNDS_A_MINUTE, rolls(), { isFighting: false, away: 'abroad' });
    expect(exhaustionOf(me)).toBe(0);
  });

  it('is that cold where the place is, and nowhere else but among ice', () => {
    const thin: Partial<Creature> = { scores: [10, 10, 1, 10, 10, 10] };
    const once = 2 * ROUNDS_A_MINUTE;
    expect(after(placed({ depth: 10, clime: { cold: true }, is: thin }), once, going, NINE)).toBe(1);
    expect(after(placed({ depth: 10, is: thin }), once, going, NINE)).toBe(0);
    expect(after(placed({ depth: 10, icy: true, is: { ...thin, resists: ['cold'] } }), once, going, NINE)).toBe(0);
    expect(after(placed({ icy: true, is: thin }), once, going, NINE)).toBe(0);
  });

  it('more than a hundred feet deep wears out whoever swims there with no speed for it, by the hour', () => {
    expect(after(placed({ depth: 105 }), ROUNDS_AN_HOUR, going, NINE)).toBe(1);
    expect(after(placed({ depth: 100 }), ROUNDS_AN_HOUR, going, NINE)).toBe(0);
    const long = placed({ depth: 105 });
    expect(after(long, ROUNDS_AN_HOUR - 1, going)).toBe(0);
    expect(after(long, 1, going, NINE)).toBe(1);
    const swims = { speed: { walk: 30, swim: 30 } };
    expect(after(placed({ depth: 105, is: swims }), ROUNDS_AN_HOUR, going, NINE)).toBe(0);
  });
});
