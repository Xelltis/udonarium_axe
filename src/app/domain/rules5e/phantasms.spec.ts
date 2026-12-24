import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { strike } from '@axe/domain/rules5e/blows';
import { bestPlan, temperOf } from '@axe/domain/rules5e/choose';
import { goesAtPhantasm, phantasmsOf } from '@axe/domain/rules5e/phantasms';
import type { AttackAction, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { walk } from '@axe/domain/rules5e/walking';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { does, HIT, type Met, ONE, TWENTY, useOf } from '@axe/testing/rules5e-met';

const COLS = 20;
/** The die that tells which of four is struck at: the cloaker itself, or one of its likenesses. */
const ITSELF = [1, 4] as const;
const LIKENESS = [4, 4] as const;

/** A cloaker in dim light beside somebody and a friend of theirs, the right half of the ground being brightly lit. */
function gloom(a: Partial<Creature> = {}, edition: RulesEdition = '5.1'): Met {
  const ground = openGround(COLS, COLS);
  for (let cell = 0; cell < COLS * COLS; cell++) if (cell % COLS < 12) ground.cells[cell] = GROUND.dim;
  const battle = battleOf(
    [
      ['foe', rulesShelf(edition).monster('cloaker'), 8, 5],
      ['a', dummy({ hp: 500, ...a }), 7, 5],
      ['friend', dummy({ hp: 500 }), 7, 6],
    ],
    { edition, ground }
  );
  return { battle, foe: fighterIn(battle, 'foe'), a: fighterIn(battle, 'a'), friend: fighterIn(battle, 'friend') };
}

/** The same, once the cloaker has made its likenesses. */
function among(a: Partial<Creature> = {}): Met {
  const at = gloom(a);
  does(at, 'Phantasms');
  return at;
}
const club = ({ creature }: Fighter): AttackAction => creature.actions![0] as AttackAction;
const strikes = ({ battle, a, foe }: Met, ...dice: Parameters<typeof rolls>): Beat[] =>
  strike(battle, a, club(a), foe, rolls(...dice));

function casts(battle: Battle, a: Fighter, spell: string, targets: string[], ...dice: Parameters<typeof rolls>) {
  a.spent.action = false;
  const use = usesOf(battle, a, 'action').find(({ cast }) => cast?.spell.id === spell)!;
  return perform(battle, a, use, { targets, at: fighterIn(battle, 'foe').at }, rolls(...dice));
}

describe('the likenesses a cloaker makes of itself', () => {
  it('are three, made once a day and out of bright light alone', () => {
    const at = gloom();
    expect(useOf(at, 'Phantasms')).toBeDefined();
    does(at, 'Phantasms');
    expect(phantasmsOf(at.foe)).toBe(3);
    expect(useOf(at, 'Phantasms')).toBeUndefined();
    const lit = gloom();
    lit.battle.ground.cells.fill(0);
    expect(useOf(lit, 'Phantasms')).toBeUndefined();
  });

  it('are struck at instead of it as often as chance has it, and are gone once hit and no sooner', () => {
    const at = among();
    expect(dealtTo(strikes(at, ITSELF, HIT), 'foe')).toEqual({ bludgeoning: 6 });
    expect(phantasmsOf(at.foe)).toBe(3);
    const { hp } = at.foe;
    strikes(at, LIKENESS, ONE);
    expect(phantasmsOf(at.foe)).toBe(3);
    expect(strikes(at, LIKENESS, HIT)).toContainEqual({ is: 'phantasm', who: 'foe', count: 1, left: 2 });
    expect([phantasmsOf(at.foe), at.foe.hp]).toEqual([2, hp]);
    strikes(at, [3, 3], TWENTY);
    strikes(at, [2, 2], HIT);
    expect([phantasmsOf(at.foe), at.foe.effects, at.foe.hp]).toEqual([0, [], hp]);
    expect(dealtTo(strikes(at, HIT), 'foe')).toEqual({ bludgeoning: 6 });
  });

  it('take in nobody who cannot see, or who has another sense for it so near', () => {
    const goes = (a: Partial<Creature>, change: (at: Met) => void = () => {}): boolean => {
      const at = among(a);
      change(at);
      return goesAtPhantasm(at.battle, at.a, at.foe, rolls(LIKENESS));
    };
    const blinded = ({ a }: Met): void => void a.effects.push({ name: 'x', from: 'foe', condition: 'blinded' });
    expect([goes({}), goes({}, blinded)]).toEqual([true, false]);
    const senses = [{ blindsight: 10 }, { truesight: 10 }, { tremorsense: 10 }];
    expect(senses.map((one) => goes({ senses: one }))).toEqual([false, false, true]);
    const farther = goes({ senses: { blindsight: 10 } }, (at) => (at.a.at -= 4));
    expect(farther).toBe(true);
  });

  it('are each asked what an area asks, and gone where that harms whoever fails it and they do', () => {
    const at = among(casterOf({ 'burning-hands': 1 }, { hp: 500 }));
    const beats = casts(at.battle, at.a, 'burning-hands', ['foe'], [3, 6], [3, 6], [3, 6], ONE, TWENTY, ONE, ONE);
    expect(phantasmsOf(at.foe)).toBe(1);
    expect(dealtTo(beats, 'foe').fire).toBeGreaterThan(0);
  });

  it('are gone at by a spell upon one alone, and by a dart, instead of it', () => {
    const held = among(casterOf({ 'hold-monster': 5, 'magic-missile': 1 }, { hp: 500 }));
    const beats = casts(held.battle, held.a, 'hold-monster', ['foe'], LIKENESS, ONE);
    expect(beats.some((beat) => beat.is === 'save')).toBe(false);
    expect([phantasmsOf(held.foe), held.foe.effects.some(({ condition }) => condition)]).toEqual([3, false]);
    casts(held.battle, held.a, 'hold-monster', ['foe'], ITSELF, ONE);
    expect(held.foe.effects.some(({ condition }) => condition === 'paralyzed')).toBe(true);
    const darted = among(casterOf({ 'magic-missile': 1 }, { hp: 500 }));
    const dealt = (...dice: Parameters<typeof rolls>): number =>
      dealtTo(casts(darted.battle, darted.a, 'magic-missile', ['foe'], ...dice), 'foe').force ?? 0;
    expect([dealt(LIKENESS), dealt(ITSELF, [4, 4], [4, 4], [4, 4])]).toEqual([0, 15]);
    expect(phantasmsOf(darted.foe)).toBe(3);
  });

  it('are over once it comes into bright light, on its way or for the light coming to it', () => {
    const { battle, foe, a, friend } = among();
    a.reacted = friend.reacted = true;
    const way = [foe.at, foe.at + 1, foe.at + 2];
    walk(battle, foe, way, 60, rolls());
    expect(phantasmsOf(foe)).toBe(3);
    const beats = walk(battle, foe, [foe.at, foe.at + 1, foe.at + 2], 60, rolls());
    expect([phantasmsOf(foe), foe.effects]).toEqual([0, []]);
    expect(beats).toContainEqual(expect.objectContaining({ is: 'boon', who: 'foe', on: false }));
    const stays = among();
    stays.battle.ground.cells.fill(0);
    does(stays, 'Tail', ONE);
    expect(phantasmsOf(stays.foe)).toBe(0);
  });

  it('are over by the newer rules only as its turn starts or ends in bright light', () => {
    const made = (): Met => {
      const at = gloom({}, '5.2.1');
      does(at, 'Phantasms');
      return at;
    };
    const images = ({ foe }: Met): boolean => foe.effects.some(({ name }) => name === 'mirror-image');
    const turns = [beginTurn, endTurn].map((turn) =>
      [false, true].map((isLit) => {
        const at = made();
        if (isLit) at.battle.ground.cells.fill(0);
        expect(images(at)).toBe(true);
        turn(at.battle, at.foe, rolls());
        return images(at);
      })
    );
    expect(turns).toEqual([
      [true, false],
      [true, false],
    ]);
  });

  it('are made by it of its own accord before it strikes, once', () => {
    const maul = { ...dummy().actions![0], hit: { damage: [{ dice: '2d6+4', type: 'bludgeoning' }] } } as AttackAction;
    const at = gloom();
    at.foe.stirred = true;
    for (const one of [at.a, at.friend])
      Object.assign(one, { hp: 60, maxHp: 60, creature: { ...one.creature, actions: [maul] } });
    const plan = bestPlan(at.battle, at.foe, 'action', 40, temperOf(at.foe));
    expect(plan?.use.action.name).toBe('Phantasms');
    does(at, 'Phantasms');
    at.foe.spent.action = false;
    expect(bestPlan(at.battle, at.foe, 'action', 40, temperOf(at.foe))?.use.action.name).not.toBe('Phantasms');
  });
});
