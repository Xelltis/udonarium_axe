import type { CastInTurn } from '@axe/domain/rules5e/battle';
import { mayCastBeside, noteCast } from '@axe/domain/rules5e/casts-a-turn';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { battleOf, dummy, fighterIn } from '@axe/testing/rules5e-fights';

const CANTRIP: CastInTurn = { level: 0, as: 'action' };
const SPELL: CastInTurn = { level: 3, as: 'action' };
const QUICK_CANTRIP: CastInTurn = { level: 0, as: 'bonus', quickened: true };
const QUICK_SPELL: CastInTurn = { level: 1, as: 'bonus', quickened: true };

/** Whether one that has cast a spell in the turn of somebody may cast another beside it. */
function mayBeside(
  edition: RulesEdition,
  had: CastInTurn,
  next: Parameters<typeof mayCastBeside>[2],
  turn = 'me'
): boolean {
  const battle = battleOf([['me', dummy(), 5, 5]], { edition });
  battle.turn = turn;
  const me = fighterIn(battle, 'me');
  noteCast(battle, me, had);
  return mayCastBeside(battle, me, next);
}

describe('what may be cast beside what in a turn', () => {
  it('is by the newer rules no more than one spell with a slot', () => {
    const battle = battleOf([['me', dummy(), 5, 5]]);
    battle.turn = 'me';
    const me = fighterIn(battle, 'me');
    const next = { ...SPELL, slot: true };
    expect(mayCastBeside(battle, me, next)).toBe(true);
    me.spent.slot = true;
    expect([mayCastBeside(battle, me, next), mayCastBeside(battle, me, SPELL)]).toEqual([false, true]);
    battle.turn = 'foe';
    expect(mayCastBeside(battle, me, next)).toBe(true);
  });

  it('is by the newer rules no spell above a cantrip beside one that was quickened, whichever comes first', () => {
    expect([mayBeside('5.2.1', SPELL, QUICK_CANTRIP), mayBeside('5.2.1', SPELL, QUICK_SPELL)]).toEqual([false, false]);
    expect([mayBeside('5.2.1', QUICK_CANTRIP, SPELL), mayBeside('5.2.1', QUICK_SPELL, SPELL)]).toEqual([false, false]);
    expect([mayBeside('5.2.1', CANTRIP, QUICK_SPELL), mayBeside('5.2.1', QUICK_SPELL, CANTRIP)]).toEqual([true, true]);
    expect(mayBeside('5.2.1', SPELL, { ...SPELL, notSpell: true })).toBe(true);
  });

  it('is by the older rules nothing but a cantrip cast with an action beside one cast as a bonus action', () => {
    const bonus: CastInTurn = { level: 1, as: 'bonus' };
    expect([mayBeside('5.1', SPELL, bonus), mayBeside('5.1', CANTRIP, bonus)]).toEqual([false, true]);
    expect([mayBeside('5.1', bonus, SPELL), mayBeside('5.1', bonus, CANTRIP)]).toEqual([false, true]);
    expect([mayBeside('5.1', bonus, { ...SPELL, as: 'reaction' }), mayBeside('5.1', SPELL, SPELL)]).toEqual([
      false,
      true,
    ]);
    expect(mayBeside('5.1', SPELL, bonus, 'foe')).toBe(true);
  });
});
