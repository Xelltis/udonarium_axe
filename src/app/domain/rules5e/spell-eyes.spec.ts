import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { asideUsesOf, doAside, mayDoAside, secondsAside } from '@axe/domain/rules5e/casting-aside';
import { cellsToPutAt } from '@axe/domain/rules5e/hand';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { isWatched } from '@axe/domain/rules5e/spell-eyes';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 20;
const cell = (col: number, row: number): number => row * COLS + col;
const BOOKS = ['5.1', '5.2.1'] as const satisfies readonly RulesEdition[];

/** One left of a wall with a gap at the bottom of it, who has seen but the left side, and a foe on the right. */
function walled(spell: string, edition: RulesEdition = '5.2.1'): { battle: Battle; me: Fighter } {
  const ground = openGround(COLS, 10);
  for (let row = 0; row < 8; row++) ground.cells[cell(5, row)] = GROUND.solid | GROUND.opaque;
  const battle = battleOf(
    [
      ['me', casterOf({ [spell]: 5 }), 1, 1],
      ['foe', dummy(), 9, 1],
    ],
    { edition, ground }
  );
  battle.floor = { things: () => [], doors: new Set(), natural: false, isKnown: (at) => at % COLS < 5 };
  return { battle, me: fighterIn(battle, 'me') };
}

const keyOf = (battle: Battle, me: Fighter, spell: string, part = '/spell/'): string =>
  asideUsesOf(battle, me).find(({ key, name }) => name === spell && key.includes(part))!.key;

describe('eyes put somewhere by a spell', () => {
  it.each(BOOKS)('is put where the party has been or just past that, however far, by %s', (edition) => {
    for (const spell of ['clairvoyance', 'scrying']) {
      const { battle, me } = walled(spell, edition);
      const key = keyOf(battle, me, spell);
      const at = (col: number, row: number): boolean => mayDoAside(battle, me, { key, at: cell(col, row) });
      expect([at(4, 9), at(6, 1), at(5, 1), at(9, 1)]).toEqual([true, true, false, false]);
      expect(isWatched(battle, fighterIn(battle, 'foe'))).toBe(false);
      expect(doAside(battle, me, { key, at: cell(6, 1) }, rolls())).not.toBeNull();
      expect([battle.standing[0].eye, battle.standing[0].centre]).toEqual([{}, cell(6, 1)]);
      expect(isWatched(battle, fighterIn(battle, 'foe'))).toBe(true);
    }
  });

  it.each([
    ['5.1', 'action'],
    ['5.2.1', 'bonus'],
  ] as const)(
    'goes thirty feet at a time round what is solid with an action or a bonus action, by %s',
    (edition, as) => {
      const { battle, me } = walled('arcane-eye', edition);
      const key = keyOf(battle, me, 'arcane-eye');
      expect(mayDoAside(battle, me, { key, at: cell(6, 1) })).toBe(false);
      doAside(battle, me, { key, at: cell(4, 6) }, rolls());
      const moves = keyOf(battle, me, 'arcane-eye', '/standing/');
      expect([moves.split('/')[0], secondsAside(battle, me, moves)]).toEqual([as, 6]);
      const fresh = { ...battle, leisure: true as const, turn: 'me' };
      const reach = cellsToPutAt(fresh, me, moves);
      const [round, past, high, wall] = [cell(6, 6), cell(7, 7), cell(6, 1), cell(5, 5)].map((at) =>
        reach.includes(at)
      );
      expect([round, past, high, wall]).toEqual([true, true, false, false]);
      doAside(battle, me, { key: moves, at: cell(7, 7) }, rolls());
      expect(battle.standing[0].centre).toBe(cell(7, 7));
    }
  );

  it('sees into the dark but so far', () => {
    const { battle, me } = walled('arcane-eye');
    const foe = fighterIn(battle, 'foe');
    foe.at = cell(3, 5);
    battle.ground.cells[foe.at] |= GROUND.dark;
    battle.ground.cells[cell(1, 9)] |= GROUND.dark;
    doAside(battle, me, { key: keyOf(battle, me, 'arcane-eye'), at: cell(4, 1) }, rolls());
    expect([isWatched(battle, foe), isWatched(battle, { at: cell(1, 9), span: 1 })]).toEqual([true, false]);
    battle.standing[0].eye = {};
    expect(isWatched(battle, foe)).toBe(false);
  });
});
