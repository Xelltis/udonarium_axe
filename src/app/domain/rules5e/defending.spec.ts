import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { strike, strikeThing } from '@axe/domain/rules5e/blows';
import { armourOf } from '@axe/domain/rules5e/conditions';
import { doByHand } from '@axe/domain/rules5e/hand';
import { handleOne } from '@axe/domain/rules5e/hands';
import { withGear } from '@axe/domain/rules5e/magic-items';
import { RULES_EDITIONS, type RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { thingIn } from '@axe/domain/rules5e/struck-things';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { blowOfItem } from '@axe/domain/rules5e/weapons';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { armedHero, blowOf, dueling } from '@axe/testing/rules5e-weapons';
import { describe, expect, it } from 'vitest';

const DEFENDER = 'defender/Longsword';
const BLOW = blowOfItem(DEFENDER);

/** A fight of one with the sword in hand and a foe beside. */
function made(edition: RulesEdition): Battle {
  const armed = armedHero('fighter', edition, [{ of: 'longsword', count: 1 }], {
    level: 5,
    picks: { people: 'dwarf', past: 'criminal' },
  });
  const { battle, me } = dueling(withGear(armed, [DEFENDER], edition), edition);
  battle.turn = 'me';
  me.grip = [BLOW];
  return battle;
}

const strikes = (battle: Battle, draw: Draw): Beat[] =>
  doByHand(battle, fighterIn(battle, 'me'), { key: `action/blow/${BLOW}`, targets: ['foe'] }, draw) ?? [];
const totals = (beats: readonly Beat[]) => beats.flatMap((one) => (one.is === 'attack' ? [one.roll.total] : []));

describe('a defender', () => {
  it.each(RULES_EDITIONS)('has its bearer asked how much of it is to guard them, once in a turn, by %s', (edition) => {
    const twice = (battle: Battle, draw: Draw): Beat[] => [...strikes(battle, draw), ...strikes(battle, draw)];
    const dice = () => rolls([10, 20], [1, 8], [10, 20], [1, 8]);
    const plain = askedThrough(() => made(edition), twice, dice(), []);
    const guarded = askedThrough(() => made(edition), twice, dice(), ['2']);
    expect(guarded.asked.map(({ about, options }) => [about.is, options.map(({ ac }) => ac)])).toEqual([
      ['guards', [1, 2, 3]],
    ]);
    const [me, before] = [fighterIn(guarded.battle, 'me'), fighterIn(plain.battle, 'me')];
    expect(armourOf(me)).toBe(armourOf(before) + 2);
    expect(totals(guarded.done)).toEqual(totals(plain.done).map((total) => total - 2));
    expect(totals(guarded.done)).toHaveLength(2);
    const [hurt, less] = [plain, guarded].map(({ battle }) => 500 - fighterIn(battle, 'foe').hp);
    expect(hurt - less).toBe(4);
  });

  it('guards them till their next turn starts, and no longer than it is held', () => {
    const guarded = () => askedThrough(() => made('5.2.1'), strikes, rolls([10, 20]), ['3']).battle;
    const bare = armourOf(fighterIn(made('5.2.1'), 'me'));
    const battle = guarded();
    const me = fighterIn(battle, 'me');
    endTurn(battle, me, rolls());
    expect(armourOf(me)).toBe(bare + 3);
    battle.asking = undefined;
    beginTurn(battle, me, rolls());
    expect(armourOf(me)).toBe(bare);
    const other = guarded();
    const one = fighterIn(other, 'me');
    one.spent = freshTurn();
    handleOne(other, one, BLOW, false);
    expect(armourOf(one)).toBe(bare);
  });

  it('is put to their guard by one left to itself once they are down to half', () => {
    const [well, worn] = [made('5.2.1'), made('5.2.1')];
    const bare = armourOf(fighterIn(well, 'me'));
    fighterIn(worn, 'me').hp = 5;
    strikes(well, rolls([10, 20]));
    strikes(worn, rolls([10, 20]));
    expect([armourOf(fighterIn(well, 'me')), armourOf(fighterIn(worn, 'me'))]).toEqual([bare, bare + 3]);
  });

  it('shifts nothing in the turn of anybody else', () => {
    const battle = made('5.2.1');
    const me = fighterIn(battle, 'me');
    me.hp = 5;
    const bare = armourOf(me);
    battle.turn = 'foe';
    strike(battle, me, blowOf(me.creature, BLOW), fighterIn(battle, 'foe'), rolls([10, 20]));
    expect([armourOf(me), me.spent.guarded]).toEqual([bare, undefined]);
  });

  it('guards one who strikes at a thing as well', () => {
    const battle = made('5.2.1');
    const me = fighterIn(battle, 'me');
    const things = [{ id: 'c1', kind: 'sarcophagus', cells: [me.at + 20] }];
    battle.floor = { things: () => things as never, doors: new Set(), natural: false, isKnown: () => true };
    me.hp = 5;
    const bare = armourOf(me);
    strikeThing(battle, me, blowOf(me.creature, BLOW), thingIn(battle, 'fix:thing:sarcophagus:c1')!, rolls([10, 20]));
    expect(armourOf(me)).toBe(bare + 3);
  });
});
