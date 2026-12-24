import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import {
  burnHeld,
  burnLying,
  lampsToLight,
  lightAgain,
  putOutAll,
  putOutHeld,
  stowLamp,
  takeLamp,
  unlitOf,
} from '@axe/domain/rules5e/lamp-stock';
import {
  fullOf,
  hasHood,
  type Lamp,
  type LampId,
  LAMPS,
  lampsBurning,
  lampShinesOn,
  letLampGo,
  NO_LIGHTS,
  reachOf,
  turnLamp,
} from '@axe/domain/rules5e/lamps';
import { isBright } from '@axe/domain/rules5e/light-sources';
import { battleOf, dummy, fighterIn } from '@axe/testing/rules5e-fights';

const COLS = 60;
const at = (col: number, row: number) => row * COLS + col;
const HOUR = 600;

/** A dark hall with one of the party in it, and what the party has with it. */
function hall(goods: Record<string, number> = {}): { battle: Battle; me: Fighter } {
  const battle = battleOf([['me', dummy(), 5, 5]], { ground: openGround(COLS, 12) });
  battle.ground.cells.fill(GROUND.dark);
  battle.goods = goods;
  battle.lights = NO_LIGHTS;
  return { battle, me: fighterIn(battle, 'me') };
}

/** How far a light in somebody's hand goes along the row it stands in, brightly and at all, in feet. */
function reached(battle: Battle): [bright: number, all: number] {
  const [burning] = lampsBurning(battle);
  const cells = Array.from({ length: COLS - 6 }, (_, nth) => nth + 1);
  const far = (bright: boolean) => cells.filter((off) => lampShinesOn(battle, burning, at(5 + off, 5), bright)).length;
  return [far(true) * 5, far(false) * 5];
}

