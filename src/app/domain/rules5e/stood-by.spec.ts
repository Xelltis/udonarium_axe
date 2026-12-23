import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { strike } from '@axe/domain/rules5e/blows';
import { withTrait } from '@axe/domain/rules5e/gear-kit';
import { withGear } from '@axe/domain/rules5e/magic-items';
import type { AttackAction, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const SHIELD = 'arrow-catching-shield';
const BOW: AttackAction = {
  kind: 'attack',
  name: 'Longbow',
  text: '',
  to: 'ranged',
  bonus: 5,
  range: [150, 600],
  hit: { damage: [{ dice: '1d8', type: 'piercing' }] },
};

describe.each(EDITIONS)('a shield that draws arrows to whoever bears it, by the %s rules', (edition) => {
  const bearer = (): Creature => withGear(dummy({ ac: 16, hp: 60, tags: ['shield'] }), [SHIELD], edition);

  function shot(
    {
      action = BOW,
      foeAt = 15,
      mine = bearer(),
      hp = 5,
    }: Partial<Record<'action', AttackAction>> & {
      foeAt?: number;
      mine?: Creature;
      hp?: number;
    } = {},
    face = 12
  ): { battle: Battle; friend: Fighter; me: Fighter; foe: Fighter; beats: Beat[] } {
    const battle = battleOf(
      [
        ['foe', dummy({ actions: [action] }), foeAt, 5],
        ['friend', dummy({ hp }), 5, 5],
        ['me', mine, 5, 6],
      ],
      { edition }
    );
    const [foe, friend, me] = ['foe', 'friend', 'me'].map((id) => fighterIn(battle, id));
    const beats = strike(battle, foe, action, friend, rolls([face, 20], [face, 20], [4, 8]));
    return { battle, friend, me, foe, beats };
  }

  const struckIn = (beats: readonly Beat[]) =>
    beats.flatMap((beat) => (beat.is === 'attack' ? [{ target: beat.target, ac: beat.ac, hit: beat.hit }] : []));

  it('has whoever bears it take the place of one likelier to fall, with the reaction and two more to the armour class', () => {
    const { beats, me, friend } = shot();
    expect(struckIn(beats)).toEqual([{ target: 'me', ac: 18, hit: false }]);
    expect(beats[0]).toEqual({ is: 'use', who: 'me', name: SHIELD, as: 'reaction', targets: ['friend'] });
    expect([me.reacted, friend.hp]).toEqual([true, 5]);
  });

  it('leaves alone a blow from near, one at somebody further off, and one that would do its bearer more harm', () => {
    const club: AttackAction = { ...BOW, name: 'Club', to: 'melee', range: undefined, reach: 5 };
    const both: AttackAction = { ...BOW, name: 'Dagger', to: 'either', reach: 5, range: [20, 60] };
    expect(struckIn(shot({ action: club, foeAt: 6 }).beats)[0].target).toBe('friend');
    expect(struckIn(shot({ action: both, foeAt: 6 }).beats)[0].target).toBe('friend');
    expect(struckIn(shot({ hp: 400 }).beats)[0].target).toBe('friend');
    const away = shot();
    away.me.at = 5 * 20 + 2;
    away.me.reacted = false;
    expect(struckIn(strike(away.battle, away.foe, BOW, away.friend, rolls([12, 20])))[0].target).toBe('friend');
  });

  it('is struck at from afar however near whoever shoots is', () => {
    const { beats } = shot({ foeAt: 3 }, 19);
    expect(struckIn(beats)).toEqual([{ target: 'me', ac: 18, hit: true }]);
  });

  it('has no say in it where it is forced to, for a foe as well, and spells may be left out of that', () => {
    const forced = (action: AttackAction, side: Fighter['side']): string => {
      const cursed = withTrait(dummy({ hp: 5 }), 'Curse', 'missileWard', {
        catches: { feet: 10, forced: true, weapon: 'afar' },
      });
      const { battle, friend, me, foe } = shot({ mine: cursed });
      Object.assign(me, { side, reacted: true, at: 5 * 20 + 3, hp: 5 });
      return struckIn(strike(battle, foe, action, friend, rolls([12, 20])))[0].target;
    };
    expect([forced(BOW, 'party'), forced({ ...BOW, spell: true }, 'party')]).toEqual(['me', 'friend']);
  });
});
