import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { foesOf } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import type { Use } from '@axe/domain/rules5e/blows';
import { strike } from '@axe/domain/rules5e/blows';
import { bestAim, bestPlan, temperOf } from '@axe/domain/rules5e/choose';
import { hasCondition, stopHolding } from '@axe/domain/rules5e/conditions';
import { handReach, handUsesOf, prospectsOf } from '@axe/domain/rules5e/hand';
import { bring, hurt } from '@axe/domain/rules5e/harm';
import type { AttackAction, ConditionGiven, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const COLS = 40;
const at = (col: number, row: number): number => row * COLS + col;

const CLUB: AttackAction = {
  kind: 'attack',
  name: 'Club',
  text: '',
  to: 'melee',
  bonus: 2,
  reach: 5,
  hit: { damage: [{ dice: '1d4', type: 'bludgeoning' }] },
};
const HUMANOID: Partial<Creature> = { type: 'humanoid', hp: 60, actions: [CLUB] };

type Placed = readonly [id: string, over: Partial<Creature>, col: number, row: number];

/** One who calms feelings, a friend beside it, and whoever they fight. */
function fight(edition: RulesEdition, foes: readonly Placed[] = [['foe', {}, 13, 10]]): Battle {
  const battle = battleOf(
    [
      ['a', casterOf({ 'calm-emotions': 2 }, { type: 'humanoid', hp: 60 }), 10, 10],
      ['b', dummy(HUMANOID), 11, 10],
      ...foes.map(([id, over, col, row]) => [id, dummy({ ...HUMANOID, ...over }), col, row] as const),
    ],
    { edition, ground: openGround(COLS, 20) }
  );
  battle.turn = 'a';
  return battle;
}

const useOf = (battle: Battle): Use =>
  usesOf(battle, fighterIn(battle, 'a'), 'action').find(({ cast }) => cast?.spell.id === 'calm-emotions')!;
const calm = (battle: Battle, dice: Draw, cell = at(12, 10)): Beat[] =>
  perform(battle, fighterIn(battle, 'a'), useOf(battle), { at: cell }, dice);
const FAIL = [1, 20] as const;
const isLetBe = ({ effects }: Fighter): boolean => effects.some(({ boon }) => boon?.indifferentTo !== undefined);
const upset = (battle: Battle, id: string, is: 'charmed' | 'frightened'): Beat[] =>
  bring(battle, fighterIn(battle, id), { is, until: 'minute' }, { name: 'x', by: 'foe' });

describe('a spell that calms feelings', () => {
  it('asks a save of charisma of the humanoids in it alone, and none of its caster’s own side', () => {
    for (const edition of EDITIONS) {
      const battle = fight(edition, [
        ['foe', {}, 13, 10],
        ['foe2', { type: 'beast' }, 13, 11],
        ['foe3', {}, 12, 12],
        ['foe4', {}, 30, 10],
      ]);
      const beats = calm(battle, rolls(FAIL, [20, 20]));
      expect(beats.flatMap((beat) => (beat.is === 'save' ? [[beat.who, beat.ability, beat.made]] : []))).toEqual([
        ['foe', 'cha', false],
        ['foe3', 'cha', true],
      ]);
      expect(['foe', 'foe2', 'foe3', 'foe4'].map((id) => isLetBe(fighterIn(battle, id)))).toEqual([
        true,
        false,
        false,
        false,
      ]);
    }
  });

  it('lays aside what charms and frightens its own side for as long as it lasts, what comes later as well', () => {
    for (const edition of EDITIONS) {
      const battle = fight(edition);
      upset(battle, 'b', 'frightened');
      upset(battle, 'a', 'charmed');
      calm(battle, rolls([20, 20]));
      const [a, b] = ['a', 'b'].map((id) => fighterIn(battle, id));
      expect([hasCondition(a, 'charmed'), hasCondition(b, 'frightened')]).toEqual([false, false]);
      upset(battle, 'b', 'charmed');
      expect(hasCondition(b, 'charmed')).toBe(false);
      const [held] = a.effects.filter(({ name }) => name === 'calm-emotions');
      expect([a.holding, held?.held]).toEqual(['calm-emotions', true]);
      stopHolding(battle, a);
      expect([hasCondition(a, 'charmed'), hasCondition(b, 'frightened')]).toEqual([true, true]);
      expect(hasCondition(b, 'charmed')).toBe(edition === '5.1');
      expect([a.suspended, b.suspended]).toEqual([undefined, undefined]);
    }
  });

  it('lays aside what lies on one only while it is charmed along with that, by the older book alone', () => {
    for (const edition of EDITIONS) {
      const battle = fight(edition);
      const [a, b] = ['a', 'b'].map((id) => fighterIn(battle, id));
      calm(battle, rolls([20, 20]));
      upset(battle, 'b', 'charmed');
      const tied: ConditionGiven = { is: 'incapacitated', until: 'minute', while: 'charmed' };
      expect(bring(battle, b, tied, { name: 'x', by: 'foe' })).toEqual([]);
      expect(hasCondition(b, 'incapacitated')).toBe(false);
      stopHolding(battle, a);
      const isBack = edition === '5.1';
      expect([hasCondition(b, 'charmed'), hasCondition(b, 'incapacitated')]).toEqual([isBack, isBack]);
    }
  });

  it('keeps nothing for later of what would not come over somebody anyway', () => {
    const battle = fight('5.1');
    const b = fighterIn(battle, 'b');
    b.creature = { ...b.creature, conditionImmune: ['charmed'] };
    calm(battle, rolls([20, 20]));
    upset(battle, 'b', 'charmed');
    stopHolding(battle, fighterIn(battle, 'a'));
    expect([hasCondition(b, 'charmed'), b.suspended]).toEqual([false, undefined]);
  });

  it('does either to anybody, as its caster picks for each', () => {
    const make = (): Battle => {
      const battle = fight('5.2.1');
      upset(battle, 'b', 'frightened');
      return battle;
    };
    const picks = ['soothes', 'soothes', 'steadies'];
    const { battle, asked } = askedThrough(make, (on) => calm(on, rolls(FAIL)), rolls(FAIL), picks);
    const ways = asked.filter(({ about }) => about.is === 'ways');
    expect(ways.map(({ about, options }) => [about.at, options.map(({ way }) => way)])).toEqual(
      ['a', 'b', 'foe'].map((id) => [id, ['steadies', 'soothes']])
    );
    expect(hasCondition(fighterIn(battle, 'b'), 'frightened')).toBe(true);
    expect(isLetBe(fighterIn(battle, 'foe'))).toBe(false);
    expect(upset(battle, 'foe', 'frightened')).toEqual([]);
  });

  it('has a foe leave alone whom its caster picks of those it is hostile to, and all of them where it picks nobody', () => {
    for (const edition of EDITIONS) {
      const letBe = (picks: string[]) => {
        const make = (): Battle => fight(edition);
        const { battle, asked } = askedThrough(make, (on) => calm(on, rolls(FAIL)), rolls(FAIL), [
          'steadies',
          'steadies',
          'soothes',
          ...picks,
        ]);
        const [foe] = [fighterIn(battle, 'foe')];
        return {
          asks: asked.filter(({ about }) => about.is === 'calms').map(({ options }) => options.map(({ who }) => who)),
          foes: foesOf(battle, foe).map(({ id }) => id),
          of: foe.effects.find(({ boon }) => boon?.indifferentTo)!.boon!.indifferentTo,
        };
      };
      expect(letBe([])).toEqual({ asks: [['a', 'b']], foes: [], of: ['a', 'b'] });
      expect(letBe(['b'])).toEqual({ asks: [['a', 'b'], ['a']], foes: ['a'], of: ['b'] });
    }
  });

  it('has one of its own side made indifferent to the foes of that, with nothing asked where there is but one', () => {
    const picks = ['steadies', 'soothes', 'steadies'];
    const make = (): Battle => fight('5.2.1');
    const { battle, asked } = askedThrough(make, (on) => calm(on, rolls(FAIL)), rolls(FAIL), picks);
    expect(asked.some(({ about }) => about.is === 'calms')).toBe(false);
    expect(fighterIn(battle, 'b').effects.find(({ boon }) => boon?.indifferentTo)!.boon!.indifferentTo).toEqual([
      'foe',
    ]);
  });

  it('has a foe turn on none of the side of its caster, by itself or by hand, nor stand in the way of their shots', () => {
    const battle = fight('5.1', [
      ['foe', {}, 12, 10],
      ['foe2', { type: 'beast' }, 20, 10],
    ]);
    const [b, foe, wild] = ['b', 'foe', 'foe2'].map((id) => fighterIn(battle, id));
    const aimed = (): string[] => {
      const key = handUsesOf(battle, foe).find(({ name }) => name === 'Club')!.key;
      return prospectsOf(battle, foe, key, handReach(battle, foe)).map(({ who }) => who);
    };
    const planned = (): string[] | undefined =>
      bestPlan(battle, foe, 'action', 30, temperOf(foe))?.aim.targets?.slice();
    battle.turn = 'foe';
    expect([aimed(), planned()?.length]).toEqual([['a', 'b'], 1]);
    battle.turn = 'a';
    calm(battle, rolls(FAIL));
    battle.turn = 'foe';
    expect([aimed(), foesOf(battle, foe), planned()]).toEqual([[], [], undefined]);
    expect(foesOf(battle, wild).map(({ id }) => id)).toEqual(['a', 'b']);
    expect(foesOf(battle, b).map(({ id }) => id)).toEqual(['foe', 'foe2']);
  });

  it('leaves one no more to do to another it is charmed by, while that is not calmed', () => {
    const battle = fight('5.1', [['foe', {}, 12, 10]]);
    const foe = fighterIn(battle, 'foe');
    bring(battle, foe, { is: 'charmed', until: 'minute' }, { name: 'x', by: 'a' });
    battle.turn = 'foe';
    const key = handUsesOf(battle, foe).find(({ name }) => name === 'Club')!.key;
    expect(prospectsOf(battle, foe, key, handReach(battle, foe)).map(({ who }) => who)).toEqual(['b']);
  });

  it.each([
    ['5.1', true],
    ['5.2.1', false],
  ] as const)('is over for one a blow is struck at by the rules of %s: %s, though it misses', (edition, isOver) => {
    const battle = fight(edition, [['foe', {}, 12, 10]]);
    calm(battle, rolls(FAIL));
    const [b, foe] = ['b', 'foe'].map((id) => fighterIn(battle, id));
    strike(battle, b, CLUB, foe, rolls([1, 20]), {});
    expect(isLetBe(foe)).toBe(!isOver);
  });

  it('is over for one that is harmed, and for those of its side who see it', () => {
    for (const edition of EDITIONS) {
      const battle = fight(edition, [
        ['foe', {}, 12, 10],
        ['foe2', {}, 13, 10],
        ['foe3', {}, 12, 12],
      ]);
      calm(battle, rolls(FAIL, FAIL, FAIL));
      const [foe, seeing, blind] = ['foe', 'foe2', 'foe3'].map((id) => fighterIn(battle, id));
      blind.effects.push({ name: 'x', from: 'a', condition: 'blinded' });
      hurt(battle, foe, [{ amount: 3, type: 'fire' }], { name: 'x', by: 'b' }, rolls());
      expect([foe, seeing, blind].map(isLetBe)).toEqual([false, false, true]);
    }
  });

  it('is cast by one left to itself for those of its side who are charmed or frightened alone', () => {
    const battle = fight('5.2.1');
    const a = fighterIn(battle, 'a');
    expect(bestAim(battle, a, useOf(battle), temperOf(a)).worth).toBeLessThanOrEqual(0);
    upset(battle, 'b', 'frightened');
    const { worth, aim } = bestAim(battle, a, useOf(battle), temperOf(a));
    expect(worth).toBeGreaterThan(0);
    perform(battle, a, useOf(battle), aim, rolls(FAIL));
    expect(hasCondition(fighterIn(battle, 'b'), 'frightened')).toBe(false);
  });
});
