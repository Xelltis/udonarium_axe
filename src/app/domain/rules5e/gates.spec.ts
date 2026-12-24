import { PASS } from '@axe/domain/rules5e/asking';
import { type Battle, type Beat, type Fighter, freshTurn, isUp, winnerOf } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import { hasCondition, recall } from '@axe/domain/rules5e/conditions';
import { gatesAt, goThroughGate } from '@axe/domain/rules5e/gates';
import { doByHand, HAND_WALK } from '@axe/domain/rules5e/hand';
import { bring, shove } from '@axe/domain/rules5e/harm';
import { clearAfterFight } from '@axe/domain/rules5e/resting';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { endSpell } from '@axe/domain/rules5e/save-holds';
import { enterWhereMoved } from '@axe/domain/rules5e/standing-spells';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { reachFor, reachOfOwn, stepTo, walk } from '@axe/domain/rules5e/walking';
import type { WallLaid, WallSide } from '@axe/domain/rules5e/walls';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const COLS = 20;
const at = (col: number, row: number): number => row * COLS + col;
const HARDY = { hp: 200 };

interface Opened {
  edition?: RulesEdition;
  foe?: Creature;
  rows?: readonly [number, number];
  side?: WallSide;
  col?: number;
}

/** A gate across the rows of the tenth column, its front to the west, a foe before it and its caster behind the foe. */
function open({ edition = '5.2.1', foe = dummy(HARDY), rows = [8, 11], side = 'right', col = 9 }: Opened = {}) {
  const battle = battleOf(
    [
      ['me', casterOf({ gate: 9 }, HARDY), 5, 9],
      ['foe', foe, col, 9],
    ],
    { edition, ground: openGround(COLS, COLS) }
  );
  const me = fighterIn(battle, 'me');
  const use = usesOf(battle, me, 'action').find(({ cast }) => cast?.spell.id === 'gate');
  if (!use) throw new Error('no gate');
  const beats = perform(battle, me, use, { wall: { points: rows.map((row) => at(10, row)), side } }, rolls());
  return { battle, me, foe: fighterIn(battle, 'foe'), beats };
}

const kindsOf = (beats: readonly Beat[]): Beat['is'][] => beats.map(({ is }) => is);

/** Pushes one straight away from another, with what lies where it comes to. */
function push(battle: Battle, from: Fighter, one: Fighter, feet: number): Beat[] {
  const beats = shove(battle, from, one, feet, { name: 'x' }, rolls());
  return [...beats, ...enterWhereMoved(battle, beats, rolls())];
}

