import { type Battle, type Beat, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { ETHEREAL, GROUND, isEthereal, openGround } from '@axe/domain/rules5e/battle-ground';
import { modeOfBlow } from '@axe/domain/rules5e/battle-rolls';
import type { Use } from '@axe/domain/rules5e/blows';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import type { CreatureType } from '@axe/domain/rules5e/creature-types';
import { handUsesOf } from '@axe/domain/rules5e/hand';
import { bring, grant } from '@axe/domain/rules5e/harm';
import { flicker, settlePlanes } from '@axe/domain/rules5e/planes';
import { mayPossess } from '@axe/domain/rules5e/possessing';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { reachOfOwn, stepTo } from '@axe/domain/rules5e/walking';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, casterOf, dummy, rolls } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const COLS = 40;
const at = (col: number, row: number): number => row * COLS + col;
const MIDDLE = at(20, 10);
const BEYOND: readonly CreatureType[] = ['celestial', 'elemental', 'fey', 'fiend', 'undead'];

/** A caster at the last turn of drawing a circle, a friend in the middle of where it goes, and foes about it. */
function fight(
  edition: RulesEdition,
  foes: readonly (readonly [id: string, over: Partial<Creature>, col: number, row: number])[] = [],
  level = 3
): Battle {
  const battle = battleOf(
    [
      ['a', casterOf({ 'magic-circle': level }, { hp: 90 }), 19, 10],
      ['b', dummy({ hp: 90 }), 20, 10],
      ...foes.map(([id, over, col, row]) => [id, dummy({ hp: 90, ...over }), col, row] as const),
    ],
    { edition, ground: openGround(COLS, 20) }
  );
  battle.turn = 'a';
  return battle;
}

const fighterOf = (battle: Battle, id: string): Fighter => battle.fighters.find((one) => one.id === id)!;

function circleOf(battle: Battle, way: string): Use {
  const caster = fighterOf(battle, 'a');
  const find = (): Use =>
    usesOf(battle, caster, 'action').find(({ cast }) => cast?.spell.id === 'magic-circle' && cast.way === way)!;
  const { cast } = find();
  caster.chant = { spell: 'magic-circle', slot: cast?.slot, way, left: 1 };
  return find();
}

function draw(battle: Battle, way = 'keeps-out', dice: Draw = rolls()): Beat[] {
  const beats = perform(battle, fighterOf(battle, 'a'), circleOf(battle, way), { at: MIDDLE }, dice);
  fighterOf(battle, 'a').spent = freshTurn();
  return beats;
}

const FIEND = { type: 'fiend' } as const;
const FAR = ['foe', FIEND, 30, 10] as const;

