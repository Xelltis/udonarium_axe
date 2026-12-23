import { letFall } from '@axe/domain/rules5e/aloft';
import { type Battle, type Beat, type Fighter, freshTurn, winnerOf } from '@axe/domain/rules5e/battle';
import { coverBetween, ETHEREAL, GROUND, hasLine, hasSight } from '@axe/domain/rules5e/battle-ground';
import type { Aim } from '@axe/domain/rules5e/blows';
import { takeStep } from '@axe/domain/rules5e/choose';
import { doByHand, handReach, handUsesOf, prospectsOf } from '@axe/domain/rules5e/hand';
import { wearStanding } from '@axe/domain/rules5e/lasting-areas';
import type { AttackAction, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { mayLift, mayRollTo, shutInAt, sphereDeeds } from '@axe/domain/rules5e/shutting';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { mayStepTo, reachFor, stepTo, walk } from '@axe/domain/rules5e/walking';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls, seededDraw } from '@axe/testing/rules5e-fights';

const COLS = 20;
const cell = (col: number, row: number): number => row * COLS + col;
const BOOKS = ['5.1', '5.2.1'] as const satisfies readonly RulesEdition[];

const blow = (to: 'melee' | 'ranged'): AttackAction => ({
  kind: 'attack',
  name: to === 'melee' ? 'Slash' : 'Shot',
  text: '',
  to,
  bonus: 5,
  ...(to === 'melee' ? { reach: 5 } : { range: [80, 320] as [number, number] }),
  hit: { damage: [{ dice: '6', type: 'piercing' }] },
});
const ARMED: Partial<Creature> = { hp: 80, actions: [blow('melee'), blow('ranged')] };

/** A caster of spells off to the side, a foe and a friend of it a space apart, and one of its foes a way off. */
function room(edition: RulesEdition, spells: Record<string, number>, foe: Partial<Creature> = ARMED): Battle {
  return battleOf(
    [
      ['a', casterOf(spells, { hp: 80 }), 2, 10],
      ['b', dummy(ARMED), 9, 12],
      ['foe', dummy(foe), 9, 10],
      ['foe2', dummy(ARMED), 17, 17],
    ],
    { edition }
  );
}

/** Has one cast a spell of its, some way of it where it has several. */
function cast(
  battle: Battle,
  who: string,
  spell: string,
  aim: Aim,
  dice: [number, number][] = [],
  way?: string
): Beat[] {
  const caster = fighterIn(battle, who);
  caster.spent = freshTurn();
  battle.turn = who;
  const use = usesOf(battle, caster, 'action').find(
    (one) => one.cast?.spell.id === spell && (way === undefined || one.cast.way === way)
  );
  if (!use) throw new Error(`no ${spell}`);
  return perform(battle, caster, use, aim, rolls(...dice));
}

const prison = (battle: Battle, way: string, at = cell(9, 10)): Beat[] =>
  cast(battle, 'a', 'forcecage', { at }, [], way);
const doing = (battle: Battle, who: Fighter, name: string, as: 'action' | 'bonus' = 'action') =>
  usesOf(battle, who, as).find(({ action }) => action.name === name);

/** The cells one may walk to with all the feet there are. */
function walkable(battle: Battle, who: Fighter): number[] {
  const reach = reachFor(battle, who, 1000);
  return [...battle.ground.cells.keys()].filter((at) => reach.stops(at) && at !== who.at);
}

