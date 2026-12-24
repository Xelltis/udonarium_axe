import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import { GROUND } from '@axe/domain/rules5e/battle-ground';
import { climbUp, mayClimb } from '@axe/domain/rules5e/climbing';
import { dropEffects, hasCondition } from '@axe/domain/rules5e/conditions';
import { study } from '@axe/domain/rules5e/mere-images';
import type { Creature } from '@axe/domain/rules5e/rules-data';
import { bestStop, chanceOfStop, disarm, mayStop, stopsFor } from '@axe/domain/rules5e/snare-stops';
import { isSet, type Snare, spotSnares, spring } from '@axe/domain/rules5e/snares';
import { doPlain } from '@axe/domain/rules5e/uses';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

/** The cell of a column of the second row, of twenty columns. */
const at = (col: number): number => 20 + col;
const TOOLS: Partial<Creature> = { traits: [{ name: 'Thieves’ Tools', text: '', does: 'thievesTools' }] };

function beside(snare: Partial<Snare>, edition: Battle['edition'], over: Partial<Creature> = {}): Battle {
  const battle = battleOf([['a', dummy(over), 3, 1]], { edition });
  battle.snares = [{ id: 't', kind: 'pit', cells: [at(4)], tier: 0, ...snare }];
  return battle;
}
const ways = (battle: Battle): string[] =>
  stopsFor(battle, fighterIn(battle, 'a'), battle.snares![0]).map(({ id }) => id);
const doIt = (battle: Battle, by?: Parameters<typeof disarm>[4], ...faces: (readonly [number, number])[]): Beat[] =>
  disarm(battle, battle.snares![0], fighterIn(battle, 'a'), rolls(...faces), by);