describe('a light that burns with a flame', () => {
  it.each<[LampId, [number, number], number]>([
    ['torch', [20, 40], 1],
    ['candle', [5, 10], 1],
    ['lamp', [15, 45], 6],
    ['hooded-lantern', [30, 60], 6],
  ])('shines as far and burns as long as the book has a %s do', (id, far, hours) => {
    const { battle, me } = hall();
    me.lamp = { id, left: fullOf(id) };
    expect(reached(battle)).toEqual(far);
    expect(fullOf(id)).toBe(hours * HOUR);
  });

  it('sheds the light the book has it shed, in feet, brightly and dimly beyond that', () => {
    const reach = (id: LampId, low?: true) => reachOf({ id, left: 1, ...(low ? { low } : {}) });
    expect(LAMPS.map((id) => [id, reach(id).bright, reach(id).dim])).toEqual([
      ['torch', 20, 20],
      ['hooded-lantern', 30, 30],
      ['lamp', 15, 30],
      ['bullseye-lantern', 60, 60],
      ['candle', 5, 5],
    ]);
    expect(reach('hooded-lantern', true)).toEqual({ bright: 0, dim: 5 });
    expect(LAMPS.filter(hasHood)).toEqual(['hooded-lantern']);
  });

  it('goes only five feet, and dimly, from a lantern whose hood is down', () => {
    const { battle, me } = hall();
    me.lamp = { id: 'hooded-lantern', left: 1, low: true };
    expect(reached(battle)).toEqual([0, 5]);
  });

  it('is a cone from a bullseye lantern, no wider than it is long, and turned another way by whoever holds it', () => {
    const { battle, me } = hall();
    me.at = at(30, 5);
    me.lamp = { id: 'bullseye-lantern', left: 1 };
    turnLamp(battle, me, at(40, 5));
    const [burning] = lampsBurning(battle);
    const shines = (col: number, row: number, bright = true) => lampShinesOn(battle, burning, at(col, row), bright);
    expect([shines(42, 5), shines(43, 5), shines(43, 5, false)]).toEqual([true, false, true]);
    expect([shines(34, 7), shines(34, 8), shines(29, 5)]).toEqual([true, false, false]);
    turnLamp(battle, me, at(20, 5));
    const [turned] = lampsBurning(battle);
    expect(lampShinesOn(battle, turned, at(29, 5))).toBe(true);
    expect(lampShinesOn(battle, turned, at(31, 5))).toBe(false);
  });

  it('is a cone aslant too, half as wide each way as it is far, and never behind whoever holds it', () => {
    const { battle, me } = hall();
    me.at = at(30, 5);
    me.lamp = { id: 'bullseye-lantern', left: 1 };
    turnLamp(battle, me, at(31, 6));
    const shines = (col: number, row: number) => lampShinesOn(battle, lampsBurning(battle)[0], at(col, row));
    expect([shines(33, 8), shines(33, 7), shines(33, 6), shines(33, 5), shines(33, 2)]).toEqual([
      true,
      true,
      true,
      false,
      false,
    ]);
    expect([shines(29, 4), shines(29, 6), shines(30, 5)]).toEqual([false, false, true]);
    const { way } = me.lamp;
    turnLamp(battle, me, me.at);
    expect(me.lamp.way).toEqual(way);
  });

  it('is thrown from the middle of whoever holds it, however large', () => {
    const { battle, me } = hall();
    me.at = at(30, 5);
    me.span = 3;
    me.lamp = { id: 'bullseye-lantern', left: 1 };
    turnLamp(battle, me, at(31, 11));
    expect(me.lamp.way).toEqual({ x: 0, y: 1 });
    const shines = (col: number, row: number) => lampShinesOn(battle, lampsBurning(battle)[0], at(col, row));
    expect([shines(31, 9), shines(32, 9), shines(33, 9), shines(29, 9), shines(31, 3)]).toEqual([
      true,
      true,
      false,
      false,
      false,
    ]);
  });

  it('turns no light but one that goes only one way', () => {
    const { battle, me } = hall();
    me.lamp = { id: 'torch', left: 1 };
    turnLamp(battle, me, at(20, 5));
    expect(me.lamp.way).toBeUndefined();
  });

  it('is light for all the rules that ask for it, but not where a wall is between', () => {
    const { battle, me } = hall();
    const isLit = (col: number) => isBright(battle, { at: at(col, 5), span: 1 });
    expect(isLit(7)).toBe(false);
    me.lamp = { id: 'torch', left: 1 };
    expect([isLit(7), isLit(10)]).toEqual([true, false]);
    const cells = Uint16Array.from(battle.ground.cells);
    for (const row of [4, 5, 6]) cells[at(6, row)] = GROUND.solid | GROUND.opaque | GROUND.dark;
    battle.ground = { ...battle.ground, cells };
    expect(isLit(7)).toBe(false);
  });

  it('goes on burning on the floor, and comes from nobody who is gone or swallowed', () => {
    const { battle, me } = hall();
    me.lamp = { id: 'torch', left: 40 };
    expect(letLampGo(battle, me, 'laid')).toEqual([{ is: 'lamp', who: 'me', lamp: 'torch', does: 'laid' }]);
    expect([me.lamp, battle.lights?.lying]).toEqual([undefined, [{ id: 'torch', left: 40, at: me.at, by: 'me' }]]);
    expect(lampsBurning(battle)).toHaveLength(1);
    battle.lights = NO_LIGHTS;
    me.lamp = { id: 'torch', left: 40 };
    me.within = 'whale';
    expect(lampsBurning(battle)).toEqual([]);
  });
});

