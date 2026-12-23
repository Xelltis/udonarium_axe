import { type Beat, type Fighter, fighterFrom } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { takeStep } from '@axe/domain/rules5e/choose';
import { hostOf } from '@axe/domain/rules5e/clinging';
import { feetLeft } from '@axe/domain/rules5e/conditions';
import { mayTend, tendingOf } from '@axe/domain/rules5e/festering';
import { die, hurt, inflict, shove } from '@axe/domain/rules5e/harm';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { breakLoose, doPlain } from '@axe/domain/rules5e/uses';
import { walk } from '@axe/domain/rules5e/walking';
import { dealtTo, dummy, rolls } from '@axe/testing/rules5e-fights';
import { does, doesTo, HIT, type Met, met, ONE, TWENTY, under } from '@axe/testing/rules5e-met';

const COLS = 20;
/** Hurts somebody so much by the hand of another. */
const strikeFor = ({ battle }: Met, whom: Fighter, by: string, amount: number): Beat[] =>
  hurt(battle, whom, [{ amount, type: 'slashing' }], { by, name: 'x' }, rolls());
/** Has a fighter walk so many cells left from where it stands. */
const goLeft = ({ battle }: Met, who: Fighter, cells: number): Beat[] =>
  walk(
    battle,
    who,
    Array.from({ length: cells + 1 }, (_, at) => who.at - at),
    100,
    rolls()
  );
const isStuck = ({ battle, foe }: Met): boolean => hostOf(battle, foe) !== undefined;