describe('putting a trap out of action', () => {
  it('goes by what was found of it, and not by its being there', () => {
    expect(ways(beside({ kind: 'darts' }, '5.2.1'))).toEqual([]);
    expect(ways(beside({ kind: 'darts', found: ['plate'], known: true }, '5.2.1'))).toEqual(['wedge']);
    expect(ways(beside({ kind: 'darts', known: true }, '5.2.1', { actions: [] }))).toEqual(['wedge']);
  });

  it('has the holes darts fly out of plugged from beside the wall they are in', () => {
    const battle = beside({ kind: 'darts', known: true }, '5.2.1');
    for (const col of [2, 6]) battle.ground.cells[at(col)] |= GROUND.solid;
    expect(ways(battle)).toEqual(['wedge', 'plug']);
    expect(doIt(battle, 'plug')).toEqual([{ is: 'disarm', who: 'a', name: 'snare-darts', by: 'plug', made: true }]);
    expect(isSet('5.2.1', battle.snares![0])).toBe(false);
  });

  it('has the glyph on a statue made out from beside it, thought out by an action, and scratched off', () => {
    const edged = { ...TOOLS, passivePerception: 10 };
    const battle = beside({ kind: 'statue', from: at(2), cells: [at(9)] }, '5.2.1', edged);
    battle.ground.cells[at(2)] |= GROUND.solid;
    const [seen] = spotSnares(battle);
    expect(seen).toMatchObject({ clues: ['glyph'], cells: [at(2)] });
    expect([battle.snares![0].known, ways(battle)]).toEqual([undefined, ['deface']]);
    battle.snares![0].found = [];
    expect(ways(battle)).toEqual([]);
    battle.snares![0].found = ['glyph'];
    const beats = study(battle, fighterIn(battle, 'a'), rolls([15, 20]), 'arcana');
    expect(beats.find((beat) => beat.is === 'spotted')).toMatchObject({ clues: ['meaning'] });
    doIt(battle, 'deface');
    expect(isSet('5.2.1', battle.snares![0])).toBe(false);
  });

  it('has a statue of the older undone by a check of arcana, which sets off nothing where it fails', () => {
    const battle = beside({ kind: 'statue', from: at(6), known: true }, '5.1');
    expect(doIt(battle, 'unweave', [14, 20])).toMatchObject([{ is: 'disarm', by: 'unweave', dc: 15, made: false }]);
    expect(isSet('5.1', battle.snares![0])).toBe(true);
    expect(doIt(battle, 'unweave', [15, 20])).toMatchObject([{ made: true }]);
    expect(isSet('5.1', battle.snares![0])).toBe(false);
  });

  it('takes a spike or something like one to wedge a plate with, and leaves the spike there', () => {
    const battle = beside({ kind: 'darts', known: true }, '5.2.1');
    battle.goods = {};
    expect(ways(battle)).toEqual([]);
    battle.goods = { 'iron-spikes': 2, crowbar: 1 };
    doIt(battle, 'wedge');
    expect([isSet('5.2.1', battle.snares![0]), battle.goods]).toEqual([false, { 'iron-spikes': 1, crowbar: 1 }]);
    const levered = beside({ kind: 'darts', known: true }, '5.2.1');
    levered.goods = { crowbar: 1 };
    doIt(levered, 'wedge');
    expect(levered.goods).toEqual({ crowbar: 1 });
  });

  it('has a lid that shut again levered open the better with a crowbar', () => {
    const battle = beside({ shut: true, sprung: 1, cover: 'lid' }, '5.1');
    const chance = (): number => {
      const [pry] = stopsFor(battle, fighterIn(battle, 'a'), battle.snares![0]).filter(({ id }) => id === 'pry');
      return chanceOfStop(battle, fighterIn(battle, 'a'), pry);
    };
    battle.goods = {};
    const bare = chance();
    battle.goods = { crowbar: 1 };
    expect(chance()).toBeCloseTo(1 - (1 - bare) ** 2);
    const holding = { id: 'hold-back', after: [], check: 'might', dc: 20 } as const;
    const held = chanceOfStop(battle, fighterIn(battle, 'a'), holding);
    battle.goods = {};
    expect(held).toBe(chanceOfStop(battle, fighterIn(battle, 'a'), holding));
  });

  it('knocks a ceiling down from ten feet off with a pole', () => {
    const battle = beside({ kind: 'roof', known: true, cells: [at(5)] }, '5.1', { hp: 90 });
    battle.goods = {};
    expect(ways(battle)).toEqual([]);
    battle.goods = { pole: 1 };
    expect(ways(battle)).toEqual(['knock-over']);
    battle.snares![0].cells = [at(6)];
    expect(ways(battle)).toEqual([]);
  });

  it('brings a ceiling down on purpose, which is never what one does best by', () => {
    const battle = beside({ kind: 'roof', known: true }, '5.1', { hp: 90 });
    const who = fighterIn(battle, 'a');
    expect(ways(battle)).toEqual(['knock-over']);
    expect([
      mayStop(battle, who, battle.snares![0]),
      bestStop(battle, who, stopsFor(battle, who, battle.snares![0])),
    ]).toEqual([false, undefined]);
    expect(doIt(battle)).toEqual([]);
    expect(doIt(battle, 'knock-over').map(({ is }) => is)).toContain('sprung');
  });

  it('needs tools for the needle of the older rules, and none for that of the newer', () => {
    const needle: Partial<Snare> = { kind: 'needle', cells: [], known: true };
    expect([ways(beside(needle, '5.1')), ways(beside(needle, '5.1', TOOLS)), ways(beside(needle, '5.2.1'))]).toEqual([
      [],
      ['draw'],
      ['draw'],
    ]);
  });

  describe('the lid of a pit that shut again', () => {
    const shut = (over: Partial<Creature> = {}): Battle => {
      const battle = beside({ cover: 'sprung' }, '5.1', { hp: 90, ...over });
      const who = fighterIn(battle, 'a');
      who.at = at(4);
      spring(battle, battle.snares![0], who, rolls([1, 6]));
      return battle;
    };

    it('does so over whoever fell in, with the floor whole over them', () => {
      const battle = shut();
      expect([battle.snares![0].shut, fighterIn(battle, 'a').up]).toEqual([true, -10]);
      expect(battle.ground.cells[at(4)] & (GROUND.gap | GROUND.lidded)).toBe(GROUND.lidded);
      expect(isSet('5.1', battle.snares![0])).toBe(true);
    });

    it('is pried open by a check of 20 of strength, or its spring taken apart with tools from within', () => {
      const battle = shut(TOOLS);
      expect(ways(battle)).toEqual(['pry', 'unspring']);
      expect(ways(shut())).toEqual(['pry']);
      expect(ways(shut({ ...TOOLS, type: 'beast', actions: [] }))).toEqual(['pry']);
      expect(doIt(battle, 'pry', [19, 20])).toMatchObject([{ dc: 20, made: false }]);
      expect(battle.snares![0].shut).toBe(true);
      expect(doIt(battle, 'unspring', [15, 20])).toMatchObject([{ dc: 15, made: true }]);
      expect(battle.snares![0].shut).toBeUndefined();
      expect(battle.ground.cells[at(4)] & (GROUND.gap | GROUND.lidded)).toBe(GROUND.gap);
    });
  });

  it('has nobody climb further up than right under a lid that shut again', () => {
    const battle = beside({ cover: 'sprung', deep: 20 }, '5.1', { hp: 90 });
    const who = fighterIn(battle, 'a');
    who.at = at(4);
    spring(battle, battle.snares![0], who, rolls([1, 6], [1, 6]));
    dropEffects(who, ({ condition }) => condition === 'prone');
    battle.turn = 'a';

    expect([who.up, mayClimb(battle, who, 30)]).toEqual([-20, true]);
    expect(climbUp(battle, who, 40)).toEqual([{ is: 'climb', who: 'a', feet: 15, left: 5 }]);
    expect([who.up, mayClimb(battle, who, 30), climbUp(battle, who, 30)]).toEqual([-5, false, []]);
    expect(doIt(battle, 'pry', [20, 20])).toMatchObject([{ made: true }]);
    expect(climbUp(battle, who, 10)).toEqual([{ is: 'climb', who: 'a', feet: 5, left: 0 }]);
  });

  it('is an action of a turn, by the way that was picked', () => {
    const battle = beside({ kind: 'darts', known: true }, '5.2.1');
    const who = fighterIn(battle, 'a');
    const beats = doPlain(battle, who, 'disarm', 'action', rolls(), undefined, 'wedge');
    expect(beats?.some((beat) => beat.is === 'disarm' && beat.by === 'wedge')).toBe(true);
    expect(who.spent.action).toBe(true);
    expect(hasCondition(who, 'prone')).toBe(false);
  });

  it('is as likely as the check it takes', () => {
    const battle = beside({ kind: 'net', known: true }, '5.1', TOOLS);
    const who = fighterIn(battle, 'a');
    const [cut] = stopsFor(battle, who, battle.snares![0]);
    expect(chanceOfStop(battle, who, cut)).toBeCloseTo(0.4);
  });
});