describe('what a party has to light', () => {
  const burning = (id: LampId, left: number): Lamp => ({ id, left });

  it('is every torch and candle, and no more lamps than there are flasks of oil for', () => {
    const { battle } = hall({ torch: 2, candle: 1, lamp: 1, 'hooded-lantern': 2, oil: 1 });
    expect(lampsToLight(battle)).toEqual(['torch', 'hooded-lantern', 'lamp', 'candle']);
    expect([unlitOf(battle, 'torch'), unlitOf(battle, 'hooded-lantern')]).toEqual([2, 1]);
    battle.goods = { 'hooded-lantern': 1 };
    expect(lampsToLight(battle)).toEqual([]);
  });

  it('takes a torch, or a flask of oil and not the lamp, out of what there is', () => {
    const { battle } = hall({ torch: 1, lamp: 1, oil: 2 });
    expect(takeLamp(battle, 'torch')).toEqual(burning('torch', HOUR));
    expect(takeLamp(battle, 'lamp')).toEqual(burning('lamp', 6 * HOUR));
    expect(battle.goods).toEqual({ lamp: 1, oil: 1 });
    expect(takeLamp(battle, 'torch')).toBeNull();
  });

  it('has no more lamps to light than are not in a hand or on the floor', () => {
    const { battle, me } = hall({ lamp: 1, oil: 3 });
    me.lamp = burning('lamp', 10);
    expect(unlitOf(battle, 'lamp')).toBe(0);
    letLampGo(battle, me, 'laid');
    expect(unlitOf(battle, 'lamp')).toBe(0);
  });

  it('lights again first what was put out, for what is left of it, with no more oil', () => {
    const { battle, me } = hall({ lamp: 1 });
    me.lamp = burning('lamp', 250);
    expect(putOutHeld(battle, me)).toEqual([{ is: 'lamp', who: 'me', lamp: 'lamp', does: 'out' }]);
    expect([me.lamp, unlitOf(battle, 'lamp')]).toEqual([undefined, 1]);
    expect(takeLamp(battle, 'lamp')).toEqual(burning('lamp', 250));
    expect(takeLamp(battle, 'lamp')).toBeNull();
  });

  it('is nothing at all where nothing is told of what there is, as in a game of before', () => {
    const { battle, me } = hall({ torch: 2 });
    battle.lights = undefined;
    expect([lampsToLight(battle), takeLamp(battle, 'torch')]).toEqual([[], null]);
    battle.lights = NO_LIGHTS;
    battle.goods = undefined;
    expect(lampsToLight(battle)).toEqual([]);
    me.lamp = burning('torch', 5);
    expect(burnLying(battle, 10)).toEqual([]);
  });
});

