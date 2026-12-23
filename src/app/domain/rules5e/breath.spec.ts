import type { Beat, Fighter } from '@axe/domain/rules5e/battle';
import { breathHeld } from '@axe/domain/rules5e/breath';
import { hasCondition, speedOf } from '@axe/domain/rules5e/conditions';
import { bearWorn, bring, grant, heal, saveAgainstDeath } from '@axe/domain/rules5e/harm';
import type { Creature } from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { breakLoose } from '@axe/domain/rules5e/uses';
import { exhaustionOf } from '@axe/domain/rules5e/weariness';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { does, HIT, type Met, met, ONE, TWENTY, under } from '@axe/testing/rules5e-met';

/** Puts something on `a` that keeps it from breathing. */
const stifle = ({ battle, a }: Met, airless: true | 'water' = true): Beat[] =>
  grant(battle, a, { airless }, { name: 'x', by: 'foe' }, rolls());
const withCon = (con: number): Partial<Creature> => ({ scores: [10, 10, con, 10, 10, 10] });
/** The turns of `a`, one after another, till it is down or dead, at the most so many. */
function turnsTill({ battle, a }: Met, most: number, isOver: (a: Fighter) => boolean): number {
  for (let turn = 1; turn <= most; turn++) {
    beginTurn(battle, a, rolls());
    if (isOver(a)) return turn;
    endTurn(battle, a, rolls());
    if (isOver(a)) return turn;
  }
  return Infinity;
}

describe('how long a creature holds its breath', () => {
  it('is a minute and one more for each point of its modifier of constitution, half a minute at the least', () => {
    const { battle } = met('5.1', 'goblin');
    const held = (over: Partial<Creature>): number => {
      const one = fighterIn(battleOf([['a', dummy(over), 0, 0]]), 'a');
      return breathHeld(one);
    };
    expect([3, 8, 10, 14, 20].map((con) => held(withCon(con)))).toEqual([5, 5, 10, 30, 60]);
    expect(battle.edition).toBe('5.1');
    const trait = (text: string): Partial<Creature> => ({ traits: [{ name: 'Hold Breath', text }] });
    expect(held(trait('The crocodile can hold its breath for 15 minutes.'))).toBe(150);
    expect(held(trait('The lizard can hold its breath for 1 hour.'))).toBe(600);
  });
});

describe('one with no air by the older rules', () => {
  it('holds its breath, lasts a round for each point of its constitution, and drops as the next begins', () => {
    for (const [con, turns] of [
      [10, 12],
      [14, 33],
    ] as const) {
      const at = met('5.1', 'goblin', withCon(con));
      stifle(at);
      expect(turnsTill(at, 100, ({ hp }) => hp === 0)).toBe(turns);
    }
  });

  it('is neither healed nor made stable while it has none, and is once it breathes again', () => {
    const at = met('5.1', 'goblin');
    stifle(at);
    turnsTill(at, 100, ({ hp }) => hp === 0);
    heal(at.battle, at.a, 10, 'x', 'friend');
    expect(at.a.hp).toBe(0);
    at.a.saved = 2;
    saveAgainstDeath(at.battle, at.a, rolls(HIT));
    expect(at.a.steady).toBeUndefined();
    at.a.effects = [];
    heal(at.battle, at.a, 10, 'x', 'friend');
    expect(at.a.hp).toBe(10);
  });

  it('drops though something would ward its death off', () => {
    const at = met('5.1', 'goblin');
    at.a.effects.push({ name: 'death-ward', from: 'a', boon: { wardsDeath: true } });
    stifle(at);
    turnsTill(at, 100, ({ hp }) => hp < 500);
    expect(at.a.hp).toBe(0);
  });

  it('counts the turns it has none anew each time', () => {
    const at = met('5.1', 'goblin');
    stifle(at);
    expect(turnsTill(at, 11, ({ hp }) => hp === 0)).toBe(Infinity);
    at.a.effects = [];
    stifle(at);
    expect(turnsTill(at, 100, ({ hp }) => hp === 0)).toBe(12);
  });
});

