import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { GROUND } from '@axe/domain/rules5e/battle-ground';
import { asideUsesOf, doAside } from '@axe/domain/rules5e/casting-aside';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { mayWither, witherAt } from '@axe/domain/rules5e/withering';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const BOOKS = ['5.1', '5.2.1'] as const satisfies readonly RulesEdition[];
const SPELL = 'blight';
const cell = (col: number, row: number) => row * 20 + col;

/** Somebody who withers the living, in a wood with a great tree beside it, a bush farther off and a foe. */
function wood(edition: RulesEdition, plants = [cell(7, 5), cell(16, 5)]): { battle: Battle; me: Fighter } {
  const battle = battleOf(
    [
      ['me', casterOf({ [SPELL]: 4 }), 5, 5],
      ['foe', dummy({ hp: 90 }), 5, 8],
    ],
    { edition }
  );
  battle.ground = {
    ...battle.ground,
    plants: plants.map((at) => ({ at, span: at === cell(7, 5) ? 2 : 1 })),
    trees: [{ at: cell(7, 5), span: 2 }],
  };
  return { battle, me: fighterIn(battle, 'me') };
}

const waysOf = (battle: Battle, me: Fighter) =>
  handUsesOf(battle, me).filter(({ name, slot }) => name === SPELL && slot === 4);

describe('a plant a spell withers', () => {
  it.each(BOOKS)('dies with no save where it stands, in reach, in place of harming a creature, by %s', (edition) => {
    const { battle, me } = wood(edition);
    const ways = waysOf(battle, me);
    expect(ways.map(({ way, asks }) => [way, asks])).toEqual([
      ['creature', 'foe'],
      ['plant', 'place'],
    ]);
    const { key } = ways[1];
    expect(doByHand(battle, me, { key, at: cell(5, 3) }, rolls())).toBeNull();
    expect(doByHand(battle, me, { key, at: cell(16, 5) }, rolls())).toBeNull();
    const beats = doByHand(battle, me, { key, at: cell(8, 6) }, rolls());
    expect(beats).toContainEqual({
      is: 'works',
      who: 'me',
      name: SPELL,
      wrought: { is: 'withered', at: cell(7, 5) },
    });
    expect([battle.ground.plants, battle.ground.trees]).toEqual([[{ at: cell(16, 5), span: 1 }], []]);
    expect(battle.ground.grid.cols).toBe(20);
    expect(witherAt(battle, me, { id: SPELL, range: 30 }, cell(7, 5))).toEqual([]);
  });

  it.each(BOOKS)('is no way of casting it with none within thirty feet that is seen, by %s', (edition) => {
    const { battle, me } = wood(edition, [cell(16, 5)]);
    expect(waysOf(battle, me).map(({ way, key }) => [way, key])).toEqual([[undefined, `action/spell/${SPELL}/4`]]);
    const seen = wood(edition);
    const spell = battle.spellOf(SPELL)!;
    expect(mayWither(seen.battle, seen.me, spell)).toBe(true);
    const { ground } = seen.battle;
    const isWall = (at: number) => at % ground.grid.cols === 6;
    const cells = ground.cells.map((kind, at) => (isWall(at) ? kind | GROUND.solid | GROUND.opaque : kind));
    seen.battle.ground = { ...ground, cells };
    expect(mayWither(seen.battle, seen.me, spell)).toBe(false);
  });

  it('is withered with no fight on as well', () => {
    const { battle, me } = wood('5.2.1');
    const { key } = asideUsesOf(battle, me).find(({ name, way }) => name === SPELL && way === 'plant')!;
    expect(doAside(battle, me, { key, at: cell(7, 5) }, rolls())).toContainEqual(
      expect.objectContaining({ is: 'works', wrought: { is: 'withered', at: cell(7, 5) } })
    );
  });

  it('still harms a creature the other way', () => {
    const { battle, me } = wood('5.2.1');
    const [{ key }] = waysOf(battle, me);
    doByHand(battle, me, { key, targets: ['foe'] }, rolls([1, 20]));
    expect(fighterIn(battle, 'foe').hp).toBeLessThan(90);
    expect(battle.ground.plants).toHaveLength(2);
  });
});
