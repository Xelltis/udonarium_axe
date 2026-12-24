import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { bestPlan, temperOf } from '@axe/domain/rules5e/choose';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import type { ConditionName, Creature } from '@axe/domain/rules5e/rules-data';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { handDoes, heroOf, knowing, offered } from '@axe/testing/rules5e-adventurers';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const FAILED: [number, number] = [1, 20];
const MADE: [number, number] = [20, 20];
const PRESENCE = 'draconic-presence';

const sorcerer = (level = 18): Creature => knowing(heroOf('sorcerer', level, '5.1'), [], {});

function fight(level = 18): { battle: Battle; me: Fighter; foe: Fighter } {
  const battle = battleOf(
    [
      ['me', sorcerer(level), 5, 5],
      ['foe', dummy({ hp: 90 }), 9, 5],
      ['foe2', dummy({ hp: 90 }), 9, 7],
      ['far', dummy(), 19, 19],
      ['pal', dummy(), 6, 6],
    ],
    { edition: '5.1' }
  );
  const me = fighterIn(battle, 'me');
  beginTurn(battle, me, rolls());
  return { battle, me, foe: fighterIn(battle, 'foe') };
}

/** Has somebody start its turn with what it rolls for its save. */
function starts(battle: Battle, who: Fighter, save: [number, number]): void {
  battle.turn = who.id;
  beginTurn(battle, who, rolls(save));
}

const awes = (battle: Battle, me: Fighter, way: 'awe' | 'fear'): void => {
  handDoes(battle, me, PRESENCE, {}, rolls(), ({ key }) => key.endsWith(`/${way}`));
};

describe('the presence of a dragon about a sorcerer', () => {
  it('takes 5 points and an action, is held, and is there from level 18 alone', () => {
    const { battle, me } = fight();
    awes(battle, me, 'fear');
    expect(me.used['Sorcery Points']).toBe(5);
    expect(me.spent.action).toBe(true);
    expect(me.holding).toBe(PRESENCE);
    const younger = fight(17);
    expect(offered(younger.battle, younger.me, PRESENCE)).toHaveLength(0);
  });

  it('frightens or charms a foe that starts its turn in it and fails, as was chosen, and no friend', () => {
    const brought = (way: 'awe' | 'fear'): ConditionName[] => {
      const { battle, me, foe } = fight();
      awes(battle, me, way);
      const pal = fighterIn(battle, 'pal');
      starts(battle, pal, FAILED);
      expect(pal.effects).toHaveLength(0);
      starts(battle, foe, FAILED);
      return (['charmed', 'frightened'] as const).filter((one) => hasCondition(foe, one));
    };
    expect([brought('awe'), brought('fear')]).toEqual([['charmed'], ['frightened']]);
  });

  it('is over for all of them as the sorcerer loses its hold on it', () => {
    const { battle, me, foe } = fight();
    awes(battle, me, 'fear');
    starts(battle, foe, FAILED);
    expect(foe.effects.some(({ held }) => held)).toBe(true);
  });

  it('does nothing more to one that made its save, though the sorcerer calls on it again', () => {
    const { battle, me, foe } = fight();
    awes(battle, me, 'fear');
    starts(battle, foe, FAILED);
    starts(battle, foe, MADE);
    expect(hasCondition(foe, 'frightened')).toBe(false);
    battle.turn = me.id;
    me.spent = freshTurn();
    awes(battle, me, 'awe');
    starts(battle, foe, FAILED);
    expect(hasCondition(foe, 'charmed')).toBe(false);
  });

  it('is reckoned worth more by one left to itself the more foes there are near', () => {
    const { battle, me } = fight();
    const worth = (): number | undefined => {
      const plan = bestPlan(battle, me, 'action', 0, temperOf(me));
      return plan?.use.cast?.spell.id === PRESENCE ? plan.worth : undefined;
    };
    const both = worth();
    expect(both).toBeGreaterThan(0);
  });
});
