import type { Beat, Fighter } from '@axe/domain/rules5e/battle';
import { feetBetween, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { strike } from '@axe/domain/rules5e/blows';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import { weaponsHeldBy } from '@axe/domain/rules5e/dropped-weapons';
import { isArmed } from '@axe/domain/rules5e/parrying';
import type { AttackAction, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { dummy, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { HIT, type Met, met, ONE } from '@axe/testing/rules5e-met';

const club = ({ creature }: Fighter): AttackAction => creature.actions![0] as AttackAction;

/** The somebody a monster met, one blow of theirs being enough to hit it by one alone, from near or afar. */
function just(edition: RulesEdition, monster: string, far = false): Met {
  const { ac } = rulesShelf(edition).monster(monster);
  const blow = {
    ...dummy().actions![0],
    bonus: ac - 10,
    ...(far ? { to: 'ranged', range: [80, 320] } : {}),
  } as AttackAction;
  const at = met(edition, monster, { actions: [blow] });
  if (far) at.a.at = at.foe.at - 6;
  return at;
}
const strikes = ({ battle, a, foe }: Met, face = 10, ...dice: Parameters<typeof rolls>): Beat[] =>
  strike(battle, a, club(a), foe, rolls([face, 20], ...dice));
const isHit = (beats: readonly Beat[]): boolean =>
  beats.some((beat) => beat.is === 'attack' && beat.who === 'a' && beat.hit);
const answersOf = (beats: readonly Beat[]): string[] =>
  beats.flatMap((beat) => (beat.is === 'use' && beat.as === 'reaction' && beat.who === 'foe' ? [beat.name] : []));

/** What each of the two is met with, once something about them is changed. */
function answers(edition: RulesEdition, monster: string, change: (at: Met) => void = () => {}, far = false): string[] {
  const at = just(edition, monster, far);
  change(at);
  return answersOf(strikes(at));
}
const unseen = ({ a }: Met): void => void a.effects.push({ name: 'x', from: 'a', condition: 'invisible' });
const unarmed = ({ battle, foe }: Met): void => {
  battle.dropped = weaponsHeldBy(battle, foe).map((name) => ({ name, who: foe.id, at: 0 }));
};

describe('turning a blow aside', () => {
  it('adds to its armour against that blow, by whoever sees it by the older book, and unseen too by the newer', () => {
    expect(isHit(strikes(just('5.1', 'knight')))).toBe(false);
    expect(isHit(strikes(just('5.1', 'knight'), 12))).toBe(true);
    expect([answers('5.1', 'knight'), answers('5.2.1', 'knight')]).toEqual([['Parry'], ['Parry']]);
    expect(answers('5.1', 'knight', unseen)).toEqual([]);
    expect(answers('5.2.1', 'knight', unseen)).toEqual(['Parry']);
  });

  it('is done with a weapon in hand alone, and at blows from near', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      expect(
        answers(edition, 'knight', () => {}, true),
        edition
      ).toEqual([]);
      expect(answers(edition, 'knight', unarmed), edition).toEqual([]);
    }
  });

  it('finds every monster that turns blows aside with a weapon with one in its hands', () => {
    const both = ['bandit-captain', 'erinyes', 'gladiator', 'knight', 'marilith', 'noble'];
    for (const [edition, more] of [
      ['5.1', []],
      ['5.2.1', ['pirate-captain', 'warrior-veteran']],
    ] as const) {
      const { monsters } = rulesShelf(edition);
      const parries = monsters.filter(({ reactions }) => reactions?.some((one) => one.kind === 'parry' && one.armed));
      expect(parries.map(({ id }) => id).sort()).toEqual([...both, ...more].sort());
      const held = parries.map(({ id }) => met(edition, id)).map(({ battle, foe }) => isArmed(battle, foe, 'melee'));
      expect(held).toEqual(parries.map(() => true));
    }
  });

  it('takes a weapon struck with from near by the older book, and any at all by the newer', () => {
    const only = ({ foe }: Met): void => {
      const bow = foe.creature.actions!.filter((one) => one.kind === 'attack' && one.to === 'ranged');
      foe.creature = { ...foe.creature, actions: bow };
    };
    expect([answers('5.1', 'bandit-captain', only), answers('5.2.1', 'knight', only)]).toEqual([[], ['Parry']]);
  });
});

describe('a riposte', () => {
  const ripostes = (...dice: Parameters<typeof rolls>): Beat[] => strikes(just('5.2.1', 'pirate-captain'), 11, ...dice);

  it('strikes back with the rapier at whoever misses for it, in the same reaction', () => {
    const at = just('5.2.1', 'pirate-captain');
    const beats = strikes(at, 11, HIT);
    expect(answersOf(beats)).toEqual(['Riposte']);
    const back = beats.filter((beat) => beat.is === 'attack' && beat.who === 'foe');
    expect(back).toEqual([expect.objectContaining({ name: 'Rapier', target: 'a', hit: true })]);
    expect([at.foe.reacted, at.a.hp < 500]).toEqual([true, true]);
  });

  it('does not at one who rolls again and hits after all', () => {
    const at = just('5.2.1', 'pirate-captain');
    at.a.creature = { ...at.a.creature, traits: [{ name: 'inspired', text: '', does: 'inspired' }] };
    const beats = strikes(at, 11, HIT, HIT);
    expect([answersOf(beats), isHit(beats)]).toEqual([['Riposte'], true]);
    expect(beats.some((beat) => beat.is === 'attack' && beat.who === 'foe')).toBe(false);
  });

  it('does not where the blow lands all the same, or whoever struck is out of its reach', () => {
    expect(ripostes(ONE).some((beat) => beat.is === 'hurt')).toBe(false);
    const landed = strikes(just('5.2.1', 'pirate-captain'), 14, HIT);
    expect([answersOf(landed), landed.some((beat) => beat.is === 'attack' && beat.who === 'foe')]).toEqual([[], false]);
    const long = just('5.2.1', 'pirate-captain');
    long.a.creature = { ...long.a.creature, actions: [{ ...club(long.a), reach: 10 }] };
    long.a.at -= 1;
    const beats = strikes(long, 11, HIT);
    expect([answersOf(beats), isHit(beats), beats.some((beat) => beat.is === 'attack' && beat.who === 'foe')]).toEqual([
      ['Riposte'],
      false,
      false,
    ]);
  });
});

describe('a mummy lord hit by the newer book', () => {
  it('is whisked off by the sand whether that turns the blow aside or not, and blinds those it sees by where it comes', () => {
    for (const face of [10, 18]) {
      const at = just('5.2.1', 'mummy-lord');
      at.friend.at = at.foe.at - 9;
      const beats = strikes(at, face);
      expect([answersOf(beats), isHit(beats)]).toEqual([['Whirlwind of Sand'], face === 18]);
      expect(at.foe.at, `${face}`).not.toBe(108);
      expect(feetBetween(at.battle.ground.grid, at.foe, { at: 108, span: 1 })).toBeLessThanOrEqual(60);
      const near = [at.a, at.friend].filter((one) => feetBetween(at.battle.ground.grid, at.foe, one) <= 5);
      expect(near.length).toBeGreaterThan(0);
      expect([at.a, at.friend].filter((one) => hasCondition(one, 'blinded'))).toEqual(near);
    }
  });

  it('is so by a blow from afar as well, and once until its next turn', () => {
    const at = just('5.2.1', 'mummy-lord', true);
    expect(answersOf(strikes(at))).toEqual(['Whirlwind of Sand']);
    expect(answersOf(strikes(at))).toEqual([]);
  });

  it('is not where it has nowhere to go that it sees, but still harder to hit', () => {
    const ground = openGround(20, 20);
    ground.cells.fill(GROUND.solid | GROUND.opaque);
    for (const cell of [107, 108, 127]) ground.cells[cell] = 0;
    const at = just('5.2.1', 'mummy-lord');
    at.battle.ground = ground;
    const beats = strikes(at);
    expect([answersOf(beats), isHit(beats), at.foe.at]).toEqual([['Whirlwind of Sand'], false, 108]);
  });
});
