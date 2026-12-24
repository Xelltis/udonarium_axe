import { heldThingsOf } from '@axe/domain/rules5e/grips';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { withGear } from '@axe/domain/rules5e/magic-items';
import { type AttackAction, RULES_EDITIONS, type RulesEdition } from '@axe/domain/rules5e/rules-data';
import { heroOf } from '@axe/testing/rules5e-adventurers';
import { battleOf, dummy, fighterIn, rolls, seededDraw } from '@axe/testing/rules5e-fights';

const NEAR = 5 * 20 + 6;

/** A blow that fells whatever it is struck at, and one that hurts it a little. */
const blow = (name: string, dice: string): AttackAction => ({
  kind: 'attack',
  name,
  text: '',
  to: 'melee',
  bonus: 30,
  reach: 15,
  hit: { damage: [{ dice, type: 'force' }] },
});

/** Somebody who has just called a creature up with something they have on, and a foe beside that. */
function calling(id: string, edition: RulesEdition) {
  const battle = battleOf(
    [
      ['me', withGear(heroOf('cleric', 5, edition), [id], edition), 5, 5],
      ['foe', dummy({ actions: [blow('Crush', '900'), blow('Nudge', '1')] }), 9, 5],
    ],
    { edition }
  );
  const [me, foe] = ['me', 'foe'].map((who) => fighterIn(battle, who));
  me.grip = heldThingsOf(me);
  const use = handUsesOf(battle, me).find(({ name }) => name === id)!;
  doByHand(battle, me, { key: use.key, ...(use.asks === 'places' ? { points: [NEAR] } : { at: NEAR }) }, seededDraw(1));
  const [come] = battle.fighters.filter(({ calledBy }) => calledBy === 'me');
  battle.turn = 'foe';
  const strike = (name: string) =>
    doByHand(battle, foe, { key: `action/blow/${name}`, targets: [come.id] }, rolls([10, 20])) ?? [];
  return { battle, me, come, strike };
}

describe('what somebody called a creature up with once that has died', () => {
  it.each(RULES_EDITIONS)('is shattered with its snake for a staff, and no staff any more, by %s', (edition) => {
    const { battle, me, strike } = calling('staff-of-the-python', edition);
    expect(strike('Crush')).toContainEqual({ is: 'broken', who: 'me', name: 'staff-of-the-python', as: 'gone' });
    expect(battle.gearCame).toEqual([{ who: 'me', id: 'staff-of-the-python', as: 'gone' }]);
    expect(me.creature.gear).toEqual([]);
    expect(handUsesOf(battle, me).some(({ name }) => name === 'staff-of-the-python')).toBe(false);
  });

  it.each(RULES_EDITIONS)('is only a ring any more for one a djinni came out of, by %s', (edition) => {
    const { battle, strike } = calling('ring-of-djinni-summoning', edition);
    strike('Crush');
    expect(battle.gearCame).toEqual([{ who: 'me', id: 'ring-of-djinni-summoning', as: 'plain' }]);
  });

  it('is as it was where the creature is only hurt, or where nothing comes of its death', () => {
    const snake = calling('staff-of-the-python', '5.2.1');
    snake.strike('Nudge');
    expect(snake.come.hp).toBeGreaterThan(0);
    const griffon = calling('figurine-of-the-bronze-griffon', '5.2.1');
    griffon.strike('Crush');
    expect(griffon.come.hp).toBe(0);
    expect([snake.battle.gearCame, griffon.battle.gearCame]).toEqual([undefined, undefined]);
  });
});
