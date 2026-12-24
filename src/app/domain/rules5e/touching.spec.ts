import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import { pickUpsOf } from '@axe/domain/rules5e/dropped-weapons';
import { GRAPPLE, SHOVE, TOPPLE, UNARMED } from '@axe/domain/rules5e/grappling';
import { die } from '@axe/domain/rules5e/harm';
import { inOwnShape } from '@axe/domain/rules5e/own-shapes';
import { type AttackAction, type Creature, RULES_EDITIONS, type RulesEdition } from '@axe/domain/rules5e/rules-data';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dealtTo, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { does, met, under } from '@axe/testing/rules5e-met';

type Die = readonly [number, number];

/** One the book has no blow of its own for, with a weapon, a claw and a spell that touches. */
const ARMS = (['Longsword', 'Claw'] as const).map((name): AttackAction => ({
  kind: 'attack',
  name,
  text: '',
  to: 'melee',
  reach: 5,
  bonus: 30,
  hit: { damage: [{ dice: '1', type: 'slashing' }] },
}));
const toucher = (over: Partial<Creature> = {}): Creature => {
  const caster = casterOf({ 'cure-wounds': 1, 'ray-of-frost': 0, 'shocking-grasp': 0 });
  return { ...caster, hp: 500, actions: [...ARMS, ...(caster.actions ?? [])], ...over };
};

/** Somebody beside a monster of the books, taken for nothing but what it is. */
function beside(edition: RulesEdition, id: string, me: Creature = toucher(), shift?: string) {
  const battle = battleOf(
    [
      ['me', me, 7, 5],
      ['foe', { ...rulesShelf(edition).monster(id), hp: 500 }, 8, 5],
    ],
    { edition }
  );
  for (const one of battle.fighters) one.stirred = true;
  const foe = fighterIn(battle, 'foe');
  if (foe.unshifted) [foe.creature, foe.shift] = [{ ...inOwnShape(foe.unshifted, shift), hp: 500 }, shift];
  return { battle, me: fighterIn(battle, 'me'), foe };
}

/** Has one do something of a name, or cast a spell of one, to another. */
function doing(battle: Battle, me: Fighter, name: string, target: Fighter, ...dice: Die[]): Beat[] {
  me.spent = freshTurn();
  const use = usesOf(battle, me, 'action').find(({ action, cast }) => (cast ? cast.spell.id : action.name) === name);
  if (!use) throw new Error(`no ${name}`);
  return perform(battle, me, use, { targets: [target.id] }, rolls(...dice));
}

/** The draws by which one gets hold of another, or shoves it: the contest won by the older rules, the save failed. */
const seizing = (edition: RulesEdition): Die[] =>
  edition === '5.1'
    ? [
        [20, 20],
        [1, 20],
      ]
    : [[1, 20]];
const missing = (edition: RulesEdition): Die[] =>
  edition === '5.1'
    ? [
        [1, 20],
        [20, 20],
      ]
    : [[20, 20]];

describe('a body that burns whoever touches it', () => {
  const HOT = [
    ['5.1', 'azer', 'fire'],
    ['5.1', 'remorhaz', 'fire'],
    ['5.1', 'salamander', 'fire'],
    ['5.1', 'fire-elemental', 'fire'],
    ['5.1', 'balor', 'fire'],
    ['5.1', 'black-pudding', 'acid'],
  ] as const;

  it.each(HOT)('does so to one that takes hold of it or shoves it, once it has it (%s %s)', (edition, id, type) => {
    const huge = toucher({ size: 'huge' });
    for (const name of [GRAPPLE, SHOVE, TOPPLE]) {
      const caught = beside(edition, id, huge);
      caught.foe.creature = { ...caught.foe.creature, conditionImmune: [] };
      const took = dealtTo(doing(caught.battle, caught.me, name, caught.foe, ...seizing(edition)), 'me');
      expect([id, name, Object.keys(took)]).toEqual([id, name, [type]]);
      const missed = beside(edition, id, huge);
      expect(dealtTo(doing(missed.battle, missed.me, name, missed.foe, ...missing(edition)), 'me')).toEqual({});
    }
  });

  it('does so to one that casts a spell on it by touch, and to none that does from afar', () => {
    const { battle, me, foe } = beside('5.1', 'azer');
    expect(Object.keys(dealtTo(doing(battle, me, 'cure-wounds', foe), 'me'))).toEqual(['fire']);
    expect(dealtTo(doing(battle, me, 'ray-of-frost', foe, [19, 20]), 'me')).toEqual({});
  });

  it('does so to none that casts from afar a spell whose words speak of a touch', () => {
    const { battle, me, foe } = beside('5.1', 'azer', casterOf({ seeming: 5 }));
    const beats = doing(battle, me, 'seeming', foe, [1, 20]);
    expect(beats.some((beat) => beat.is === 'save')).toBe(true);
    expect(dealtTo(beats, 'me')).toEqual({});
  });

  it('does so for each blow from near that hits, and not again for having touched it by that', () => {
    for (const name of [UNARMED, 'shocking-grasp']) {
      const { battle, me, foe } = beside('5.1', 'azer');
      const hurts = (...dice: Die[]): number =>
        doing(battle, me, name, foe, ...dice).filter((beat) => beat.is === 'hurt' && beat.who === 'me').length;
      expect([name, hurts([19, 20])]).toEqual([name, 1]);
      expect([name, hurts([1, 20], [1, 20])]).toEqual([name, 0]);
    }
  });

  it.each([
    ['5.1', false],
    ['5.2.1', true],
  ] as const)('burns whoever strikes it with a long arm only where its words say so (%s)', (edition, burns) => {
    const long = ARMS.map((arm): AttackAction => (arm.kind === 'attack' ? { ...arm, reach: 10 } : arm));
    const { battle, me, foe } = beside(edition, 'black-pudding', toucher({ actions: long }));
    me.at -= 1;
    expect('acid' in dealtTo(doing(battle, me, 'Claw', foe, [19, 20]), 'me')).toBe(burns);
  });

  it('gives whoever touches an aboleth under water its disease, and nobody out of it', () => {
    const { battle, me, foe } = beside('5.1', 'aboleth', toucher({ size: 'huge' }));
    foe.creature = { ...foe.creature, conditionImmune: [] };
    const ills = (): number => me.effects.filter(({ boon }) => boon?.ails === 'disease').length;
    doing(battle, me, GRAPPLE, foe, [20, 20], [1, 20], [1, 20]);
    expect(ills()).toBe(0);
    const ground = openGround(20, 20);
    battle.ground = { ...ground, waters: new Map([...ground.cells.keys()].map((at) => [at, 60])) };
    foe.effects = [];
    doing(battle, me, SHOVE, foe, [20, 20], [1, 20], [1, 20]);
    expect(ills()).toBe(1);
  });
});

