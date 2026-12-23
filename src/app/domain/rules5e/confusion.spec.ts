import { type Battle, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { feetLeft } from '@axe/domain/rules5e/conditions';
import { actAddled } from '@axe/domain/rules5e/confusion';
import type { BoonGiven, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const HARDY = { hp: 200 };
const STRIKES = [7, 10] as const;
const HIT = [15, 20] as const;

/** One whose wits something has scattered, with somebody beside it or nobody near. */
function addled(edition: RulesEdition, isMet: boolean, by: BoonGiven['addled'] = true) {
  const battle = battleOf(
    [
      ['foe', dummy(HARDY), 5, 5],
      ['me', dummy(HARDY), isMet ? 6 : 15, 5],
    ],
    { edition }
  );
  const foe = fighterIn(battle, 'foe');
  foe.effects = [{ name: 'confusion', from: 'me', boon: { addled: by } }];
  foe.spent = freshTurn();
  return { battle, foe };
}

const left = (battle: Battle, foe: Fighter) => ({
  action: !foe.spent.action,
  bonus: !foe.spent.bonus,
  feet: Math.max(0, feetLeft(battle, foe)),
});

describe('the confused that strike at whoever is by them', () => {
  it('have their move and bonus action left by the older rules', () => {
    const { battle, foe } = addled('5.1', true);
    const beats = actAddled(battle, foe, rolls(STRIKES, HIT));
    expect(beats.flatMap((beat) => (beat.is === 'attack' ? [beat.target] : []))).toEqual(['me']);
    expect(left(battle, foe)).toEqual({ action: false, bonus: true, feet: 30 });
  });

  it('do nothing all turn by the older rules with nobody in reach', () => {
    const { battle, foe } = addled('5.1', false);
    expect(actAddled(battle, foe, rolls(STRIKES))).toHaveLength(1);
    expect(left(battle, foe)).toEqual({ action: false, bonus: false, feet: 0 });
  });

  it.each([true, false])('have nothing left by the newer rules, whether anybody is in reach or not (%s)', (isMet) => {
    const { battle, foe } = addled('5.2.1', isMet);
    actAddled(battle, foe, rolls(STRIKES, HIT));
    expect(left(battle, foe)).toEqual({ action: false, bonus: false, feet: 0 });
  });

  it('have nothing left where it is a mouther they heard babble', () => {
    const { battle, foe } = addled('5.1', true, 'babble');
    const beats = actAddled(battle, foe, rolls([8, 8], HIT));
    expect(beats.some((beat) => beat.is === 'attack')).toBe(true);
    expect(left(battle, foe)).toEqual({ action: false, bonus: false, feet: 0 });
  });
});
