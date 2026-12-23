import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { ETHEREAL, GROUND } from '@axe/domain/rules5e/battle-ground';
import { modeOfBlow } from '@axe/domain/rules5e/battle-rolls';
import { canSee, findsOut, lookModeOf, mindsLight, passivePerceptionOf } from '@axe/domain/rules5e/conditions';
import { gleamOf, isInBrightLight, isLit } from '@axe/domain/rules5e/light-sources';
import type { BoonGiven, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const COLS = 20;
const cell = (col: number, row: number) => row * COLS + col;

/** A monster of the books at (5, 10), which has stirred and is taken for no thing, and one it is against at (6, 10). */
function met(edition: RulesEdition, monster: string) {
  const battle = battleOf(
    [
      ['foe', rulesShelf(edition).monster(monster), 5, 10],
      ['a', casterOf({ darkness: 2, light: 0 }, { hp: 200 }), 6, 10],
    ],
    { edition }
  );
  for (const one of battle.fighters) one.stirred = true;
  return { battle, foe: fighterIn(battle, 'foe'), a: fighterIn(battle, 'a') };
}

/** Has somebody do one of the things it may by the name of it. */
function does(battle: Battle, who: Fighter, name: string, as: 'action' | 'bonus' = 'bonus'): void {
  [who.spent, battle.turn] = [freshTurn(), who.id];
  const use = usesOf(battle, who, as).find(({ action }) => action.name === name);
  if (!use) throw new Error(`no ${name}`);
  perform(battle, who, use, {}, rolls());
}

describe('the keen senses of the earlier book', () => {
  it('make a creature notice what it would look for by them five the better, and look the better by its eyes alone', () => {
    const { battle, foe: hawk } = met('5.1', 'hawk');
    const plain = hawk.creature.passivePerception;
    expect([passivePerceptionOf(battle, hawk), passivePerceptionOf(battle, hawk, 'hearing')]).toEqual([
      plain + 5,
      plain,
    ]);
    expect(lookModeOf(battle, hawk)).toBe('advantage');
    const { battle: other, foe: wolf } = met('5.1', 'wolf');
    const own = wolf.creature.passivePerception;
    expect([
      passivePerceptionOf(other, wolf),
      passivePerceptionOf(other, wolf, 'hearing'),
      passivePerceptionOf(other, wolf, 'smell'),
    ]).toEqual([own, own + 5, own + 5]);
    expect(lookModeOf(other, wolf)).toBe('plain');
  });

  it('find out one who hides by whichever is the keenest, by the ears only while they hear', () => {
    for (const [monster, isFoundDeaf] of [
      ['hawk', true],
      ['wolf', true],
      ['killer-whale', false],
      ['commoner', false],
    ] as const) {
      const { battle, foe, a } = met('5.1', monster);
      foe.creature = { ...foe.creature, senses: {} };
      a.hidden = foe.creature.passivePerception + 2;
      expect([findsOut(battle, foe, a), canSee(battle, foe, a)]).toEqual(Array(2).fill(monster !== 'commoner'));
      foe.effects.push({ name: 'x', from: 'a', condition: 'deafened' });
      expect(findsOut(battle, foe, a)).toBe(isFoundDeaf);
    }
  });

  it('are of no use past what one without eyes feels, whatever the light', () => {
    for (const [monster, feet] of [
      ['flying-sword', 60],
      ['grimlock', 30],
      ['wolf', undefined],
    ] as const) {
      const { battle, foe, a } = met('5.1', monster);
      const seen = [5, 7, 13].map((cells) => {
        a.at = cell(5 + cells, 10);
        return canSee(battle, foe, a);
      });
      const isFelt = (cells: number) => feet === undefined || cells * 5 <= feet;
      expect([monster, seen]).toEqual([monster, [5, 7, 13].map(isFelt)]);
    }
  });

  it('are of ten feet for a grimlock that hears nothing', () => {
    const { battle, foe: grimlock, a } = met('5.1', 'grimlock');
    const seen = () =>
      [2, 3].map((cells) => {
        a.at = cell(5 + cells, 10);
        return canSee(battle, grimlock, a);
      });
    expect(seen()).toEqual([true, true]);
    grimlock.effects.push({ name: 'din', from: 'a', condition: 'deafened' });
    expect(seen()).toEqual([true, false]);
  });

  it('are of every kind for a head that watches while the other does not', () => {
    const { battle, foe: ettin } = met('5.1', 'ettin');
    const own = ettin.creature.passivePerception;
    expect([passivePerceptionOf(battle, ettin), passivePerceptionOf(battle, ettin, 'smell')]).toEqual([
      own + 5,
      own + 5,
    ]);
    ettin.effects.push({ name: 'x', from: 'a', condition: 'poisoned' });
    expect(passivePerceptionOf(battle, ettin)).toBe(own);
  });

  it('are of none by which one sees that finds its way by echoes, once it is deaf', () => {
    const { battle, foe: bat, a } = met('5.1', 'bat');
    a.effects.push({ name: 'x', from: 'a', condition: 'invisible' });
    expect(canSee(battle, bat, a)).toBe(true);
    bat.effects.push({ name: 'x', from: 'a', condition: 'deafened' });
    expect(canSee(battle, bat, a)).toBe(false);
    const { battle: other, foe: grimlock, a: b } = met('5.1', 'grimlock');
    b.effects.push({ name: 'x', from: 'a', condition: 'invisible' });
    grimlock.effects.push({ name: 'x', from: 'a', condition: 'deafened' });
    expect(canSee(other, grimlock, b)).toBe(true);
  });
});

describe('the light a creature sheds by its nature', () => {
  const darken = ({ ground }: Battle): void => void ground.cells.fill(GROUND.dark);

  it('is light to see by about it, bright in the nearer part of it, but not past a wall or in magical darkness', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const { battle, foe, a } = met(edition, edition === '5.1' ? 'azer' : 'azer-sentinel');
      darken(battle);
      const lit = (col: number) => isLit(battle, { at: cell(col, 10), span: 1 });
      expect([lit(5), lit(9), lit(10)]).toEqual([true, true, false]);
      a.at = cell(12, 10);
      expect([canSee(battle, a, foe), canSee(battle, foe, a)]).toEqual([
        true,
        (foe.creature.senses?.darkvision ?? 0) > 0,
      ]);
      a.at = cell(7, 10);
      expect(isInBrightLight(battle, a)).toBe(true);
      a.at = cell(8, 10);
      expect(isInBrightLight(battle, a)).toBe(false);
      battle.ground.cells[cell(7, 10)] = GROUND.solid | GROUND.opaque;
      expect(lit(8)).toBe(false);
      battle.ground.cells[cell(7, 10)] = GROUND.dark;
      a.at = cell(12, 10);
      [a.spent, battle.turn] = [freshTurn(), 'a'];
      const dark = usesOf(battle, a, 'action').find((one) => one.cast?.spell.id === 'darkness')!;
      perform(battle, a, dark, { at: cell(5, 10) }, rolls());
      expect([canSee(battle, a, foe), isInBrightLight(battle, foe)]).toEqual([false, false]);
      battle.standing = [];
      expect(lit(5)).toBe(true);
      foe.within = ETHEREAL;
      expect([lit(5), gleamOf(foe)]).toEqual([false, undefined]);
      foe.within = undefined;
      foe.dead = true;
      expect([lit(5), gleamOf(foe)]).toEqual([false, undefined]);
    }
  });

  it('is on any part of the space of a larger one, that it is seen by', () => {
    const { battle, foe, a } = met('5.1', 'azer');
    darken(battle);
    a.at = cell(9, 10);
    const giant = { ...a, span: 2 };
    expect(isLit(battle, giant)).toBe(true);
    foe.at = cell(4, 10);
    expect(isLit(battle, giant)).toBe(false);
    expect(isLit(battle, { ...giant, at: cell(8, 10) })).toBe(true);
  });

  it('is what a will-o’-wisp sets it to, the last it chose, and none while it goes unseen', () => {
    const { battle, foe: wisp } = met('5.1', 'will-o-wisp');
    expect(gleamOf(wisp)).toEqual({ bright: 20, dim: 20 });
    does(battle, wisp, 'Variable Illumination (5 Feet)');
    does(battle, wisp, 'Variable Illumination (15 Feet)');
    expect([gleamOf(wisp), wisp.effects.length]).toEqual([{ bright: 15, dim: 15 }, 1]);
    darken(battle);
    does(battle, wisp, 'Invisibility', 'action');
    expect(isLit(battle, wisp)).toBe(false);
    const { battle: newer, foe: other } = met('5.2.1', 'will-o-wisp');
    darken(newer);
    expect(isLit(newer, other)).toBe(true);
    does(newer, other, 'Vanish');
    expect(isLit(newer, other)).toBe(false);
  });

  it('is a magmin’s only while it is ablaze', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const { battle, foe: magmin } = met(edition, 'magmin');
      const out = 'Ignited Illumination (Extinguish)';
      const mayPutOut = () => usesOf(battle, magmin, 'bonus').some(({ action }) => action.name === out);
      expect([gleamOf(magmin), mayPutOut()]).toEqual([undefined, false]);
      does(battle, magmin, 'Ignited Illumination');
      magmin.spent = freshTurn();
      expect([gleamOf(magmin), mayPutOut()]).toEqual([{ bright: 10, dim: 10 }, true]);
      does(battle, magmin, out);
      expect(gleamOf(magmin)).toBeUndefined();
    }
  });
});