describe('a prison of force', () => {
  it.each(BOOKS)('shuts in whoever is all inside of it, till it is over (%s)', (edition) => {
    const battle = room(edition, { forcecage: 7 });
    const foe = fighterIn(battle, 'foe');
    expect(prison(battle, 'cage-15')).toContainEqual({ is: 'shuts', who: 'a', spell: 'forcecage', whom: ['foe'] });
    expect(walkable(battle, foe).sort((a, b) => a - b)).toEqual(
      [9, 10, 11].flatMap((row) => [8, 9, 10].map((col) => cell(col, row))).filter((at) => at !== foe.at)
    );
    expect(walkable(battle, fighterIn(battle, 'b'))).not.toContain(cell(8, 11));
    expect(walk(battle, foe, [cell(9, 10), cell(10, 11), cell(11, 12)], 30, rolls())).toMatchObject([
      { is: 'walk', way: [cell(9, 10), cell(10, 11)] },
    ]);
    expect(battle.standing[0].turns).toBe(600);
    wearStanding(battle, 600, rolls());
    expect(battle.standing).toEqual([]);
    expect(walkable(battle, foe)).toContain(cell(15, 10));
  });

  it.each([
    ['cage-20', 4],
    ['cage-15', 3],
    ['cage-10', 2],
    ['cage-5', 1],
    ['box-10', 2],
    ['box-5', 1],
  ])('is as large as its caster has it: %s', (way, span) => {
    const battle = room('5.2.1', { forcecage: 7 });
    prison(battle, way);
    expect(battle.standing[0].shell).toMatchObject({ span });
    expect(battle.ground.shells).toHaveLength(1);
  });

  it('pushes out whoever is only in part inside of it', () => {
    const battle = room('5.1', { forcecage: 7 });
    const [b, foe] = ['b', 'foe'].map((id) => fighterIn(battle, id));
    b.span = 2;
    b.at = cell(10, 11);
    const beats = prison(battle, 'cage-15');
    expect(beats).toContainEqual(expect.objectContaining({ is: 'walk', who: 'b' }));
    expect(b.at % COLS > 10 || Math.floor(b.at / COLS) > 11).toBe(true);
    expect(beats.find((beat) => beat.is === 'shuts')).toMatchObject({ whom: ['foe'] });
    expect(foe.at).toBe(cell(9, 10));
  });

  it('has bars that nothing larger goes between, and that are three quarters cover from what does', () => {
    const battle = room('5.2.1', { forcecage: 7 });
    const [b, foe] = ['b', 'foe'].map((id) => fighterIn(battle, id));
    prison(battle, 'cage-15');
    b.at = cell(9, 13);
    expect(hasLine(battle.ground, b, foe)).toBe(true);
    expect(coverBetween(battle.ground, b, foe)).toBe(5);
    const shot = perform(battle, b, doing(battle, b, 'Shot')!, { targets: ['foe'] }, rolls([14, 20]));
    expect(shot).toContainEqual(expect.objectContaining({ is: 'attack', ac: 17, hit: true }));
    foe.at = cell(9, 11);
    b.at = cell(9, 12);
    expect(coverBetween(battle.ground, b, foe)).toBe(5);
  });

  it('is of nothing that matter or spells pass through as a box, though it is seen through', () => {
    const battle = room('5.2.1', { forcecage: 7, fireball: 3 });
    const [a, b, foe] = ['a', 'b', 'foe'].map((id) => fighterIn(battle, id));
    prison(battle, 'box-5');
    expect(hasLine(battle.ground, b, foe)).toBe(false);
    expect(hasSight(battle.ground, b, foe)).toBe(true);
    expect(dealtTo(cast(battle, 'a', 'fireball', { at: cell(9, 11) }), 'foe')).toEqual({});
    expect(dealtTo(cast(battle, 'a', 'fireball', { at: cell(9, 11) }), 'b').fire).toBeGreaterThan(0);
    b.at = cell(9, 11);
    battle.turn = 'b';
    b.spent = freshTurn();
    const key = handUsesOf(battle, b).find(({ name }) => name === 'Slash')!.key;
    expect(prospectsOf(battle, b, key, handReach(battle, b)).map(({ who }) => who)).not.toContain('foe');
    expect(a.dead).toBeFalsy();
  });

  it.each(BOOKS)('is left by teleporting with a save alone, that is wasted where it fails (%s)', (edition) => {
    const battle = room(edition, { forcecage: 7 }, casterOf({ 'misty-step': 2 }, { hp: 80 }));
    const foe = fighterIn(battle, 'foe');
    prison(battle, 'box-5');
    const out = cell(9, 7);
    expect(mayStepTo(battle, foe, out, 30)).toBe(true);
    expect(stepTo(battle, foe, out, rolls([1, 20]))).toEqual([
      expect.objectContaining({ is: 'save', who: 'foe', ability: 'cha', dc: battle.standing[0].dc, made: false }),
      { is: 'pent', who: 'foe', spell: 'forcecage' },
    ]);
    expect(foe.at).toBe(cell(9, 10));
    const beats = stepTo(battle, foe, out, rolls([20, 20]));
    expect(beats[0]).toMatchObject({ is: 'save', made: true });
    expect(foe.at).toBe(out);
    expect(stepTo(battle, foe, cell(9, 6), rolls([1, 20])).some(({ is }) => is === 'save')).toBe(false);
  });

  it('stands on the ethereal plane as well', () => {
    const battle = room('5.2.1', { forcecage: 7 });
    const foe = fighterIn(battle, 'foe');
    prison(battle, 'cage-10');
    foe.within = ETHEREAL;
    expect(walkable(battle, foe)).toHaveLength(3);
    const b = fighterIn(battle, 'b');
    b.within = ETHEREAL;
    expect(walkable(battle, b)).not.toContain(foe.at + 1);
  });

  it('is gone over by those who fly, as far up and down as it is high, and not by those in it', () => {
    const wings = { ...ARMED, speed: { walk: 30, fly: 60 } };
    const battle = room('5.2.1', { forcecage: 7 }, wings);
    const foe = fighterIn(battle, 'foe');
    foe.at = cell(9, 14);
    prison(battle, 'cage-15');
    const reach = reachFor(battle, foe, 60);
    expect(reach.stops(cell(9, 10))).toBe(false);
    foe.at = cell(9, 10);
    expect(walkable(battle, foe)).toHaveLength(8);
  });

  it('parts one who holds another from whom it holds', () => {
    const battle = room('5.2.1', { forcecage: 7 });
    const foe = fighterIn(battle, 'foe');
    fighterIn(battle, 'b').at = cell(9, 11);
    foe.effects.push({ name: 'grapple', from: 'b', condition: 'grappled', until: 'escape' });
    prison(battle, 'cage-5');
    expect(foe.effects).toEqual([]);
  });

  it('leaves a fight won with nobody but those shut away in it, for longer than a minute, against a side', () => {
    const battle = room('5.2.1', { forcecage: 7 });
    fighterIn(battle, 'foe2').dead = true;
    prison(battle, 'cage-5');
    expect(winnerOf(battle)).toBeNull();
    battle.standing = [];
    battle.ground = { ...battle.ground, shells: undefined };
    fighterIn(battle, 'a').used = {};
    prison(battle, 'box-5');
    expect(winnerOf(battle)).toBe('party');
    battle.standing[0].turns = 10;
    expect(winnerOf(battle)).toBeNull();
  });

  it('is not put where its caster has no clear line, nor out of range', () => {
    const battle = room('5.2.1', { forcecage: 7 });
    const a = fighterIn(battle, 'a');
    battle.turn = 'a';
    a.spent = freshTurn();
    const { key } = handUsesOf(battle, a).find(({ way }) => way === 'cage-10')!;
    const spell = { ...usesOf(battle, a, 'action').find((one) => one.cast?.way === 'cage-10')!.cast!.spell, range: 80 };
    expect(shutInAt(battle, a, spell, cell(18, 10))).toBeDefined();
    expect(shutInAt(battle, a, spell, cell(19, 10))).toBeUndefined();
    battle.ground.cells = battle.ground.cells.map(
      (bits, at) => bits | (at % COLS === 12 ? GROUND.solid | GROUND.opaque : 0)
    );
    expect(doByHand(battle, a, { key, at: cell(14, 10) }, rolls())).toBeNull();
    const beats = doByHand(battle, a, { key, at: cell(9, 10) }, rolls());
    expect(beats).toContainEqual(expect.objectContaining({ is: 'shuts', whom: ['foe'] }));
  });
});