describe('one that fastens itself on another', () => {
  it('draws its blood as each of its own turns begins, and strikes nobody the while', () => {
    for (const [edition, blow, kind, amount] of [
      ['5.1', 'Blood Drain', 'piercing', 6],
      ['5.2.1', 'Proboscis', 'necrotic', 6],
    ] as const) {
      const at = met(edition, 'stirge');
      does(at, blow, HIT);
      expect(isStuck(at)).toBe(true);
      expect(dealtTo(beginTurn(at.battle, at.a, rolls()), 'a')).toEqual({});
      expect(dealtTo(beginTurn(at.battle, at.foe, rolls()), 'a')).toEqual({ [kind]: amount });
      expect(doesTo(at, at.friend, blow, HIT).some(({ is }) => is === 'attack')).toBe(false);
      expect(does(at, blow, HIT).some(({ is }) => is === 'attack')).toBe(false);
    }
  });

  it('lets go by itself once it has drunk its fill by the older rules, and drinks on by the newer', () => {
    const older = met('5.1', 'stirge');
    does(older, 'Blood Drain', HIT);
    const stuck = [1, 2].map(() => {
      beginTurn(older.battle, older.foe, rolls());
      return isStuck(older);
    });
    expect(stuck).toEqual([true, false]);
    const newer = met('5.2.1', 'stirge');
    does(newer, 'Proboscis', HIT);
    for (let turn = 0; turn < 5; turn++) beginTurn(newer.battle, newer.foe, rolls());
    expect(isStuck(newer)).toBe(true);
  });

  it('lets go as the one it is on dies, or as it dies itself', () => {
    const at = met('5.2.1', 'stirge');
    does(at, 'Proboscis', HIT);
    die(at.battle, at.foe, rolls());
    expect(at.a.effects).toEqual([]);
    const other = met('5.2.1', 'stirge');
    does(other, 'Proboscis', HIT);
    die(other.battle, other.a, rolls());
    expect(isStuck(other)).toBe(false);
  });

  it('is told of as it takes hold and as it lets go', () => {
    const at = met('5.2.1', 'stirge');
    expect(does(at, 'Proboscis', HIT)).toContainEqual(
      expect.objectContaining({ is: 'festers', who: 'a', name: 'Proboscis', on: true, clings: true })
    );
    expect(die(at.battle, at.foe, rolls())).toContainEqual(
      expect.objectContaining({ is: 'festers', who: 'a', name: 'Proboscis', on: false, clings: true })
    );
  });

  it('goes where the one it is on goes, by its own feet or driven off', () => {
    const at = met('5.2.1', 'stirge');
    does(at, 'Proboscis', HIT);
    const beats = goLeft(at, at.a, 4);
    expect(beats).toContainEqual(expect.objectContaining({ is: 'walk', who: 'foe', how: 'along', feet: 0 }));
    expect([feetBetween(at.battle.ground.grid, at.foe, at.a), isStuck(at)]).toEqual([5, true]);
    shove(at.battle, at.friend, at.a, 20, { name: 'x' }, rolls());
    expect([feetBetween(at.battle.ground.grid, at.foe, at.a), isStuck(at)]).toEqual([5, true]);
  });

  it('comes to the free space beside it nearest to where it was', () => {
    const at = met('5.2.1', 'stirge');
    does(at, 'Proboscis', HIT);
    at.friend.at = 4 + 4 * COLS;
    goLeft(at, at.a, 4);
    expect([at.a.at, at.foe.at]).toEqual([3 + 5 * COLS, 4 + 5 * COLS]);
  });

  it('lets go for five feet of its movement as it moves itself', () => {
    const at = met('5.2.1', 'stirge');
    does(at, 'Proboscis', HIT);
    beginTurn(at.battle, at.foe, rolls());
    const most = at.foe.creature.speed.fly ?? 0;
    expect(feetLeft(at.battle, at.foe)).toBe(most - 5);
    walk(at.battle, at.foe, [at.foe.at, at.foe.at + 1], 100, rolls(ONE, ONE));
    expect([isStuck(at), feetLeft(at.battle, at.foe)]).toEqual([false, most - 10]);
    const near = met('5.2.1', 'stirge');
    does(near, 'Proboscis', HIT);
    walk(near.battle, near.foe, [near.foe.at, near.foe.at - COLS], 100, rolls(ONE));
    expect([isStuck(near), near.foe.at]).toEqual([false, 8 + 4 * COLS]);
  });

  it('is pulled off with an action, by a check where it takes one, by whom the words let', () => {
    const at = met('5.2.1', 'stirge');
    does(at, 'Proboscis', HIT);
    expect(mayTend(at.battle, at.friend, at.a)).toBe(true);
    doPlain(at.battle, at.friend, 'tend', 'action', rolls(), 'a');
    expect(isStuck(at)).toBe(false);
    for (const [edition, others, dc] of [
      ['5.1', true, 13],
      ['5.2.1', false, 13],
    ] as const) {
      const crushed = met(edition, 'darkmantle');
      does(crushed, 'Crush', HIT);
      expect(mayTend(crushed.battle, crushed.friend, crushed.a)).toBe(others);
      expect(tendingOf(crushed.battle, crushed.a, crushed.a)?.how.check).toMatchObject({ ability: 'str', dc });
      doPlain(crushed.battle, crushed.a, 'tend', 'action', rolls([dc - 1, 20]), 'a');
      expect(isStuck(crushed)).toBe(true);
      crushed.a.spent.action = false;
      doPlain(crushed.battle, crushed.a, 'tend', 'action', rolls([dc, 20]), 'a');
      expect(isStuck(crushed)).toBe(false);
    }
  });

  it('covers the head of one no larger than it may where it struck with advantage', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const plain = met(edition, 'darkmantle');
      does(plain, 'Crush', HIT);
      expect([isStuck(plain), under(plain.a)]).toEqual([true, []]);
      const keen = met(edition, 'darkmantle');
      keen.a.effects.push({ name: 'x', from: 'foe', condition: 'restrained' });
      does(keen, 'Crush', HIT, HIT);
      expect(under(keen.a)).toEqual(['blinded', 'restrained']);
      expect(keen.a.effects.find(({ boon }) => boon?.airless)).toBeDefined();
      const large = met(edition, 'darkmantle', { size: 'large' });
      large.a.effects.push({ name: 'x', from: 'foe', condition: 'restrained' });
      does(large, 'Crush', HIT, HIT);
      expect([isStuck(large), under(large.a)]).toEqual([true, ['restrained']]);
      doPlain(keen.battle, keen.a, 'tend', 'action', rolls(TWENTY), 'a');
      expect(under(keen.a)).toEqual(['restrained']);
      expect(keen.a.effects.some(({ boon }) => boon?.airless)).toBe(false);
    }
  });

  it('strikes the one it is on alone, with advantage', () => {
    const at = met('5.2.1', 'darkmantle');
    does(at, 'Crush', HIT);
    expect(doesTo(at, at.friend, 'Crush', HIT).some(({ is }) => is === 'attack')).toBe(false);
    expect(does(at, 'Crush', HIT)).toContainEqual(
      expect.objectContaining({ is: 'attack', roll: expect.objectContaining({ mode: 'advantage' }) })
    );
  });

  it('stays on it where it chooses for itself', () => {
    const at = met('5.2.1', 'stirge');
    does(at, 'Proboscis', HIT);
    beginTurn(at.battle, at.foe, rolls());
    for (let step = 0; step < 5; step++) if (!takeStep(at.battle, at.foe, rolls())) break;
    expect(isStuck(at)).toBe(true);
  });

  it('is pulled off a friend by one who chooses for itself, before anything is struck at out of reach', () => {
    const at = met('5.2.1', 'stirge');
    does(at, 'Proboscis', HIT);
    at.foe.up = 30;
    beginTurn(at.battle, at.friend, rolls());
    const beats = takeStep(at.battle, at.friend, rolls()) ?? [];
    expect(beats).toContainEqual(expect.objectContaining({ is: 'festers', who: 'a', on: false }));
  });
});