describe('a mimic, to which everything sticks that touches it', () => {
  const held = (one: Fighter): string[] => under(one);

  it.each(RULES_EDITIONS)('holds whoever strikes it with a hand or a claw, or takes hold of it (%s)', (edition) => {
    for (const name of [UNARMED, 'Claw', GRAPPLE]) {
      const { battle, me, foe } = beside(edition, 'mimic', toucher(), 'thing');
      const dice: Die[] = name === GRAPPLE ? seizing(edition) : [[19, 20]];
      doing(battle, me, name, foe, ...dice);
      expect([name, held(me)]).toEqual([name, ['grappled']]);
      expect(battle.dropped ?? []).toEqual([]);
    }
  });

  it('is what holds them only as the thing it looks like, and none larger than huge', () => {
    for (const [size, shift] of [
      ['medium', undefined],
      ['gargantuan', 'thing'],
    ] as const) {
      const { battle, me, foe } = beside('5.2.1', 'mimic', toucher({ size }), shift);
      doing(battle, me, 'Claw', foe, [19, 20]);
      expect([size, held(me)]).toEqual([size, []]);
    }
  });

  it('holds whoever it holds already no more than once', () => {
    const { battle, me, foe } = beside('5.2.1', 'mimic', toucher(), 'thing');
    doing(battle, me, 'Claw', foe, [19, 20]);
    doing(battle, me, 'Claw', foe, [19, 20], [19, 20]);
    expect(held(me)).toEqual(['grappled']);
    const at = met('5.2.1', 'mimic');
    at.foe.shift = 'thing';
    at.foe.creature = { ...at.foe.creature, hp: 500 };
    at.foe.hp = 500;
    does(at, 'Pseudopod', [15, 20]);
    expect(held(at.a)).toEqual(['grappled']);
    doing(at.battle, at.a, UNARMED, at.foe, [19, 20], [19, 20]);
    expect(held(at.a)).toEqual(['grappled']);
  });

  it.each(RULES_EDITIONS)('keeps the weapon it is struck with, till it is dead (%s)', (edition) => {
    const { battle, me, foe } = beside(edition, 'mimic', toucher(), 'thing');
    const beats = doing(battle, me, 'Longsword', foe, [19, 20]);
    expect(beats).toContainEqual({ is: 'sticks', who: 'me', name: 'Longsword', on: 'foe' });
    expect([held(me), usesOf(battle, me, 'action').some(({ action }) => action.name === 'Longsword')]).toEqual([
      [],
      false,
    ]);
    foe.at += 1;
    me.at += 1;
    me.spent = freshTurn();
    doing(battle, me, 'Claw', foe, [1, 20]);
    expect(battle.dropped).toEqual([{ who: 'me', name: 'Longsword', at: foe.at, on: 'foe' }]);
    expect(pickUpsOf(battle, me)).toEqual([]);
    die(battle, foe, rolls());
    doing(battle, me, 'ray-of-frost', me);
    expect(battle.dropped).toEqual([{ who: 'me', name: 'Longsword', at: foe.at }]);
    me.at = foe.at;
    expect(pickUpsOf(battle, me).map(({ name }) => name)).toEqual(['Longsword']);
  });

  it('has nothing stick to it that is thrown or shot at it', () => {
    const { battle, me, foe } = beside('5.1', 'mimic', toucher(), 'thing');
    doing(battle, me, 'ray-of-frost', foe, [19, 20]);
    expect([held(me), battle.dropped ?? []]).toEqual([[], []]);
  });

  it('strikes with its pseudopod whom it holds, the better for that', () => {
    const at = met('5.1', 'mimic');
    at.foe.shift = 'thing';
    does(at, 'Pseudopod', [15, 20]);
    expect(under(at.a)).toEqual(['grappled']);
  });
});
