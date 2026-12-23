import { giftsToRider } from '@axe/domain/rules5e/mount-gifts';
import { rulesShelf } from '@axe/testing/rules5e-fights';

describe('what a mount gives its rider', () => {
  it.each(['5.1', '5.2.1'] as const)('is resistance to fire from a nightmare alone (%s)', (edition) => {
    const { monsters, monster } = rulesShelf(edition);
    expect(giftsToRider(monster('nightmare'))).toEqual([
      { name: 'Confer Fire Resistance', boon: { resists: ['fire'] } },
    ]);
    expect(monsters.filter((one) => giftsToRider(one).length > 0).map(({ id }) => id)).toEqual(['nightmare']);
  });
});