describe('a light as time goes by', () => {
  it('burns down in a fight, and nobody has lit the next one by itself', () => {
    const { battle, me } = hall({ torch: 3 });
    me.lamp = { id: 'torch', left: 2 };
    expect([burnHeld(battle, me, 1, true), me.lamp.left]).toEqual([[], 1]);
    expect(burnHeld(battle, me, 1, true)).toEqual([{ is: 'lamp', who: 'me', lamp: 'torch', does: 'burnt' }]);
    expect([me.lamp, battle.goods]).toEqual([undefined, { torch: 3 }]);
  });

  it('is followed by as many others as an evening takes with no fight on', () => {
    const { battle, me } = hall({ torch: 3 });
    me.lamp = { id: 'torch', left: 100 };
    expect(burnHeld(battle, me, 100 + HOUR + 10, false)).toEqual([
      { is: 'lamp', who: 'me', lamp: 'torch', does: 'next' },
    ]);
    expect([me.lamp?.left, battle.goods]).toEqual([HOUR - 10, { torch: 1 }]);
    expect(burnHeld(battle, me, 5 * HOUR, false)).toEqual([{ is: 'lamp', who: 'me', lamp: 'torch', does: 'burnt' }]);
    expect([me.lamp, battle.goods]).toEqual([undefined, {}]);
  });

  it('is followed by the next one, as is told, the moment it is burnt down', () => {
    const { battle, me } = hall({ torch: 1 });
    me.lamp = { id: 'torch', left: HOUR };
    expect(burnHeld(battle, me, HOUR, false)).toEqual([{ is: 'lamp', who: 'me', lamp: 'torch', does: 'next' }]);
    expect([me.lamp?.left, battle.goods]).toEqual([HOUR, {}]);
  });

  it('takes a flask of oil after another for a lamp, which stays', () => {
    const { battle, me } = hall({ lamp: 1, oil: 1 });
    me.lamp = { id: 'lamp', left: 10 };
    burnHeld(battle, me, 20, false);
    expect([me.lamp?.left, battle.goods]).toEqual([6 * HOUR - 10, { lamp: 1 }]);
  });

  it('burns on for ever where nothing of it is counted', () => {
    const { battle, me } = hall({ torch: 1 });
    battle.lights = { ...NO_LIGHTS, endless: true };
    me.lamp = { id: 'torch', left: 1 };
    expect([burnHeld(battle, me, 5000, false), me.lamp]).toEqual([[], { id: 'torch', left: 1 }]);
  });

  it('is out while the party sleeps, and lit again by those who are up to it, for what was left of it', () => {
    const battle = battleOf([
      ['me', dummy(), 1, 1],
      ['pal', dummy(), 2, 1],
      ['last', dummy(), 3, 1],
    ]);
    battle.goods = {};
    battle.lights = NO_LIGHTS;
    const [me, pal, last] = battle.fighters;
    me.lamp = { id: 'torch', left: 250 };
    pal.lamp = { id: 'candle', left: 90 };
    const lit = putOutAll(battle, battle.fighters);
    expect(lit).toEqual({ me: 'torch', pal: 'candle' });
    expect(battle.fighters.map(({ lamp }) => lamp)).toEqual([undefined, undefined, undefined]);
    expect(battle.lights).toEqual({ lying: [], begun: { torch: [250], candle: [90] } });
    pal.hp = 0;
    lightAgain(battle, battle.fighters, lit);
    expect([me.lamp, pal.lamp, last.lamp]).toEqual([{ id: 'torch', left: 250 }, undefined, undefined]);
    expect(battle.lights.begun).toMatchObject({ candle: [90] });
  });

  it('burns down as its last round is over, and is not among what is begun then', () => {
    const { battle, me } = hall();
    me.lamp = { id: 'torch', left: 3 };
    expect(burnHeld(battle, me, 2, true)).toEqual([]);
    expect(me.lamp).toEqual({ id: 'torch', left: 1 });
    expect(burnHeld(battle, me, 1, true)).toEqual([{ is: 'lamp', who: 'me', lamp: 'torch', does: 'burnt' }]);
    stowLamp(battle, { id: 'torch', left: 0 });
    expect([me.lamp, battle.lights]).toEqual([undefined, NO_LIGHTS]);
  });

  it('is taken from those begun one after another, nothing left of them after the last', () => {
    const { battle } = hall({ torch: 1 });
    battle.lights = { lying: [], begun: { torch: [30, 20] } };
    expect(takeLamp(battle, 'torch')?.left).toBe(30);
    expect(battle.lights.begun).toEqual({ torch: [20] });
    expect(takeLamp(battle, 'torch')?.left).toBe(20);
    expect(battle.lights.begun.torch).toBeUndefined();
    expect(battle.goods).toEqual({ torch: 1 });
  });

  it('burns on for good on the floor where nothing of it is counted', () => {
    const { battle } = hall();
    const lying = [{ id: 'torch' as const, left: 3, at: at(5, 5), by: 'me' }];
    battle.lights = { ...NO_LIGHTS, lying, endless: true };
    expect(burnLying(battle, 10)).toEqual([]);
    expect(battle.lights.lying).toEqual(lying);
    battle.lights = undefined;
    expect(burnLying(battle, 10)).toEqual([]);
  });

  it('burns down on the floor too, those of one alone where that is told', () => {
    const { battle } = hall();
    const lying = (by: string, left: number) => ({ id: 'torch' as const, left, at: at(5, 5), by });
    battle.lights = { ...NO_LIGHTS, lying: [lying('me', 3), lying('pal', 1)] };
    expect(burnLying(battle, 1, 'me')).toEqual([]);
    expect(battle.lights.lying.map(({ left }) => left)).toEqual([2, 1]);
    expect(burnLying(battle, 1)).toEqual([{ is: 'lamp', who: 'pal', lamp: 'torch', does: 'burnt' }]);
    expect(battle.lights.lying).toEqual([lying('me', 1)]);
    expect(burnLying(battle, 1)).toEqual([{ is: 'lamp', who: 'me', lamp: 'torch', does: 'burnt' }]);
    expect(battle.lights.lying).toEqual([]);
  });
});
