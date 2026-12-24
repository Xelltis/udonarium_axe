import type { Battle, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { doByHand, foundBy, handUsesOf, told } from '@axe/domain/rules5e/hand';
import { placeSpotsBy, placesPutBy } from '@axe/domain/rules5e/hand-places';
import { LIGHTS_AS_ONE, LIGHTS_EACH, lightWaysOf, mayRelight, relitAt } from '@axe/domain/rules5e/relighting';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { battleOf, casterOf, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const BOOKS = ['5.1', '5.2.1'] as const satisfies readonly RulesEdition[];
const SPELL = 'dancing-lights';
const COLS = 40;
const at = (col: number, row: number) => row * COLS + col;
const key = `bonus/standing/${SPELL}/${LIGHTS_EACH}`;

/** A long hall with somebody who has put up lights at some cells. */
function lit(points: number[], edition: RulesEdition = '5.2.1'): { battle: Battle; me: Fighter; left: StandingSpell } {
  const battle = battleOf([['me', casterOf({ [SPELL]: 1 }), 2, 5]], { edition, ground: openGround(COLS, 12) });
  const me = fighterIn(battle, 'me');
  const { key: put } = handUsesOf(battle, me).find(({ name }) => name === SPELL)!;
  doByHand(battle, me, { key: put, points }, rolls());
  me.spent = freshTurn();
  return { battle, me, left: battle.standing[0] };
}

describe('the lights a spell put up, each moved where its caster will', () => {
  it.each(BOOKS)('are moved so or all as one, but where there is one alone, by %s', (edition) => {
    const { battle, me, left } = lit([at(6, 5), at(8, 5), at(10, 5)], edition);
    expect(lightWaysOf(left)).toEqual([LIGHTS_AS_ONE, LIGHTS_EACH]);
    const ways = handUsesOf(battle, me).filter((one) => one.key.startsWith('bonus/standing/'));
    expect(ways.map(({ way, asks }) => [way, asks])).toEqual([
      [LIGHTS_AS_ONE, 'place'],
      [LIGHTS_EACH, 'places'],
    ]);
    expect(told(battle, me, key, foundBy(battle, me, key)!, true).most).toBe(3);
    const one = lit([at(6, 5)], edition);
    expect(lightWaysOf(one.left)).toEqual([undefined]);
    expect(handUsesOf(one.battle, one.me).filter(({ key: of }) => of.startsWith('bonus/standing/'))).toHaveLength(1);
  });

  it('go each to the cell nearest it of those chosen, the rest staying where they are', () => {
    const { battle, me, left } = lit([at(6, 5), at(8, 5), at(10, 5)]);
    expect(placesPutBy(battle, me, key, [at(11, 7), at(6, 7)])!.isFit).toBe(true);
    const beats = doByHand(battle, me, { key, points: [at(11, 7), at(6, 7)] }, rolls());
    expect(beats).toEqual([{ is: 'shift', who: 'me', spell: SPELL, feet: 10 }]);
    expect([left.points, left.centre]).toEqual([[at(6, 7), at(8, 5), at(11, 7)], at(6, 7)]);
  });

  it('take the way that leaves none alone before the shortest', () => {
    const { battle, left } = lit([at(6, 5), at(10, 5)]);
    expect(relitAt(battle, left, [at(14, 5)])).toMatchObject({ points: [at(14, 5), at(10, 5)], stray: [] });
    expect(relitAt(battle, left, [at(16, 5)])?.stray).toHaveLength(2);
    expect(mayRelight(battle, left, [at(16, 5)])).toBe(false);
    expect(relitAt(battle, left, [at(3, 5)])).toMatchObject({ points: [at(6, 5), at(3, 5)], feet: 35, stray: [] });
    const three = lit([at(6, 5), at(8, 5), at(10, 5)]);
    expect(relitAt(three.battle, three.left, [at(5, 5), at(7, 5), at(9, 5)])).toMatchObject({
      points: [at(5, 5), at(7, 5), at(9, 5)],
      feet: 5,
      stray: [],
    });
  });

  it('go no farther than sixty feet, nor beyond the range of the spell, into a wall or two to a cell', () => {
    const { battle, me, left } = lit([at(12, 5), at(14, 5)]);
    battle.ground.cells[at(20, 6)] = GROUND.solid | GROUND.opaque;
    const spots = new Set(placeSpotsBy(battle, me, key));
    expect([at(26, 5), at(27, 5), at(1, 5), at(0, 5), at(20, 6)].map((cell) => spots.has(cell))).toEqual([
      true,
      false,
      true,
      true,
      false,
    ]);
    const no = [[], [at(19, 5)], [at(13, 5), at(13, 5)], [at(13, 5), at(15, 5), at(14, 4)], [at(27, 5)]];
    expect(no.map((points) => mayRelight(battle, left, points))).toEqual([false, false, false, false, false]);
    expect(doByHand(battle, me, { key, points: [at(20, 6)] }, rolls())).toBeNull();
    expect(left.points).toEqual([at(12, 5), at(14, 5)]);
  });

  it('go no farther than sixty feet each, however near a cell is to another of them', () => {
    const { battle, left } = lit([at(5, 5), at(9, 5)]);
    expect(relitAt(battle, left, [at(21, 5), at(18, 5)])).toBeUndefined();
    expect(relitAt(battle, left, [at(21, 5), at(17, 5)])).toMatchObject({ points: [at(17, 5), at(21, 5)], feet: 60 });
  });
});
