import type { Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { takeStep } from '@axe/domain/rules5e/choose';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import type { MultiAction, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, dummy, fighterIn, rolls, rulesShelf, seededDraw } from '@axe/testing/rules5e-fights';
import { does, doesTo, HIT, type Met, met, ONE } from '@axe/testing/rules5e-met';

/** What may be done next of the monster's attack of several, by name, a cast by the name of its spell. */
function open({ battle, foe }: Met): string[] {
  return usesOf(battle, foe, 'action').map(({ action, cast }) => cast?.spell.id ?? action.name);
}

/** A monster with one of its ways of attacking several times begun, the first of them unless another is asked for. */
function begun(edition: RulesEdition, monster: string, { way = 0, a = {} } = {}): Met {
  const at = met(edition, monster, { ac: 1, ...a });
  const uses = usesOf(at.battle, at.foe, 'action').filter(({ action }) => action.kind === 'multi');
  perform(at.battle, at.foe, uses[way], {}, rolls());
  return at;
}

const timesLeft = ({ spent }: Fighter): number => (spent.pending ?? []).reduce((sum, { times }) => sum + times, 0);

describe('what the blows of an attack of several are given up for', () => {
  it('gives one of them up once, for a breath or for the one spell the words name', () => {
    const at = begun('5.2.1', 'adult-brass-dragon');
    expect(open(at).sort()).toEqual(['Rend', 'Sleep Breath', 'scorching-ray']);
    does(at, 'Sleep Breath');
    expect([open(at), timesLeft(at.foe)]).toEqual([['Rend'], 2]);
  });

  it('gives up the one the words name and no other, and as many of them as they say', () => {
    const chimera = begun('5.2.1', 'chimera');
    expect(open(chimera)).toContain('Fire Breath');
    does(chimera, 'Fire Breath');
    expect(open(chimera)).toEqual(['Ram', 'Bite']);
    const clawed = begun('5.2.1', 'chimera');
    does(clawed, 'Claw');
    expect(open(clawed)).toEqual(['Ram', 'Bite']);

    const older = begun('5.1', 'chimera');
    does(older, 'Claws');
    does(older, 'Bite');
    expect(open(older)).toEqual(['Horns', 'Fire Breath']);

    const brass = begun('5.2.1', 'young-brass-dragon');
    does(brass, 'Rend');
    does(brass, 'Rend');
    expect(open(brass)).toEqual(['Rend']);
    const breathes = begun('5.2.1', 'young-brass-dragon');
    does(breathes, 'Sleep Breath');
    expect([open(breathes), timesLeft(breathes.foe)]).toEqual([['Rend'], 1]);

    const turtle = begun('5.1', 'dragon-turtle');
    does(turtle, 'Tail');
    expect(open(turtle)).toEqual(['Bite']);
    const clawing = begun('5.1', 'dragon-turtle');
    does(clawing, 'Claw');
    expect(open(clawing)).toEqual(['Bite', 'Claw']);
  });

  it('gives as many of them up as there are, where any may be', () => {
    const naga = begun('5.2.1', 'guardian-naga');
    does(naga, 'Poisonous Spittle');
    does(naga, 'Poisonous Spittle');
    expect(naga.foe.spent.pending).toBeUndefined();
    const devil = begun('5.1', 'horned-devil');
    for (let nth = 0; nth < 3; nth++) does(devil, 'Hurl Flame', ONE);
    expect(devil.foe.spent.pending).toBeUndefined();
  });

  it('gives up the blow that harms the least, where any may be given up', () => {
    const at = begun('5.1', 'horned-devil');
    does(at, 'Hurl Flame', ONE);
    expect(at.foe.spent.pending).toEqual([expect.objectContaining({ times: 2, of: ['Fork'] })]);
  });

  it('gives one up only to one that flies, where that is asked', () => {
    const at = begun('5.1', 'wyvern');
    expect(open(at)).toEqual(['Bite', 'Stinger', 'Claws']);
    at.foe.creature = { ...at.foe.creature, speed: { walk: 20 } };
    expect(open(at)).toEqual(['Bite', 'Stinger']);
  });

  it('is begun by what a blow of it is given up for, for whoever acts by itself and by a hand', () => {
    const at = met('5.2.1', 'chimera', { hp: 500 });
    at.battle.turn = 'foe';
    at.foe.spent = freshTurn();
    for (let step = 0; step < 6 && !at.foe.used['Fire Breath']; step++) takeStep(at.battle, at.foe, seededDraw(step));
    expect(at.foe.used['Fire Breath']).toBe(1);
    expect(timesLeft(at.foe)).toBe(2);

    const by = met('5.2.1', 'adult-brass-dragon', { hp: 500 });
    by.battle.turn = 'foe';
    by.foe.spent = freshTurn();
    const key = handUsesOf(by.battle, by.foe).find(({ name }) => name === 'scorching-ray')!.key;
    doByHand(by.battle, by.foe, { key, targets: ['a'] }, seededDraw(1));
    expect([open(by), timesLeft(by.foe)]).toEqual([['Rend'], 2]);
  });
});

describe('the steps of an attack of several', () => {
  it('has what it may use first before its blows, or not at all', () => {
    const at = begun('5.1', 'adult-red-dragon');
    expect(open(at)).toContain('Frightful Presence');
    does(at, 'Bite');
    expect(open(at)).toEqual(['Claw']);
    const awed = begun('5.1', 'adult-red-dragon');
    does(awed, 'Frightful Presence');
    expect(open(awed)).toEqual(['Bite', 'Claw']);
  });

  it('takes what comes first before the blows, for whoever acts by itself', () => {
    const at = met('5.1', 'adult-red-dragon', { ac: 1, hp: 500, saves: [10, 10, 10, 10, 10, 10] });
    at.foe.used['Fire Breath'] = 1;
    at.battle.turn = 'foe';
    at.foe.spent = freshTurn();
    takeStep(at.battle, at.foe, seededDraw(1));
    const beats = takeStep(at.battle, at.foe, seededDraw(2));
    expect(beats).toContainEqual(expect.objectContaining({ is: 'use', name: 'Frightful Presence' }));
    expect(timesLeft(at.foe)).toBe(3);
  });

  it('strikes with a thrown weapon the way each of its ways says', () => {
    const near = begun('5.1', 'bandit-captain');
    const [, dagger] = usesOf(near.battle, near.foe, 'action');
    expect(dagger.action).toMatchObject({ name: 'Dagger', to: 'melee', range: undefined });
    const far = begun('5.1', 'bandit-captain', { way: 1 });
    expect(usesOf(far.battle, far.foe, 'action').map(({ action }) => action)).toEqual([
      expect.objectContaining({ name: 'Dagger', to: 'ranged', reach: undefined }),
    ]);
    expect(timesLeft(far.foe)).toBe(2);
  });

  it('is begun by a hand the way that gets to whoever is struck', () => {
    const throws = (col: number): Fighter => {
      const battle = battleOf(
        [
          ['foe', rulesShelf('5.1').monster('bandit-captain'), 5, 5],
          ['a', dummy({ hp: 500 }), col, 5],
        ],
        { edition: '5.1' }
      );
      const foe = fighterIn(battle, 'foe');
      battle.turn = 'foe';
      foe.spent = freshTurn();
      const { key } = handUsesOf(battle, foe).find(({ name }) => name === 'Dagger')!;
      expect(doByHand(battle, foe, { key, targets: ['a'] }, seededDraw(1))).not.toBeNull();
      return foe;
    };
    expect(throws(9).spent.pending).toEqual([expect.objectContaining({ times: 1, of: ['Dagger'], to: 'ranged' })]);
    expect(throws(6).spent.pending).toEqual([expect.objectContaining({ times: 2, of: ['Scimitar'] })]);
  });

  it('strikes no two of its blows with the same weapon, where each is to be with another', () => {
    const at = begun('5.1', 'lizardfolk');
    does(at, 'Bite');
    expect(open(at)).toEqual(['Heavy Club', 'Javelin', 'Spiked Shield']);
  });

  it('bites but once, where only one of its blows may be a bite', () => {
    const at = begun('5.1', 'wererat');
    does(at, 'Bite');
    expect(open(at)).toEqual(['Shortsword', 'Hand Crossbow']);
    const armed = begun('5.1', 'wererat');
    does(armed, 'Shortsword');
    expect(open(armed)).toEqual(['Shortsword', 'Hand Crossbow', 'Bite']);
    const boar = begun('5.1', 'wereboar');
    does(boar, 'Tusks');
    expect(open(boar)).toEqual(['Maul']);
  });

  it('throws for how many blows it comes to, where dice say it', () => {
    const at = met('5.1', 'violet-fungus');
    expect(handUsesOf(at.battle, at.foe).find(({ name }) => name === 'Rotting Touch')?.times).toBe(2);
    does(at, 'Multiattack', [3, 4]);
    expect(at.foe.spent.pending).toEqual([{ times: 3, of: ['Rotting Touch'] }]);
  });

  it('casts a spell as one of its steps, any it knows or the one the words name', () => {
    const at = begun('5.1', 'glabrezu', { way: 1 });
    const spells = open(at).filter((name) => name !== 'Pincer');
    expect(spells).toEqual(expect.arrayContaining(['darkness', 'confusion', 'power-word-stun']));
    does(at, 'Pincer');
    expect(open(at)).toContain('Pincer');
    does(at, 'Innate Spellcasting');
    expect(open(at)).toEqual(['Pincer']);
    expect(open(begun('5.2.1', 'dryad')).sort()).toEqual(['Thorn Burst', 'Vine Lash', 'charm-monster']);
  });

  it('comes to more blows in a turn another thing was done in, where the words say so', () => {
    const at = met('5.2.1', 'clay-golem');
    const steps = (): unknown =>
      usesOf(at.battle, at.foe, 'action').find(({ action }) => action.kind === 'multi')?.steps;
    expect(steps()).toEqual([{ times: 2, of: expect.arrayContaining(['Slam']) }]);
    does(at, 'Hasten');
    at.foe.spent.action = undefined;
    expect(steps()).toEqual([{ times: 3, of: expect.arrayContaining(['Slam']) }]);
  });
});

describe('what follows as the blows of an attack hit', () => {
  it('strikes the one it hit with its tentacles, and nobody else, with its beak', () => {
    const at = begun('5.1', 'grick');
    expect(open(at)).toEqual(['Tentacles']);
    does(at, 'Tentacles', HIT);
    expect(open(at)).toEqual(['Beak']);
    expect(doesTo(at, at.friend, 'Beak', HIT)).toEqual([]);
    const again = begun('5.1', 'grick');
    does(again, 'Tentacles', ONE);
    expect(again.foe.spent.pending).toBeUndefined();
    const twice = begun('5.1', 'grick');
    does(twice, 'Tentacles', HIT);
    expect(does(twice, 'Beak', HIT)).toEqual(
      expect.arrayContaining([expect.objectContaining({ is: 'hurt', who: 'a' })])
    );
  });

  it('seizes and engulfs whom both its slams hit, unless that one is too large, and not one each', () => {
    const at = begun('5.1', 'shambling-mound');
    does(at, 'Slam', HIT);
    expect(hasCondition(at.a, 'grappled')).toBe(false);
    does(at, 'Slam', HIT);
    expect([hasCondition(at.a, 'grappled'), open(at)]).toEqual([true, ['Engulf']]);
    does(at, 'Engulf');
    expect(hasCondition(at.a, 'blinded')).toBe(true);

    const large = begun('5.1', 'shambling-mound', { a: { size: 'large' } });
    does(large, 'Slam', HIT);
    does(large, 'Slam', HIT);
    expect([hasCondition(large.a, 'grappled'), large.foe.spent.pending]).toEqual([false, undefined]);

    const parted = begun('5.1', 'shambling-mound');
    does(parted, 'Slam', HIT);
    doesTo(parted, parted.friend, 'Slam', HIT);
    expect(parted.foe.spent.pending).toBeUndefined();
  });

  it('bites whom it ran at and brought down with its claws, at no cost', () => {
    const bites = (run: number, size: 'large' | 'huge' = 'large'): string[] => {
      const at = met('5.2.1', 'allosaurus', { ac: 1, size });
      at.battle.turn = 'foe';
      at.foe.spent = { ...freshTurn(), run };
      perform(
        at.battle,
        at.foe,
        usesOf(at.battle, at.foe, 'action').find(({ action }) => action.name === 'Claws')!,
        { targets: ['a'] },
        rolls(HIT)
      );
      return open(at);
    };
    expect([bites(30), bites(25), bites(30, 'huge')]).toEqual([['Bite'], [], []]);
  });
});

describe('the attacks of several of the books', () => {
  const several = (['5.1', '5.2.1'] as const).flatMap((edition) =>
    rulesShelf(edition).monsters.flatMap(({ id, actions = [] }) =>
      actions.flatMap((one) => (one.kind === 'multi' ? [{ name: `${edition} ${id}`, one }] : []))
    )
  );
  const lacking = (words: RegExp, has: (one: MultiAction) => boolean): string[] =>
    several.filter(({ one }) => words.test(one.text) !== has(one)).map(({ name }) => name);

  it('are given up for something wherever the words say so, and nowhere else', () => {
    const words = /can replace (?:one|two|any|the)|in place of|instead of its|can replace one of/;
    expect(lacking(words, ({ swap }) => swap !== undefined)).toEqual([]);
    expect(lacking(/replace two attacks|in place of its two/, ({ swap }) => (swap?.takes ?? 1) === 2)).toEqual([]);
    expect(lacking(/replace any attack|in place of any/, ({ swap }) => swap?.often === true)).toEqual([]);
    expect(lacking(/to cast [A-Z]/, ({ swap, steps }) => [swap, ...steps].some((one) => one?.spells))).toEqual([]);
  });

  it('have something first wherever the words say so', () => {
    expect(lacking(/It then makes/, ({ steps }) => steps[0].first === true)).toEqual([]);
  });

  it('strike from near alone wherever the words say so, with what might be thrown', () => {
    for (const { name, one } of several.filter(({ one }) => /makes \w+ melee attacks/.test(one.text))) {
      const [edition, id] = name.split(' ') as [RulesEdition, string];
      const { actions = [] } = rulesShelf(edition).monster(id);
      const thrown = (step: MultiAction['steps'][number]): boolean =>
        step.of.some((of) =>
          actions.some((each) => each.name === of && each.kind === 'attack' && each.to === 'either')
        );
      expect(
        one.steps.filter(thrown).map(({ to }) => to ?? name),
        name
      ).not.toContain(name);
    }
  });
});
