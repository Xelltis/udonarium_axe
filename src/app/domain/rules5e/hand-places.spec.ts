import { type Battle, freshTurn } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { mayDoAside } from '@axe/domain/rules5e/casting-aside';
import { doByHand, foundBy, handUsesOf, told } from '@axe/domain/rules5e/hand';
import { isClearOf, placeSpotsBy, placesPutBy } from '@axe/domain/rules5e/hand-places';
import { LIGHTS_AS_ONE } from '@axe/domain/rules5e/relighting';
import type { RulesEdition, SpellsAction } from '@axe/domain/rules5e/rules-data';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 40;
const at = (col: number, row: number): number => row * COLS + col;
const BOOKS = ['5.1', '5.2.1'] as const satisfies readonly RulesEdition[];
const SPELL = 'dancing-lights';

const CASTS: SpellsAction = {
  kind: 'spells',
  name: 'Spellcasting',
  text: '',
  dc: 13,
  bonus: 5,
  spells: [{ spell: SPELL }, { spell: 'light' }],
};

/** Somebody who puts up the lights, near one end of a long hall. */
function hall(edition: RulesEdition = '5.2.1'): Battle {
  return battleOf(
    [
      ['a', dummy({ hp: 40, actions: [CASTS] }), 2, 5],
      ['foe', dummy({ hp: 40 }), 39, 9],
    ],
    { edition, ground: openGround(COLS, 10) }
  );
}

const useOf = (battle: Battle, spell = SPELL) =>
  handUsesOf(battle, fighterIn(battle, 'a')).find(({ name, sort }) => sort === 'spell' && name === spell)!;

describe('lights put up one by one by hand', () => {
  it.each(BOOKS)('are asked for a cell each, up to four, and cast at those (%s)', (edition) => {
    const battle = hall(edition);
    const use = useOf(battle);
    expect([use.asks, use.most]).toEqual(['places', 4]);
    const four = [at(6, 5), at(10, 5), at(14, 5), at(18, 5)];
    expect(doByHand(battle, fighterIn(battle, 'a'), { key: use.key, points: four }, rolls())).not.toBeNull();
    expect(battle.standing.map(({ spell, points }) => [spell, points])).toEqual([[SPELL, four]]);
  });

  it('are put up neither too far from the rest, nor two at one cell, nor nowhere at all, nor at a cell alone', () => {
    const battle = hall();
    const a = fighterIn(battle, 'a');
    const { key } = useOf(battle);
    for (const order of [
      { key },
      { key, points: [] },
      { key, at: at(6, 5) },
      { key, points: [at(6, 5), at(12, 5)] },
      { key, points: [at(27, 5)] },
      { key, points: [at(6, 5), at(6, 5), at(7, 5)] },
    ]) {
      expect(doByHand(battle, a, order, rolls())).toBeNull();
      a.spent = freshTurn();
    }
    expect(battle.standing).toEqual([]);
    expect(doByHand(battle, a, { key, points: [at(26, 5)] }, rolls())).not.toBeNull();
  });

  it('may be put at any cell in range that has a clear line and is no wall, wherever the rest are', () => {
    const battle = hall();
    for (const row of [6, 7, 8, 9]) battle.ground.cells[at(4, row)] = GROUND.solid | GROUND.opaque;
    const spots = new Set(placeSpotsBy(battle, fighterIn(battle, 'a'), useOf(battle).key));
    const asked = [at(2, 5), at(26, 5), at(27, 5), at(4, 8), at(6, 8), at(6, 4)];
    expect(asked.map((cell) => spots.has(cell))).toEqual([true, true, false, false, false, true]);
  });

  it('shine on every cell within ten feet of any of them, each told of that is more than twenty from the rest', () => {
    const battle = hall();
    const a = fighterIn(battle, 'a');
    const { key } = useOf(battle);
    const one = placesPutBy(battle, a, key, [at(10, 5)])!;
    expect([one.taken.cells.length, one.stray, one.asked.apart, one.isFit]).toEqual([13, [], 20, true]);
    const two = placesPutBy(battle, a, key, [at(10, 5), at(12, 5)])!;
    expect([two.taken.cells.length, new Set(two.taken.cells).size, two.isFit]).toEqual([21, 21, true]);
    const far = placesPutBy(battle, a, key, [at(10, 5), at(14, 5), at(20, 5)])!;
    expect([far.stray, far.isFit]).toEqual([[at(20, 5)], false]);
    const none = placesPutBy(battle, a, key, [])!;
    expect([none.taken.cells, none.stray, none.isFit]).toEqual([[], [], false]);
    expect([one, two, none].map(({ what, missing }) => [what, missing])).toEqual([
      ['light', 0],
      ['light', 0],
      ['light', 1],
    ]);
  });

  it.each([
    ['fire-storm', 'cube', 1, [false, false, true]],
    ['meteor-swarm', 'sphere', 4, [false, true, true]],
  ] as const)(
    'are told of by what comes at each, and by which cells are free of them (%s)',
    (spell, what, least, free) => {
      const level = spell === 'fire-storm' ? 7 : 9;
      const battle = battleOf([['a', casterOf({ [spell]: level }), 2, 5]], { ground: openGround(COLS, 10) });
      const a = fighterIn(battle, 'a');
      const { key } = useOf(battle, spell);
      const put = placesPutBy(battle, a, key, [])!;
      expect([put.what, put.missing]).toEqual([what, least]);
      const first = at(10, 5);
      expect([first, at(11, 5), at(12, 5)].map((cell) => isClearOf(battle, a, key, [first], cell))).toEqual(free);
      expect(isClearOf(battle, a, 'none', [first], at(20, 5))).toBe(false);
    }
  );

  it('are nothing of a spell that puts up none, nor of nothing at all', () => {
    const battle = hall();
    const a = fighterIn(battle, 'a');
    const { key } = useOf(battle, 'light');
    expect([placeSpotsBy(battle, a, key), placesPutBy(battle, a, key, [at(5, 5)])]).toEqual([[], null]);
    expect([placeSpotsBy(battle, a, 'none'), placesPutBy(battle, a, 'none', [])]).toEqual([[], null]);
  });

  it('are put up the same with no fight on', () => {
    const battle = hall();
    const a = fighterIn(battle, 'a');
    const { key } = useOf(battle);
    expect(mayDoAside(battle, a, { key, points: [at(6, 5), at(8, 5)] })).toBe(true);
    expect(mayDoAside(battle, a, { key, points: [at(6, 5), at(12, 5)] })).toBe(false);
  });

  it('are moved together afterwards, by a press on one cell', () => {
    const battle = hall();
    const a = fighterIn(battle, 'a');
    doByHand(battle, a, { key: useOf(battle).key, points: [at(6, 5), at(8, 5)] }, rolls());
    const key = `bonus/standing/${SPELL}/${LIGHTS_AS_ONE}`;
    expect(told(battle, a, key, foundBy(battle, a, key)!, true).asks).toBe('place');
    expect(doByHand(battle, a, { key, at: at(10, 5) }, rolls())).not.toBeNull();
    expect(battle.standing[0].points).toEqual([at(10, 5), at(12, 5)]);
  });
});
