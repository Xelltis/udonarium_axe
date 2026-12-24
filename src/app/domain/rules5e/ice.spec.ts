import type { Battle } from '@axe/domain/rules5e/battle';
import { hasCondition } from '@axe/domain/rules5e/battle';
import { type BattleGround, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { breakThinIce, type IceOver, maySlipAt, slipOn } from '@axe/domain/rules5e/ice';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { reachFor } from '@axe/domain/rules5e/walking';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 20;
const at = (col: number, row: number) => row * COLS + col;

/** A board of which every cell from the third column on is ice, over ten feet of water. */
function icy(ice: IceOver): BattleGround {
  const ground = openGround(COLS, COLS);
  const ices = new Map<number, IceOver>();
  for (let cell = 0; cell < COLS * COLS; cell++) {
    if (cell % COLS < 2) continue;
    ices.set(cell, ice);
    ground.cells[cell] |= GROUND.rough;
  }
  return { ...ground, ices };
}

const STRONG: IceOver = { deep: 10 };
const THIN: IceOver = { deep: 10, thin: true };

function on(ice: IceOver, is: Partial<Creature> = {}, edition: RulesEdition = '5.2.1', ids = ['me']): Battle {
  return battleOf(
    ids.map((id, nth) => [id, dummy({ hp: 60, ...is }), 4 + nth, 4] as const),
    { edition, ground: icy(ice) }
  );
}

describe('slippery ice', () => {
  it('has whoever comes onto it fall prone but for a save against ten, once in a turn', () => {
    const battle = on(STRONG);
    const me = fighterIn(battle, 'me');
    slipOn(battle, me, rolls([10, 20]));
    expect([hasCondition(me, 'prone'), me.spent.slid]).toEqual([false, true]);
    slipOn(battle, me, rolls([1, 20]));
    expect(hasCondition(me, 'prone')).toBe(false);
    me.spent.slid = undefined;
    slipOn(battle, me, rolls([9, 20]));
    expect(hasCondition(me, 'prone')).toBe(true);
  });

  it('is tried again as each of its turns begins there', () => {
    const battle = on(STRONG);
    const me = fighterIn(battle, 'me');
    me.spent.slid = true;
    beginTurn(battle, me, rolls([1, 20]));
    expect(hasCondition(me, 'prone')).toBe(true);
  });

  it('is nothing to those over it, at home on it or off it, nor by the older rules', () => {
    const slips = (battle: Battle, cell?: number): boolean => maySlipAt(battle, fighterIn(battle, 'me'), cell);
    expect(slips(on(STRONG))).toBe(true);
    expect(slips(on(STRONG), at(1, 4))).toBe(false);
    expect(slips(on(STRONG, { traits: [{ name: 'Ice Walk', text: '', does: 'iceWalk' }] }))).toBe(false);
    expect(slips(on(STRONG, {}, '5.1'))).toBe(false);
    const lying = on(STRONG);
    fighterIn(lying, 'me').effects.push({ name: 'x', from: 'me', condition: 'prone' });
    expect(slips(lying)).toBe(false);
    const dazed = on(STRONG);
    fighterIn(dazed, 'me').effects.push({ name: 'x', from: 'me', condition: 'deafened' });
    expect(slips(dazed)).toBe(true);
    const high = on(STRONG);
    fighterIn(high, 'me').up = 10;
    expect(slips(high)).toBe(false);
  });

  it('is twice as far to walk over, but for those at home on it', () => {
    const farOff = (is: Partial<Creature>): number => {
      const battle = on(STRONG, is);
      return reachFor(battle, fighterIn(battle, 'me'), 60).feet[at(8, 4)];
    };
    expect(farOff({})).toBe(40);
    expect(farOff({ traits: [{ name: 'Ice Walk', text: '', does: 'iceWalk' }] })).toBe(20);
  });
});

describe('thin ice', () => {
  /** Three dice of ten that come to so many. */
  const bears = (tens: number) => rolls([tens - 2, 10], [1, 10], [1, 10]);

  it('breaks, ten feet square of it, under more weight than was rolled for it', () => {
    const battle = on(THIN);
    const beats = breakThinIce(battle, bears(12));
    expect(beats).toEqual([{ is: 'iceBreaks', who: 'me', whom: ['me'] }]);
    expect([...(battle.iceBroken ?? [])].sort((a, b) => a - b)).toEqual([at(4, 4), at(5, 4), at(4, 5), at(5, 5)]);
    expect([battle.ground.waters?.get(at(4, 4)), battle.ground.icy?.has(at(5, 5))]).toEqual([10, true]);
    expect([battle.ground.ices?.has(at(4, 4)), battle.ground.ices?.has(at(6, 4))]).toEqual([false, true]);
  });

  it('holds under as much as that, each square rolled for once and for all', () => {
    const battle = on({ ...THIN }, { size: 'small' });
    expect(breakThinIce(battle, bears(6))).toEqual([]);
    expect(battle.iceBears).toEqual({ '2,2': 60 });
    battle.fighters[0].creature = { ...battle.fighters[0].creature, size: 'medium' };
    expect(breakThinIce(battle, bears(12)).length).toBe(1);
  });

  it('bears the weight of all on it, and none of those over it', () => {
    const both = (): Battle => on(THIN, { size: 'small' }, '5.2.1', ['me', 'pal']);
    expect(breakThinIce(both(), bears(12))).toEqual([]);
    expect(breakThinIce(both(), bears(11))).toEqual([{ is: 'iceBreaks', who: 'me', whom: ['me', 'pal'] }]);
    const over = both();
    fighterIn(over, 'pal').up = 10;
    expect(breakThinIce(over, bears(11))).toEqual([]);
  });

  it.each([
    ['tiny', 5],
    ['small', 60],
    ['medium', 200],
    ['large', 1600],
    ['huge', Math.ceil((12_800 * 4) / 9)],
    ['gargantuan', 102_400 / 4],
  ] as const)(
    'bears what somebody weighs as large as it is, by the part of it that is on a square: %s',
    (size, pounds) => {
      const breaks = (bearing: number): number => {
        const battle = on(THIN, { size });
        battle.iceBears = Object.fromEntries(['2,2', '3,2', '2,3', '3,3'].map((name) => [name, bearing]));
        return breakThinIce(battle, rolls()).length;
      };
      expect([breaks(pounds), breaks(pounds - 1)]).toEqual([0, size === 'gargantuan' ? 4 : 1]);
    }
  );

  it('lets down whoever has any part of it on what breaks, and nobody who is over that', () => {
    const battle = on(THIN, {}, '5.2.1', ['me', 'pal', 'big']);
    fighterIn(battle, 'pal').up = 10;
    const big = fighterIn(battle, 'big');
    Object.assign(big, { at: at(5, 5), span: 2 });
    battle.iceBears = { '2,2': 200, '3,2': 999, '2,3': 999, '3,3': 999 };
    expect(breakThinIce(battle, rolls())).toEqual([{ is: 'iceBreaks', who: 'me', whom: ['me', 'big'] }]);
  });

  it('never breaks where it is thick, nor by the older rules', () => {
    expect(breakThinIce(on(STRONG), bears(3))).toEqual([]);
    expect(breakThinIce(on(THIN, {}, '5.1'), bears(3))).toEqual([]);
  });

  it('gives way as everything on the board is settled', () => {
    const battle = on(THIN);
    settleStanding(battle, bears(3));
    expect(battle.iceBroken?.length).toBe(4);
  });
});
