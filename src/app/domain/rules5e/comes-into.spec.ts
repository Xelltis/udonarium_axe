import type { Battle } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import { asideUsesOf, doAside } from '@axe/domain/rules5e/casting-aside';
import type { Creature } from '@axe/domain/rules5e/rules-data';
import { comesInto } from '@axe/domain/rules5e/standing-spells';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 40;
const cell = (col: number, row: number): number => row * COLS + col;

describe('comesInto', () => {
  /** A caster with a foe on its way to where a spell of the caster lies about the cell at 20, 10. */
  function met(spell: string, slot: number, foe: Partial<Creature> = {}): Battle {
    const battle = battleOf(
      [
        ['a', casterOf({ [spell]: slot }, { hp: 100 }), 5, 10],
        ['foe', dummy({ hp: 100, ...foe }), 35, 10],
      ],
      { ground: openGround(COLS, 20), pouch: { gold: 5000 } }
    );
    battle.turn = 'a';
    return battle;
  }

  function laid(spell: string, slot: number): Battle {
    const battle = met(spell, slot);
    const a = fighterIn(battle, 'a');
    a.spent = freshTurn();
    perform(
      battle,
      a,
      usesOf(battle, a, 'action').find(({ cast }) => cast)!,
      { at: cell(20, 10) },
      rolls()
    );
    expect(battle.standing).toHaveLength(1);
    return battle;
  }

  /** Whether each step of the foe along row 10 comes into what lies there, from the first column on. */
  const steps = (battle: Battle, cols: readonly number[]): boolean[] =>
    cols.slice(1).map((col, nth) => comesInto(battle, fighterIn(battle, 'foe'), cell(cols[nth], 10), cell(col, 10)));

  it('is so of the step into an area that asks something of whoever comes into it, and of none within it', () => {
    expect(steps(laid('cloudkill', 5), [26, 25, 24, 23, 22, 21])).toEqual([false, true, false, false, false]);
  });

  it('is not so of an area that does nothing to anybody', () => {
    expect(steps(laid('fog-cloud', 1), [26, 25, 24, 23, 22])).toEqual([false, false, false, false]);
  });

  it('is so of a step that sets off a glyph there', () => {
    const battle = met('glyph-of-warding', 3);
    const a = fighterIn(battle, 'a');
    const foe = fighterIn(battle, 'foe');
    a.at = cell(19, 10);
    battle.turn = '';
    foe.effects.push({ name: 'x', from: 'a', condition: 'blinded' });
    const use = asideUsesOf(battle, a).find(({ way }) => way === 'fire')!;
    doAside(battle, a, { key: use.key, at: cell(20, 10) }, rolls());
    foe.effects = [];
    expect(battle.standing[0]?.glyph).toBeDefined();
    expect(steps(battle, [24, 23, 22])).toEqual([false, false]);
    expect(steps(battle, [22, 21])).toEqual([true]);
  });
});
