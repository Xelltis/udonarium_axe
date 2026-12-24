import { ammoOf, ownAmmoIn, ownAmmoLeft, SHARPENING_OIL } from '@axe/domain/rules5e/ammo';
import type { Pack } from '@axe/domain/rules5e/arming';
import { boonsOf } from '@axe/domain/rules5e/battle';
import { coat, coatablesOf, coatingAsked, readCoating } from '@axe/domain/rules5e/coating';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { rolls } from '@axe/testing/rules5e-fights';
import { armedHero, dueling } from '@axe/testing/rules5e-weapons';

const WARRIOR: Pack['weapons'] = [
  { of: 'longsword', count: 1 },
  { of: 'mace', count: 1 },
  { of: 'longbow', count: 1 },
  { of: 'sling', count: 1 },
];

function oiling(edition: RulesEdition) {
  const at = dueling(armedHero('fighter', edition, WARRIOR), edition);
  at.battle.pouch = { [SHARPENING_OIL]: 2 };
  return at;
}

describe('the oil that sharpens', () => {
  it('goes on what cuts or pierces, and on as much ammunition as the book says', () => {
    const on = (edition: RulesEdition) => {
      const { battle, me } = oiling(edition);
      return coatablesOf(battle, me);
    };
    expect(on('5.1')).toEqual([{ id: 'Longsword' }, { id: 'arrow', count: 5 }]);
    expect(on('5.2.1')).toEqual([{ id: 'Longsword' }, { id: 'arrow', count: 20 }]);
  });

  it('goes on a weapon that is only thrown by the older rules alone', () => {
    const on = (edition: RulesEdition) => {
      const { battle, me } = dueling(armedHero('fighter', edition, [{ of: 'dart', count: 3 }]), edition);
      return coatablesOf(battle, me);
    };
    expect([on('5.1'), on('5.2.1')]).toEqual([[{ id: 'Dart' }], []]);
  });

  it('is asked for with what it goes on', () => {
    expect(readCoating(coatingAsked(SHARPENING_OIL, 'silvered/arrow'))).toEqual({
      oil: SHARPENING_OIL,
      id: 'silvered/arrow',
    });
  });

  it('has a weapon magic and three the surer and harder for an hour by the older rules', () => {
    const { battle, me } = oiling('5.1');
    const done = coat(battle, me, SHARPENING_OIL, 'Longsword', rolls());
    expect(done?.made).toBeUndefined();
    expect(battle.pouch).toEqual({ [SHARPENING_OIL]: 1 });
    expect(boonsOf(me)).toMatchObject([{ arms: { weapon: 'Longsword', toHit: 3, toHarm: 3, magical: true } }]);
    expect(me.effects.find(({ name }) => name === SHARPENING_OIL)?.turns).toBe(600);
  });

  it('leaves the first weapon as sharp when it goes on a second', () => {
    const arms = [
      { of: 'longsword', count: 1 },
      { of: 'dagger', count: 1 },
    ] as const;
    const { battle, me } = dueling(armedHero('fighter', '5.1', arms), '5.1');
    battle.pouch = { [SHARPENING_OIL]: 2 };
    for (const name of ['Longsword', 'Dagger']) coat(battle, me, SHARPENING_OIL, name, rolls());
    expect(boonsOf(me).map((one) => one.arms?.weapon)).toEqual(expect.arrayContaining(['Longsword', 'Dagger']));
  });

  it('has a weapon be one of magic for good by the newer', () => {
    const { battle, me } = oiling('5.2.1');
    expect(coat(battle, me, SHARPENING_OIL, 'Longsword', rolls())).toEqual({ beats: [], made: 'weapon-3/Longsword' });
  });

  it('has five arrows so for an hour by the older rules, which are as they were before after that', () => {
    const { battle, me } = oiling('5.1');
    coat(battle, me, SHARPENING_OIL, 'arrow', rolls());
    expect(
      ownAmmoIn(me)
        .filter(({ kind }) => kind === 'arrow')
        .map(({ id, count }) => [id, count])
    ).toEqual([
      ['arrow', 15],
      ['coated/arrow', 5],
    ]);
    expect(ammoOf('coated/arrow')?.plus).toBe(3);
    dropEffects(me, ({ name }) => name === SHARPENING_OIL);
    expect([ownAmmoLeft(me, 'arrow'), ownAmmoLeft(me, 'coated/arrow')]).toEqual([20, 0]);
  });

  it('has twenty arrows enchanted for good by the newer, in the pouch', () => {
    const { battle, me } = oiling('5.2.1');
    coat(battle, me, SHARPENING_OIL, 'arrow', rolls());
    expect([ownAmmoLeft(me, 'arrow'), battle.pouch]).toEqual([0, { [SHARPENING_OIL]: 1, 'ammunition-3/arrow': 20 }]);
  });

  it('goes on nothing that is blunt, nor on what its owner has not', () => {
    const { battle, me } = oiling('5.1');
    for (const id of ['Mace', 'Greataxe', 'stone', 'bolt'])
      expect(coat(battle, me, SHARPENING_OIL, id, rolls())).toBeNull();
    expect(battle.pouch).toEqual({ [SHARPENING_OIL]: 2 });
  });
});
