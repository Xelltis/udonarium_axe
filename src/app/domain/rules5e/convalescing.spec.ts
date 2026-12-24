import type { EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { convalesce, mendsFor } from '@axe/domain/rules5e/convalescing';
import { sicknessesOn } from '@axe/domain/rules5e/sick-with';
import { infect } from '@axe/domain/rules5e/sicknesses';
import { battleOf, dummy, rolls } from '@axe/testing/rules5e-fights';

const WOUND: EffectOn = { name: 'Chill Touch', from: 'x', boon: { unhealed: true } };

const ward = () => {
  const battle = battleOf([['me', dummy(), 0, 0]], { edition: '5.1' });
  return { battle, me: battle.fighters[0] };
};

describe('getting well by days of nothing else', () => {
  it('ends what keeps somebody from regaining hit points, with a save made', () => {
    const { battle, me } = ward();
    me.effects = [{ ...WOUND }, { ...WOUND, name: 'Bestow Curse' }];
    expect(mendsFor(me)).toEqual(['vigour']);
    expect(convalesce(battle, me, 'vigour', rolls([14, 20]))).toMatchObject([{ is: 'save', dc: 15, made: false }]);
    expect(me.effects).toHaveLength(2);
    convalesce(battle, me, 'vigour', rolls([15, 20]));
    expect(me.effects.map(({ name }) => name)).toEqual(['Bestow Curse']);
  });

  it('has somebody fight a sickness off the better for a day', () => {
    const { battle, me } = ward();
    infect(battle, me, 'cackle-fever', () => 0.5);
    expect(mendsFor(me)).toEqual(['sickness']);
    const helped = (one: Fighter): unknown => sicknessesOn(one)[0].sick.helped;
    convalesce(battle, me, 'sickness', rolls([14, 20]));
    expect(helped(me)).toBeUndefined();
    expect(convalesce(battle, me, 'sickness', rolls([15, 20]))).toMatchObject([{ is: 'save' }, { stage: 'rested' }]);
    expect(helped(me)).toBe(14_400);
  });

  it('is nothing for one that has nothing to get well of', () => {
    const { battle, me } = ward();
    expect(mendsFor(me)).toEqual([]);
    expect(convalesce(battle, me, 'vigour', rolls())).toEqual([]);
  });
});
