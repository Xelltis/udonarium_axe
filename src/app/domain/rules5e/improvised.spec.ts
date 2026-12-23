import type { Beat } from '@axe/domain/rules5e/battle';
import { takeStep } from '@axe/domain/rules5e/choose';
import { gripOf } from '@axe/domain/rules5e/grips';
import { improvisedOf } from '@axe/domain/rules5e/improvised';
import { IMPROVISED } from '@axe/domain/rules5e/weapons';
import { handDoes, offered } from '@axe/testing/rules5e-adventurers';
import { dummy, rolls } from '@axe/testing/rules5e-fights';
import { armedHero, dueling } from '@axe/testing/rules5e-weapons';

const bowing = (cells = 1) => dueling(armedHero('fighter', '5.2.1', [{ of: 'longbow', count: 1 }]), '5.2.1', cells);

describe('one left to itself with nothing to throw', () => {
  it('runs up with its bonus action and strikes, rather than throw what lies about', () => {
    const sword = armedHero('rogue', '5.2.1', [{ of: 'rapier', count: 1 }], { level: 2 });
    const { battle, me } = dueling(sword, '5.2.1', 10);
    const beats: Beat[] = [];
    for (let step = takeStep(battle, me, rolls()); step; step = takeStep(battle, me, rolls())) beats.push(...step);
    expect(beats.flatMap((one) => (one.is === 'attack' ? [one.name] : []))).toEqual(['Rapier']);
  });
});

describe('striking with what is no weapon', () => {
  it('is four-sided, by strength, and with no practice, near or thrown', () => {
    const { me, battle } = dueling(armedHero('fighter', '5.1', [{ of: 'mace', count: 1 }]), '5.1');
    expect(improvisedOf(me)).toMatchObject([
      { name: IMPROVISED, bonus: 3, by: 'str', reach: 5, range: [20, 60], hit: { damage: [{ dice: '1d4+3' }] } },
    ]);
    expect(offered(battle, me, IMPROVISED).map(({ asks, isReady }) => [asks, isReady])).toEqual([['foe', true]]);
    expect(improvisedOf(dueling(dummy(), '5.1').me)).toEqual([]);
  });

  it('needs nothing in hand but the bow one has there from near, and something picked up from afar', () => {
    const near = bowing();
    const struck = handDoes(near.battle, near.me, IMPROVISED, { targets: ['foe'] }, rolls([15, 20]));
    expect(struck.filter(({ is }) => is === 'stow')).toEqual([]);
    expect(gripOf(near.battle, near.me)).toEqual(['Longbow']);
    const far = bowing(4);
    const thrown = handDoes(far.battle, far.me, IMPROVISED, { targets: ['foe'] }, rolls([15, 20]));
    expect(thrown).toEqual(expect.arrayContaining([{ is: 'stow', who: 'me', name: IMPROVISED, draws: true }]));
    expect(gripOf(far.battle, far.me)).toEqual(['Longbow']);
    expect(far.battle.dropped ?? []).toEqual([]);
  });
});
