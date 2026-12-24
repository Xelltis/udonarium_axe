import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import { modeOfBlow, modeOfBlowAt } from '@axe/domain/rules5e/battle-rolls';
import type { Weather } from '@axe/domain/rules5e/climate';
import { checkModeOf, isDimTo, passivePerceptionOf } from '@axe/domain/rules5e/conditions';
import { isInStrongWind } from '@axe/domain/rules5e/foul-weather';
import { type LampId, NO_LIGHTS } from '@axe/domain/rules5e/lamps';
import { settleLamps } from '@axe/domain/rules5e/lamps-doused';
import type { AttackAction, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { endTurn } from '@axe/domain/rules5e/turn-bounds';
import { blowAway } from '@axe/domain/rules5e/winds';
import { handDoes } from '@axe/testing/rules5e-adventurers';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 24;
const at = (col: number, row: number) => row * COLS + col;
const BOW: AttackAction = {
  kind: 'attack',
  name: 'Longbow',
  text: '',
  to: 'ranged',
  bonus: 4,
  range: [150, 600],
  hit: { damage: [{ dice: '1d8', type: 'piercing' }] },
};
const NEAR = { far: false, long: false };
const FAR = { far: true, long: false };

/** Two far apart out of doors, in the weather given. */
function outside(weather: Weather | undefined, edition: RulesEdition = '5.2.1', is: Partial<Creature> = {}) {
  const ground = { ...openGround(COLS, COLS), outdoors: true as const, ...(weather ? { weather } : {}) };
  const battle: Battle = battleOf(
    [
      ['me', { ...casterOf({ 'fog-cloud': 1, 'gust-of-wind': 2 }), ...is }, 2, 10],
      ['foe', dummy({ hp: 90 }), 14, 10],
    ],
    { edition, ground }
  );
  const [me, foe]: Fighter[] = [fighterIn(battle, 'me'), fighterIn(battle, 'foe')];
  return { battle, me, foe };
}

describe('what falls in masses', () => {
  it.each(['rain', 'snow'] as const)('has everything be hard to make out, near or far: %s', (falls) => {
    const { battle, me, foe } = outside({ falls });
    expect(isDimTo(battle, me, foe)).toBe(true);
    expect(checkModeOf(battle, me, 'wis', 0, 0, 'perception')).toBe('disadvantage');
    expect(checkModeOf(battle, me, 'wis', 0, 0, 'insight')).toBe('plain');
    expect(passivePerceptionOf(battle, me, 'hearing')).toBe(me.creature.passivePerception - 5);
  });

  it('is nothing by the older rules, nor where nothing falls', () => {
    for (const { battle, me, foe } of [outside({ falls: 'rain' }, '5.1'), outside(undefined)]) {
      expect(isDimTo(battle, me, foe)).toBe(false);
      expect(checkModeOf(battle, me, 'wis', 0, 0, 'perception')).toBe('plain');
    }
  });
});

describe('a strong wind', () => {
  it('has what is shot or thrown with a weapon go astray, and nothing else', () => {
    const { battle, me, foe } = outside({ wind: true });
    expect(modeOfBlow(battle, me, foe, FAR, { action: BOW })).toBe('disadvantage');
    expect(modeOfBlowAt(battle, me, foe, FAR, BOW)).toBe('disadvantage');
    expect(modeOfBlow(battle, me, foe, NEAR, { action: BOW })).toBe('plain');
    expect(modeOfBlow(battle, me, foe, FAR, { action: { ...BOW, spell: true } })).toBe('plain');
    const older = outside({ wind: true }, '5.1');
    expect(modeOfBlow(older.battle, older.me, older.foe, FAR, { action: BOW })).toBe('plain');
  });

  it('is that of a spell too, for those it blows over', () => {
    const { battle, me, foe } = outside(undefined);
    handDoes(battle, me, 'gust-of-wind', { at: at(12, 10) }, rolls([20, 20]));
    expect(modeOfBlow(battle, me, foe, FAR, { action: BOW })).toBe('disadvantage');
    foe.at = at(14, 22);
    expect(modeOfBlow(battle, foe, { ...foe, at: at(10, 22) }, FAR, { action: BOW })).toBe('plain');
  });

  it('is that of either of two spells, and on any of the cells somebody large is on', () => {
    const { battle, me, foe } = outside(undefined);
    expect(isInStrongWind(battle, foe)).toBe(false);
    handDoes(battle, me, 'gust-of-wind', { at: at(12, 10) }, rolls([20, 20]));
    const [gust] = battle.standing;
    battle.standing.push({ ...gust, toward: { x: 0, y: 1 } });
    expect(isInStrongWind(battle, { at: at(2, 14), span: 1 })).toBe(true);
    expect(isInStrongWind(battle, { at: at(10, 10), span: 1 })).toBe(true);
    expect(isInStrongWind(battle, { at: at(10, 11), span: 3 })).toBe(true);
    expect(isInStrongWind(battle, { at: at(10, 13), span: 1 })).toBe(false);
    expect(isInStrongWind(battle, { at: at(10, 10), span: 1, within: 'whale' })).toBe(false);
  });

  it('drives sand about that is hard to see through, and that hides nobody', () => {
    const { battle, me, foe } = outside({ wind: true, sand: true });
    expect(checkModeOf(battle, me, 'wis', 0, 0, 'perception')).toBe('disadvantage');
    expect(isDimTo(battle, me, foe)).toBe(false);
  });

  it('blows a fog away', () => {
    const { battle, me } = outside(undefined);
    handDoes(battle, me, 'fog-cloud', { at: at(8, 10) }, rolls());
    expect(blowAway(battle)).toEqual([]);
    battle.ground = { ...battle.ground, weather: { wind: true } };
    expect(blowAway(battle).map(({ is }) => is)).toContain('blown');
    expect(battle.standing).toEqual([]);
  });

  it('has one that flies land as its turn ends, or fall where it has moved too far to', () => {
    const falls = (feet: number, weather?: Weather) => {
      const { battle, me } = outside(weather, '5.2.1', { hp: 90, speed: { walk: 30, fly: 60 } });
      battle.turn = 'me';
      me.up = 30;
      me.spent.feet = feet;
      return [endTurn(battle, me, rolls()).some(({ is }) => is === 'fall'), me.up];
    };
    expect(falls(30, { wind: true })).toEqual([false, undefined]);
    expect(falls(35, { wind: true })).toEqual([true, undefined]);
    expect(falls(35)).toEqual([false, 30]);
  });
});

describe('flames in foul weather', () => {
  const lit = (weather: Weather, edition: RulesEdition, id: LampId) => {
    const { battle, me } = outside(weather, edition);
    battle.goods = {};
    battle.lights = NO_LIGHTS;
    me.lamp = { id, left: 40 };
    settleLamps(battle, () => 0);
    return me.lamp?.id;
  };

  it('go out in heavy rain and in a strong wind where they are open, and in snow they do not', () => {
    expect(lit({ falls: 'rain' }, '5.2.1', 'torch')).toBeUndefined();
    expect(lit({ wind: true }, '5.2.1', 'candle')).toBeUndefined();
    expect(lit({ falls: 'snow' }, '5.2.1', 'torch')).toBe('torch');
    expect(lit({ falls: 'rain' }, '5.1', 'torch')).toBe('torch');
    expect(lit({ falls: 'rain', wind: true }, '5.2.1', 'hooded-lantern')).toBe('hooded-lantern');
  });
});