describe('one that is suffocating by the newer rules', () => {
  it('gains a level of exhaustion as each of its turns ends, and dies of the sixth', () => {
    const at = met('5.2.1', 'goblin-warrior');
    stifle(at);
    beginTurn(at.battle, at.a, rolls());
    expect(exhaustionOf(at.a)).toBe(0);
    const levels = Array.from({ length: 5 }, () => {
      const beats = endTurn(at.battle, at.a, rolls());
      return beats.flatMap((beat) => (beat.is === 'condition' ? [beat.level] : []));
    });
    expect(levels).toEqual([[1], [2], [3], [4], [5]]);
    expect([speedOf(at.battle, at.a), at.a.dead]).toEqual([5, undefined]);
    expect(endTurn(at.battle, at.a, rolls())).toContainEqual({ is: 'dead', who: 'a' });
    expect(at.a.dead).toBe(true);
  });

  it('goes on while it lies at 0 hit points', () => {
    const at = met('5.2.1', 'goblin-warrior');
    stifle(at);
    at.a.hp = 0;
    at.a.steady = true;
    endTurn(at.battle, at.a, rolls());
    expect(exhaustionOf(at.a)).toBe(1);
  });

  it('is rid of all of it once it is let breathe, and of none it had besides', () => {
    const at = met('5.2.1', 'animated-rug-of-smothering');
    bring(at.battle, at.a, { is: 'exhaustion' }, { name: 'y', by: 'friend' });
    does(at, 'Smother (Grapple)', HIT);
    endTurn(at.battle, at.a, rolls());
    expect(exhaustionOf(at.a)).toBe(2);
    breakLoose(at.battle, at.a, rolls(TWENTY));
    expect(exhaustionOf(at.a)).toBe(1);
  });
});

describe('water that keeps one from breathing', () => {
  it('is nothing to one that breathes it, and air shut off is', () => {
    const wet = (traits: Creature['traits'], airless: true | 'water'): number => {
      const at = met('5.2.1', 'goblin-warrior', { traits });
      stifle(at, airless);
      endTurn(at.battle, at.a, rolls());
      return exhaustionOf(at.a);
    };
    const trait = (name: string): Creature['traits'] => [{ name, text: '' }];
    expect(wet([], 'water')).toBe(1);
    for (const name of ['Amphibious', 'Limited Amphibiousness', 'Water Breathing']) {
      expect([wet(trait(name), 'water'), wet(trait(name), true)], name).toEqual([0, 1]);
    }
  });

  it('is what an elemental of water holds one in', () => {
    const at = met('5.2.1', 'water-elemental');
    at.a.at = at.foe.at;
    does(at, 'Whelm', ...Array.from({ length: 4 }, () => [1, 8] as const), ONE);
    endTurn(at.battle, at.a, rolls());
    expect(under(at.a)).toEqual(['exhaustion', 'grappled', 'prone', 'restrained']);
  });
});

describe('exhaustion', () => {
  it('comes a level at a time from one source as from another, and kills at the sixth', () => {
    const at = met('5.2.1', 'goblin-warrior');
    for (let level = 1; level <= 5; level++) {
      const [beat] = bring(at.battle, at.a, { is: 'exhaustion' }, { name: level % 2 ? 'x' : 'y', by: 'foe' });
      expect(beat).toMatchObject({ is: 'condition', condition: 'exhaustion', on: true, level });
    }
    expect(bearWorn(at.battle, at.a, rolls())).toEqual([]);
    bring(at.battle, at.a, { is: 'exhaustion' }, { name: 'x', by: 'foe' });
    bearWorn(at.battle, at.a, rolls());
    expect(at.a.dead).toBe(true);
    expect(bearWorn(at.battle, at.a, rolls())).toEqual([]);
  });

  it('is on nobody proof against it, whatever keeps it from breathing', () => {
    const at = met('5.2.1', 'goblin-warrior', { conditionImmune: ['exhaustion'] });
    stifle(at);
    endTurn(at.battle, at.a, rolls());
    expect(hasCondition(at.a, 'exhaustion')).toBe(false);
  });
});