describe('harm that is shared', () => {
  it('is halved for the one wrapped about somebody, and dealt to that one as much', () => {
    for (const [edition, monster, blow] of [
      ['5.1', 'cloaker', 'Bite'],
      ['5.2.1', 'cloaker', 'Attach'],
      ['5.1', 'rug-of-smothering', 'Smother'],
    ] as const) {
      const at = met(edition, monster);
      does(at, blow, HIT);
      const [before, { hp }] = [at.a.hp, at.foe];
      strikeFor(at, at.foe, 'friend', 11);
      expect([hp - at.foe.hp, before - at.a.hp], monster).toEqual([5, edition === '5.1' ? 6 : 5]);
      const left = at.a.hp;
      strikeFor(at, at.friend, 'foe', 11);
      expect(at.a.hp).toBe(left);
    }
  });

  it('is what the one wrapped up in it takes by its own resistances, and all the rug takes once it is loose', () => {
    const at = met('5.1', 'rug-of-smothering', { resists: ['slashing'] });
    does(at, 'Smother', HIT);
    const [before, { hp }] = [at.a.hp, at.foe];
    strikeFor(at, at.foe, 'friend', 12);
    expect([hp - at.foe.hp, before - at.a.hp]).toEqual([6, 3]);
    breakLoose(at.battle, at.a, rolls(TWENTY));
    strikeFor(at, at.foe, 'friend', 12);
    expect([hp - at.foe.hp, before - at.a.hp]).toEqual([18, 3]);
  });
});

describe('one carried along by the one holding it', () => {
  it('goes with a mound that has engulfed it, and with what grapples it but where that leaves it behind', () => {
    const at = met('5.1', 'shambling-mound');
    const held = { conditions: [{ is: 'grappled' as const, escape: 14 }] };
    inflict(at.battle, at.foe, at.a, held, { name: 'Slam', by: 'foe' }, {}, rolls());
    does(at, 'Engulf');
    expect(under(at.a)).toEqual(['blinded', 'grappled', 'grappled', 'restrained']);
    at.friend.at = 0;
    walk(at.battle, at.foe, [at.foe.at, at.foe.at + 1, at.foe.at + 2, at.foe.at + 3], 100, rolls());
    expect(feetBetween(at.battle.ground.grid, at.foe, at.a)).toBe(5);
    expect(under(at.a)).toContain('restrained');
    const gripped = [false, true].map((leaves) => {
      const at = met('5.1', 'constrictor-snake');
      const { battle, foe, a } = at;
      does(at, 'Constrict', HIT);
      foe.spent.leaves = leaves;
      walk(battle, foe, [foe.at, foe.at + 1, foe.at + 2, foe.at + 3], 100, rolls());
      return under(a);
    });
    expect(gripped).toEqual([['grappled', 'restrained'], []]);
  });

  it('is crushed as each turn of the mound begins, where it fails the save asked each time', () => {
    const at = met('5.1', 'shambling-mound');
    at.a.effects.push({ name: 'Slam', from: 'foe', condition: 'grappled', escape: 14 });
    does(at, 'Engulf');
    const crushed = [ONE, TWENTY].map((face) => dealtTo(beginTurn(at.battle, at.foe, rolls(face)), 'a'));
    expect(crushed).toEqual([{ bludgeoning: 14 }, {}]);
    at.battle.fighters.push(fighterFrom('b', 'party', dummy(), at.foe.at + COLS * 2, 1));
    const other = at.battle.fighters[3];
    other.effects.push({ name: 'Slam', from: 'foe', condition: 'grappled', escape: 14 });
    expect(doesTo(at, other, 'Engulf').some(({ is }) => is === 'condition')).toBe(false);
  });

  it('is pulled out of an elemental by one beside it, with the check the words ask', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const at = met(edition, 'water-elemental');
      at.a.at = at.foe.at;
      does(at, 'Whelm', ...Array.from({ length: edition === '5.1' ? 2 : 4 }, () => [1, 8] as const), ONE);
      expect(under(at.a)).toEqual(['grappled', 'restrained']);
      breakLoose(at.battle, at.a, rolls([13, 20]), at.friend);
      expect(under(at.a)).toEqual(['grappled', 'restrained']);
      breakLoose(at.battle, at.a, rolls([14, 20]), at.friend);
      expect(under(at.a)).toEqual([]);
    }
  });
});
