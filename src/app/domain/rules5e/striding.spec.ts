import { AskedNow, askingWith, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { feetBetween, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { asideUsesOf, doAside } from '@axe/domain/rules5e/casting-aside';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { carryChoiceOf } from '@axe/domain/rules5e/hand-carry';
import type { CreatureSize, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const COLS = 40;
const cell = (col: number, row: number): number => row * COLS + col;
const BOOKS = ['5.1', '5.2.1'] as const satisfies readonly RulesEdition[];
const THERE = cell(30, 5);

interface Party {
  readonly battle: Battle;
  readonly me: Fighter;
  readonly pal: Fighter;
  readonly foe: Fighter;
}

/** One who casts a spell with a friend beside them, and a foe far off. */
function party(
  spell: string,
  {
    edition = '5.2.1',
    size = 'medium',
    hex = false,
  }: { edition?: RulesEdition; size?: CreatureSize; hex?: boolean } = {}
): Party {
  const ground = openGround(COLS, 12);
  if (hex) ground.grid.type = 1;
  const battle = battleOf(
    [
      ['me', casterOf({ [spell]: 5 }, { hp: 60 }), 4, 5],
      ['pal', dummy({ hp: 60, size }), 5, 5],
      ['foe', dummy({ hp: 60 }), 30, 9],
    ],
    { edition, ground }
  );
  battle.turn = 'me';
  const [me, pal, foe] = ['me', 'pal', 'foe'].map((id) => fighterIn(battle, id));
  return { battle, me, pal, foe };
}

/** Has a door through space cast at a cell, alone or taking somebody through, or null where it may not be. */
function door({ battle, me }: Party, at: number, whom?: string, draw: Draw = rolls()): Beat[] | null {
  const use = handUsesOf(battle, me).find((one) => one.way === (whom ? 'together' : 'alone'))!;
  return doByHand(battle, me, { key: use.key, at, ...(whom ? { targets: [whom] } : {}) }, draw);
}

/** Has a wall from side to side keep the foe out of sight. */
function wallOff({ battle }: Party): void {
  for (let row = 0; row < 12; row++) battle.ground.cells[cell(26, row)] = GROUND.solid | GROUND.opaque;
}

const hurtIn = (beats: readonly Beat[] | null): string[] =>
  (beats ?? []).flatMap((beat) => (beat.is === 'hurt' ? [beat.who] : []));

describe('a door through space', () => {
  it.each(BOOKS)('takes its caster alone or with one beside them, by choice, %s', (edition) => {
    const alone = party('dimension-door', { edition });
    door(alone, THERE);
    expect([alone.me.at, alone.pal.at]).toEqual([THERE, cell(5, 5)]);

    const both = party('dimension-door', { edition });
    door(both, THERE, 'pal');
    expect(both.me.at).toBe(THERE);
    expect(feetBetween(both.battle.ground.grid, both.me, both.pal)).toBe(5);
  });

  it('takes one larger than its caster by the newer book alone', () => {
    const taken = BOOKS.map((edition) => {
      const large = party('dimension-door', { edition, size: 'large' });
      return door(large, THERE, 'pal') !== null && large.pal.at !== cell(5, 5);
    });
    expect(taken).toEqual([false, true]);
  });

  it('harms both and leaves them where they are, where somebody stands there or the other has no room beside it', () => {
    const met = party('dimension-door');
    wallOff(met);
    expect(hurtIn(door(met, met.foe.at, 'pal'))).toEqual(['me', 'pal']);
    expect([met.me.at, met.pal.at]).toEqual([cell(4, 5), cell(5, 5)]);

    const walled = party('dimension-door');
    for (const at of walled.battle.ground.cells.keys()) {
      if (at !== THERE && feetBetween(walled.battle.ground.grid, { at, span: 1 }, { at: THERE, span: 1 }) <= 5)
        walled.battle.ground.cells[at] = GROUND.solid | GROUND.opaque;
    }
    expect(hurtIn(door(walled, THERE, 'pal'))).toEqual(['me', 'pal']);
    expect(walled.me.at).toBe(cell(4, 5));

    const lone = party('dimension-door');
    wallOff(lone);
    expect(hurtIn(door(lone, lone.foe.at))).toEqual(['me']);
  });

  describe('with the other coming out where whoever plays its caster picks', () => {
    const beside = (pick: string) => ({ key: '0/besides/me/me/pal/Dimension Door', pick });
    /** One going with a friend to where a foe nobody knows of is about, with what was picked for that friend. */
    function sent(edition: RulesEdition, pick?: number, size: CreatureSize = 'medium'): Party {
      const one = party('dimension-door', { edition, size });
      wallOff(one);
      one.foe.at = cell(31, 5);
      if (pick !== undefined) one.battle.asking = askingWith(() => false, [beside(`${pick}`)]);
      return one;
    }

    it.each(BOOKS)('within five feet of that one, in any space that looks free, %s', (edition) => {
      const one = sent(edition, cell(29, 4));
      door(one, THERE, 'pal');
      expect([one.me.at, one.pal.at]).toEqual([THERE, cell(29, 4)]);

      const asked = sent(edition, -1);
      try {
        door(asked, THERE, 'pal');
      } catch (error) {
        if (!(error instanceof AskedNow)) throw error;
        const { about, options } = error.asked;
        expect(about).toMatchObject({ is: 'besides', who: 'me', at: 'pal', from: THERE, span: 1 });
        const cells = options.map((option) => option.cell!);
        expect(cells).toHaveLength(8);
        expect(cells).toContain(asked.foe.at);
        expect(cells).not.toContain(THERE);
      }
      expect.assertions(5);
    });

    it('has both harmed and neither go by the newer rules, where somebody nobody knew of is in that space', () => {
      const one = sent('5.2.1', cell(31, 5));
      expect(hurtIn(door(one, THERE, 'pal'))).toEqual(['me', 'pal']);
      expect([one.me.at, one.pal.at]).toEqual([cell(4, 5), cell(5, 5)]);
    });

    it('has the other come out as near as there is room by the older rules, which look but to where its caster goes', () => {
      const one = sent('5.1', cell(31, 5));
      expect(hurtIn(door(one, THERE, 'pal'))).toEqual([]);
      expect([one.me.at, one.pal.at === one.foe.at]).toEqual([THERE, false]);
      expect(feetBetween(one.battle.ground.grid, one.me, one.pal)).toBe(5);
    });

    it('measures from the whole of one larger than its caster', () => {
      const one = sent('5.2.1', cell(28, 5), 'large');
      door(one, THERE, 'pal');
      expect([one.me.at, one.pal.at]).toEqual([THERE, cell(28, 5)]);
    });
  });

  it('has a friend left to itself, or to luck, come out the farthest from the foes in sight', () => {
    for (const answers of [undefined, [{ key: '0/besides/me/me/pal/Dimension Door', pick: PASS }]]) {
      const one = party('dimension-door');
      one.foe.at = cell(33, 5);
      if (answers) one.battle.asking = askingWith(() => false, answers);
      door(one, THERE, 'pal');
      expect(one.pal.at % COLS).toBe(29);
    }
  });

  it('takes none but one of its own side who is up and beside it', () => {
    const takes = (change: (one: Party) => void): boolean => {
      const one = party('dimension-door');
      change(one);
      const from = one.pal.at;
      return door(one, THERE, 'pal') !== null && one.pal.at !== from;
    };
    expect(takes(() => {})).toBe(true);
    expect(takes(({ pal }) => (pal.side = 'foes'))).toBe(false);
    expect(takes(({ pal }) => (pal.hp = 0))).toBe(false);
    expect(takes(({ pal }) => (pal.at = cell(6, 5)))).toBe(false);
  });

  it('offers no space for the other that somebody in sight stands in, but the one its caster leaves', () => {
    const spacesFor = (change: (one: Party) => void, at: number): number[] => {
      const one = party('dimension-door');
      change(one);
      one.battle.asking = askingWith(() => false, []);
      try {
        door(one, at, 'pal');
      } catch (error) {
        if (error instanceof AskedNow) return error.asked.options.map((option) => option.cell!);
        throw error;
      }
      return [];
    };
    const spaces = spacesFor(({ foe }) => (foe.at = cell(31, 5)), THERE);
    expect([spaces.length, spaces.includes(cell(31, 5))]).toEqual([7, false]);
    expect(spacesFor(() => {}, cell(3, 5))).toContain(cell(4, 5));

    const one = party('dimension-door');
    one.battle.asking = askingWith(() => false, [{ key: '0/besides/me/me/pal/Dimension Door', pick: `${cell(4, 5)}` }]);
    expect(hurtIn(door(one, cell(3, 5), 'pal'))).toEqual([]);
    expect([one.me.at, one.pal.at]).toEqual([cell(3, 5), cell(4, 5)]);
  });

  it('leaves the other where it is where force keeps its caster from going', () => {
    const one = party('dimension-door');
    const { battle, me, pal, foe } = one;
    foe.creature = casterOf({ forcecage: 7 }, { hp: 60 });
    foe.at = cell(15, 9);
    battle.turn = 'foe';
    const cage = usesOf(battle, foe, 'action').find(({ cast }) => cast?.way === 'cage-10')!;
    perform(battle, foe, cage, { at: me.at }, rolls());
    battle.turn = 'me';
    const beats = door(one, THERE, 'pal', rolls([1, 20], [20, 20]));
    expect(beats).toContainEqual({ is: 'pent', who: 'me', spell: 'forcecage' });
    expect([me.at, pal.at]).toEqual([cell(4, 5), cell(5, 5)]);
  });

  it('is told where the two may go, on hexes alike', () => {
    for (const hex of [false, true]) {
      const { battle, me } = party('dimension-door', { hex });
      const use = handUsesOf(battle, me).find(({ way }) => way === 'together')!;
      expect(use).toMatchObject({ asks: 'ally', carries: { goesToo: true } });
      const choice = carryChoiceOf(battle, me, use, 'pal')!;
      expect([choice.putAt(THERE), choice.putAt(me.at)]).toEqual([THERE, null]);
    }
  });
});

describe('strides from tree to tree', () => {
  /** One who strides, with trees beside them and far off, and what it lets them do found on them once cast. */
  function wood(edition: RulesEdition, trees: readonly (readonly [col: number, row: number, span: number])[]): Party {
    const found = party('tree-stride', { edition });
    found.battle.ground.trees = trees.map(([col, row, span]) => ({ at: cell(col, row), span }));
    const use = handUsesOf(found.battle, found.me).find(({ name }) => name === 'tree-stride')!;
    doByHand(found.battle, found.me, { key: use.key }, rolls());
    return found;
  }

  const strideOf = ({ battle, me }: Party) => handUsesOf(battle, me).find(({ name }) => name === 'Tree Stride');
  const goes = (one: Party, at: number): number => {
    const use = strideOf(one);
    if (use) doByHand(one.battle, one.me, { key: use.key, at }, rolls());
    return one.me.at;
  };

  it.each(BOOKS)('goes once a turn for 10 feet of movement, after the action that cast it, %s', (edition) => {
    const one = wood(edition, [
      [3, 5, 1],
      [30, 5, 1],
    ]);
    const beside = cell(29, 5);
    expect(goes(one, beside)).toBe(beside);
    expect(one.me.spent.feet).toBe(10);
    expect(strideOf(one)?.isReady ?? false).toBe(false);
  });

  it('goes to no tree smaller than who strides, none over 500 feet off, and from nowhere without a tree', () => {
    const at = cell(29, 5);
    const from = [3, 5, 1] as const;
    const [near, none] = [wood('5.2.1', [from, [30, 5, 1]]), wood('5.2.1', [[30, 5, 1]])];
    expect([goes(near, at), goes(none, at)]).toEqual([at, cell(4, 5)]);

    const small = wood('5.2.1', [from, [30, 5, 1]]);
    small.me.span = 2;
    expect(goes(small, at)).toBe(cell(4, 5));
  });

  it('goes with no fight on as well, without a word of casting', () => {
    const one = wood('5.2.1', [
      [3, 5, 1],
      [30, 5, 1],
    ]);
    const use = asideUsesOf(one.battle, one.me).find(({ name }) => name === 'Tree Stride')!;
    expect(doAside(one.battle, one.me, { key: use.key, at: cell(29, 5) }, rolls())).not.toBeNull();
    expect(one.me.at).toBe(cell(29, 5));
  });
});