describe('a sphere of force about somebody', () => {
  const about = (battle: Battle, whom: string, ...dice: [number, number][]): Beat[] =>
    cast(battle, 'a', 'resilient-sphere', { targets: [whom] }, dice);

  it.each(BOOKS)('encloses a foe that fails its save, and a friend with none (%s)', (edition) => {
    const spared = room(edition, { 'resilient-sphere': 4 });
    expect(about(spared, 'foe', [20, 20])).toContainEqual(expect.objectContaining({ is: 'save', made: true }));
    expect(spared.standing).toEqual([]);
    const battle = room(edition, { 'resilient-sphere': 4 });
    expect(about(battle, 'foe', [1, 20])).toContainEqual(expect.objectContaining({ is: 'shuts', whom: ['foe'] }));
    expect(fighterIn(battle, 'a').holding).toBe('resilient-sphere');
    const helped = room(edition, { 'resilient-sphere': 4 });
    expect(about(helped, 'b').some(({ is }) => is === 'save')).toBe(false);
    expect(helped.standing[0].shell).toEqual({ at: cell(9, 12), span: 1, whom: 'b' });
  });

  it('takes nobody larger than large', () => {
    const battle = room('5.2.1', { 'resilient-sphere': 4 }, { ...ARMED, size: 'huge' });
    about(battle, 'foe', [1, 20]);
    expect(battle.standing).toEqual([]);
  });

  it('falls with whoever is in it as nothing holds that one up any more', () => {
    const battle = room('5.2.1', { 'resilient-sphere': 4 });
    const foe = fighterIn(battle, 'foe');
    foe.up = 20;
    foe.effects.push({ name: 'levitate', from: 'b', holdsUp: true });
    about(battle, 'foe', [1, 20]);
    expect(battle.standing[0].shell).toMatchObject({ whom: 'foe', up: 20 });
    foe.effects = [];
    expect(letFall(battle, rolls())).toContainEqual({ is: 'fall', who: 'foe', feet: 20 });
    expect(foe.up).toBeUndefined();
  });

  it('is rolled half as far as whoever is in it goes, with an action, and goes with that one', () => {
    const battle = room('5.2.1', { 'resilient-sphere': 4 });
    const foe = fighterIn(battle, 'foe');
    about(battle, 'foe', [1, 20]);
    expect(walkable(battle, foe)).toEqual([]);
    battle.turn = 'foe';
    foe.spent = freshTurn();
    expect(mayRollTo(battle, foe, cell(12, 10))).toBe(true);
    expect(mayRollTo(battle, foe, cell(13, 10))).toBe(false);
    const use = handUsesOf(battle, foe).find(({ name }) => name === 'roll-sphere')!;
    const beats = doByHand(battle, foe, { key: use.key, at: cell(12, 10) }, rolls());
    expect(beats).toContainEqual(expect.objectContaining({ is: 'walk', who: 'foe', feet: 15 }));
    expect(battle.standing[0].shell?.at).toBe(cell(12, 10));
    expect(hasLine(battle.ground, fighterIn(battle, 'b'), foe)).toBe(false);
    expect(foe.spent.action).toBe(true);
    expect(walkable(battle, fighterIn(battle, 'b'))).toContain(cell(9, 10));
  });

  it('is picked up and carried by one beside it with a hand free, and put down', () => {
    const battle = room('5.2.1', { 'resilient-sphere': 4 });
    const [b, foe] = ['b', 'foe'].map((id) => fighterIn(battle, id));
    about(battle, 'foe', [1, 20]);
    expect(mayLift(battle, b, foe)).toBe(false);
    b.at = cell(9, 11);
    battle.turn = 'b';
    b.spent = freshTurn();
    const lift = handUsesOf(battle, b).find(({ name }) => name === 'lift-sphere')!;
    expect(doByHand(battle, b, { key: lift.key, targets: ['foe'] }, rolls())).not.toBeNull();
    expect(battle.standing[0].shell?.by).toBe('b');
    walk(battle, b, [cell(9, 11), cell(9, 12), cell(9, 13), cell(9, 14)], 30, rolls());
    expect(b.at).toBe(cell(9, 14));
    expect(foe.at).toBe(cell(9, 13));
    expect(battle.standing[0].shell?.at).toBe(cell(9, 13));
    expect(sphereDeeds(battle, b, 'free').map(({ name }) => name)).toEqual(['put-down-sphere']);
    const down = handUsesOf(battle, b).find(({ name }) => name === 'put-down-sphere')!;
    doByHand(battle, b, { key: down.key }, rolls());
    walk(battle, b, [cell(9, 14), cell(9, 15)], 30, rolls());
    expect(foe.at).toBe(cell(9, 13));
  });

  it('is dispelled from outside of it by magic turned on whoever is in it', () => {
    const battle = room('5.2.1', { 'resilient-sphere': 4 });
    about(battle, 'foe', [1, 20]);
    const foe2 = fighterIn(battle, 'foe2');
    foe2.creature = casterOf({ 'dispel-magic': 4 }, { hp: 80 });
    foe2.at = cell(12, 10);
    const beats = cast(battle, 'foe2', 'dispel-magic', { targets: ['foe'] });
    expect(beats).toContainEqual(expect.objectContaining({ is: 'fade', spell: 'resilient-sphere' }));
    expect(battle.ground.shells ?? []).toEqual([]);
    expect(walkable(battle, fighterIn(battle, 'foe')).length).toBeGreaterThan(100);
  });
});