describe('a cloaker in bright light', () => {
  it('strikes at a disadvantage there, and sees the worse by the earlier book, but not in dim light or the dark, where nobody sees it', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const { battle, foe: cloaker, a } = met(edition, 'cloaker');
      const modes = () => [modeOfBlow(battle, cloaker, a, { far: false, long: false }), lookModeOf(battle, cloaker)];
      expect(mindsLight(cloaker)).toBe(true);
      expect(modes()).toEqual(['disadvantage', edition === '5.1' ? 'disadvantage' : 'plain']);
      battle.ground.cells.fill(GROUND.dim);
      expect(modes()).toEqual(['plain', 'plain']);
      battle.ground.cells.fill(GROUND.dark);
      expect(modes()).toEqual(['advantage', 'plain']);
      const gleams: BoonGiven['gleams'] = { bright: 10, dim: 10 };
      a.effects.push({ name: 'lamp', from: 'a', boon: { gleams } });
      expect(modes()[0]).toBe('disadvantage');
      a.effects = [];
      [a.spent, battle.turn] = [freshTurn(), 'a'];
      perform(
        battle,
        a,
        usesOf(battle, a, 'action').find((one) => one.cast?.spell.id === 'light')!,
        { targets: ['a'] },
        rolls()
      );
      expect(modes()[0]).toBe('disadvantage');
      cloaker.gone = true;
      expect(isInBrightLight(battle, cloaker)).toBe(false);
    }
  });
});
