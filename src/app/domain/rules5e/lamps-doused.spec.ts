import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import { type LampId, type LyingLamp, NO_LIGHTS } from '@axe/domain/rules5e/lamps';
import { douseLamps, settleLamps } from '@axe/domain/rules5e/lamps-doused';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { handDoes } from '@axe/testing/rules5e-adventurers';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const BOOKS = ['5.1', '5.2.1'] as const satisfies readonly RulesEdition[];
const COLS = 24;
const at = (col: number, row: number) => row * COLS + col;

/** One who raises winds and sleet, and two of the party farther off, the first in the way of either. */
function field(
  edition: RulesEdition,
  waters?: ReadonlyMap<number, number>
): { battle: Battle; me: Fighter; pal: Fighter } {
  const ground = { ...openGround(COLS, COLS), ...(waters ? { waters } : {}) };
  const battle = battleOf(
    [
      ['a', casterOf({ 'gust-of-wind': 2, 'sleet-storm': 3 }), 2, 10],
      ['me', dummy({ hp: 90 }), 6, 10],
      ['pal', dummy({ hp: 90 }), 6, 20],
    ],
    { edition, ground }
  );
  battle.goods = {};
  battle.lights = NO_LIGHTS;
  battle.turn = 'a';
  return { battle, me: fighterIn(battle, 'me'), pal: fighterIn(battle, 'pal') };
}

/** A light on the floor. */
const lying = (id: LampId, cell: number): LyingLamp => ({ id, left: 40, at: cell, by: 'me' });

const doused = (beats: readonly Beat[]): string[] =>
  beats.flatMap((one) => (one.is === 'lamp' && one.does === 'doused' ? [`${one.who} ${one.lamp}`] : []));

/** The wind of the caster over the first of the two, a die that puts out a lantern or not. */
function gust(battle: Battle, putsOut: boolean): Beat[] {
  return handDoes(battle, fighterIn(battle, 'a'), 'gust-of-wind', { at: at(12, 10) }, () => (putsOut ? 0.49 : 0.5));
}

