import { AskedNow, askingWith } from '@axe/domain/rules5e/asking';
import type { Battle } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { creatureZoneOf } from '@axe/domain/rules5e/creature-zones';
import type { Creature, Spell } from '@axe/domain/rules5e/rules-data';
import { shovedByThem } from '@axe/domain/rules5e/wall-shoves';
import { battleOf, dummy, fighterIn, rulesShelf } from '@axe/testing/rules5e-fights';

const COLS = 20;
const cell = (col: number, row: number): number => row * COLS + col;
const ICE = creatureZoneOf('ice-devil-wall', '5.1')!;
/** A line of ice across the sixth row, through whoever stands there. */
const LAID = { points: [cell(3, 5), cell(8, 5)] };

function facing(foe: Partial<Creature> = {}): Battle {
  return battleOf(
    [
      ['foe-devil', dummy(), 5, 9],
      ['b', dummy(foe), 5, 5],
    ],
    { edition: '5.1', ground: openGround(COLS, 12) }
  );
}

const shoved = (battle: Battle, spell: Spell = ICE) =>
  shovedByThem(battle, fighterIn(battle, 'foe-devil'), spell, LAID)?.pushes;

describe('shovedByThem', () => {
  it('has whom a wall cuts go out by the shortest way where nobody is asked', () => {
    expect(shoved(facing())).toEqual({ b: cell(5, 4) });
  });

  it('asks one somebody plays which side of it they end up on', () => {
    const battle = facing();
    battle.asking = askingWith(({ id }) => id !== 'b', []);
    let asked: AskedNow | null = null;
    try {
      shoved(battle);
    } catch (thrown) {
      asked = thrown as AskedNow;
    }
    expect(asked?.asked).toMatchObject({
      who: 'b',
      about: { is: 'shoved', who: 'foe-devil', name: 'ice-devil-wall' },
      options: [{ cell: cell(5, 4) }, { cell: cell(5, 6) }],
    });
    const { key } = asked!.asked;
    battle.asking = askingWith(({ id }) => id !== 'b', [{ key, pick: `${cell(5, 6)}` }]);
    expect(shoved(battle)).toEqual({ b: cell(5, 6) });
  });

  it('asks nobody of the one side of it there is room on', () => {
    const battle = facing();
    battle.asking = askingWith(() => false, []);
    for (let col = 0; col < COLS; col++) battle.ground.cells[cell(col, 6)] = GROUND.solid;
    expect(shoved(battle)).toEqual({});
  });

  it('asks nobody who can do nothing, nor of a wall its caster pushes them out of', () => {
    const battle = facing();
    battle.asking = askingWith(() => false, []);
    fighterIn(battle, 'b').effects.push({ name: 'x', from: 'foe-devil', condition: 'stunned', until: 'cured' });
    expect(shoved(battle)).toEqual({});
    const stone = rulesShelf('5.1').spellOf('wall-of-stone')!;
    expect(shovedByThem(battle, fighterIn(battle, 'foe-devil'), stone, LAID)).toBe(LAID);
  });
});
