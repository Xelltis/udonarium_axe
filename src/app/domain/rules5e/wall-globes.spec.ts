import { letFall } from '@axe/domain/rules5e/aloft';
import { type Battle, type Beat, type Fighter, freshTurn, wallStandsOn } from '@axe/domain/rules5e/battle';
import {
  type BattleGround,
  GROUND,
  hasLine,
  hasSight,
  isShutIn,
  isUnshut,
  openGround,
} from '@axe/domain/rules5e/battle-ground';
import { mayBurrowTo } from '@axe/domain/rules5e/burrowing';
import { stopHolding } from '@axe/domain/rules5e/conditions';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import type { Creature, Spell } from '@axe/domain/rules5e/rules-data';
import { groundAfter, type Snare } from '@axe/domain/rules5e/snares';
import { unmadeAt } from '@axe/domain/rules5e/unmaking';
import { reachFor } from '@axe/domain/rules5e/walking';
import { drawWall, hungAbout, wallStartsOf } from '@axe/domain/rules5e/wall-hand';
import { layWall, type WallLaid } from '@axe/domain/rules5e/walls';
import { battleOf, casterOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const COLS = 24;
const at = (col: number, row: number): number => row * COLS + col;
const SLOTS = { 'wall-of-force': 5, 'wall-of-stone': 5, 'wall-of-ice': 6, 'prismatic-wall': 9 } as const;

type Other = readonly [id: string, creature: Creature, col: number, row: number, up?: number];

/** A caster at the left, and others about it, some of them held up in the air. */
function met(others: readonly Other[] = [], ground: BattleGround = openGround(COLS, COLS)) {
  const battle = battleOf(
    [
      ['a', casterOf(SLOTS, { hp: 200 }), 4, 10],
      ...others.map(([id, creature, col, row]) => [id, creature, col, row] as const),
    ],
    { edition: '5.2.1', ground }
  );
  battle.turn = 'a';
  for (const [id, , , , up] of others) if (up) liftUp(fighterIn(battle, id), up);
  return { battle, caster: fighterIn(battle, 'a') };
}

/** Has something hold one up so many feet off the ground. */
function liftUp(one: Fighter, up: number): void {
  one.up = up;
  one.effects.push({ name: 'levitate', from: 'b', holdsUp: true });
}

/** A way of a spell that raises a wall. */
function wayOf(battle: Battle, name: string, way: string): Spell {
  const spell = battle.spellOf(name)!;
  return { ...spell, wall: spell.ways!.find(({ id }) => id === way)!.wall };
}

function cast(battle: Battle, name: keyof typeof SLOTS, way: string, wall: WallLaid): Beat[] {
  const caster = fighterIn(battle, 'a');
  const use = handUsesOf(battle, caster).find((one) => one.name === name && one.way === way)!;
  return doByHand(battle, caster, { key: use.key, wall }, rolls())!;
}

const HARDY = { hp: 200 };

describe('a globe of force hung about somebody up in the air', () => {
  const about: WallLaid = { points: [at(12, 10)], about: 'foe' };
  const one: Other = ['foe', dummy(HARDY), 12, 10, 20];

  it('has the middle of them in the middle of it, as large as it may be or as its caster has it', () => {
    const { battle, caster } = met([one]);
    const globe = wayOf(battle, 'wall-of-force', 'globe');
    const lay = layWall(battle, caster, globe, about);
    expect(lay).toMatchObject({ ring: { centre: at(12, 10), radius: 2 }, hung: { at: at(11, 9), span: 3, up: 15 } });
    expect([...lay.cells].sort((a, b) => a - b)).toEqual(
      [9, 10, 11].flatMap((row) => [11, 12, 13].map((col) => at(col, row)))
    );
    const small = layWall(battle, caster, globe, { ...about, points: [at(12, 10), at(13, 10)] });
    expect(small.hung).toMatchObject({ at: at(12, 10), span: 1, up: 20 });
    fighterIn(battle, 'foe').up = 3;
    expect(layWall(battle, caster, globe, about).hung).toMatchObject({ up: 0 });
  });

  it('shuts them in where they are, and nobody on the ground under it', () => {
    const { battle, caster } = met([one, ['under', dummy(HARDY), 12, 11]]);
    cast(battle, 'wall-of-force', 'globe', about);
    const [foe, under] = ['foe', 'under'].map((id) => fighterIn(battle, id));
    const [left] = battle.standing;
    expect([left.shell, left.cells, left.wall]).toEqual([{ at: at(11, 9), span: 3, up: 15 }, [], undefined]);
    expect([isShutIn(battle.ground, foe), isShutIn(battle.ground, under)]).toEqual([true, false]);
    expect(isUnshut(battle.ground, foe, { ...foe, at: at(14, 10) })).toBe(false);
    expect([foe, under].map((to) => hasLine(battle.ground, caster, to))).toEqual([false, true]);
    expect(isShutIn(battle.ground, { ...foe, within: 'ethereal' })).toBe(true);
    expect(reachFor(battle, under, 30).feet[at(12, 9)]).toBe(10);
  });

  it('has whoever nothing holds up any more come down on the floor of it, and to the ground as it ends', () => {
    const { battle, caster } = met([one]);
    cast(battle, 'wall-of-force', 'globe', about);
    const foe = fighterIn(battle, 'foe');
    foe.effects = [];
    expect(letFall(battle, rolls())).toEqual([{ is: 'fall', who: 'foe', feet: 5 }]);
    expect([foe.up, foe.hp]).toEqual([15, 200]);
    expect(letFall(battle, rolls())).toEqual([]);
    expect(foe.up).toBe(15);
    const { feet } = reachFor(battle, foe, 60);
    expect([feet[at(13, 11)], feet[at(11, 9)], feet[at(14, 10)]]).toEqual([5, 5, Infinity]);
    stopHolding(battle, caster);
    expect(letFall(battle, rolls([4, 6]))).toContainEqual({ is: 'fall', who: 'foe', feet: 15 });
    expect([foe.up, foe.overhead, foe.hp]).toEqual([undefined, undefined, 196]);
  });

  it('pushes those it cuts as high up as it is out of it, and none who are lower', () => {
    const { battle, caster } = met([
      one,
      ['big', dummy({ ...HARDY, size: 'large' }), 13, 11, 15],
      ['low', dummy({ ...HARDY, size: 'large' }), 13, 11],
    ]);
    const globe = wayOf(battle, 'wall-of-force', 'globe');
    const drawn = drawWall(battle, caster, globe, about);
    expect(drawn.pushed.map(({ who }) => who)).toEqual(['big']);
    const { offers } = drawn.pushed[0];
    expect(offers.length).toBeGreaterThan(1);
    expect(offers.every((to) => to % COLS >= 14 || to >= at(0, 12))).toBe(true);
    cast(battle, 'wall-of-force', 'globe', { ...about, pushes: { big: offers[1] } });
    expect(fighterIn(battle, 'big')).toMatchObject({ at: offers[1], up: 15 });
    expect(fighterIn(battle, 'low').at).toBe(at(13, 11));
  });

  it('is begun under one its caster knows of up there, in range and in sight, all of it on the board', () => {
    const { battle, caster } = met([one]);
    const globe = wayOf(battle, 'wall-of-force', 'globe');
    const foe = fighterIn(battle, 'foe');
    expect(hungAbout(battle, caster, globe, at(12, 10))).toBe(foe);
    expect(hungAbout(battle, caster, globe, at(13, 10))).toBeUndefined();
    expect(hungAbout(battle, caster, wayOf(battle, 'wall-of-force', 'dome'), at(12, 10))).toBeUndefined();
    battle.ground.cells[at(12, 10)] = GROUND.gap;
    expect(wallStartsOf(battle, caster, globe, {})).toContain(at(12, 10));
    foe.hidden = 30;
    expect(hungAbout(battle, caster, globe, at(12, 10))).toBeUndefined();
    foe.hidden = undefined;
    expect(layWall(battle, caster, globe, { ...about, points: [at(12, 11)] }).fault).toBe('far');
    foe.at = at(0, 10);
    expect(layWall(battle, caster, globe, { ...about, points: [at(0, 10)] }).fault).toBe('ground');
    foe.at = at(12, 10);
    foe.up = 130;
    expect(layWall(battle, caster, globe, about).fault).toBe('far');
    foe.up = undefined;
    expect(layWall(battle, caster, globe, about)).toMatchObject({ fault: 'far', cells: [] });
  });

  it('is unmade whole, however large, where anything of it is aimed at', () => {
    const { battle, caster } = met([one]);
    cast(battle, 'wall-of-force', 'globe', about);
    caster.up = 10;
    const unmade = unmadeAt(battle, caster, battle.spellOf('disintegrate')!, at(11, 9));
    expect(unmade).toMatchObject({ is: 'whole', of: { spell: 'wall-of-force' } });
    expect(unmade?.cells).toHaveLength(9);
  });

  it('is hung by nothing but force', () => {
    const { battle, caster } = met([one]);
    expect(layWall(battle, caster, wayOf(battle, 'wall-of-ice', 'globe'), about).cells).toEqual([]);
    expect(hungAbout(battle, caster, wayOf(battle, 'prismatic-wall', 'globe'), at(12, 10))).toBeUndefined();
  });
});

describe('a globe on the ground', () => {
  const snowy = (): BattleGround => ({ ...openGround(COLS, COLS), land: 'snowy' });
  const digger = (): Creature => ({ ...rulesShelf('5.1').monster('bulette'), size: 'medium' });

  it.each(['wall-of-force', 'wall-of-ice'] as const)(
    'keeps in whoever burrows, and keeps them out, where a dome of a %s does neither',
    (name) => {
      const under = (way: string, from: number, to: number) => {
        const { battle } = met([['foe', digger(), 12, 10]], snowy());
        cast(battle, name, way, { points: [at(12, 10)] });
        const foe = fighterIn(battle, 'foe');
        foe.at = from;
        return mayBurrowTo(battle, foe, to, true, 200);
      };
      const [inside, outside] = [at(12, 10), at(18, 10)];
      expect(['dome', 'globe'].map((way) => under(way, inside, outside))).toEqual([true, false]);
      expect(['dome', 'globe'].map((way) => under(way, outside, inside))).toEqual([true, false]);
      expect(['dome', 'globe'].map((way) => under(way, outside, at(20, 10)))).toEqual([true, true]);
    }
  );

  it('lets those its caster has it let by through the ground too, where it is of layers', () => {
    const { battle } = met([['foe', digger(), 18, 10]], snowy());
    cast(battle, 'prismatic-wall', 'globe', { points: [at(12, 10)], spares: ['foe'] });
    const foe = fighterIn(battle, 'foe');
    expect(mayBurrowTo(battle, foe, at(12, 10), true, 200)).toBe(true);
    battle.standing[0].wall!.spares = [];
    expect(mayBurrowTo(battle, foe, at(12, 10), true, 200)).toBe(false);
  });

  it('is gone over by nobody who flies', () => {
    const flier = dummy({ ...HARDY, speed: { walk: 30, fly: 60 } });
    const { battle } = met([['foe', flier, 12, 10]]);
    cast(battle, 'wall-of-ice', 'globe', { points: [at(12, 10)] });
    expect(reachFor(battle, fighterIn(battle, 'foe'), 200).feet[at(18, 10)]).toBe(Infinity);
  });

  it('is of sections of ice, which let through where they are broken, and nothing of it is left once all are', () => {
    const { battle } = met([['foe', digger(), 12, 10]], snowy());
    cast(battle, 'wall-of-ice', 'globe', { points: [at(12, 10), at(14, 10)] });
    const wall = battle.standing[0].wall!;
    expect([wall.form, wall.sections![0]]).toEqual(['globe', { cells: wall.cells.slice(0, 2), hp: 30 }]);
    wall.sections![0].hp = 0;
    expect(wallStandsOn(wall)).toEqual(wall.cells.slice(2));
    const foe = fighterIn(battle, 'foe');
    expect(mayBurrowTo(battle, foe, at(18, 10), true, 200)).toBe(false);
    for (const section of wall.sections!) section.hp = 0;
    expect(mayBurrowTo(battle, foe, at(18, 10), true, 200)).toBe(true);
  });

  it('stands free of a drop where it is of force, with nothing to do with who is down in that', () => {
    const { battle, caster } = met([['foe', dummy(HARDY), 14, 10]]);
    const pit: Snare = { id: 'p', kind: 'pit', cells: [at(14, 10)], tier: 0, deep: 20, sprung: 1, known: true };
    battle.snares = [pit];
    battle.ground = groundAfter(battle.ground, [pit]);
    fighterIn(battle, 'foe').up = -20;
    const laid = { points: [at(12, 10)] };
    expect(layWall(battle, caster, wayOf(battle, 'wall-of-ice', 'globe'), laid).fault).toBe('ground');
    const lay = layWall(battle, caster, wayOf(battle, 'wall-of-force', 'globe'), laid);
    expect([lay.fault, lay.cells.includes(at(14, 10)), lay.pushed.size]).toEqual([undefined, true, 0]);
    cast(battle, 'wall-of-force', 'globe', laid);
    expect(fighterIn(battle, 'foe')).toMatchObject({ at: at(14, 10), up: -20 });
  });
});

describe('a wall a spell raised, to those higher up than it is', () => {
  /** Whether one up by the caster sees another as high up across the eighth column, in some row. */
  const seesOver = (battle: Battle, row: number): boolean => {
    const over = { span: 1, up: 60 };
    return hasSight(battle.ground, { ...over, at: at(5, row) }, { ...over, at: at(11, row) });
  };

  it('is seen over, but for what of the ground under it was seen through no more before it, and is after it', () => {
    const { battle, caster } = met();
    battle.ground.cells[at(8, 10)] = GROUND.opaque;
    cast(battle, 'wall-of-stone', 'thick', { points: [at(8, 8), at(8, 11)] });
    expect([9, 10].map((row) => seesOver(battle, row))).toEqual([true, false]);
    expect(hasSight(battle.ground, { at: at(5, 9), span: 1 }, { at: at(11, 9), span: 1 })).toBe(false);
    stopHolding(battle, caster);
    expect([9, 10].map((row) => battle.ground.cells[at(8, row)])).toEqual([0, GROUND.opaque]);
  });

  it('is in the way of nothing over the top of it, but for one closed over what it goes round', () => {
    const lineIn = (way: string, points: number[]): boolean => {
      const { battle } = met();
      cast(battle, 'wall-of-ice', way, { points });
      return hasLine(battle.ground, { at: at(12, 10), span: 1 }, { at: at(17, 10), span: 1, up: 150 });
    };
    expect(lineIn('panels', [at(14, 9), at(14, 12)])).toBe(true);
    expect(lineIn('dome', [at(12, 10), at(14, 10)])).toBe(false);
  });

  it('is told once for each there is, and no more as it goes', () => {
    const { battle, caster } = met();
    cast(battle, 'wall-of-force', 'panels', { points: [at(8, 8), at(8, 9)] });
    expect(battle.ground.raised).toHaveLength(1);
    battle.standing[0].held = undefined;
    [caster.holding, caster.spent] = [undefined, freshTurn()];
    cast(battle, 'wall-of-ice', 'panels', { points: [at(8, 14), at(8, 15)] });
    expect([battle.standing, battle.ground.raised].map((all) => all?.length)).toEqual([2, 2]);
    stopHolding(battle, caster);
    expect([battle.standing, battle.ground.raised].map((all) => all?.length)).toEqual([1, 1]);
  });
});