describe('one that acts for itself and force', () => {
  it('shuts a foe that strikes from near in with bars, and one that strikes from afar with a sphere', () => {
    const battle = room('5.2.1', { forcecage: 7 }, { ...ARMED, hp: 200, actions: [blow('melee')] });
    battle.turn = 'a';
    const a = fighterIn(battle, 'a');
    a.spent = freshTurn();
    takeStep(battle, a, seededDraw(1));
    expect(battle.standing.map(({ spell }) => spell)).toEqual(['forcecage']);
    expect(battle.standing[0].shell).toBeDefined();
  });

  it('teleports out of what it is shut in with', () => {
    const battle = room('5.2.1', { forcecage: 7 }, casterOf({ 'misty-step': 2 }, { hp: 80 }));
    const foe = fighterIn(battle, 'foe');
    prison(battle, 'box-5');
    battle.turn = 'foe';
    foe.spent = freshTurn();
    takeStep(battle, foe, () => 0.999);
    expect(foe.at).not.toBe(cell(9, 10));
  });

  it('rolls the sphere it is in nearer a foe', () => {
    const battle = room('5.2.1', { 'resilient-sphere': 4 }, { ...ARMED, actions: [blow('melee')] });
    const foe = fighterIn(battle, 'foe');
    cast(battle, 'a', 'resilient-sphere', { targets: ['foe'] }, [[1, 20]]);
    battle.turn = 'foe';
    foe.spent = freshTurn();
    fighterIn(battle, 'b').at = cell(16, 10);
    takeStep(battle, foe, seededDraw(2));
    expect(foe.at % COLS).not.toBe(9);
    expect(battle.standing[0].shell?.at).toBe(foe.at);
  });

  it('dispels the sphere a foe put about a friend', () => {
    const battle = room('5.2.1', { 'resilient-sphere': 4 });
    cast(battle, 'a', 'resilient-sphere', { targets: ['foe'] }, [[1, 20]]);
    const foe2 = fighterIn(battle, 'foe2');
    foe2.creature = casterOf({ 'dispel-magic': 4 }, { hp: 80 });
    foe2.at = cell(12, 10);
    battle.turn = 'foe2';
    foe2.spent = freshTurn();
    takeStep(battle, foe2, seededDraw(1));
    expect(battle.standing).toEqual([]);
  });
});
