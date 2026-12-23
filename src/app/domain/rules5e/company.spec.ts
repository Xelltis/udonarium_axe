import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { isInCompany } from '@axe/domain/rules5e/company';
import { handUsesOf } from '@axe/domain/rules5e/hand';
import { die } from '@axe/domain/rules5e/harm';
import { restLong } from '@axe/domain/rules5e/resting';
import { usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

type Placed = Parameters<typeof battleOf>[0][number];

const COVEN = { of: 'hag', count: 2, feet: 30 };
const SPELLS = ['augury', 'find-familiar', 'identify', 'locate-object', 'scrying', 'unseen-servant'];
const hag = (id: string) => rulesShelf('5.2.1').monster(id)!;

/** A sea hag at one end, with others at so many cells from it. */
function coven(...others: [id: string, creature: string, cells: number][]): { battle: Battle; me: Fighter } {
  const placed = others.map(([id, creature, cells]): Placed => [id, hag(creature), 2 + cells, 5]);
  const battle = battleOf([['foe', hag('sea-hag'), 2, 5], ...placed], { edition: '5.2.1' });
  return { battle, me: fighterIn(battle, 'foe') };
}

const isIn = ({ battle, me }: ReturnType<typeof coven>): boolean => isInCompany(battle, me, COVEN);

describe('the company something takes', () => {
  it('is as many of the kind on the side of whoever does it, near enough', () => {
    expect(isIn(coven(['foe2', 'green-hag', 6], ['foe3', 'night-hag', 2]))).toBe(true);
    expect(isIn(coven(['foe2', 'green-hag', 7], ['foe3', 'night-hag', 2]))).toBe(false);
    expect(isIn(coven(['a', 'green-hag', 3], ['foe3', 'night-hag', 2]))).toBe(false);
    expect(isIn(coven(['foe2', 'ogre', 3], ['foe3', 'night-hag', 2]))).toBe(false);
  });

  it('counts one in a shape it has taken on for what it is, and nobody that has but the shape of one', () => {
    const met = coven(['foe2', 'green-hag', 3], ['foe3', 'night-hag', 2]);
    const taken = fighterIn(met.battle, 'foe3');
    taken.unshifted = taken.creature;
    taken.creature = hag('commoner');
    expect(isIn(met)).toBe(true);
    taken.unshifted = hag('ogre');
    taken.creature = hag('night-hag');
    expect(isIn(met)).toBe(false);
  });

  it('counts those about that are not in the fight, and none of the dead', () => {
    const met = coven(['foe2', 'green-hag', 3], ['foe3', 'night-hag', 2]);
    const { battle } = met;
    const [last] = battle.fighters.splice(2, 1);
    expect(isIn(met)).toBe(false);
    battle.about = [last];
    expect(isIn(met)).toBe(true);
    die(battle, fighterIn(battle, 'foe2'), rolls());
    expect(isIn(met)).toBe(false);
  });
});

describe('the magic of a coven', () => {
  const offered = ({ battle, me }: ReturnType<typeof coven>): string[] =>
    handUsesOf(battle, me)
      .filter(({ isReady, sort, name }) => isReady && sort === 'spell' && SPELLS.includes(name))
      .map(({ name }) => name);

  it('is there for a hag with two more by her, each spell once between long rests', () => {
    const met = coven(['foe2', 'green-hag', 3], ['foe3', 'night-hag', 2]);
    expect(SPELLS.filter((spell) => !offered(met).includes(spell))).toEqual([]);
    const { battle, me } = met;
    const augury = usesOf(battle, me, 'action').filter(({ cast }) => cast && SPELLS.includes(cast.spell.id));
    expect(augury.every(({ action }) => action.kind === 'spells' && action.dc === 11 && action.ability === 'int')).toBe(
      true
    );
    me.used['Coven Magic/augury'] = 1;
    restLong(me, '5.2.1');
    expect(me.used).toEqual({});
  });

  it('is not there for one alone, or by the older rules', () => {
    expect(offered(coven(['foe2', 'green-hag', 3]))).toEqual([]);
    const all = ['green-hag', 'night-hag', 'sea-hag'].map((id) => rulesShelf('5.1').monster(id)!);
    expect(
      all.flatMap(({ traits = [], actions = [] }) => [...traits, ...actions]).filter(({ name }) => /Coven/.test(name))
    ).toEqual([]);
  });
});
