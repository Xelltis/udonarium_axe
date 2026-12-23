import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { strike } from '@axe/domain/rules5e/blows';
import type { AttackAction } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, dealtTo, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

/** A barbarian with a greataxe in its turn, a foe beside it, two more beside both, one beside that foe alone, and one beside the barbarian alone. */
function fight(edition: '5.1' | '5.2.1' = '5.2.1'): Battle {
  const battle = battleOf(
    [
      ['me', adventurerOf('barbarian', 1, edition), 5, 5],
      ['foe', dummy({ hp: 100 }), 6, 5],
      ['foe-strong', dummy({ hp: 90 }), 6, 4],
      ['foe-weak', dummy({ hp: 80 }), 6, 6],
      ['foe-behind', dummy({ hp: 5 }), 7, 5],
      ['foe-aside', dummy({ hp: 5 }), 4, 5],
    ],
    { edition }
  );
  beginTurn(battle, fighterIn(battle, 'me'), rolls());
  fighterIn(battle, 'me').spent.savaged = true;
  return battle;
}

const axeOf = ({ creature }: Fighter): AttackAction =>
  (creature.actions ?? []).find((one): one is AttackAction => one.kind === 'attack' && one.name === 'Greataxe')!;

const swing = (battle: Battle, draw: Draw, at = 'foe'): Beat[] => {
  const me = fighterIn(battle, 'me');
  return strike(battle, me, axeOf(me), fighterIn(battle, at), draw);
};

const struckAt = (beats: readonly Beat[]): string[] =>
  beats.flatMap((beat) => (beat.is === 'attack' ? [beat.target] : []));

const hits = [15, 20] as const;

describe('a weapon that cleaves', () => {
  it('goes on into a second creature near the first, without the strength of whoever swings it', () => {
    const battle = fight();
    const beats = swing(battle, rolls(hits, [6, 12], hits, [6, 12]));
    expect(struckAt(beats)).toEqual(['foe', 'foe-weak']);
    expect(dealtTo(beats, 'foe').slashing).toBe(6 + axeOf(fighterIn(battle, 'me')).plus!);
    expect(dealtTo(beats, 'foe-weak')).toEqual({ slashing: 6 });
  });

  it('is asked whom of those within its reach and beside the first', () => {
    const { asked, done } = askedThrough(fight, swing, rolls(hits, [6, 12], hits), ['foe-strong']);
    expect(asked.map(({ about, options }) => [about.is, options.map(({ id }) => id)])).toEqual([
      ['cleaves', ['foe-strong', 'foe-weak']],
    ]);
    expect(struckAt(done)).toEqual(['foe', 'foe-strong']);
  });

  it('does so once a turn, whoever’s turn that is, and only as it hits', () => {
    const battle = fight();
    expect(struckAt(swing(battle, rolls([1, 20])))).toEqual(['foe']);
    expect(struckAt(swing(battle, rolls(hits)))).toHaveLength(2);
    expect(struckAt(swing(battle, rolls(hits)))).toHaveLength(1);
    beginTurn(battle, fighterIn(battle, 'foe'), rolls());
    expect(struckAt(swing(battle, rolls(hits)))).toHaveLength(2);
  });

  it('is not of the older rules', () => {
    expect(struckAt(swing(fight('5.1'), rolls(hits)))).toEqual(['foe']);
  });
});
