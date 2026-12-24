import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { feetBetween, openGround } from '@axe/domain/rules5e/battle-ground';
import { doAside } from '@axe/domain/rules5e/casting-aside';
import { bideInured, hasCondition } from '@axe/domain/rules5e/conditions';
import { handUsesOf } from '@axe/domain/rules5e/hand';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const FAILED = [1, 20] as const;
const MADE = [20, 20] as const;
const COLS = 60;

/** A place that repels or attracts beasts, one of which stands within it, twenty feet from its middle. */
function placed(
  way: string,
  edition: RulesEdition
): { battle: Battle; beast: Fighter; centre: number; turn: (draw: Draw) => void } {
  const battle = battleOf(
    [
      ['me', casterOf({ 'antipathy-sympathy': 8 }), 5, 5],
      ['foe', dummy({ type: 'beast', hp: 200 }), 20, 5],
    ],
    { edition, ground: openGround(COLS, 11) }
  );
  const me = fighterIn(battle, 'me');
  const beast = fighterIn(battle, 'foe');
  battle.turn = 'me';
  const centre = 5 * battle.ground.grid.cols + 16;
  const use = handUsesOf({ ...battle, leisure: true }, me).find(
    ({ name, way: how }) => name === 'antipathy-sympathy' && how === way
  )!;
  doAside(battle, me, { key: use.key, at: centre }, rolls());
  const turn = (draw: Draw): void => {
    battle.turn = 'foe';
    beginTurn(battle, beast, draw);
    endTurn(battle, beast, draw);
  };
  return { battle, beast, centre, turn };
}

describe('a place that some kind of creature is kept from, or drawn to', () => {
  it('has one of them flee the middle of it, and save again only as it ends a turn out of it', () => {
    const { battle, beast, centre, turn } = placed('antipathy', '5.2.1');
    turn(rolls(FAILED));
    expect(hasCondition(beast, 'frightened')).toBe(true);
    expect(beast.effects.find(({ flees }) => flees)?.spot).toBe(centre);
    turn(rolls(MADE));
    expect(hasCondition(beast, 'frightened')).toBe(true);
    beast.at = 5 * battle.ground.grid.cols + 55;
    turn(rolls(FAILED));
    expect(hasCondition(beast, 'frightened')).toBe(true);
    turn(rolls(MADE));
    expect([hasCondition(beast, 'frightened'), beast.inured?.map(({ name }) => name)]).toEqual([
      false,
      ['antipathy-sympathy'],
    ]);
  });

  it('has one of them come to it where it draws, asking nothing more of it in there, and of one that saved for a minute', () => {
    const { battle, beast, centre, turn } = placed('sympathy', '5.1');
    turn(rolls(FAILED));
    expect(hasCondition(beast, 'charmed')).toBe(true);
    turn(rolls(MADE));
    expect(feetBetween(battle.ground.grid, beast, { at: centre, span: 1 })).toBeLessThanOrEqual(5);
    const other = placed('sympathy', '5.1');
    other.turn(rolls(MADE));
    expect(hasCondition(other.beast, 'charmed')).toBe(false);
    other.turn(rolls(FAILED));
    expect(hasCondition(other.beast, 'charmed')).toBe(false);
    bideInured(other.beast, 10);
    other.turn(rolls(FAILED));
    expect(hasCondition(other.beast, 'charmed')).toBe(true);
  });
});
