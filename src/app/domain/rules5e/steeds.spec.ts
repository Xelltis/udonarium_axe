import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { asideUsesOf, doAside } from '@axe/domain/rules5e/casting-aside';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { battleOf, casterOf, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const FIND = 'find-steed';

/** Somebody who may find a steed. */
function finder(edition: RulesEdition): { battle: Battle; me: Fighter } {
  const battle = battleOf([['me', casterOf({ [FIND]: 2 }), 5, 5]], { edition });
  return { battle, me: fighterIn(battle, 'me') };
}

const usesOf = (battle: Battle, me: Fighter) => asideUsesOf(battle, me).filter(({ name }) => name === FIND);
const waysOf = (battle: Battle, me: Fighter): string[] => [...new Set(usesOf(battle, me).map(({ way = '' }) => way))];
const steedOf = (battle: Battle): Fighter => battle.fighters.find((one) => one.calledBy === 'me' && !one.dead)!;

function find(battle: Battle, me: Fighter, way: string, at = 5 * 20 + 7): Fighter {
  const use = usesOf(battle, me).find((one) => one.way === way && one.isReady)!;
  doAside(battle, me, { key: use.key, at }, rolls());
  return steedOf(battle);
}

describe('finding a steed', () => {
  it('has its caster choose a form of five and a kind of spirit by the older rules, clever enough to be talked to', () => {
    const { battle, me } = finder('5.1');
    const ways = waysOf(battle, me);
    const forms = new Set(ways.map((way) => way.split('@')[0]));
    expect([...forms].sort()).toEqual(['camel', 'elk', 'mastiff', 'pony', 'warhorse']);
    expect(ways).toHaveLength(15);
    const own = rulesShelf('5.1').monster('mastiff');
    const steed = find(battle, me, 'mastiff@celestial');
    expect(own.scores[3]).toBeLessThan(6);
    expect(steed.creature).toMatchObject({ id: 'mastiff', type: 'celestial', hp: own.hp });
    expect(steed.creature.scores[3]).toBe(6);
    expect(steed.creature.saves[3]).toBe(-2);
  });

  it('has its caster choose the kind of the steed by the newer rules', () => {
    const { battle, me } = finder('5.2.1');
    expect(waysOf(battle, me).sort()).toEqual(['celestial', 'fey', 'fiend']);
    expect(find(battle, me, 'fey').creature).toMatchObject({ id: 'otherworldly-steed', type: 'fey' });
    expect(steedOf(battle).follows).toBe(true);
  });

  it.each(['5.1', '5.2.1'] as const)(
    'has one at a time alone, the one before gone as another comes (%s)',
    (edition) => {
      const { battle, me } = finder(edition);
      const [first, second] = waysOf(battle, me);
      const one = find(battle, me, first);
      const other = find(battle, me, second, 7 * 20 + 2);
      expect([one.dead, other.dead ?? false]).toEqual([true, false]);
      expect(battle.fighters.filter(({ calledBy, dead }) => calledBy === 'me' && !dead)).toEqual([other]);
    }
  );

  it('goes as its caster dies by the newer rules, and stays by the older', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const { battle, me } = finder(edition);
      const steed = find(battle, me, waysOf(battle, me)[0]);
      me.dead = true;
      settleStanding(battle, rolls());
      expect(steed.dead ?? false).toBe(edition === '5.2.1');
    }
  });
});