describe('a gate to another plane', () => {
  it.each(EDITIONS)('has whoever is pushed into it from the front out of the fight at once, by %s', (edition) => {
    const { battle, me, foe } = open({ edition });
    expect(battle.standing[0].wall?.cells).toEqual([at(10, 8), at(10, 9), at(10, 10), at(10, 11)]);
    expect(battle.standing[0].wall?.side).toContain(at(9, 9));
    const beats = push(battle, me, foe, 10);
    expect(beats).toContainEqual({ is: 'beyond', who: 'foe', spell: 'gate' });
    expect([foe.gone, isUp(foe), winnerOf(battle)]).toEqual([true, false, 'party']);
  });

  it('is nothing to whoever goes into it from behind, or steps over it by magic', () => {
    const behind = open({ side: 'left' });
    expect(kindsOf(push(behind.battle, behind.me, behind.foe, 10))).toEqual(['walk']);
    expect([behind.foe.gone, behind.foe.at]).toEqual([undefined, at(11, 9)]);
    const { battle, foe } = open();
    const beats = stepTo(battle, foe, at(10, 9), rolls());
    expect(kindsOf(enterWhereMoved(battle, beats, rolls()))).toEqual([]);
    expect(foe.gone).toBeUndefined();
  });

  it('is nothing to whoever goes along before it', () => {
    const { battle, foe } = open();
    walk(battle, foe, [at(9, 9), at(9, 10)], 30, rolls());
    expect([foe.at, foe.gone]).toEqual([at(9, 10), undefined]);
  });

  it('takes a flier through as well, that flies into its face or is pushed there, and goes round it by itself', () => {
    const flier = () => open({ foe: dummy({ ...HARDY, speed: { walk: 30, fly: 60 } }) });
    const { battle, me, foe } = flier();
    foe.reacted = me.reacted = true;
    expect(reachOfOwn(battle, foe, 60, 0).feet[at(11, 9)]).toBeGreaterThan(10);
    const beats = walk(battle, foe, [at(9, 9), at(10, 9), at(11, 9)], 60, rolls());
    expect(beats).toContainEqual({ is: 'beyond', who: 'foe', spell: 'gate' });
    expect([foe.gone, foe.at]).toEqual([true, at(10, 9)]);
    const pushed = flier();
    push(pushed.battle, pushed.me, pushed.foe, 5);
    expect(pushed.foe.gone).toBe(true);
  });

  it('lets a flier over it from behind', () => {
    const { battle, foe } = open({ foe: dummy({ ...HARDY, speed: { walk: 30, fly: 60 } }), col: 12 });
    foe.reacted = true;
    walk(battle, foe, [at(12, 9), at(11, 9), at(10, 9), at(9, 9)], 60, rolls());
    expect([foe.gone, foe.at]).toEqual([undefined, at(9, 9)]);
  });

  it('lets one through that is a size too large for it, and nobody larger', () => {
    const large = (size: Creature['size'], col: number) =>
      open({ foe: dummy({ ...HARDY, size }), rows: [9, 9], side: 'left', col });
    const ogre = large('large', 8);
    expect(push(ogre.battle, ogre.me, ogre.foe, 5)).toContainEqual({ is: 'beyond', who: 'foe', spell: 'gate' });
    const giant = large('huge', 7);
    expect(kindsOf(push(giant.battle, giant.me, giant.foe, 5))).toEqual(['walk']);
  });

  it('has whoever goes through it let go of anybody it held', () => {
    const { battle, me, foe } = open();
    me.at = at(9, 10);
    bring(battle, me, { is: 'grappled' }, { name: 'Grapple', by: 'foe' });
    expect(hasCondition(me, 'grappled')).toBe(true);
    foe.at = at(10, 9);
    expect(kindsOf(goThroughGate(battle, foe, at(9, 9)))[0]).toBe('beyond');
    expect(hasCondition(me, 'grappled')).toBe(false);
  });

  it('is gone round by those who go by themselves, and through by one sent into it', () => {
    const { battle, me } = open();
    me.at = at(8, 9);
    fighterIn(battle, 'foe').at = at(0, 0);
    me.spent = freshTurn();
    expect(reachFor(battle, me, 30, 0, true).feet[at(10, 9)]).toBe(10);
    const own = reachOfOwn(battle, me, 60, 0);
    expect(own.feet[at(11, 9)]).toBeGreaterThan(15);
    expect(own.feet[at(10, 9)]).toBeGreaterThan(10);
    const beats = doByHand(battle, me, { key: HAND_WALK, to: at(11, 9) }, rolls());
    expect(beats).toContainEqual({ is: 'beyond', who: 'me', spell: 'gate' });
    expect([me.gone, me.at]).toEqual([true, at(10, 9)]);
  });

  it('lets one back that can walk as its turn begins, before the front of it', () => {
    const { battle, me, foe } = open();
    push(battle, me, foe, 5);
    me.at = at(9, 9);
    endTurn(battle, me, rolls());
    expect(kindsOf(beginTurn(battle, foe, rolls()))).toContain('back');
    expect([foe.gone, foe.spent.feet, foe.effects]).toEqual([undefined, 5, []]);
    expect(battle.standing[0].wall?.side).toContain(foe.at);
    expect(foe.at).not.toBe(me.at);
  });

  it.each([
    ['back', undefined],
    [PASS, true],
  ])('has one beyond it choose as its turn begins: %s', (pick, gone) => {
    const beyond = (): Battle => {
      const { battle, me, foe } = open();
      push(battle, me, foe, 5);
      foe.side = 'party';
      return battle;
    };
    const { done, battle, asked } = askedThrough(
      beyond,
      (it, draw) => beginTurn(it, fighterIn(it, 'foe'), draw),
      rolls(),
      [pick]
    );
    expect(asked.map(({ about, options }) => [about, options.map(({ id }) => id)])).toEqual([
      [{ is: 'beyond', who: 'foe', name: 'gate' }, ['back']],
    ]);
    expect(kindsOf(done).includes('back')).toBe(pick === 'back');
    expect(fighterIn(battle, 'foe').gone).toBe(gone);
  });

  it('has one beyond it stay there where the ground before it is forbidden to those who travel by magic', () => {
    const { battle, me, foe } = open();
    push(battle, me, foe, 5);
    battle.standing.push({
      ...battle.standing[0],
      spell: 'forbiddance',
      wall: undefined,
      cells: [...battle.standing[0].wall!.side!],
    });
    foe.at = at(10, 9);
    beginTurn(battle, foe, rolls());
    expect(foe.gone).toBe(true);
    battle.standing[1].cells = [at(9, 7), at(9, 8), at(9, 9), at(9, 10)];
    beginTurn(battle, foe, rolls());
    expect([foe.gone, foe.at]).toEqual([undefined, at(9, 11)]);
  });

  it('has one that goes by itself stay beyond it while it is frightened', () => {
    const { battle, me, foe } = open();
    bring(battle, foe, { is: 'frightened' }, { name: 'x', by: 'me' });
    push(battle, me, foe, 5);
    beginTurn(battle, foe, rolls());
    expect(foe.gone).toBe(true);
    foe.effects = foe.effects.filter(({ condition }) => condition !== 'frightened');
    beginTurn(battle, foe, rolls());
    expect(foe.gone).toBeUndefined();
  });

  it('keeps one there that can go nowhere, and everybody once it is shut', () => {
    const held = open();
    bring(held.battle, held.foe, { is: 'restrained' }, { name: 'x', by: 'me' });
    push(held.battle, held.me, held.foe, 5);
    beginTurn(held.battle, held.foe, rolls());
    expect(held.foe.gone).toBe(true);
    const { battle, me, foe } = open();
    push(battle, me, foe, 5);
    endSpell(battle, 'me', 'gate', battle.standing[0]);
    expect(battle.standing).toEqual([]);
    beginTurn(battle, foe, rolls());
    expect(foe.gone).toBe(true);
  });

  it('lets one back once the fight is over where it stands open yet, and nobody through one that is shut', () => {
    const { battle, me, foe } = open();
    push(battle, me, foe, 5);
    const { standing } = battle;
    clearAfterFight([foe], [{ ...standing[0], spell: 'wall-of-fire' }]);
    expect([foe.gone, foe.effects.length]).toEqual([true, 1]);
    clearAfterFight([foe], standing);
    expect([foe.gone, foe.effects]).toEqual([undefined, []]);
  });

  it('is left by one called back from the other plane, and by nobody who is not there', () => {
    const { battle, me, foe } = open();
    push(battle, me, foe, 5);
    expect(recall(battle, me)).toEqual([]);
    expect(kindsOf(recall(battle, foe))).toEqual(['back']);
    expect([foe.gone, foe.effects]).toEqual([undefined, []]);
  });

  it('parts one that goes through from whoever holds it, and whomever it holds', () => {
    const { battle, me, foe } = open({ foe: dummy({ ...HARDY, size: 'medium' }) });
    me.at = at(8, 9);
    bring(battle, foe, { is: 'grappled' }, { name: 'x', by: 'me' });
    bring(battle, me, { is: 'grappled' }, { name: 'y', by: 'foe' });
    push(battle, me, foe, 5);
    expect([foe.effects.map(({ name }) => name), me.effects]).toEqual([['gone'], []]);
  });

  it('lets one back nearest to where it went through, and through no gate of another', () => {
    const { battle, me, foe } = open();
    foe.at = at(9, 11);
    push(battle, { ...me, at: at(5, 11) }, foe, 5);
    beginTurn(battle, foe, rolls());
    expect(Math.abs(Math.floor(foe.at / COLS) - 11)).toBeLessThanOrEqual(1);
    push(battle, { ...me, at: at(5, 11) }, foe, 5);
    battle.standing[0].from = 'another';
    beginTurn(battle, foe, rolls());
    expect(foe.gone).toBe(true);
  });

  it('faces its caster by the left of a gate of one cell, wherever that one stands', () => {
    const facing = (col: number, row: number): boolean => {
      const battle = battleOf([['me', casterOf({ gate: 9 }, HARDY), col, row]], { ground: openGround(COLS, COLS) });
      const me = fighterIn(battle, 'me');
      const use = usesOf(battle, me, 'action').find(({ cast }) => cast?.spell.id === 'gate')!;
      perform(battle, me, use, { wall: { points: [at(10, 9), at(10, 9)], side: 'left' } }, rolls());
      const [side] = [battle.standing[0].wall?.side ?? []];
      const [across, down] = [Math.sign(col - 10), Math.sign(row - 9)];
      return side.length === 3 && side.includes(at(10 + across, 9 + down));
    };
    expect([facing(5, 9), facing(15, 9), facing(10, 4), facing(10, 14)]).toEqual([true, true, true, true]);
  });

  describe('as wide as its caster has it', () => {
    /** A gate opened so, the foe on open ground with nobody else near. */
    function opened(wall: WallLaid, foe = dummy(HARDY)) {
      const battle = battleOf(
        [
          ['me', casterOf({ gate: 9 }, HARDY), 2, 9],
          ['foe', foe, 15, 9],
        ],
        { ground: openGround(COLS, COLS) }
      );
      const me = fighterIn(battle, 'me');
      const use = usesOf(battle, me, 'action').find(({ cast }) => cast?.spell.id === 'gate')!;
      perform(battle, me, use, { wall }, rolls());
      return { battle, me, foe: fighterIn(battle, 'foe'), wall: battle.standing[0]?.wall };
    }
    const upright = (cells: number): WallLaid => ({ points: [at(10, 8), at(10, 7 + cells)], side: 'right' });
    const flat = (cells: number): WallLaid => ({ points: [at(8, 9), at(7 + cells, 9)], flat: true });

    it('is as high as it is wide, from five feet to twenty', () => {
      expect([1, 2, 3, 4].map((cells) => opened(upright(cells)).wall!.high)).toEqual([5, 10, 15, 20]);
      expect(opened(upright(5)).wall).toBeUndefined();
    });

    it('lies flat as a round, with every cell about it before it', () => {
      const sizes = [1, 2, 3, 4].map((cells) => opened(flat(cells)).wall!);
      expect(sizes.map(({ cells }) => cells.length)).toEqual([1, 4, 9, 12]);
      expect(sizes[1].side).toHaveLength(12);
      expect(sizes[3].cells).not.toContain(at(8, 8));
      expect(sizes[3]).toMatchObject({ flat: true, high: 0 });
    });

    it('is gone into from any side of it where it lies flat, but by nobody up over it', () => {
      for (const [from, away] of [
        [at(7, 9), at(5, 9)],
        [at(12, 9), at(14, 9)],
        [at(9, 12), at(9, 14)],
      ] as const) {
        const { battle, me, foe } = opened(flat(4));
        foe.at = from;
        expect(push(battle, { ...me, at: away }, foe, 5)).toContainEqual({ is: 'beyond', who: 'foe', spell: 'gate' });
      }
      const { battle, me, foe } = opened(flat(4));
      [foe.at, foe.up] = [at(7, 9), 5];
      expect(kindsOf(push(battle, { ...me, at: at(5, 9) }, foe, 5))).not.toContain('beyond');
      expect(gatesAt(battle, foe)!(at(7, 9), at(8, 9))).toBe(false);
      foe.up = undefined;
      expect(gatesAt(battle, foe)!(at(7, 9), at(8, 9))).toBe(true);
    });

    it('is gone through by those no more than a size larger than it is wide, upright or flat', () => {
      const goes = (wall: WallLaid, span: number): boolean => {
        const { battle, foe } = opened(wall);
        foe.span = span;
        const [from, to] = wall.flat ? [at(8 - span, 9), at(9 - span, 9)] : [at(10 - span, 9), at(11 - span, 9)];
        return gatesAt(battle, foe)!(from, to);
      };
      expect([1, 2, 3].map((span) => goes(flat(2), span))).toEqual([true, true, true]);
      expect(goes(flat(2), 4)).toBe(false);
      expect([1, 2, 3].map((span) => goes(upright(2), span))).toEqual([true, true, true]);
      expect(goes(upright(2), 4)).toBe(false);
    });

    it('has one that went into one lying flat come back beside it', () => {
      const { battle, me, foe } = opened(flat(2));
      foe.at = at(10, 9);
      push(battle, { ...me, at: at(12, 9) }, foe, 5);
      expect(foe.gone).toBe(true);
      beginTurn(battle, foe, rolls());
      expect([foe.gone, battle.standing[0].wall!.side!.includes(foe.at)]).toEqual([undefined, true]);
    });
  });

  it('opens nowhere where somebody stands', () => {
    const { battle, beats } = open({ rows: [6, 9] });
    expect(battle.standing).toHaveLength(1);
    expect(kindsOf(beats)).not.toContain('fade');
    const taken = battleOf(
      [
        ['me', casterOf({ gate: 9 }, HARDY), 5, 9],
        ['foe', dummy(HARDY), 10, 9],
      ],
      { ground: openGround(COLS, COLS) }
    );
    const me = fighterIn(taken, 'me');
    const use = usesOf(taken, me, 'action').find(({ cast }) => cast?.spell.id === 'gate')!;
    const wall = { points: [at(10, 8), at(10, 9)], side: 'right' as const };
    expect(kindsOf(perform(taken, me, use, { wall }, rolls()))).toContain('fade');
    expect(taken.standing).toEqual([]);
  });
});
