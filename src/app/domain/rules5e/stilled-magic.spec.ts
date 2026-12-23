import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { GROUND, groundIs, openGround } from '@axe/domain/rules5e/battle-ground';
import type { Aim } from '@axe/domain/rules5e/blows';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { armourOf, hasCondition, stopHolding } from '@axe/domain/rules5e/conditions';
import { withGear } from '@axe/domain/rules5e/magic-items';
import type { AttackAction, Creature, DamageRoll, HitEffect, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { cellsOfStanding } from '@axe/domain/rules5e/standing-spells';
import { plainBlow } from '@axe/domain/rules5e/stilled-magic';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { mayStepTo } from '@axe/domain/rules5e/walking';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const COLS = 40;
const ROW = 10;
const FIELD = 'antimagic-field';

/** A cell of the row everybody stands on. */
function on(col: number): number {
  return ROW * COLS + col;
}

/** Has somebody cast a spell, with a fresh turn for it. */
function cast(battle: Battle, who: string, spell: string, aim: Aim = {}, faces: [number, number][] = []): Beat[] {
  const one = fighterIn(battle, who);
  one.spent = freshTurn();
  battle.turn = who;
  const use = [...usesOf(battle, one, 'action'), ...usesOf(battle, one, 'bonus')].find(
    ({ cast: is, standing }) => is?.spell.id === spell && !standing
  );
  if (!use) throw new Error(`${who} casts no ${spell}`);
  return perform(battle, one, use, aim, rolls(...faces));
}

/** Has somebody go to a cell of the row at once, and what lies about do what it does then. */
function put(battle: Battle, who: string, col: number): Beat[] {
  fighterIn(battle, who).at = on(col);
  return settleStanding(battle, rolls());
}

/** A fight on open ground, those in it given by their ids, what they are and the cells of a row they stand on. */
function fight(edition: RulesEdition, ...some: [id: string, creature: Creature, col: number][]): Battle {
  return battleOf(
    some.map(([id, creature, col]) => [id, creature, col, ROW] as const),
    { edition, ground: openGround(COLS, 20) }
  );
}

/** One that casts an antimagic field, and some spells besides. */
function stiller(spells: Record<string, number> = {}): Creature {
  return casterOf({ [FIELD]: 8, ...spells }, { hp: 100 });
}

function harms(beats: readonly Beat[], who: string): boolean {
  return Object.keys(dealtTo(beats, who)).length > 0;
}

/** What somebody adds to the die to hit another with a club, as it strikes. */
function bonusOf(battle: Battle, by: string, target: string): number | undefined {
  const who = fighterIn(battle, by);
  who.spent = freshTurn();
  battle.turn = by;
  const use = usesOf(battle, who, 'action').find(({ action }) => action.name.endsWith('Club'))!;
  const struck = perform(battle, who, use, { targets: [target] }, rolls());
  return struck.flatMap((beat) => (beat.is === 'attack' ? [beat.roll.bonus] : []))[0];
}

/** The names of what somebody may do. */
function namesOf(battle: Battle, who: Fighter): string[] {
  who.spent = freshTurn();
  battle.turn = who.id;
  return usesOf(battle, who, 'action').map(({ action, cast: is }) => is?.spell.id ?? action.name);
}

describe.each(EDITIONS)('an antimagic field, by the rules of %s', (edition) => {
  it('lets nobody in it cast a spell, its caster among them, and those out of it do', () => {
    const battle = fight(edition, ['a', stiller({ bless: 1 }), 10], ['foe', casterOf({ bless: 1 }), 12]);
    cast(battle, 'a', FIELD);
    const inside = ['a', 'foe'].map((id) => namesOf(battle, fighterIn(battle, id)).includes('bless'));
    expect(inside).toEqual([false, false]);
    put(battle, 'foe', 13);
    expect(namesOf(battle, fighterIn(battle, 'foe'))).toContain('bless');
  });

  it('has the spells cast from outside do nothing in it, be they aimed at somebody or laid over an area', () => {
    const battle = fight(
      edition,
      ['a', stiller(), 10],
      ['b', dummy({ hp: 90 }), 12],
      ['c', dummy({ hp: 90 }), 13],
      ['foe', casterOf({ fireball: 3, 'magic-missile': 1 }), 25]
    );
    cast(battle, 'a', FIELD);
    const blast = cast(battle, 'foe', 'fireball', { at: on(13) });
    expect(['a', 'b', 'c'].map((id) => harms(blast, id))).toEqual([false, false, true]);
    const darts = cast(battle, 'foe', 'magic-missile', { targets: ['b'] });
    expect(harms(darts, 'b')).toBe(false);
  });

  it('stills what is on whoever comes into it, whose time goes by, till they are out of it', () => {
    const battle = fight(edition, ['a', stiller(), 10], ['b', casterOf({ 'shield-of-faith': 1 }), 20]);
    const b = fighterIn(battle, 'b');
    const plain = armourOf(b);
    cast(battle, 'b', 'shield-of-faith', { targets: ['b'] });
    cast(battle, 'a', FIELD);
    const [effect] = b.effects;
    const told = put(battle, 'b', 12);
    expect([armourOf(b), b.effects, b.suspended]).toEqual([plain, [], [effect]]);
    expect(told).toContainEqual({ is: 'still', who: 'b', on: true });
    expect(b.holding).toBe('shield-of-faith');
    expect(put(battle, 'b', 13)).toContainEqual({ is: 'still', who: 'b', on: false });
    expect([armourOf(b), b.suspended]).toEqual([plain + 2, undefined]);
    put(battle, 'b', 12);
    effect.turns = 1;
    b.suspended = undefined;
    expect(put(battle, 'b', 13).some((beat) => beat.is === 'still' && !beat.on)).toBe(true);
  });

  it('goes about with its caster', () => {
    const battle = fight(edition, ['a', stiller(), 10], ['foe', casterOf({ bless: 1 }), 20]);
    cast(battle, 'a', FIELD);
    expect(namesOf(battle, fighterIn(battle, 'foe'))).toContain('bless');
    put(battle, 'a', 18);
    expect(namesOf(battle, fighterIn(battle, 'foe'))).not.toContain('bless');
  });

  it('takes the hit points a spell added off the most one has, and gives them back', () => {
    const battle = fight(edition, ['a', stiller(), 10], ['b', casterOf({ aid: 2 }, { hp: 30 }), 20]);
    cast(battle, 'b', 'aid', { targets: ['b'] });
    cast(battle, 'a', FIELD);
    const b = fighterIn(battle, 'b');
    expect(b.maxHp).toBe(35);
    put(battle, 'b', 12);
    expect([b.maxHp, b.hp]).toEqual([30, 30]);
    put(battle, 'b', 13);
    expect([b.maxHp, b.hp]).toEqual([35, 30]);
  });

  it('gives one turned into something else its own shape back, and the other again out of it', () => {
    const battle = fight(edition, ['a', stiller(), 10], ['b', casterOf({ polymorph: 4 }, { cr: 5 }), 14]);
    const b = fighterIn(battle, 'b');
    cast(battle, 'b', 'polymorph', { targets: ['b'] });
    const shape = b.creature.id;
    expect(shape).not.toBe('dummy');
    const isOlder = edition === '5.1';
    if (isOlder) b.form!.hp = 3;
    else b.tempHp = 3;
    cast(battle, 'a', FIELD);
    put(battle, 'b', 12);
    expect([b.creature.id === shape, b.form, b.tempHp]).toEqual([false, undefined, 0]);
    put(battle, 'b', 16);
    expect([b.creature.id, isOlder ? b.form?.hp : b.tempHp]).toEqual([shape, 3]);
  });

  it('has the temporary hit points one gains in it stay as a shape laid aside there is over', () => {
    const battle = fight(edition, ['a', stiller(), 10], ['b', casterOf({ polymorph: 4 }, { cr: 5 }), 14]);
    const b = fighterIn(battle, 'b');
    cast(battle, 'b', 'polymorph', { targets: ['b'] });
    cast(battle, 'a', FIELD);
    put(battle, 'b', 12);
    b.tempHp = 2;
    stopHolding(battle, b);
    put(battle, 'b', 16);
    expect([b.form, b.tempHp]).toEqual([undefined, 2]);
  });

  it('has those a spell called up wink out while it lies where they are', () => {
    const battle = fight(edition, ['a', stiller(), 10], ['foe', casterOf({ 'faithful-hound': 4 }), 20]);
    const wolf = rulesShelf(edition).monsters.find(({ id }) => id === 'wolf')!;
    battle.fighters.push({ ...fighterIn(battle, 'foe'), id: 'foe wolf', at: on(14), effects: [], creature: wolf });
    const called = fighterIn(battle, 'foe wolf');
    called.called = { id: 'wolf' };
    called.effects = [{ name: 'faithful-hound', from: 'foe', binds: true }];
    cast(battle, 'a', FIELD);
    expect(called.gone).toBeUndefined();
    expect(put(battle, 'a', 13)).toContainEqual({ is: 'gone', who: 'foe wolf' });
    expect([called.gone, called.dead]).toEqual([true, undefined]);
    expect(put(battle, 'a', 5)).toContainEqual({ is: 'back', who: 'foe wolf' });
    expect([called.gone, called.at, called.effects.length]).toEqual([undefined, on(14), 1]);
  });

  it('makes what somebody wears and wields plain in it, and so again out of it', () => {
    const plain = dummy({ hp: 90 });
    const geared = withGear(plain, ['weapon-3/Club', 'ring-of-protection'], edition);
    const battle = fight(edition, ['a', stiller(), 10], ['b', dummy({ hp: 90 }), 11], ['foe', geared, 20]);
    const foe = fighterIn(battle, 'foe');
    cast(battle, 'a', FIELD);
    put(battle, 'foe', 12);
    expect([armourOf(foe), bonusOf(battle, 'foe', 'b')]).toEqual([plain.ac, 4]);
    put(battle, 'foe', 13);
    expect([armourOf(foe), foe.creature]).toEqual([plain.ac + 1, geared]);
    put(battle, 'b', 14);
    expect(bonusOf(battle, 'foe', 'b')).toBe(7);
  });

  it('makes a magic weapon plain as it is struck at somebody in it, from out of it', () => {
    const long = dummy({ hp: 90 });
    const [club] = long.actions as AttackAction[];
    const geared = withGear({ ...long, actions: [{ ...club, reach: 10 }] }, ['weapon-3/Club'], edition);
    const battle = fight(edition, ['a', stiller(), 10], ['b', dummy({ hp: 90 }), 12], ['foe', geared, 14]);
    expect(bonusOf(battle, 'foe', 'b')).toBe(7);
    cast(battle, 'a', FIELD);
    expect(bonusOf(battle, 'foe', 'b')).toBe(4);
  });

  it('has a blow struck otherwise than its weapon has it, and a javelin hurled as a bolt, plain at somebody in it', () => {
    const long = dummy({ hp: 90 });
    const [club] = long.actions as AttackAction[];
    const flung: AttackAction = { ...club, name: 'Javelin', to: 'either', range: [30, 120] };
    const reaching: AttackAction = { ...club, reach: 10, masteries: ['sap', 'push'] };
    const worn = ['weapon-3/Club', 'flame-tongue/Club', 'javelin-of-lightning/Javelin'];
    const geared = withGear({ ...long, actions: [reaching, flung] }, worn, edition);
    const battle = fight(edition, ['a', stiller(), 10], ['b', dummy({ hp: 90, ac: 1 }), 12], ['foe', geared, 14]);
    const foe = fighterIn(battle, 'foe');
    const struck = (name: string, nth: number, ...dice: [number, number][]) => {
      foe.spent = freshTurn();
      battle.turn = 'foe';
      const use = usesOf(battle, foe, 'action').filter(({ action }) => action.name === name)[nth];
      return dealtTo(perform(battle, foe, use, { targets: ['b'] }, rolls(...dice)), 'b');
    };
    expect(struck('weapon-3 Club', 1, [15, 20], [1, 6])).toEqual({ bludgeoning: 6 });
    cast(battle, 'a', FIELD);
    expect(struck('weapon-3 Club', 1, [15, 20], [1, 6])).toEqual({ bludgeoning: 3 });
    const hurled = struck('Power of javelin-of-lightning Javelin', 0, [15, 20]);
    expect(Object.keys(hurled)).toEqual(edition === '5.1' ? ['bludgeoning'] : []);
  });

  it('leaves of a blow struck otherwise than its weapon has it what is no magic of the weapon', () => {
    const [club] = dummy().actions as AttackAction[];
    const [first] = club.hit?.damage ?? [];
    const struck = (item: string, blow: AttackAction, change: (hit: HitEffect) => HitEffect): HitEffect | undefined => {
      const creature = withGear(dummy({ actions: [blow] }), [item], edition);
      const own = (creature.actions as AttackAction[]).find(({ name }) => name !== blow.name);
      if (!own?.hit) throw new Error('no blow');
      const wielder = fighterIn(fight(edition, ['foe', creature, 10]), 'foe');
      return plainBlow(wielder, { ...own, hit: change(own.hit) }).hit;
    };
    const cold: DamageRoll = { dice: '1d4', type: 'cold' };
    const bare = struck('weapon-3/Club', club, ({ damage = [] }) => ({ damage: [{ ...damage[0], dice: '1d6+3' }] }));
    expect(bare).toEqual({ damage: [{ ...first, dice: '1d6' }] });
    const more = struck('frost-brand/Club', club, (hit) => ({ push: 10, damage: [...(hit.damage ?? []), cold] }));
    expect(more).toEqual({ push: 10, damage: [first, cold] });
    const lone = { ...club, hit: { damage: [{ ...first, dice: '2' }] } };
    expect(struck('weapon-3/Club', lone, (hit) => ({ ...hit, push: 10 }))).toEqual({ ...lone.hit, push: 10 });
  });

  it('leaves a hole in what is laid over it, a wall among that', () => {
    const battle = fight(edition, ['a', stiller(), 10], ['foe', casterOf({ 'wall-of-force': 5, web: 2 }), 20]);
    cast(battle, 'a', FIELD);
    cast(battle, 'foe', 'web', { at: on(14) });
    const web = cellsOfStanding(
      battle,
      battle.standing.find(({ spell }) => spell === 'web')!
    );
    expect([12, 13].map((col) => web.has(on(col)))).toEqual([false, true]);
  });

  it('opens a wall of magic where it is, and has it stand again as it goes', () => {
    const battle = fight(edition, ['a', stiller(), 3], ['foe', casterOf({ 'wall-of-stone': 5 }), 14]);
    cast(battle, 'foe', 'wall-of-stone', { wall: { points: [on(12) - 5 * COLS, on(12) + 4 * COLS] } });
    const isShut = (): boolean => groundIs(battle.ground, on(12), GROUND.solid);
    expect(isShut()).toBe(true);
    cast(battle, 'a', FIELD);
    put(battle, 'a', 11);
    expect(isShut()).toBe(false);
    put(battle, 'a', 3);
    expect(isShut()).toBe(true);
  });

  it('lets nobody teleport into it or out of it', () => {
    const battle = fight(edition, ['a', stiller(), 10], ['foe', dummy(), 20]);
    cast(battle, 'a', FIELD);
    const foe = fighterIn(battle, 'foe');
    expect([12, 13].map((col) => mayStepTo(battle, foe, on(col), 60))).toEqual([false, true]);
    put(battle, 'foe', 12);
    expect(mayStepTo(battle, foe, on(20), 60)).toBe(false);
  });

  it('is not ended by what dispels magic, nor by another of its kind', () => {
    const battle = fight(edition, ['a', stiller(), 10], ['foe', casterOf({ 'dispel-magic': 9, [FIELD]: 8 }), 14]);
    cast(battle, 'a', FIELD);
    cast(battle, 'foe', 'dispel-magic', { targets: ['a'] }, [[20, 20]]);
    cast(battle, 'foe', FIELD);
    expect(battle.standing.map(({ from }) => from)).toEqual(['a', 'foe']);
  });

  it('is cast by one left to itself where it takes more from its foes than from its own side', () => {
    const wolf = rulesShelf(edition).monsters.find(({ id }) => id === 'wolf')!;
    const worth = [true, false].map((isCalled) => {
      const battle = fight(edition, ['a', stiller(), 10], ['foe', { ...wolf, hp: 200 }, 11], ['foe2', wolf, 9]);
      for (const one of battle.fighters.slice(1)) if (isCalled) one.called = { id: 'wolf' };
      const who = fighterIn(battle, 'a');
      const use = usesOf(battle, who, 'action').find((one) => one.cast?.spell.id === FIELD)!;
      return bestAim(battle, who, use, temperOf(who)).worth > 0;
    });
    expect(worth).toEqual([true, false]);
  });
});

describe('an antimagic field over those who move by magic alone', () => {
  it('has them lie helpless as long as they are in it', () => {
    const armour = rulesShelf('5.1').monsters.find(({ id }) => id === 'animated-armor')!;
    const battle = fight('5.1', ['a', stiller(), 10], ['foe', armour, 20]);
    cast(battle, 'a', FIELD);
    const foe = fighterIn(battle, 'foe');
    put(battle, 'foe', 12);
    expect(hasCondition(foe, 'incapacitated')).toBe(true);
    put(battle, 'foe', 13);
    expect(hasCondition(foe, 'incapacitated')).toBe(false);
  });
});