describe('what puts out a flame', () => {
  it.each(BOOKS)('is a gust, for every flame out in the open in its way, by %s', (edition) => {
    const { battle, me, pal } = field(edition);
    me.lamp = { id: 'torch', left: 40 };
    pal.lamp = { id: 'torch', left: 40 };
    battle.lights = { ...NO_LIGHTS, lying: [lying('candle', at(9, 10)), lying('candle', at(9, 20))] };
    expect(doused(gust(battle, false))).toEqual(['me torch', 'me candle']);
    expect([me.lamp, pal.lamp?.id, battle.lights.lying.map((one) => one.at)]).toEqual([
      undefined,
      'torch',
      [at(9, 20)],
    ]);
    expect(battle.lights.begun).toEqual({ torch: [40], candle: [40] });
  });

  it('is a gust that goes over no more than part of somebody huge with a flame', () => {
    const { battle, me } = field('5.2.1');
    battle.fighters = battle.fighters.map((one) => (one === me ? { ...me, span: 3, at: at(6, 9) } : one));
    fighterIn(battle, 'me').lamp = { id: 'torch', left: 40 };
    expect(doused(gust(battle, false))).toEqual(['me torch']);
  });

  it('is a gust for a lantern half of the time, settled once for each gust', () => {
    const out = field('5.2.1');
    out.me.lamp = { id: 'hooded-lantern', left: 40 };
    expect(doused(gust(out.battle, true))).toEqual(['me hooded-lantern']);
    const { battle, me } = field('5.2.1');
    me.lamp = { id: 'hooded-lantern', left: 40 };
    battle.lights = { ...NO_LIGHTS, lying: [lying('bullseye-lantern', at(9, 10))] };
    expect(doused(gust(battle, false))).toEqual([]);
    expect(doused(settleLamps(battle, () => 0))).toEqual([]);
    expect([me.lamp?.id, battle.lights.lying.length]).toEqual(['hooded-lantern', 1]);
  });

  it.each(BOOKS)('is sleet, for flames out in the open and not for lanterns, by %s', (edition) => {
    const { battle, me } = field(edition);
    me.lamp = { id: 'lamp', left: 40 };
    battle.lights = { ...NO_LIGHTS, lying: [lying('hooded-lantern', at(7, 10))] };
    const beats = handDoes(battle, fighterIn(battle, 'a'), 'sleet-storm', { at: at(7, 10) }, rolls());
    expect(doused(beats)).toEqual(['me lamp']);
    expect(battle.lights.lying).toEqual([lying('hooded-lantern', at(7, 10))]);
  });

  it('puts one out that is carried into the sleet', () => {
    const { battle, me } = field('5.2.1');
    handDoes(battle, fighterIn(battle, 'a'), 'sleet-storm', { at: at(7, 10) }, rolls());
    me.lamp = { id: 'torch', left: 40 };
    battle.turn = 'me';
    expect(doused(beginTurn(battle, me, rolls()))).toEqual(['me torch']);
  });

  it('is water over the head of whoever holds it, and over the floor it lies on, for lanterns too', () => {
    const { battle, me, pal } = field('5.2.1', new Map([at(6, 10), at(7, 10)].map((cell) => [cell, 10])));
    me.lamp = { id: 'hooded-lantern', left: 40 };
    pal.lamp = { id: 'hooded-lantern', left: 40 };
    battle.lights = { ...NO_LIGHTS, lying: [lying('hooded-lantern', at(7, 10))] };
    expect(doused(settleLamps(battle, rolls()))).toEqual(['me hooded-lantern', 'me hooded-lantern']);
    expect([me.lamp, pal.lamp?.id, battle.lights.lying]).toEqual([undefined, 'hooded-lantern', []]);
  });

  it('is water poured over it, but nothing where nothing is', () => {
    const { battle, me, pal } = field('5.1');
    me.lamp = { id: 'torch', left: 40 };
    pal.lamp = { id: 'torch', left: 40 };
    expect(douseLamps(battle, undefined, rolls())).toEqual([]);
    expect(doused(douseLamps(battle, { cells: new Set([me.at]) }, rolls()))).toEqual(['me torch']);
    expect(pal.lamp).toBeDefined();
  });

  it('is water over any part of somebody huge', () => {
    const { battle, me } = field('5.1');
    Object.assign(me, { span: 3, lamp: { id: 'torch', left: 40 } });
    expect(doused(douseLamps(battle, { cells: new Set([me.at + 2 * COLS + 2]) }, rolls()))).toEqual(['me torch']);
  });

  it('has a lantern that came through a gust burn on in it, whatever else comes over it meanwhile', () => {
    const { battle, me } = field('5.2.1');
    me.lamp = { id: 'hooded-lantern', left: 40, braved: 'gust-of-wind/a' };
    const over = { cells: new Set([me.at]) };
    douseLamps(battle, over, () => 0);
    expect(doused(douseLamps(battle, { ...over, gust: 'gust-of-wind/a' }, () => 0))).toEqual([]);
    expect(doused(douseLamps(battle, { ...over, gust: 'gust-of-wind/b' }, () => 0))).toEqual(['me hooded-lantern']);
  });
});

describe('the light of one who can hold it no more', () => {
  it('is on the floor, burning on, once its owner is dead or has no hands', () => {
    for (const lose of [
      (one: Fighter) => (one.dead = true),
      (one: Fighter) => (one.creature = dummy({ type: 'beast', actions: [] })),
    ]) {
      const { battle, me, pal } = field('5.2.1');
      me.lamp = { id: 'torch', left: 40 };
      pal.lamp = { id: 'torch', left: 40 };
      lose(me);
      expect(settleLamps(battle, rolls())).toEqual([{ is: 'lamp', who: 'me', lamp: 'torch', does: 'falls' }]);
      expect([me.lamp, pal.lamp?.id, battle.lights?.lying]).toEqual([undefined, 'torch', [lying('torch', at(6, 10))]]);
    }
  });
});
