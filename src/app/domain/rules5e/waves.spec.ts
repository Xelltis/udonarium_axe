import { type Battle, type Beat, type Fighter, flies, freshTurn } from '@axe/domain/rules5e/battle';
import { type BattleGround, ETHEREAL, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import type { Use } from '@axe/domain/rules5e/blows';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { speedOf } from '@axe/domain/rules5e/conditions';
import { doByHand, HAND_UNHOLD, handUsesOf } from '@axe/domain/rules5e/hand';
import { isInRunningWater, isInWater, isUnderwater, swimsHard } from '@axe/domain/rules5e/immersion';
import type { Creature } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { reachOfOwn, walk } from '@axe/domain/rules5e/walking';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 60;
const ROWS = 20;
const at = (col: number, row: number): number => row * COLS + col;
const colOf = ({ at: cell }: Fighter): number => cell % COLS;
const TENS = Array.from({ length: 6 }, () => [10, 10] as const);
const FAILS = [1, 20] as const;
const MADE = [20, 20] as const;

type Placed = readonly [id: string, over: Partial<Creature>, col: number, row: number];

/** A caster at the west end of the board on the last turn of casting it, and whoever is to be caught. */
function fight(whom: readonly Placed[], ground: BattleGround = openGround(COLS, ROWS)): Battle {
  const battle = battleOf(
    [
      ['a', casterOf({ tsunami: 8 }, { hp: 90 }), 2, 10],
      ...whom.map(([id, over, col, row]) => [id, dummy({ hp: 200, ...over }), col, row] as const),
    ],
    { edition: '5.2.1', ground }
  );
  battle.turn = 'a';
  return battle;
}

function lastTurn(battle: Battle, way = 'wave-300x10'): Use {
  const a = fighterIn(battle, 'a');
  a.chant = { spell: 'tsunami', slot: 8, way, left: 1 };
  return usesOf(battle, a, 'action').find(({ cast }) => cast?.spell.id === 'tsunami' && cast.way === way)!;
}

const cast = (battle: Battle, col: number, dice: Draw, way?: string): Beat[] =>
  perform(battle, fighterIn(battle, 'a'), lastTurn(battle, way), { at: at(col, 10) }, dice);

/** Ends the turn of the caster and has its next one begin. */
function next(battle: Battle, dice: Draw = rolls()): Beat[] {
  const a = fighterIn(battle, 'a');
  const over = endTurn(battle, a, rolls());
  battle.round++;
  return [...over, ...beginTurn(battle, a, dice)];
}

const colsOf = (battle: Battle): number[] =>
  [...new Set((battle.standing[0]?.cells ?? []).map((cell) => cell % COLS))].sort((a, b) => a - b);

describe('a wall of water that goes away from its caster', () => {
  it('takes a minute to call up, as long and as thick as its caster likes, straight across the way to it', () => {
    const battle = fight([]);
    const a = fighterIn(battle, 'a');
    const tiles = handUsesOf(battle, a).filter(({ name }) => name === 'tsunami');
    expect([tiles.length, new Set(tiles.map(({ way }) => way)).size, tiles[0].chants]).toEqual([9, 9, 10]);
    cast(battle, 20, rolls(...TENS));
    expect(colsOf(battle)).toEqual([20, 21]);
    expect(battle.standing[0].cells).toHaveLength(2 * ROWS);
    const short = fight([]);
    cast(short, 20, rolls(...TENS), 'wave-60x25');
    expect(colsOf(short)).toEqual([18, 19, 20, 21, 22]);
    expect(short.standing[0].cells).toHaveLength(5 * 12);
  });

  it('strikes all it comes up about, half as hard on a save', () => {
    const battle = fight([
      ['b', {}, 20, 10],
      ['foe', { size: 'gargantuan' }, 20, 12],
      ['foe2', {}, 25, 10],
    ]);
    const beats = cast(battle, 20, rolls(...TENS, MADE, FAILS));
    expect([dealtTo(beats, 'b'), dealtTo(beats, 'foe'), dealtTo(beats, 'foe2')]).toEqual([
      { bludgeoning: 30 },
      { bludgeoning: 60 },
      {},
    ]);
    expect(fighterIn(battle, 'a').holding).toBe('tsunami');
  });

  it('goes on fifty feet each turn with whoever is in it or is come over, a die weaker and fifty feet lower each time', () => {
    const battle = fight([
      ['b', {}, 20, 10],
      ['foe', {}, 25, 10],
      ['foe2', {}, 45, 10],
    ]);
    cast(battle, 20, rolls(...TENS, FAILS));
    const [b, foe, foe2] = ['b', 'foe', 'foe2'].map((id) => fighterIn(battle, id));
    const first = next(battle, rolls([1, 10], [1, 10], [1, 10], [1, 10], [1, 10], FAILS, FAILS));
    expect(first).toContainEqual({ is: 'drift', who: 'a', spell: 'tsunami', feet: 50 });
    expect(colsOf(battle)).toEqual([30, 31]);
    expect([dealtTo(first, 'b'), dealtTo(first, 'foe')]).toEqual([{ bludgeoning: 5 }, { bludgeoning: 5 }]);
    expect([colOf(b), colOf(foe), colOf(foe2)]).toEqual([30, 31, 45]);
    expect(first.filter((beat) => beat.is === 'walk' && beat.who === 'b')).toHaveLength(1);
    expect(battle.ground.waves?.get(at(30, 10))).toBe(300);
    const second = next(battle, rolls([1, 10], [1, 10], [1, 10], [1, 10], FAILS, FAILS));
    expect(battle.ground.waves?.get(at(40, 10))).toBe(250);
    expect([dealtTo(second, 'b'), dealtTo(second, 'foe2')]).toEqual([{ bludgeoning: 4 }, {}]);
    expect([colOf(b), colOf(foe), colOf(foe2)]).toEqual([40, 41, 45]);
  });

  it('has whoever it carries along through what other spells left lying on its way', () => {
    const battle = fight([['foe', {}, 20, 10]]);
    cast(battle, 20, rolls(...TENS, FAILS));
    const spikes = { spell: 'spike-growth', from: 'a', level: 2, dc: 13, bonus: 5, plus: 3, turns: 10 };
    battle.standing.push({ ...spikes, centre: at(25, 10), cells: [at(25, 10), at(26, 10)] });
    const beats = next(battle, rolls(...TENS.slice(1), FAILS, [3, 4], [2, 4], [4, 4], [4, 4]));
    expect(dealtTo(beats, 'foe')).toEqual({ bludgeoning: 50, piercing: 13 });
    expect(colOf(fighterIn(battle, 'foe'))).toBe(30);
  });

  it('goes on without its caster, and under whoever is higher up than it stands', () => {
    const battle = fight([
      ['foe', { speed: { walk: 30, fly: 60 } }, 20, 10],
      ['foe2', { speed: { walk: 30, fly: 60 } }, 20, 12],
      ['foe3', {}, 20, 14],
    ]);
    const [a, over, low, away] = ['a', 'foe', 'foe2', 'foe3'].map((id) => fighterIn(battle, id));
    cast(battle, 20, rolls(...TENS, FAILS));
    [over.up, low.up] = [300, 295];
    away.within = ETHEREAL;
    away.effects.push({ name: 'x', from: 'foe3', boon: { ethereal: true } });
    a.at = at(20, 8);
    next(battle, rolls(...TENS, FAILS));
    expect([a, over, low, away].map(colOf)).toEqual([20, 20, 30, 20]);
  });

  it('comes over one larger than huge without harming it, and has it along all the same', () => {
    const battle = fight([
      ['foe', { size: 'gargantuan' }, 24, 10],
      ['foe2', { size: 'huge' }, 24, 3],
    ]);
    cast(battle, 20, rolls(...TENS));
    const beats = next(battle, rolls([2, 10], [2, 10], [2, 10], [2, 10], [2, 10], FAILS));
    expect([dealtTo(beats, 'foe'), dealtTo(beats, 'foe2')]).toEqual([{}, { bludgeoning: 10 }]);
    expect(colOf(fighterIn(battle, 'foe'))).toBeGreaterThan(24);
  });

  it('is over with its caster’s time, or at no height, and with its caster holding it no more', () => {
    const battle = fight([]);
    cast(battle, 5, rolls(...TENS));
    const beats = Array.from({ length: 6 }, () => next(battle)).flat();
    expect(beats.filter(({ is }) => is === 'drift')).toHaveLength(5);
    expect([battle.standing, fighterIn(battle, 'a').holding]).toEqual([[], undefined]);
    const low = fight([]);
    cast(low, 5, rolls(...TENS));
    low.standing[0].ebbed = 5;
    low.standing[0].stage = 2;
    expect(endTurn(low, fighterIn(low, 'a'), rolls())).toContainEqual({ is: 'fade', who: 'a', spell: 'tsunami' });
    expect([low.standing, fighterIn(low, 'a').holding]).toEqual([[], undefined]);
    const held = fight([]);
    cast(held, 5, rolls(...TENS));
    doByHand(held, fighterIn(held, 'a'), { key: HAND_UNHOLD }, rolls());
    expect([held.standing, held.ground.waves]).toEqual([[], undefined]);
  });

  it('is off the board as it comes to the end of it, leaving whoever it had there', () => {
    const battle = fight([['foe', {}, 50, 10]]);
    cast(battle, 50, rolls(...TENS, FAILS));
    next(battle, rolls(...TENS, FAILS));
    expect(colOf(fighterIn(battle, 'foe'))).toBe(COLS - 1);
    expect(battle.standing[0]?.cells).toEqual([]);
    expect(endTurn(battle, fighterIn(battle, 'a'), rolls())).toContainEqual({ is: 'fade', who: 'a', spell: 'tsunami' });
    expect(battle.standing).toEqual([]);
  });

  it('is stopped by a wall right across its way, and runs on through the gaps in one', () => {
    const walled = (gaps: readonly number[]): BattleGround => {
      const ground = openGround(COLS, ROWS);
      for (let row = 0; row < ROWS; row++) if (!gaps.includes(row)) ground.cells[at(26, row)] = GROUND.solid;
      return ground;
    };
    const shut = fight([['foe', {}, 22, 10]], walled([]));
    cast(shut, 20, rolls(...TENS));
    next(shut, rolls(...TENS, FAILS));
    expect(colsOf(shut)).toEqual([25]);
    expect(colOf(fighterIn(shut, 'foe'))).toBe(25);
    const open = fight([], walled([4]));
    cast(open, 20, rolls(...TENS));
    next(open, rolls(...TENS));
    expect(colsOf(open)).toEqual([30, 31]);
  });

  it('goes straight back over ground it has been over where its caster has come round behind it', () => {
    const battle = fight([]);
    cast(battle, 20, rolls(...TENS));
    fighterIn(battle, 'a').at = at(40, 10);
    next(battle);
    expect(colsOf(battle)).toEqual([9, 10]);
  });

  it('has whoever is in it under water, fliers as well, and nobody else', () => {
    const battle = fight([
      ['b', {}, 20, 10],
      ['foe', { speed: { walk: 10, fly: 60 } }, 21, 11],
      ['foe2', { speed: { walk: 10, fly: 60 } }, 30, 11],
      ['fish', { speed: { walk: 5, swim: 40 } }, 21, 12],
    ]);
    cast(battle, 20, rolls(...TENS, FAILS, FAILS, FAILS));
    next(battle, rolls(...TENS));
    fighterIn(battle, 'foe2').at = at(50, 11);
    const about = (id: string): unknown[] => {
      const one = fighterIn(battle, id);
      return [isUnderwater(battle, one), isInWater(battle, one), isInRunningWater(battle, one), speedOf(battle, one)];
    };
    expect(flies(fighterIn(battle, 'foe'))).toBe(true);
    expect(about('b')).toEqual([true, true, true, 30]);
    expect(about('foe')).toEqual([true, true, true, 10]);
    expect(about('foe2')).toEqual([false, false, false, 60]);
    expect(about('fish')).toEqual([true, true, true, 40]);
    const hard = (id: string): boolean => swimsHard(battle, fighterIn(battle, id), fighterIn(battle, id).at);
    expect(['b', 'foe', 'foe2', 'fish'].map(hard)).toEqual([true, true, false, false]);
    expect(fighterIn(battle, 'b').effects.map(({ name }) => name)).toContain('immersed');
    const foe = fighterIn(battle, 'foe');
    foe.up = 250;
    expect(isUnderwater(battle, foe)).toBe(true);
    foe.up = 300;
    expect(isUnderwater(battle, foe)).toBe(false);
    const b = fighterIn(battle, 'b');
    b.spent.skims = true;
    expect(isUnderwater(battle, b)).toBe(true);
  });

  it('lets one in it move on its turn only where it makes a check of strength (athletics)', () => {
    const battle = fight([['foe', {}, 20, 10]]);
    cast(battle, 20, rolls(...TENS, FAILS));
    const foe = fighterIn(battle, 'foe');
    const { dc } = battle.standing[0];
    const failed = beginTurn(battle, foe, rolls([dc - 1, 20]));
    const check = { is: 'save', who: 'foe', name: 'tsunami', ability: 'str', dc, check: true };
    expect(failed).toContainEqual(expect.objectContaining({ ...check, made: false }));
    expect(speedOf(battle, foe)).toBe(0);
    endTurn(battle, foe, rolls());
    expect(speedOf(battle, foe)).toBe(30);
    const made = beginTurn(battle, foe, rolls([dc, 20]));
    expect(made).toContainEqual(expect.objectContaining({ ...check, made: true }));
    expect(speedOf(battle, foe)).toBe(30);
    expect(reachOfOwn(battle, foe, 30).feet[at(22, 10)]).toBeGreaterThanOrEqual(15);
    foe.effects.push({ name: 'x', from: 'a', condition: 'restrained' });
    expect(beginTurn(battle, foe, rolls()).some(({ is }) => is === 'save')).toBe(false);
  });

  it('asks that of one going into it as it does, and of nobody who stays out of it', () => {
    const battle = fight([['foe', {}, 24, 10]]);
    cast(battle, 20, rolls(...TENS));
    const foe = fighterIn(battle, 'foe');
    expect(beginTurn(battle, foe, rolls()).some(({ is }) => is === 'save')).toBe(false);
    const beats = walk(
      battle,
      foe,
      [24, 23, 22, 21, 20, 19].map((col) => at(col, 10)),
      60,
      rolls(FAILS)
    );
    expect(beats.filter(({ is }) => is === 'save')).toHaveLength(1);
    expect(colOf(foe)).toBe(21);
    foe.effects = [];
    foe.at = at(24, 10);
    foe.spent = freshTurn();
    walk(
      battle,
      foe,
      [24, 23, 22, 21, 20, 19].map((col) => at(col, 10)),
      60,
      rolls(MADE)
    );
    expect(colOf(foe)).toBe(19);
  });

  it('is nothing one left to itself begins, and put where it catches the most foes once it has spent the time on it', () => {
    const battle = fight([
      ['b', {}, 12, 10],
      ['foe', {}, 30, 10],
      ['foe2', {}, 31, 4],
    ]);
    const a = fighterIn(battle, 'a');
    const uses = usesOf(battle, a, 'action').filter(({ cast: one }) => one?.spell.id === 'tsunami');
    for (const use of uses) expect(bestAim(battle, a, use, temperOf(a)).worth).toBe(0);
    const { worth, aim } = bestAim(battle, a, lastTurn(battle), temperOf(a));
    expect(worth).toBeGreaterThan(0);
    perform(battle, a, lastTurn(battle), aim, rolls(...TENS, FAILS, FAILS));
    expect(['b', 'foe', 'foe2'].map((id) => fighterIn(battle, id).hp)).toEqual([200, 140, 140]);
  });
});
