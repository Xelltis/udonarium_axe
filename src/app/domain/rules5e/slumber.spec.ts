import { hasCondition } from '@axe/domain/rules5e/battle';
import { conditionsOf } from '@axe/domain/rules5e/conditions';
import { hurt } from '@axe/domain/rules5e/harm';
import { withGear } from '@axe/domain/rules5e/magic-items';
import { ASLEEP, layAsleep, reposeOf, TRANCE_HOURS } from '@axe/domain/rules5e/slumber';
import { takenBySurprise } from '@axe/domain/rules5e/surprise';
import { doPlain } from '@axe/domain/rules5e/uses';
import { battleOf, dummy, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { armedHero } from '@axe/testing/rules5e-weapons';

describe('those who sleep', () => {
  const fightOf = (edition: '5.1' | '5.2.1' = '5.2.1') =>
    battleOf(
      [
        ['a', dummy(), 0, 0],
        ['b', dummy(), 1, 0],
        ['foe', dummy(), 5, 0],
      ],
      { edition }
    );

  it('are elves in a trance, those made or undead not at all, and all others', () => {
    const shelf = rulesShelf('5.2.1');
    const kinds = ['skeleton', 'stone-golem', 'goblin-warrior'].map((id) => shelf.monster(id));
    const battle = battleOf(kinds.map((creature, at) => [`one${at}`, creature, at, 0] as const));
    expect(battle.fighters.map(reposeOf)).toEqual(['wakes', 'wakes', 'sleeps']);
    const [elf] = battleOf([['elf', { ...dummy(), tags: ['elf'] }, 0, 0]]).fighters;
    expect([reposeOf(elf), TRANCE_HOURS]).toEqual(['trances', 4]);
    const [tireless] = battleOf([['one', dummy({ conditionImmune: ['exhaustion'] }), 0, 0]]).fighters;
    expect(reposeOf(tireless)).toBe('wakes');
  });

  it('lie unconscious till somebody shakes them awake', () => {
    const battle = fightOf();
    const [a, b] = battle.fighters;
    layAsleep(battle, [b]);
    expect(b.effects.map(({ name, condition, until, shaken }) => [name, condition, until, shaken])).toEqual([
      [ASLEEP, 'unconscious', 'hurt', true],
      [ASLEEP, 'prone', undefined, undefined],
    ]);
    expect(hasCondition(a, 'unconscious')).toBe(false);
    doPlain(battle, a, 'rouse', 'action', rolls(), b.id);
    expect(conditionsOf(b)).toEqual(['prone']);
  });

  it('are awake as a fight begins with a weapon that warns them near, their own or that of a friend', () => {
    const warned = armedHero('fighter', '5.2.1', [{ of: 'longsword', count: 1 }]);
    const battle = battleOf([
      ['a', withGear(warned, ['weapon-of-warning/Longsword'], '5.2.1'), 0, 0],
      ['b', dummy(), 6, 0],
      ['c', dummy(), 7, 0],
      ['foe', dummy(), 12, 0],
    ]);
    const sleepers = battle.fighters.slice(0, 3);
    layAsleep(battle, sleepers);
    expect(sleepers.map((one) => hasCondition(one, 'unconscious'))).toEqual([false, false, true]);
  });

  it('wake as something hurts them', () => {
    const battle = fightOf();
    const [, b, foe] = battle.fighters;
    layAsleep(battle, [b]);
    hurt(battle, b, [{ amount: 1, type: 'fire' }], { by: foe.id, name: 'x' }, rolls());
    expect(hasCondition(b, 'unconscious')).toBe(false);
  });

  it('are taken by surprise by whoever comes at them, as those awake are not', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const battle = fightOf(edition);
      const [a, b, foe] = battle.fighters;
      layAsleep(battle, [b]);
      expect(takenBySurprise(battle, [a, b], [foe]).map(({ id }) => id)).toEqual(['b']);
    }
  });
});
