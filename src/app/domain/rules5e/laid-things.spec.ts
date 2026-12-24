import { type Battle, dropStanding, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { GROUND } from '@axe/domain/rules5e/battle-ground';
import { burst, fixturesAbout } from '@axe/domain/rules5e/fixtures';
import type { Goods } from '@axe/domain/rules5e/gear-goods';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { reachFor, walk } from '@axe/domain/rules5e/walking';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const COLS = 20;
const cell = (col: number, row: number): number => row * COLS + col;
/** The two leaves of the door in the wall down the tenth column. */
const LEAF = cell(10, 5);
const OTHER = cell(10, 6);
const JAM = 'action/gear/iron-spikes/jam';
const CLUB = dummy({
  hp: 200,
  actions: [
    {
      kind: 'attack',
      name: 'Club',
      text: '',
      arm: 'club',
      to: 'melee',
      reach: 5,
      bonus: 5,
      hit: { damage: [{ dice: '1d4', type: 'bludgeoning' }] },
    },
  ],
});

/** Somebody before a shut door of two leaves in a wall, a friend by it, and a foe behind that. */
function byDoor(
  goods: Goods,
  {
    edition = '5.2.1',
    me = dummy({ hp: 200 }),
    marks = GROUND.door | GROUND.opaque,
  }: Partial<{ edition: RulesEdition; me: Creature; marks: number }> = {}
): { battle: Battle; me: Fighter; foe: Fighter } {
  const battle = battleOf(
    [
      ['me', me, 9, 5],
      ['pal', dummy({ hp: 200 }), 9, 6],
      ['foe', dummy({ hp: 200 }), 13, 5],
    ],
    { edition }
  );
  for (let row = 0; row < COLS; row++) battle.ground.cells[cell(10, row)] |= GROUND.solid | GROUND.opaque;
  for (const at of [LEAF, OTHER]) battle.ground.cells[at] = marks;
  battle.goods = { ...goods };
  battle.turn = 'me';
  return { battle, me: fighterIn(battle, 'me'), foe: fighterIn(battle, 'foe') };
}

const jamOf = (battle: Battle, who: Fighter) =>
  handUsesOf(battle, who).find(({ key, isReady }) => key === JAM && isReady);

function jamDoor(battle: Battle, me: Fighter): void {
  me.spent = freshTurn();
  expect(doByHand(battle, me, { key: JAM, at: LEAF }, rolls())).not.toBeNull();
}

const goes = (battle: Battle, who: Fighter, at: number): boolean => reachFor(battle, who, 500, 0).feet[at] < Infinity;

describe('jamming a door with a spike', () => {
  it('takes an action, a spike, and something blunt to hammer it in with', () => {
    const { battle, me } = byDoor({ 'iron-spikes': 10 });
    expect(jamOf(battle, me)).toBeUndefined();
    battle.goods = { 'iron-spikes': 10, hammer: 1 };
    const use = jamOf(battle, me);
    expect(use).toMatchObject({ sort: 'item', asks: 'place', left: 10 });
    expect(doByHand(battle, me, { key: JAM, at: cell(9, 4) }, rolls())).toBeNull();
    jamDoor(battle, me);
    expect([me.spent.action, battle.goods]).toEqual([true, { 'iron-spikes': 9, hammer: 1 }]);
    me.spent = freshTurn();
    expect(jamOf(battle, me)).toBeUndefined();
    const clubbed = byDoor({ 'iron-spikes': 1 }, { me: CLUB });
    expect(jamOf(clubbed.battle, clubbed.me)).toBeDefined();
  });

  it('is done to a shut door of wood, from beside it', () => {
    const goods = { 'iron-spikes': 1, hammer: 1 };
    const iron = byDoor(goods, { marks: GROUND.door });
    const wall = byDoor(goods, { marks: GROUND.solid | GROUND.opaque });
    const far = byDoor(goods);
    far.me.at = cell(8, 5);
    expect([iron, wall, far].map(({ battle, me }) => jamOf(battle, me))).toEqual([undefined, undefined, undefined]);
  });

  it('keeps it from the foes till they burst it, no harder than any locked door is', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const { battle, me, foe } = byDoor({ 'iron-spikes': 1, hammer: 1 }, { edition });
      expect(goes(battle, foe, LEAF)).toBe(true);
      jamDoor(battle, me);
      expect(goes(battle, foe, LEAF)).toBe(false);
      expect(fixturesAbout(battle)).toMatchObject([{ bursts: 15 }, { bursts: 15 }]);
      foe.at = cell(11, 5);
      const [leaf] = fixturesAbout(battle);
      burst(battle, foe, leaf.id, rolls([20, 20], [20, 20]));
      expect(goes(battle, foe, LEAF)).toBe(true);
    }
  });

  it('has the spike out again as one of the party opens the door', () => {
    const { battle, me, foe } = byDoor({ 'iron-spikes': 1, hammer: 1 });
    jamDoor(battle, me);
    expect(battle.goods).toEqual({ hammer: 1 });
    walk(battle, me, [me.at, LEAF], 30, rolls());
    expect([me.at, battle.goods, battle.standing]).toEqual([LEAF, { hammer: 1, 'iron-spikes': 1 }, []]);
    expect(goes(battle, foe, OTHER)).toBe(true);
  });

  it('is no magic, for all that a door magic keeps shut is as hard to get through', () => {
    const { battle, me } = byDoor({ 'iron-spikes': 1, hammer: 1 }, { edition: '5.1' });
    jamDoor(battle, me);
    expect(battle.spellOf(battle.standing[0].spell)).toMatchObject({ mundane: true });
    dropStanding(battle, () => false);
    expect(battle.ground.bolted?.size ?? 0).toBe(0);
  });
});