describe('a circle drawn against creatures from beyond', () => {
  it('takes a minute to draw in a fight, and is put where its caster sees, for an hour and one more for each level', () => {
    for (const edition of EDITIONS) {
      const battle = fight(edition);
      expect(handUsesOf(battle, fighterOf(battle, 'a'))).toContainEqual(
        expect.objectContaining({ name: 'magic-circle', chants: 10 })
      );
      draw(battle);
      expect(battle.standing[0]).toMatchObject({ spell: 'magic-circle', centre: MIDDLE, turns: 600, way: 'keeps-out' });
      expect(fighterOf(battle, 'a').holding).toBeUndefined();
      const higher = fight(edition, [], 5);
      draw(higher);
      expect(higher.standing[0].turns).toBe(1800);
    }
  });

  it('is against the kinds its caster picks one after another, and all of them where none is', () => {
    const make = (): Battle => fight('5.1', [FAR]);
    const { battle, asked, done } = askedThrough(make, (on) => draw(on), rolls(), ['undead', 'fiend']);
    expect(asked).toHaveLength(3);
    expect(asked[0].options.map(({ id, creature }) => [id, creature])).toEqual(BEYOND.map((kind) => [kind, kind]));
    expect(asked[2].options.map(({ id }) => id)).toEqual(['celestial', 'elemental', 'fey']);
    expect(battle.standing[0].kinds).toEqual(['undead', 'fiend']);
    expect(done).toContainEqual({ is: 'circles', who: 'a', spell: 'magic-circle', kinds: ['undead', 'fiend'] });
    const none = askedThrough(make, (on) => draw(on), rolls(), []);
    expect(none.battle.standing[0].kinds).toEqual(BEYOND);
    const [spared] = [askedThrough(make, (on) => draw(on), rolls(), ['undead']).battle];
    expect([battle, spared].map((one) => reachOfOwn(one, fighterOf(one, 'foe'), 80).feet[at(21, 10)])).toEqual([
      Infinity,
      expect.any(Number),
    ]);
    expect(reachOfOwn(spared, fighterOf(spared, 'foe'), 80).feet[at(21, 10)]).toBeLessThan(Infinity);
    const all = askedThrough(make, (on) => draw(on), rolls(), [...BEYOND]);
    expect([all.asked.length, all.battle.standing[0].kinds]).toEqual([5, BEYOND]);
  });

  it('is against all but the kinds of its own side, by itself', () => {
    const battle = fight('5.2.1');
    fighterOf(battle, 'b').creature = dummy({ type: 'celestial' });
    draw(battle);
    expect(battle.standing[0].kinds).toEqual(['elemental', 'fey', 'fiend', 'undead']);
  });

  it('is come into by none of the kinds it is against, and gone out of by any', () => {
    for (const edition of EDITIONS) {
      const battle = fight(edition, [FAR, ['foe3', { type: 'beast' }, 30, 11]]);
      const [foe, beast] = [fighterOf(battle, 'foe'), fighterOf(battle, 'foe3')];
      const inside = at(21, 10);
      expect(reachOfOwn(battle, foe, 80).feet[inside]).toBeLessThan(Infinity);
      draw(battle);
      expect(reachOfOwn(battle, foe, 80).feet[inside]).toBe(Infinity);
      expect(reachOfOwn(battle, beast, 80).feet[inside]).toBeLessThan(Infinity);
      foe.at = inside;
      expect(reachOfOwn(battle, foe, 80).feet[at(30, 10)]).toBeLessThan(Infinity);
    }
  });

  it('is not gone all into by one that stands half in it, which may go back', () => {
    const battle = fight('5.1', [['foe', { ...FIEND, size: 'large' }, 25, 10]]);
    draw(battle);
    const foe = fighterOf(battle, 'foe');
    const covered = new Set(battle.standing[0].cells);
    const col = [21, 22, 23].find((one) => covered.has(at(one, 10)) && !covered.has(at(one + 1, 10)))!;
    foe.at = at(col, 10);
    const { feet } = reachOfOwn(battle, foe, 30);
    expect(feet[at(col - 1, 10)]).toBe(Infinity);
    expect(feet[at(col + 1, 10)]).toBe(5);
  });

  it('holds in those of the kinds it is against, where it is drawn so', () => {
    for (const edition of EDITIONS) {
      const battle = fight(edition, [
        ['foe', FIEND, 21, 10],
        ['foe2', FIEND, 30, 10],
      ]);
      const [foe, late] = [fighterOf(battle, 'foe'), fighterOf(battle, 'foe2')];
      expect(draw(battle, 'keeps-in')).toContainEqual(expect.objectContaining({ is: 'circles', holds: true }));
      const { feet } = reachOfOwn(battle, foe, 80);
      expect(feet[at(20, 9)]).toBeLessThan(Infinity);
      expect(feet[at(30, 11)]).toBe(Infinity);
      expect(reachOfOwn(battle, late, 80).feet[at(21, 9)]).toBeLessThan(Infinity);
    }
  });

  it('is teleported into on a save of charisma alone', () => {
    const battle = fight('5.1', [FAR]);
    draw(battle);
    const foe = fighterOf(battle, 'foe');
    const beats = stepTo(battle, foe, at(21, 10), rolls([12, 20]));
    expect(beats).toEqual([
      expect.objectContaining({ is: 'save', who: 'foe', ability: 'cha', made: false }),
      { is: 'pent', who: 'foe', spell: 'magic-circle', out: true },
    ]);
    expect(foe.at).toBe(at(30, 10));
    stepTo(battle, foe, at(21, 10), rolls([13, 20]));
    expect(foe.at).toBe(at(21, 10));
    expect(stepTo(battle, foe, at(21, 9), rolls()).map(({ is }) => is)).toEqual(['walk']);
    expect(stepTo(battle, foe, at(30, 10), rolls()).map(({ is }) => is)).toEqual(['walk']);
  });

  it('is teleported out of on a save of charisma, where it holds', () => {
    const battle = fight('5.2.1', [['foe', FIEND, 21, 10]]);
    draw(battle, 'keeps-in');
    const foe = fighterOf(battle, 'foe');
    const beats = stepTo(battle, foe, at(30, 10), rolls([1, 20]));
    expect(beats).toContainEqual({ is: 'pent', who: 'foe', spell: 'magic-circle' });
    expect(foe.at).toBe(at(21, 10));
    stepTo(battle, foe, at(30, 10), rolls([20, 20]));
    expect(foe.at).toBe(at(30, 10));
  });

  it('is no more easily come into from the ethereal plane, nor left for it', () => {
    const battle = fight('5.1', [FAR]);
    draw(battle);
    const foe = fighterOf(battle, 'foe');
    const away = (dice: Draw): Beat[] => {
      grant(battle, foe, { ethereal: true }, { name: 'etherealness', by: 'foe' }, dice);
      return settlePlanes(battle, dice);
    };
    away(rolls());
    expect(reachOfOwn(battle, foe, 80).feet[at(21, 10)]).toBeLessThan(Infinity);
    const there = fight('5.1', [FAR]);
    draw(there);
    there.standing[0].within = ETHEREAL;
    expect(reachOfOwn(there, fighterOf(there, 'foe'), 80).feet[at(21, 10)]).toBeLessThan(Infinity);
    foe.at = at(21, 10);
    foe.effects = [];
    const back = settlePlanes(battle, rolls([1, 20]));
    expect(back).toContainEqual({ is: 'pent', who: 'foe', spell: 'magic-circle', out: true });
    expect(battle.standing[0].cells).not.toContain(foe.at);
    away(rolls());
    foe.at = at(21, 10);
    foe.effects = [];
    settlePlanes(battle, rolls([20, 20]));
    expect(foe.at).toBe(at(21, 10));

    const held = fight('5.1', [['foe', FIEND, 21, 10]]);
    draw(held, 'keeps-in');
    const kept = fighterOf(held, 'foe');
    grant(held, kept, { ethereal: true }, { name: 'etherealness', by: 'foe' }, rolls());
    expect(settlePlanes(held, rolls([1, 20]))).toContainEqual({ is: 'pent', who: 'foe', spell: 'magic-circle' });
    expect([isEthereal(kept), kept.effects]).toEqual([false, []]);

    grant(held, kept, { flickers: { die: 20, least: 11, returns: 10 } }, { name: 'blink', by: 'foe' }, rolls());
    expect(flicker(held, kept, rolls([20, 20], [1, 20])).at(-1)).toEqual({
      is: 'pent',
      who: 'foe',
      spell: 'magic-circle',
    });
    expect(settlePlanes(held, rolls([20, 20]))).toEqual([]);
    expect([isEthereal(kept), kept.effects.map(({ name }) => name)]).toEqual([false, ['blink']]);
    flicker(held, kept, rolls([20, 20], [20, 20]));
    expect(isEthereal(kept)).toBe(true);
  });

  it('has those it is against attack whoever is in it with disadvantage, and keeps those from their wiles', () => {
    for (const edition of EDITIONS) {
      const battle = fight(edition, [FAR, ['foe3', { type: 'beast' }, 30, 11]]);
      const [a, b, foe, beast] = ['a', 'b', 'foe', 'foe3'].map((id) => fighterOf(battle, id));
      a.at = at(5, 5);
      const shot = (by: Fighter, target: Fighter): string =>
        modeOfBlow(battle, by, target, { far: false, long: false });
      expect([shot(foe, b), mayPossess(battle, foe, b)]).toEqual(['plain', true]);
      a.at = at(19, 10);
      draw(battle);
      a.at = at(5, 5);
      expect([shot(foe, b), shot(foe, a), shot(beast, b), shot(b, foe)]).toEqual([
        'disadvantage',
        'plain',
        'plain',
        'plain',
      ]);
      expect([mayPossess(battle, foe, b), mayPossess(battle, foe, a)]).toEqual([false, true]);
      for (const is of ['charmed', 'frightened', 'poisoned'] as const) {
        for (const one of [a, b]) bring(battle, one, { is, until: 'minute' }, { name: 'x', by: 'foe' });
        expect([hasCondition(a, is), hasCondition(b, is)]).toEqual([true, is === 'poisoned']);
      }
      bring(battle, b, { is: 'charmed', until: 'minute' }, { name: 'x', by: 'foe3' });
      expect(hasCondition(b, 'charmed')).toBe(true);
    }
  });

  it('keeps those out of it from those it holds in it', () => {
    const battle = fight('5.1', [
      ['foe', FIEND, 21, 10],
      ['foe2', FIEND, 30, 10],
    ]);
    const [a, b, foe, late] = ['a', 'b', 'foe', 'foe2'].map((id) => fighterOf(battle, id));
    draw(battle, 'keeps-in');
    a.at = at(5, 5);
    const shot = (by: Fighter, target: Fighter): string => modeOfBlow(battle, by, target, { far: false, long: false });
    expect([shot(foe, a), shot(foe, b), shot(late, a), shot(late, b)]).toEqual([
      'disadvantage',
      'plain',
      'plain',
      'plain',
    ]);
  });

  it('stands no higher than twenty feet', () => {
    const battle = fight('5.1', [FAR]);
    draw(battle);
    const [b, foe] = [fighterOf(battle, 'b'), fighterOf(battle, 'foe')];
    b.up = 15;
    expect(mayPossess(battle, foe, b)).toBe(false);
    b.up = 20;
    expect(mayPossess(battle, foe, b)).toBe(true);
  });

  it('is nothing one left to itself begins, but what it puts about itself once it has spent the time on it', () => {
    const battle = fight('5.1', [FAR]);
    const a = fighterOf(battle, 'a');
    const uses = usesOf(battle, a, 'action').filter(({ cast }) => cast?.spell.id === 'magic-circle');
    for (const use of uses) expect(bestAim(battle, a, use, temperOf(a)).worth).toBe(0);
    const { worth, aim } = bestAim(battle, a, circleOf(battle, 'keeps-out'), temperOf(a));
    expect([worth > 0, aim.at]).toEqual([true, a.at]);
  });

  it('is on open ground alone', () => {
    const battle = fight('5.1');
    battle.ground.cells[at(21, 10)] = GROUND.solid;
    draw(battle);
    expect(battle.standing[0].cells).not.toContain(at(21, 10));
  });
});
